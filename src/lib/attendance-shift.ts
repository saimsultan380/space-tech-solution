/**
 * Shared attendance shift math (client + server safe).
 *
 * All times are evaluated in Pakistan Standard Time (Asia/Karachi).
 * Supports overnight shifts (e.g. 8:00 PM -> 5:00 AM): every instant is mapped to a
 * "shift date" (the PKT calendar date the shift started on) and a "relative minute"
 * counted from midnight of that shift date (values > 1440 mean after midnight).
 */
import { APP_TIMEZONE } from "@/lib/constants";

export const MINUTES_PER_DAY = 24 * 60;
/** Employees may check in this many minutes before shift start (e.g. 7:00 PM for an 8:00 PM shift). */
export const EARLY_CHECKIN_MINUTES = 60;
/** A check-in older than this is never treated as the "current" shift record. */
export const OPEN_SHIFT_LOOKBACK_HOURS = 16;

export interface ShiftSettingsLike {
  shift_start_time: string;
  shift_end_time: string;
  late_after_time?: string | null;
  checkout_latest_time?: string | null;
  checkout_grace_minutes?: number | null;
  allow_early_checkout?: boolean | null;
  early_checkout_minutes?: number | null;
}

export function timeToMinutes(time?: string | null): number {
  if (!time) return 0;
  const [h = "0", m = "0"] = time.split(":");
  return ((Number(h) || 0) % 24) * 60 + (Number(m) || 0);
}

export function minutesToTime24(minutes: number): string {
  const m = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function formatTime12h(time24OrMinutes: string | number): string {
  const minutes =
    typeof time24OrMinutes === "number" ? time24OrMinutes : timeToMinutes(time24OrMinutes);
  const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(m / 60);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m % 60).padStart(2, "0")} ${suffix}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/** PKT calendar date (YYYY-MM-DD) and minutes since PKT midnight for an instant. */
export function getPktParts(at: Date | string = new Date()): { date: string; minutes: number } {
  const instant = typeof at === "string" ? new Date(at) : at;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: hour * 60 + minute };
}

export function isOvernightShift(s: ShiftSettingsLike): boolean {
  return timeToMinutes(s.shift_end_time) <= timeToMinutes(s.shift_start_time);
}

/**
 * For overnight shifts, clock times before this minute-of-day belong to the previous
 * day's shift. Midpoint between shift end and shift start (e.g. 12:30 PM for 8 PM - 5 AM).
 */
function dayBoundaryMinutes(s: ShiftSettingsLike): number {
  if (!isOvernightShift(s)) return 0;
  return Math.floor((timeToMinutes(s.shift_end_time) + timeToMinutes(s.shift_start_time)) / 2);
}

/** Converts a clock time (minute-of-day) to minutes relative to the shift date's midnight. */
export function toShiftRelative(minuteOfDay: number, s: ShiftSettingsLike): number {
  return isOvernightShift(s) && minuteOfDay < dayBoundaryMinutes(s)
    ? minuteOfDay + MINUTES_PER_DAY
    : minuteOfDay;
}

/** Shift date + relative minutes for an instant. */
export function getShiftPosition(
  at: Date | string,
  s: ShiftSettingsLike,
): { shiftDate: string; relMinutes: number } {
  const { date, minutes } = getPktParts(at);
  if (isOvernightShift(s) && minutes < dayBoundaryMinutes(s)) {
    return { shiftDate: addDaysIso(date, -1), relMinutes: minutes + MINUTES_PER_DAY };
  }
  return { shiftDate: date, relMinutes: minutes };
}

/** The shift date that is "today" right now (PKT, overnight aware). */
export function getCurrentShiftDate(s: ShiftSettingsLike, now: Date = new Date()): string {
  return getShiftPosition(now, s).shiftDate;
}

export interface ShiftWindow {
  startRel: number;
  lateRel: number;
  endRel: number;
  earliestCheckInRel: number;
  earliestCheckOutRel: number;
  latestCheckOutRel: number;
}

export function getShiftWindow(s: ShiftSettingsLike): ShiftWindow {
  const startRel = timeToMinutes(s.shift_start_time);
  const endRaw = timeToMinutes(s.shift_end_time);
  const endRel = endRaw <= startRel ? endRaw + MINUTES_PER_DAY : endRaw;
  const lateRaw = s.late_after_time ? toShiftRelative(timeToMinutes(s.late_after_time), s) : startRel;
  const lateRel = Math.max(startRel, lateRaw);

  const grace = Math.max(0, s.checkout_grace_minutes ?? 0);
  let latestCheckOutRel: number;
  if (grace > 0) {
    latestCheckOutRel = endRel + grace;
  } else if (s.checkout_latest_time) {
    let latest = timeToMinutes(s.checkout_latest_time);
    while (latest < endRel) latest += MINUTES_PER_DAY;
    // Guard against nonsense values (more than 12h after shift end).
    latestCheckOutRel = latest - endRel > 12 * 60 ? endRel + 60 : latest;
  } else {
    latestCheckOutRel = endRel + 60;
  }

  const earliestCheckOutRel = s.allow_early_checkout
    ? Math.max(startRel, endRel - Math.max(0, s.early_checkout_minutes ?? 0))
    : endRel;

  return {
    startRel,
    lateRel,
    endRel,
    earliestCheckInRel: startRel - EARLY_CHECKIN_MINUTES,
    earliestCheckOutRel,
    latestCheckOutRel,
  };
}

/** True when a check-in instant is after the configured "late after" time (PKT, overnight aware). */
export function isLateCheckIn(checkInIso: string, s: ShiftSettingsLike): boolean {
  if (!checkInIso) return false;
  const { relMinutes } = getShiftPosition(checkInIso, s);
  return relMinutes > getShiftWindow(s).lateRel;
}

/** Relative minutes "now" measured against a given shift date. */
export function relMinutesForShiftDate(
  shiftDate: string,
  s: ShiftSettingsLike,
  now: Date = new Date(),
): number {
  const pos = getShiftPosition(now, s);
  return pos.relMinutes + daysBetweenIso(shiftDate, pos.shiftDate) * MINUTES_PER_DAY;
}

/** Worked minutes between check-in and check-out (0 if missing/invalid). */
export function workedMinutes(checkIn?: string | null, checkOut?: string | null): number {
  if (!checkIn || !checkOut) return 0;
  const diff = new Date(checkOut).getTime() - new Date(checkIn).getTime();
  return diff > 0 ? Math.floor(diff / 60000) : 0;
}

/** 545 -> "9:05" */
export function formatHoursMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(totalMinutes));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
