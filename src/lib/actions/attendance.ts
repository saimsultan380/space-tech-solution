"use server";

import { parsePageSize } from "@/lib/page-size";

import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { cache } from "react";
import { notifySuperAdmins, createNotification } from "@/lib/actions/notifications";
import { getAttendanceSettings } from "@/lib/actions/attendance-settings";
import type { AppUser } from "@/lib/types";
import {
  OPEN_SHIFT_LOOKBACK_HOURS,
  formatTime12h,
  getPktParts,
  getShiftPosition,
  getShiftWindow,
  relMinutesForShiftDate,
} from "@/lib/attendance-shift";

interface RawAttendanceRow {
  id: string;
  user_id: string;
  date: string;
  check_in: string;
  check_out: string | null;
  created_at: string;
  user: Pick<AppUser, "id" | "full_name" | "role"> | Pick<AppUser, "id" | "full_name" | "role">[] | null;
}



function lookbackIso(now: Date = new Date()) {
  return new Date(now.getTime() - OPEN_SHIFT_LOOKBACK_HOURS * 3600000).toISOString();
}

export async function getAttendance(filters?: {
  date?: string;
  user_id?: string;
  month?: string;
  page?: number;
  pageSize?: number;
}) {
  await requireAuth();
  const supabase = await createClient();
  const page = filters?.page || 1;
  const pageSize = parsePageSize(filters?.pageSize);
  const offset = (page - 1) * pageSize;

  let query = supabase
    .from("attendance")
    .select("id, user_id, date, check_in, check_out, created_at, user:users(id, full_name, role)", { count: "exact" })
    .order("date", { ascending: false });

  if (filters?.date) {
    query = query.eq("date", filters.date);
  }
  if (filters?.month) {
    const monthStart = `${filters.month}-01`;
    const nextMonth = new Date(monthStart);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const monthEnd = nextMonth.toISOString().split("T")[0];
    query = query.gte("date", monthStart).lt("date", monthEnd);
  }
  if (filters?.user_id && filters.user_id !== "all") {
    query = query.eq("user_id", filters.user_id);
  }

  const { data, error, count } = await query.range(offset, offset + pageSize - 1);

  // PostgREST returns 416 / PGRST103 when offset is past the last row
  // (e.g. stale page URL after filters reduce the result set).
  if (error) {
    const isOutOfRange =
      error.code === "PGRST103" ||
      /requested range not satisfiable/i.test(error.message);

    if (!isOutOfRange) throw new Error(error.message);

    const total = typeof count === "number" ? count : 0;
    return {
      data: [],
      count: total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  return {
    data: (data || []).map((item: any) => ({
      ...item,
      user: Array.isArray(item.user) ? item.user[0] : item.user,
    })),
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}

export async function checkIn() {
  try {
    const user = await requireAuth();
    const supabase = await createClient();
    const settings = await getAttendanceSettings();
    const now = new Date();
    // Shift date in PKT (overnight aware: 2 AM belongs to the previous evening's shift).
    const { shiftDate: today, relMinutes } = getShiftPosition(now, settings);
    const window = getShiftWindow(settings);

    if (relMinutes < window.earliestCheckInRel) {
      return {
        ok: false,
        error: `Check-in is not available yet. Check-in opens at ${formatTime12h(window.earliestCheckInRel)} (PKT).`,
      };
    }
    if (relMinutes > window.endRel) {
      return {
        ok: false,
        error: `Shift has ended. Check-in was available until ${formatTime12h(window.endRel)} (PKT).`,
      };
    }

    const { data: existing, error: existingError } = await supabase
      .from("attendance")
      .select("id")
      .eq("user_id", user.id)
      .eq("date", today)
      .maybeSingle();

    if (existingError) {
      return { ok: false, error: existingError.message };
    }

    if (existing) {
      return { ok: false, error: "You have already checked in for this shift" };
    }

    const { error } = await supabase.from("attendance").insert({
      user_id: user.id,
      date: today,
      check_in: now.toISOString(),
    });

    if (error) return { ok: false, error: error.message };

    await notifySuperAdmins({
      title: "Employee checked in",
      body: `${user.full_name} checked in on ${today}.`,
      type: "attendance",
    });

    revalidatePath("/dashboard/attendance");
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to check in" };
  }
}

export async function checkOut() {
  try {
    const user = await requireAuth();
    const supabase = await createClient();
    const settings = await getAttendanceSettings();
    const now = new Date();
    const window = getShiftWindow(settings);

    // Find the latest check-in of the current shift (works across midnight for 8 PM - 5 AM).
    const { data: record, error: recordError } = await supabase
      .from("attendance")
      .select("id, date, check_in, check_out")
      .eq("user_id", user.id)
      .gte("check_in", lookbackIso(now))
      .order("check_in", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recordError) {
      return { ok: false, error: recordError.message };
    }

    if (!record) {
      return { ok: false, error: "You haven't checked in for this shift" };
    }

    if (record.check_out) {
      return { ok: false, error: "You have already checked out for this shift" };
    }

    const relNow = relMinutesForShiftDate(record.date, settings, now);
    if (relNow < window.earliestCheckOutRel) {
      return {
        ok: false,
        error: `Check-out is not available yet. You can check out after ${formatTime12h(window.earliestCheckOutRel)} (PKT).`,
      };
    }
    if (relNow > window.latestCheckOutRel) {
      return {
        ok: false,
        error: `Check-out window has closed. Check-out was available until ${formatTime12h(window.latestCheckOutRel)} (PKT).`,
      };
    }

    const today = record.date;
    const { error } = await supabase
      .from("attendance")
      .update({ check_out: now.toISOString() })
      .eq("id", record.id);

    if (error) return { ok: false, error: error.message };

    await createNotification({
      user_id: user.id,
      title: "Check-out recorded",
      body: `Your check-out for ${today} was recorded successfully.`,
      type: "attendance",
    });

    revalidatePath("/dashboard/attendance");
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to check out" };
  }
}

export const getTodayAttendance = cache(async () => {
  const user = await requireAuth();
  const supabase = await createClient();
  // Current shift record = most recent check-in within the lookback window
  // (an 8 PM check-in stays "today" until after the 5 AM checkout).
  const { data } = await supabase
    .from("attendance")
    .select("id, user_id, date, check_in, check_out, created_at")
    .eq("user_id", user.id)
    .gte("check_in", lookbackIso())
    .order("check_in", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data;
});

export async function getMonthlyAttendanceSummary(month?: string, userId?: string) {
  await requireAuth();
  const supabase = await createClient();

  const targetMonth = month || getPktParts().date.substring(0, 7);
  const monthStart = targetMonth + "-01";
  const nextMonth = new Date(monthStart);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const monthEnd = nextMonth.toISOString().split("T")[0];

  const attendanceQuery = supabase
    .from("attendance")
    .select("user_id, date, check_in, check_out")
    .gte("date", monthStart)
    .lt("date", monthEnd);

  const usersQuery = supabase
    .from("users")
    .select("id, full_name, role")
    .eq("is_active", true)
    .limit(500);

  const [attendanceRes, usersRes] = await Promise.all([
    userId ? attendanceQuery.eq("user_id", userId) : attendanceQuery,
    userId ? usersQuery.eq("id", userId) : usersQuery,
  ]);

  const attendance = attendanceRes.data || [];
  const users = usersRes.data || [];

  const daysInMonth = Math.round(
    (nextMonth.getTime() - new Date(monthStart).getTime()) / 86400000
  );
  const workingDays = Math.min(
    daysInMonth,
    Math.ceil(daysInMonth * (5 / 7))
  );

  return users.map((u: { id: string; full_name: string; role: string }) => {
    const userRecords = attendance.filter(
      (a: { user_id: string }) => a.user_id === u.id
    );
    const totalHours = userRecords.reduce((sum: number, a: { check_in: string; check_out: string | null }) => {
      if (!a.check_out) return sum;
      return sum + (new Date(a.check_out).getTime() - new Date(a.check_in).getTime()) / 3600000;
    }, 0);
    const avgHoursPerDay = userRecords.length > 0 ? totalHours / userRecords.length : 0;

    return {
      userId: u.id,
      name: u.full_name,
      role: u.role,
      daysPresent: userRecords.length,
      workingDays,
      totalHours: Math.round(totalHours * 10) / 10,
      avgHoursPerDay: Math.round(avgHoursPerDay * 10) / 10,
      attendanceRate:
        workingDays > 0 ? Math.round((userRecords.length / workingDays) * 100) : 0,
    };
  });
}
