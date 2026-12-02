export const PKT_TIMEZONE = "Asia/Karachi";

export const DEFAULT_SHIFT_START_TIME = "20:00"; // 8:00 PM PKT
export const DEFAULT_SHIFT_END_TIME = "05:00"; // 5:00 AM PKT

export type NoteTimeFilterMode = "shift" | "custom" | "full_day" | "all";

export interface NoteTimeFilter {
  mode: NoteTimeFilterMode;
  shiftDate: string; // YYYY-MM-DD in PKT
  fromDate: string; // YYYY-MM-DD in PKT
  fromTime: string; // HH:mm in PKT
  toDate: string; // YYYY-MM-DD in PKT
  toTime: string; // HH:mm in PKT
}

/** Pure calendar math without local-timezone drift */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const utc = Date.UTC(y, m - 1, d + days);
  return new Date(utc).toISOString().slice(0, 10);
}

/** Current date and 24h time in Pakistan Standard Time (Asia/Karachi, UTC+5) */
export function getPktNowParts(now: Date = new Date()): {
  date: string;
  hour: number;
  minute: number;
  time24: string;
  formattedTime: string;
} {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: PKT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PKT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const time24 = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

  const formattedTime = new Intl.DateTimeFormat("en-US", {
    timeZone: PKT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  return { date, hour, minute, time24, formattedTime };
}

/**
 * Office shift is 8:00 PM to 5:00 AM PKT.
 * Between 00:00 and 07:59 PKT, the active shift belongs to the previous calendar day
 * (which started at 8:00 PM PKT the prior evening and ends at 5:00 AM PKT).
 */
export function getActiveShiftDatePkt(now: Date = new Date()): string {
  const { date, hour } = getPktNowParts(now);
  return hour < 8 ? addDaysToIsoDate(date, -1) : date;
}

export function createShiftFilterForDate(shiftDate: string): NoteTimeFilter {
  return {
    mode: "shift",
    shiftDate,
    fromDate: shiftDate,
    fromTime: DEFAULT_SHIFT_START_TIME,
    toDate: addDaysToIsoDate(shiftDate, 1),
    toTime: DEFAULT_SHIFT_END_TIME,
  };
}

export function createDefaultShiftFilter(now: Date = new Date()): NoteTimeFilter {
  return createShiftFilterForDate(getActiveShiftDatePkt(now));
}

function formatShortPktDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function formatTime24To12(time24: string): string {
  const [hRaw, mRaw] = (time24 || "00:00").split(":");
  const h = Number(hRaw) % 24;
  const m = Number(mRaw) || 0;
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

/**
 * Resolves a NoteTimeFilter (or legacy YYYY-MM-DD date string) into exact UTC ISO bounds
 * calculated from Pakistan Standard Time (UTC+5).
 */
export function resolveNoteWindowUtc(
  input?: NoteTimeFilter | string,
): { startIso: string; endIso: string; label: string } | null {
  const filter: NoteTimeFilter =
    typeof input === "string"
      ? createShiftFilterForDate(input)
      : input || createDefaultShiftFilter();

  if (filter.mode === "all") {
    return null;
  }

  if (filter.mode === "full_day") {
    const date = filter.shiftDate || getActiveShiftDatePkt();
    const startIso = new Date(`${date}T00:00:00+05:00`).toISOString();
    const endIso = new Date(`${date}T23:59:59.999+05:00`).toISOString();
    return {
      startIso,
      endIso,
      label: `${formatShortPktDate(date)}, 12:00 AM – 11:59 PM PKT`,
    };
  }

  if (filter.mode === "custom") {
    const fDate = filter.fromDate || filter.shiftDate || getActiveShiftDatePkt();
    const fTime = filter.fromTime || DEFAULT_SHIFT_START_TIME;
    const tDate = filter.toDate || addDaysToIsoDate(fDate, 1);
    const tTime = filter.toTime || DEFAULT_SHIFT_END_TIME;

    const startMs = new Date(`${fDate}T${fTime}:00+05:00`).getTime();
    const endMs = new Date(`${tDate}T${tTime}:59.999+05:00`).getTime();
    const safeStartMs = Number.isFinite(startMs) ? startMs : Date.now();
    const safeEndMs = Number.isFinite(endMs) && endMs >= safeStartMs ? endMs : safeStartMs;

    return {
      startIso: new Date(safeStartMs).toISOString(),
      endIso: new Date(safeEndMs).toISOString(),
      label: `${formatShortPktDate(fDate)} ${formatTime24To12(fTime)} – ${formatShortPktDate(tDate)} ${formatTime24To12(tTime)} PKT`,
    };
  }

  // Default: Shift mode (8:00 PM PKT on shiftDate to 5:00 AM PKT next morning)
  const shiftDate = filter.shiftDate || getActiveShiftDatePkt();
  const nextDate = addDaysToIsoDate(shiftDate, 1);
  const startIso = new Date(`${shiftDate}T20:00:00+05:00`).toISOString();
  const endIso = new Date(`${nextDate}T05:00:59.999+05:00`).toISOString();

  return {
    startIso,
    endIso,
    label: `${formatShortPktDate(shiftDate)}, 8:00 PM – ${formatShortPktDate(nextDate)}, 5:00 AM PKT`,
  };
}

export function isIsoInNoteWindow(iso: string, filter: NoteTimeFilter): boolean {
  const window = resolveNoteWindowUtc(filter);
  if (!window) return true;
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return false;
  return ts >= new Date(window.startIso).getTime() && ts <= new Date(window.endIso).getTime();
}

export function formatNoteDateTimePkt(iso: string, withZoneLabel = true): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: PKT_TIMEZONE,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
    return withZoneLabel ? `${formatted} PKT` : formatted;
  } catch {
    return iso;
  }
}

export function formatNoteTimeOnlyPkt(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: PKT_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
