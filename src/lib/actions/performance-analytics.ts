"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { getAttendanceSettings } from "@/lib/actions/attendance-settings";
import {
  addDaysIso,
  getCurrentShiftDate,
  getShiftPosition,
  getShiftWindow,
  workedMinutes,
} from "@/lib/attendance-shift";

export interface DailyWorkTrend {
  date: string;
  dayLabel: string;
  workHours: number;
  targetHours: number;
  checkIns?: number;
}

export interface PerformanceEvaluationItem {
  id: string;
  title: string;
  description: string;
  type: "warning" | "alert" | "insight" | "success";
  category: "punctuality" | "productivity" | "sales" | "quality";
}

export interface TeamMemberPerformance {
  userId: string;
  name: string;
  role: string;
  score: number;
  totalHours: number;
  avgDailyHours: number;
  attendanceRate: number;
  onTimeRate: number;
  daysAttended: number;
  salesCount?: number;
  notesCount?: number;
}

export interface PerformanceAnalyticsData {
  scopeLabel: string;
  targetHoursPerShift: number;
  attendedDays: number;
  workingDaysCount: number;
  score: number;
  onTimeRate: number;
  productivityRate: number;
  totalWorkingHours: number;
  dailyTrends: DailyWorkTrend[];
  recommendations: PerformanceEvaluationItem[];
  teamSummary?: TeamMemberPerformance[];
}

function formatShortUtcDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function isWeekendIso(isoDate: string): boolean {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return false;
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

export async function getPerformanceAnalytics(
  targetUserId?: string,
): Promise<PerformanceAnalyticsData> {
  const currentUser = await requireAuth();
  const supabase = await createClient();
  const isSuperAdmin = currentUser.role === "super_admin";

  // Non-admins can only view their own analytics; super admins can view team-wide or a specific member.
  const selectedUserId = isSuperAdmin ? targetUserId || null : currentUser.id;
  const settings = await getAttendanceSettings();
  const window = getShiftWindow(settings);
  const onTimeLimitRel = window.lateRel;
  const targetHoursPerShift = Math.max(
    1,
    Math.round(((window.endRel - window.startRel) / 60) * 10) / 10,
  );

  // Last 30 shift days in PKT
  const now = new Date();
  const endIsoDate = getCurrentShiftDate(settings, now);
  const startIsoDate = addDaysIso(endIsoDate, -29);
  const currentRelNow = getShiftPosition(now, settings).relMinutes;
  const isCurrentShiftOpen = currentRelNow <= window.latestCheckOutRel;

  const computeRecordHours = (
    date: string,
    checkIn: string | null,
    checkOut: string | null,
  ): number => {
    if (!checkIn) return 0;
    if (checkOut) {
      return workedMinutes(checkIn, checkOut) / 60;
    }
    // Only count elapsed live hours for the currently open shift; missed checkouts count 0h.
    if (date === endIsoDate && isCurrentShiftOpen) {
      const elapsedMs = Math.max(0, now.getTime() - new Date(checkIn).getTime());
      return Math.min(targetHoursPerShift + 2, elapsedMs / 3600000);
    }
    return 0;
  };

  // Build list of 30 PKT calendar days + working-day count
  const dayDates: string[] = [];
  let workingDaysCount = 0;
  for (let i = 29; i >= 0; i--) {
    const d = addDaysIso(endIsoDate, -i);
    dayDates.push(d);
    if (!isWeekendIso(d)) workingDaysCount++;
  }

  // Fetch active staff for team summary (or selected user name)
  let scopeLabel = currentUser.full_name;
  let staffIds: string[] = [];

  if (isSuperAdmin) {
    const { data: users } = await supabase
      .from("users")
      .select("id, full_name, role")
      .eq("is_active", true)
      .in("role", ["sales_agent", "processor"]);

    const staffList = users || [];
    staffIds = staffList.map((u) => u.id);

    if (selectedUserId) {
      const found = staffList.find((u) => u.id === selectedUserId);
      scopeLabel = found?.full_name || currentUser.full_name;
    } else {
      scopeLabel = `All Active Staff (${staffList.length})`;
    }
  }

  // Fetch attendance for the 30-day PKT window
  let attQuery = supabase
    .from("attendance")
    .select("id, user_id, date, check_in, check_out")
    .gte("date", startIsoDate)
    .lte("date", endIsoDate)
    .order("date", { ascending: true });

  if (selectedUserId) {
    attQuery = attQuery.eq("user_id", selectedUserId);
  } else if (isSuperAdmin && staffIds.length > 0) {
    attQuery = attQuery.in("user_id", staffIds);
  }

  const { data: attendanceRows, error: attError } = await attQuery;
  if (attError) {
    console.error("[getPerformanceAnalytics] attendance error:", attError.message);
  }

  const rows = attendanceRows || [];

  // Aggregate daily trends across the 30 PKT days
  const byDate = new Map<string, Array<{ check_in: string; check_out: string | null }>>();
  for (const r of rows) {
    if (!r.date || !r.check_in) continue;
    const list = byDate.get(r.date) || [];
    list.push({ check_in: r.check_in, check_out: r.check_out });
    byDate.set(r.date, list);
  }

  const dailyTrends: DailyWorkTrend[] = [];
  let totalHours = 0;
  let onTimeCount = 0;
  let totalCheckIns = 0;
  let daysWithAttendance = 0;

  for (const dateStr of dayDates) {
    const dayRows = byDate.get(dateStr) || [];
    let dayTotalHours = 0;
    for (const rec of dayRows) {
      totalCheckIns++;
      dayTotalHours += computeRecordHours(dateStr, rec.check_in, rec.check_out);
      if (getShiftPosition(rec.check_in, settings).relMinutes <= onTimeLimitRel) {
        onTimeCount++;
      }
    }

    if (dayRows.length > 0) {
      daysWithAttendance++;
    }
    totalHours += dayTotalHours;

    // For team overview, chart displays average hours worked per checked-in staff member that day
    const displayHours =
      dayRows.length > 0
        ? Math.round((dayTotalHours / dayRows.length) * 10) / 10
        : 0;

    dailyTrends.push({
      date: dateStr,
      dayLabel: formatShortUtcDate(dateStr),
      workHours: displayHours,
      targetHours: targetHoursPerShift,
      checkIns: dayRows.length,
    });
  }

  const expectedPersonShifts =
    !selectedUserId && isSuperAdmin
      ? Math.max(1, staffIds.length) * workingDaysCount
      : workingDaysCount;

  const attendanceRate =
    expectedPersonShifts > 0
      ? Math.min(100, Math.round((totalCheckIns / expectedPersonShifts) * 100))
      : 0;
  const onTimeRate =
    totalCheckIns > 0
      ? Math.min(100, Math.round((onTimeCount / totalCheckIns) * 100))
      : 0;
  const targetTotalHours = expectedPersonShifts * targetHoursPerShift;
  const productivityRate =
    targetTotalHours > 0
      ? Math.min(100, Math.round((totalHours / targetTotalHours) * 100))
      : 0;

  const score =
    totalCheckIns === 0
      ? 0
      : Math.min(
        100,
        Math.round(
          attendanceRate * 0.35 + onTimeRate * 0.35 + productivityRate * 0.3,
        ),
      );

  const recommendations: PerformanceEvaluationItem[] = [];
  if (totalCheckIns === 0) {
    recommendations.push({
      id: "rec-no-data",
      title: "No Attendance Recorded",
      description: "No check-ins recorded in the last 30 days for this selection.",
      type: "insight",
      category: "punctuality",
    });
  } else {
    if (onTimeRate < 80) {
      recommendations.push({
        id: "rec-punctuality-alert",
        title: "Punctuality Alert",
        description: `On-time arrival rate is ${onTimeRate}% (${onTimeCount}/${totalCheckIns} shifts on time).`,
        type: "alert",
        category: "punctuality",
      });
    } else {
      recommendations.push({
        id: "rec-punctuality-good",
        title: "Punctuality Standard Met",
        description: `${onTimeCount} of ${totalCheckIns} shifts started on time (${onTimeRate}%).`,
        type: "success",
        category: "punctuality",
      });
    }

    if (productivityRate < 80) {
      recommendations.push({
        id: "rec-improvement-needed",
        title: "Shift Hours Target",
        description: `${totalHours.toFixed(1)}h logged vs ${targetHoursPerShift}h shift target (${productivityRate}%). Ensure check-outs are recorded.`,
        type: "warning",
        category: "productivity",
      });
    } else {
      recommendations.push({
        id: "rec-work-hours",
        title: "Consistent Shift Hours",
        description: `${totalHours.toFixed(1)} total hours logged across the 30-day window.`,
        type: "insight",
        category: "productivity",
      });
    }
  }

  // Team summary for Super Admin
  let teamSummary: TeamMemberPerformance[] | undefined;

  if (isSuperAdmin) {
    const startUtcIso = new Date(`${startIsoDate}T00:00:00+05:00`).toISOString();
    const [{ data: users }, { data: allAttendance }, { data: allSales }, { data: allNotes }] =
      await Promise.all([
        supabase
          .from("users")
          .select("id, full_name, role")
          .eq("is_active", true)
          .in("role", ["sales_agent", "processor"]),
        supabase
          .from("attendance")
          .select("user_id, date, check_in, check_out")
          .gte("date", startIsoDate)
          .lte("date", endIsoDate),
        supabase
          .from("sales")
          .select("agent_id")
          .is("deleted_at", null)
          .gte("created_at", startUtcIso),
        supabase
          .from("notes")
          .select("user_id")
          .eq("type", "processing")
          .is("deleted_at", null)
          .gte("created_at", startUtcIso),
      ]);

    const salesCountByUser = new Map<string, number>();
    for (const s of allSales || []) {
      if (s.agent_id) {
        salesCountByUser.set(s.agent_id, (salesCountByUser.get(s.agent_id) || 0) + 1);
      }
    }

    const notesCountByUser = new Map<string, number>();
    for (const n of allNotes || []) {
      if (n.user_id) {
        notesCountByUser.set(n.user_id, (notesCountByUser.get(n.user_id) || 0) + 1);
      }
    }

    teamSummary = (users || [])
      .map((u) => {
        const records = (allAttendance || []).filter((a) => a.user_id === u.id && a.check_in);
        let userTotalHours = 0;
        let userOnTime = 0;

        for (const r of records) {
          userTotalHours += computeRecordHours(r.date, r.check_in, r.check_out);
          if (getShiftPosition(r.check_in, settings).relMinutes <= onTimeLimitRel) {
            userOnTime++;
          }
        }

        const userAttRate =
          workingDaysCount > 0
            ? Math.min(100, Math.round((records.length / workingDaysCount) * 100))
            : 0;
        const userOnTimeRate =
          records.length > 0 ? Math.min(100, Math.round((userOnTime / records.length) * 100)) : 0;
        const userHoursRate =
          workingDaysCount > 0
            ? Math.min(100, Math.round((userTotalHours / (workingDaysCount * targetHoursPerShift)) * 100))
            : 0;
        const userScore =
          records.length === 0
            ? 0
            : Math.round(userAttRate * 0.35 + userOnTimeRate * 0.35 + userHoursRate * 0.3);

        return {
          userId: u.id,
          name: u.full_name,
          role: u.role,
          score: userScore,
          totalHours: Math.round(userTotalHours * 10) / 10,
          avgDailyHours:
            records.length > 0 ? Math.round((userTotalHours / records.length) * 10) / 10 : 0,
          attendanceRate: userAttRate,
          onTimeRate: userOnTimeRate,
          daysAttended: records.length,
          salesCount: salesCountByUser.get(u.id) || 0,
          notesCount: notesCountByUser.get(u.id) || 0,
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  return {
    scopeLabel,
    targetHoursPerShift,
    attendedDays: selectedUserId ? daysWithAttendance : totalCheckIns,
    workingDaysCount,
    score,
    onTimeRate,
    productivityRate,
    totalWorkingHours: Math.round(totalHours * 10) / 10,
    dailyTrends,
    recommendations,
    teamSummary,
  };
}
