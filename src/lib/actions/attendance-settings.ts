"use server";

import { revalidatePath, unstable_cache, revalidateTag } from "next/cache";
import { requireAuth, requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AttendanceSettings } from "@/lib/types";
import {
  formatTime12h as format12Hour,
  timeToMinutes as toMinutes,
  minutesToTime24,
  MINUTES_PER_DAY,
} from "@/lib/attendance-shift";

export const getAttendanceSettings = unstable_cache(
  async (): Promise<
    AttendanceSettings & {
      shift_start_12h: string;
      late_after_12h: string;
      shift_end_12h: string;
      checkout_latest_12h: string;
      dashboard_login_start_12h?: string;
      dashboard_login_end_12h?: string;
    }
  > => {
    const supabase = createAdminClient();

    const { data, error } = await supabase
      .from("attendance_settings")
      .select("*")
      .eq("id", 1)
      .single();

    if (error && error.code !== "PGRST116") {
      throw new Error(error.message);
    }

    const settings = data || {
      id: 1,
      shift_start_time: "20:00:00",
      late_after_time: "20:10:00",
      shift_end_time: "05:00:00",
      checkout_latest_time: "08:00:00",
      checkout_grace_minutes: 0,
      allow_early_checkout: false,
      early_checkout_minutes: 0,
      notify_after_minutes: 60,
      auto_leave_after_minutes: 240,
      auto_leave_enabled: true,
      auto_leave_type: "casual",
      dashboard_login_start_time: "20:00:00",
      dashboard_login_end_time: "05:00:00",
      enforce_office_hours: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    return {
      ...settings,
      shift_start_12h: format12Hour(settings.shift_start_time),
      late_after_12h: format12Hour(settings.late_after_time),
      shift_end_12h: format12Hour(settings.shift_end_time),
      checkout_latest_12h: format12Hour(settings.checkout_latest_time),
      dashboard_login_start_12h: (settings as any).dashboard_login_start_time ? format12Hour((settings as any).dashboard_login_start_time) : undefined,
      dashboard_login_end_12h: (settings as any).dashboard_login_end_time ? format12Hour((settings as any).dashboard_login_end_time) : undefined,
    } as any;
  },
  ["attendance-settings-v2"],
  { revalidate: 3600, tags: ["settings", "attendance-settings"] }
);

export async function updateAttendanceSettings(input: {
  // Prefer 24h picker values (HH:MM). 12h fields are kept for backward compatibility.
  shift_start_time?: string;
  late_after_time?: string;
  shift_end_time?: string;
  checkout_latest_time?: string;
  shift_start_12h?: string;
  late_after_12h?: string;
  shift_end_12h?: string;
  checkout_latest_12h?: string;
  notify_after_minutes?: number;
  auto_leave_after_minutes?: number;
  auto_leave_enabled?: boolean;
  auto_leave_type?: string;
  checkout_grace_minutes?: number;
  allow_early_checkout?: boolean;
  early_checkout_minutes?: number;
  // Office Hours fields
  dashboard_login_start_time?: string;
  dashboard_login_end_time?: string;
  enforce_office_hours?: boolean;
  // Office Network IP Allowlist fields
  allowed_office_ips?: string;
  enforce_office_network?: boolean;
}) {
  await requireRole(["super_admin"]);
  const supabase = await createClient();

  function normalizeTime(value: string) {
    const trimmed = value.trim();
    // Accept HH:MM and convert to HH:MM:SS
    const m = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) throw new Error(`Invalid time format: ${value}`);
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    const ss = Number(m[3] ?? "0");
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
      throw new Error(`Invalid time value: ${value}`);
    }
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  }

  function parse12HourFallback(time12: string) {
    const value = time12.trim().toUpperCase();
    const match = value.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
    if (!match) throw new Error(`Invalid time format: ${time12}`);
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    const suffix = match[3];
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) {
      throw new Error(`Invalid time value: ${time12}`);
    }
    let hour24 = hour % 12;
    if (suffix === "PM") hour24 += 12;
    return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
  }

  const shiftStart =
    input.shift_start_time !== undefined
      ? normalizeTime(input.shift_start_time)
      : parse12HourFallback(input.shift_start_12h ?? "");
  const lateAfter =
    input.late_after_time !== undefined
      ? normalizeTime(input.late_after_time)
      : parse12HourFallback(input.late_after_12h ?? "");
  const shiftEnd =
    input.shift_end_time !== undefined
      ? normalizeTime(input.shift_end_time)
      : parse12HourFallback(input.shift_end_12h ?? "");
  const checkoutLatest =
    input.checkout_latest_time !== undefined
      ? normalizeTime(input.checkout_latest_time)
      : parse12HourFallback(input.checkout_latest_12h ?? "");

  const checkoutGraceMinutes = Math.max(0, input.checkout_grace_minutes ?? 0);
  const allowEarlyCheckout = input.allow_early_checkout ?? false;
  const earlyCheckoutMinutes = Math.max(0, input.early_checkout_minutes ?? 0);

  const startMin = toMinutes(shiftStart);
  const endMin = toMinutes(shiftEnd);
  if (endMin === startMin) {
    throw new Error("Shift end cannot be identical to shift start");
  }
  const shiftLength = ((endMin - startMin) % MINUTES_PER_DAY + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const lateOffset = ((toMinutes(lateAfter) - startMin) % MINUTES_PER_DAY + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  if (lateOffset > shiftLength) {
    throw new Error("Late after time must fall within the shift window");
  }

  // If grace minutes is provided (> 0), compute checkout_latest_time from shift_end_time (wrapping midnight).
  let effectiveCheckoutLatest = checkoutLatest;
  if (checkoutGraceMinutes > 0) {
    effectiveCheckoutLatest = `${minutesToTime24(endMin + checkoutGraceMinutes)}:00`;
  }

  const latestOffset =
    ((toMinutes(effectiveCheckoutLatest) - startMin) % MINUTES_PER_DAY + MINUTES_PER_DAY) %
    MINUTES_PER_DAY;
  if (latestOffset < shiftLength) {
    throw new Error("Latest checkout cannot be before shift end");
  }
  if (earlyCheckoutMinutes > shiftLength) {
    throw new Error("Early checkout minutes cannot exceed shift length");
  }

  const updateData: Record<string, unknown> = {
    id: 1,
    shift_start_time: shiftStart,
    late_after_time: lateAfter,
    shift_end_time: shiftEnd,
    checkout_latest_time: effectiveCheckoutLatest,
    checkout_grace_minutes: checkoutGraceMinutes,
    allow_early_checkout: allowEarlyCheckout,
    early_checkout_minutes: earlyCheckoutMinutes,
  };

  if (input.notify_after_minutes !== undefined) {
    updateData.notify_after_minutes = input.notify_after_minutes;
  }
  if (input.auto_leave_after_minutes !== undefined) {
    updateData.auto_leave_after_minutes = input.auto_leave_after_minutes;
  }
  if (input.auto_leave_enabled !== undefined) {
    updateData.auto_leave_enabled = input.auto_leave_enabled;
  }
  if (input.auto_leave_type !== undefined) {
    updateData.auto_leave_type = input.auto_leave_type;
  }
  
  // Office Hours settings
  if (input.dashboard_login_start_time !== undefined) {
    updateData.dashboard_login_start_time = normalizeTime(input.dashboard_login_start_time);
  }
  if (input.dashboard_login_end_time !== undefined) {
    updateData.dashboard_login_end_time = normalizeTime(input.dashboard_login_end_time);
  }
  if (input.enforce_office_hours !== undefined) {
    updateData.enforce_office_hours = input.enforce_office_hours;
  }

  // Save core attendance & office-hours settings first
  const { error } = await supabase
    .from("attendance_settings")
    .upsert(updateData, { onConflict: "id" });

  if (error) throw new Error(error.message);

  // Save optional Office Network IP allowlist fields (requires migration 062)
  if (input.allowed_office_ips !== undefined || input.enforce_office_network !== undefined) {
    const netPatch: Record<string, unknown> = {};
    if (input.allowed_office_ips !== undefined) {
      netPatch.allowed_office_ips = input.allowed_office_ips.trim();
    }
    if (input.enforce_office_network !== undefined) {
      netPatch.enforce_office_network = input.enforce_office_network;
    }
    const { error: netError } = await supabase
      .from("attendance_settings")
      .update(netPatch)
      .eq("id", 1);
    if (netError && input.enforce_office_network) {
      throw new Error(
        "Please apply migration supabase/migrations/062_office_network_ip.sql in Supabase SQL Editor before enabling Office Network IP Lock.",
      );
    }
  }

  (revalidateTag as any)("attendance-settings");
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/attendance");
  revalidatePath("/dashboard");
}
