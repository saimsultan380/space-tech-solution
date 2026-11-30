"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { getAttendanceSettings } from "@/lib/actions/attendance-settings";

export interface DailyWorkTrend {
  date: string;
  dayLabel: string;
  workHours: number;
  targetHours: number;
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
  salesCount?: number;
  notesCount?: number;
}

export interface PerformanceAnalyticsData {
  score: number;
  onTimeRate: number;
  productivityRate: number;
  totalWorkingHours: number;
  dailyTrends: DailyWorkTrend[];
  recommendations: PerformanceEvaluationItem[];
  teamSummary?: TeamMemberPerformance[];
}

function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 9 * 60; // 9:00 AM default
  const parts = timeStr.split(":");
  return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
}

export async function getPerformanceAnalytics(
  targetUserId?: string,
): Promise<PerformanceAnalyticsData> {
  const currentUser = await requireAuth();
  const supabase = await createClient();
  const effectiveUserId = targetUserId || currentUser.id;
  const isSuperAdmin = currentUser.role === "super_admin";

  const settings = await getAttendanceSettings();
  const shiftStartMinutes = parseTimeToMinutes(settings.shift_start_time || "09:00");
  const graceMinutes = settings.checkout_grace_minutes ?? 15;

  // Last 30 days window
  const now = new Date();
  const past30Days = new Date();
  past30Days.setDate(past30Days.getDate() - 29);
  const startIsoDate = past30Days.toISOString().split("T")[0];
  const endIsoDate = now.toISOString().split("T")[0];

  // Fetch attendance for the user for the last 30 days
  const { data: attendanceRows, error: attError } = await supabase
    .from("attendance")
    .select("id, user_id, date, check_in, check_out")
    .eq("user_id", effectiveUserId)
    .gte("date", startIsoDate)
    .lte("date", endIsoDate)
    .order("date", { ascending: true });

  if (attError) {
    console.error("[getPerformanceAnalytics] attendance error:", attError.message);
  }

  // Create 30 days trend list
  const attendanceByDate = new Map<string, { check_in: string; check_out: string | null }>();
  for (const row of attendanceRows || []) {
    if (row.date) {
      attendanceByDate.set(row.date, { check_in: row.check_in, check_out: row.check_out });
    }
  }

  const dailyTrends: DailyWorkTrend[] = [];
  let totalHours = 0;
  let onTimeDays = 0;
  let attendedDays = 0;
  let workingDaysCount = 0;

  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split("T")[0];
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;

    if (!isWeekend) {
      workingDaysCount++;
    }

    const rec = attendanceByDate.get(dateStr);
    let hoursWorked = 0;

    if (rec && rec.check_in) {
      attendedDays++;
      if (rec.check_out) {
        const inMs = new Date(rec.check_in).getTime();
        const outMs = new Date(rec.check_out).getTime();
        hoursWorked = Math.max(0, Math.round(((outMs - inMs) / 3600000) * 10) / 10);
      } else {
        hoursWorked = 8.0; // default active shift
      }
      totalHours += hoursWorked;

      // Check on-time punctuality
      const checkInDate = new Date(rec.check_in);
      const checkInMinutes = checkInDate.getHours() * 60 + checkInDate.getMinutes();
      if (checkInMinutes <= shiftStartMinutes + graceMinutes) {
        onTimeDays++;
      }
    }

    dailyTrends.push({
      date: dateStr,
      dayLabel: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      workHours: hoursWorked,
      targetHours: 8.0,
    });
  }

  const attendanceRate = workingDaysCount > 0
    ? Math.min(100, Math.round((attendedDays / workingDaysCount) * 100))
    : 100;
  const onTimeRate = attendedDays > 0
    ? Math.min(100, Math.round((onTimeDays / attendedDays) * 100))
    : 85;

  const targetMonthlyHours = workingDaysCount * 8.0;
  const hoursCompletionRate = targetMonthlyHours > 0
    ? Math.min(100, Math.round((totalHours / targetMonthlyHours) * 100))
    : 80;

  // Composite Performance Score (0-100)
  const score = Math.min(
    100,
    Math.max(
      35,
      Math.round(
        attendanceRate * 0.35 +
        onTimeRate * 0.35 +
        hoursCompletionRate * 0.30
      )
    )
  );

  // Dynamic feedback and evaluation points
  const recommendations: PerformanceEvaluationItem[] = [];

  if (onTimeRate < 80) {
    recommendations.push({
      id: "rec-punctuality-alert",
      title: "Punctuality Alert",
      description: `Current on-time arrival rate is ${onTimeRate}%. Consistent check-in adherence can improve overall score by up to 15 points.`,
      type: "alert",
      category: "punctuality",
    });
  } else {
    recommendations.push({
      id: "rec-punctuality-good",
      title: "Punctuality Standard Met",
      description: `Solid arrival track record with ${onTimeDays} on-time shifts recorded this cycle.`,
      type: "success",
      category: "punctuality",
    });
  }

  if (totalHours < targetMonthlyHours * 0.8) {
    recommendations.push({
      id: "rec-improvement-needed",
      title: "Shift Hours Target",
      description: "Consistent 8.0-hour shift fulfillment recommended to meet monthly operational targets.",
      type: "warning",
      category: "productivity",
    });
  } else {
    recommendations.push({
      id: "rec-work-hours",
      title: "Consistent Shift Hours",
      description: `Logged ${totalHours.toFixed(1)} total working hours across the 30-day tracking window.`,
      type: "insight",
      category: "productivity",
    });
  }

  // Quality guideline
  recommendations.push({
    id: "rec-quality",
    title: "Verification Compliance",
    description: "Ensure all online and guest-pay processed bills include confirmation numbers and proof screenshots.",
    type: "insight",
    category: "quality",
  });

  // Team summary for Super Admin
  let teamSummary: TeamMemberPerformance[] | undefined;

  if (isSuperAdmin) {
    const { data: users } = await supabase
      .from("users")
      .select("id, full_name, role")
      .eq("is_active", true)
      .in("role", ["sales_agent", "processor"]);

    const { data: allAttendance } = await supabase
      .from("attendance")
      .select("user_id, date, check_in, check_out")
      .gte("date", startIsoDate)
      .lte("date", endIsoDate);

    const { data: allSales } = await supabase
      .from("sales")
      .select("agent_id, status")
      .is("deleted_at", null)
      .gte("created_at", `${startIsoDate}T00:00:00.000Z`);

    const { data: allNotes } = await supabase
      .from("notes")
      .select("user_id")
      .eq("type", "processing")
      .is("deleted_at", null)
      .gte("created_at", `${startIsoDate}T00:00:00.000Z`);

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

    teamSummary = (users || []).map((u) => {
      const records = (allAttendance || []).filter((a) => a.user_id === u.id);
      let userTotalHours = 0;
      let userOnTime = 0;

      for (const r of records) {
        if (r.check_in && r.check_out) {
          userTotalHours += (new Date(r.check_out).getTime() - new Date(r.check_in).getTime()) / 3600000;
        } else if (r.check_in) {
          userTotalHours += 8.0;
        }
        if (r.check_in) {
          const m = new Date(r.check_in).getHours() * 60 + new Date(r.check_in).getMinutes();
          if (m <= shiftStartMinutes + graceMinutes) userOnTime++;
        }
      }

      const userAttRate = workingDaysCount > 0 ? Math.min(100, Math.round((records.length / workingDaysCount) * 100)) : 100;
      const userOnTimeRate = records.length > 0 ? Math.min(100, Math.round((userOnTime / records.length) * 100)) : 80;
      const userScore = Math.min(100, Math.max(40, Math.round(userAttRate * 0.4 + userOnTimeRate * 0.4 + Math.min(100, (userTotalHours / (workingDaysCount * 8.0)) * 100) * 0.2)));

      return {
        userId: u.id,
        name: u.full_name,
        role: u.role,
        score: userScore,
        totalHours: Math.round(userTotalHours * 10) / 10,
        avgDailyHours: records.length > 0 ? Math.round((userTotalHours / records.length) * 10) / 10 : 0,
        attendanceRate: userAttRate,
        onTimeRate: userOnTimeRate,
        salesCount: salesCountByUser.get(u.id) || 0,
        notesCount: notesCountByUser.get(u.id) || 0,
      };
    }).sort((a, b) => b.score - a.score);
  }

  return {
    score,
    onTimeRate,
    productivityRate: Math.min(100, Math.round((totalHours / (workingDaysCount * 8.0 || 1)) * 100)) || 75,
    totalWorkingHours: Math.round(totalHours * 10) / 10,
    dailyTrends,
    recommendations,
    teamSummary,
  };
}
