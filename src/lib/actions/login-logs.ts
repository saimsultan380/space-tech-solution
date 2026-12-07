"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth } from "@/lib/auth";
import type { LoginLog, LoginLogStatus } from "@/lib/types";
import { headers } from "next/headers";
import { formatTime12h, getPktParts, timeToMinutes } from "@/lib/attendance-shift";

/** PKT midnight of a YYYY-MM-DD date as a UTC ISO string (PKT = UTC+5, no DST). */
function pktDayStartIso(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00+05:00`).toISOString();
}

async function getRequestMeta(): Promise<{ ip: string | null; ua: string | null }> {
  try {
    const h = await headers();
    const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
    return { ip: fwd || h.get("x-real-ip") || null, ua: h.get("user-agent") };
  } catch {
    return { ip: null, ua: null };
  }
}

/**
 * Office window used to flag "after hours" logins (PKT).
 * Uses Dashboard Office Hours from Settings; falls back to shift start-1h .. shift end+1h.
 */
async function getOfficeWindow(): Promise<{ start: string; end: string }> {
  try {
    const supabase = createAdminClient();
    const { data } = await supabase
      .from("attendance_settings")
      .select("dashboard_login_start_time, dashboard_login_end_time, shift_start_time, shift_end_time")
      .eq("id", 1)
      .maybeSingle();
    if (data?.dashboard_login_start_time && data?.dashboard_login_end_time) {
      return { start: data.dashboard_login_start_time, end: data.dashboard_login_end_time };
    }
    if (data?.shift_start_time && data?.shift_end_time) {
      const s = (timeToMinutes(data.shift_start_time) - 60 + 1440) % 1440;
      const e = (timeToMinutes(data.shift_end_time) + 60) % 1440;
      const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
      return { start: fmt(s), end: fmt(e) };
    }
  } catch {
    // fall through
  }
  return { start: "19:00:00", end: "06:00:00" };
}

function isOutsideWindow(nowMin: number, start: string, end: string): boolean {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s === e) return false;
  const inside = s < e ? nowMin >= s && nowMin <= e : nowMin >= s || nowMin <= e;
  return !inside;
}

/**
 * Log a login attempt or access event (admin client, bypasses RLS).
 * Every event is stamped with PKT time and an `after_hours` flag; unusual
 * after-hours logins/blocked attempts by non-admins notify all super admins.
 */
export async function logLoginAttempt({
  userId,
  status,
  ipAddress,
  userAgent,
  reason,
  metadata = {},
}: {
  userId: string;
  status: LoginLogStatus;
  ipAddress?: string | null;
  userAgent?: string | null;
  reason?: string | null;
  metadata?: Record<string, any>;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = createAdminClient();
    const reqMeta = await getRequestMeta();
    const window = await getOfficeWindow();
    const now = new Date();
    const pkt = getPktParts(now);
    const afterHours = isOutsideWindow(pkt.minutes, window.start, window.end);

    const { error } = await supabase.from("login_logs").insert({
      user_id: userId,
      status,
      ip_address: ipAddress ?? reqMeta.ip,
      user_agent: userAgent ?? reqMeta.ua,
      reason,
      metadata: {
        ...metadata,
        after_hours: afterHours,
        pkt_time: formatTime12h(pkt.minutes),
        pkt_date: pkt.date,
        office_window: `${formatTime12h(window.start)} - ${formatTime12h(window.end)}`,
      },
    });

    if (error) {
      console.error("Failed to log login attempt:", error);
      return { ok: false, error: error.message };
    }

    // Alert super admins about unusual after-hours access by non-admins.
    if (afterHours && (status === "success" || status === "blocked_hours")) {
      const { data: actor } = await supabase
        .from("users")
        .select("full_name, role")
        .eq("id", userId)
        .maybeSingle();
      if (actor && actor.role !== "super_admin") {
        const { data: admins } = await supabase
          .from("users")
          .select("id")
          .eq("role", "super_admin")
          .eq("is_active", true)
          .limit(50);
        if (admins && admins.length > 0) {
          const verb = status === "success" ? "logged in" : "tried to access the dashboard";
          await supabase.from("notifications").insert(
            admins.map((a) => ({
              user_id: a.id,
              title: "⚠ After-hours login",
              body: `${actor.full_name} ${verb} at ${formatTime12h(pkt.minutes)} PKT (outside office hours ${formatTime12h(window.start)} - ${formatTime12h(window.end)}).\n[[href:/dashboard/login-logs?flag=after_hours]]`,
              type: "security",
              is_read: false,
            })),
          );
        }
      }
    }

    return { ok: true };
  } catch (e) {
    console.error("Exception in logLoginAttempt:", e);
    return { ok: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

/** Called by the client right after a successful email/password sign-in. */
export async function recordPasswordLogin(): Promise<{ ok: boolean }> {
  try {
    const user = await requireAuth();
    await logLoginAttempt({ userId: user.id, status: "success", metadata: { method: "password" } });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/** Called by the client after a failed password sign-in (logged only if the email belongs to a user). */
export async function recordFailedLogin(email: string): Promise<void> {
  try {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return;
    const supabase = createAdminClient();
    const { data } = await supabase
      .from("users")
      .select("id")
      .ilike("email", normalized.replace(/[\\%_]/g, (c) => `\\${c}`))
      .limit(1);
    const userId = data?.[0]?.id;
    if (!userId) return;
    await logLoginAttempt({
      userId,
      status: "failed",
      reason: "Wrong password",
      metadata: { method: "password" },
    });
  } catch {
    // never block the login UI on logging
  }
}

/** Logs a blocked dashboard access at most once per 15 minutes per user. */
export async function logBlockedAccessOnce(userId: string, reason?: string): Promise<void> {
  try {
    const supabase = createAdminClient();
    const since = new Date(Date.now() - 15 * 60000).toISOString();
    const { count } = await supabase
      .from("login_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "blocked_hours")
      .gte("login_at", since);
    if ((count ?? 0) > 0) return;
    await logLoginAttempt({ userId, status: "blocked_hours", reason: reason ?? "Outside office hours" });
  } catch {
    // ignore
  }
}

/** Latest login activity for the super admin dashboard widget. */
export async function getRecentLoginActivity(limit: number = 8) {
  const user = await requireAuth();
  if (user.role !== "super_admin") return { logs: [] as LoginLog[], afterHoursToday: 0 };

  const supabase = createAdminClient();
  const todayStart = pktDayStartIso(getPktParts().date);
  const [{ data }, { count }] = await Promise.all([
    supabase
      .from("login_logs")
      .select("id, user_id, login_at, status, ip_address, user_agent, reason, metadata, created_at, user:users(id, full_name, role, email)")
      .order("login_at", { ascending: false })
      .limit(limit),
    supabase
      .from("login_logs")
      .select("id", { count: "exact", head: true })
      .gte("login_at", todayStart)
      .eq("metadata->>after_hours", "true"),
  ]);

  return {
    logs: (data || []).map((log: any) => ({
      ...log,
      user: Array.isArray(log.user) ? log.user[0] : log.user,
    })) as LoginLog[],
    afterHoursToday: count ?? 0,
  };
}

/**
 * Get login logs with optional filters
 * Super admin only
 */
export async function getLoginLogs(filters?: {
  userId?: string;
  status?: LoginLogStatus;
  flag?: string;
  startDate?: string;
  endDate?: string;
  role?: string;
  page?: number;
  pageSize?: number;
}) {
  const user = await requireAuth();

  if (user.role !== "super_admin") {
    throw new Error("Unauthorized: Only super admins can view all login logs");
  }

  const supabase = await createClient();
  const page = filters?.page || 1;
  const pageSize = filters?.pageSize || 50;
  const offset = (page - 1) * pageSize;

  let query = supabase
    .from("login_logs")
    .select(
      `
      id,
      user_id,
      login_at,
      status,
      ip_address,
      user_agent,
      reason,
      metadata,
      created_at,
      user:users(id, full_name, role, email)
    `,
      { count: "exact" }
    )
    .order("login_at", { ascending: false });

  // Apply filters
  if (filters?.userId) {
    query = query.eq("user_id", filters.userId);
  }

  if (filters?.status) {
    query = query.eq("status", filters.status);
  }

  if (filters?.flag === "after_hours") {
    query = query.or("metadata->>after_hours.eq.true,status.eq.blocked_hours");
  }

  if (filters?.startDate) {
    query = query.gte("login_at", pktDayStartIso(filters.startDate));
  }

  if (filters?.endDate) {
    const endDateTime = new Date(pktDayStartIso(filters.endDate));
    endDateTime.setUTCDate(endDateTime.getUTCDate() + 1);
    query = query.lt("login_at", endDateTime.toISOString());
  }

  // If role filter is provided, we need to filter by user role
  // This requires a subquery or separate filtering after fetch
  const { data, error, count } = await query.range(offset, offset + pageSize - 1);

  if (error) throw new Error(error.message);

  // Filter by role if specified (post-query filter)
  let filteredData = data || [];
  if (filters?.role && filters.role !== "all") {
    filteredData = filteredData.filter((log: any) => {
      const user = Array.isArray(log.user) ? log.user[0] : log.user;
      return user?.role === filters.role;
    });
  }

  // Normalize user data
  const normalizedData = filteredData.map((log: any) => ({
    ...log,
    user: Array.isArray(log.user) ? log.user[0] : log.user,
  }));

  return {
    data: normalizedData as LoginLog[],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}

/**
 * Get login statistics
 * Super admin only
 */
export async function getLoginStats(filters?: {
  startDate?: string;
  endDate?: string;
}) {
  const user = await requireAuth();

  if (user.role !== "super_admin") {
    throw new Error("Unauthorized: Only super admins can view login stats");
  }

  const supabase = await createClient();

  const pktToday = getPktParts().date;
  const today = pktDayStartIso(pktToday);
  const { count: todayCount } = await supabase
    .from("login_logs")
    .select("*", { count: "exact", head: true })
    .gte("login_at", today)
    .eq("status", "success");

  const { count: afterHoursToday } = await supabase
    .from("login_logs")
    .select("*", { count: "exact", head: true })
    .gte("login_at", today)
    .or("metadata->>after_hours.eq.true,status.eq.blocked_hours");

  // Get blocked attempts today
  const { count: blockedToday } = await supabase
    .from("login_logs")
    .select("*", { count: "exact", head: true })
    .gte("login_at", today)
    .in("status", ["blocked_hours", "blocked_inactive"]);

  // Get unique users today
  const { data: uniqueUsersData } = await supabase
    .from("login_logs")
    .select("user_id")
    .gte("login_at", today)
    .eq("status", "success");

  const uniqueUsers = new Set(uniqueUsersData?.map((log) => log.user_id) || []).size;

  // Get yesterday's stats for comparison (PKT)
  const yesterdayDt = new Date(today);
  yesterdayDt.setUTCDate(yesterdayDt.getUTCDate() - 1);
  const yesterdayStr = yesterdayDt.toISOString();

  const { count: yesterdayCount } = await supabase
    .from("login_logs")
    .select("*", { count: "exact", head: true })
    .gte("login_at", yesterdayStr)
    .lt("login_at", today)
    .eq("status", "success");

  const { count: yesterdayBlocked } = await supabase
    .from("login_logs")
    .select("*", { count: "exact", head: true })
    .gte("login_at", yesterdayStr)
    .lt("login_at", today)
    .in("status", ["blocked_hours", "blocked_inactive"]);

  // Calculate growth percentages
  const loginGrowth =
    yesterdayCount && yesterdayCount > 0
      ? ((((todayCount || 0) - yesterdayCount) / yesterdayCount) * 100).toFixed(1)
      : "0";

  const blockedGrowth =
    yesterdayBlocked && yesterdayBlocked > 0
      ? ((((blockedToday || 0) - yesterdayBlocked) / yesterdayBlocked) * 100).toFixed(1)
      : "0";

  // Get peak login hour (most logins in a specific hour)
  const { data: hourlyData } = await supabase
    .from("login_logs")
    .select("login_at")
    .gte("login_at", today)
    .eq("status", "success");

  const hourCounts: Record<number, number> = {};
  hourlyData?.forEach((log) => {
    const hour = Math.floor(getPktParts(new Date(log.login_at)).minutes / 60);
    hourCounts[hour] = (hourCounts[hour] || 0) + 1;
  });

  const peakHour = Object.entries(hourCounts).sort(
    ([, a], [, b]) => (b as number) - (a as number)
  )[0];
  const peakHourStr = peakHour
    ? `${peakHour[0].padStart(2, "0")}:00 - ${(Number(peakHour[0]) + 1).toString().padStart(2, "0")}:00`
    : "N/A";

  // Get average logins per day (last 7 days)
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const { count: sevenDayCount } = await supabase
    .from("login_logs")
    .select("*", { count: "exact", head: true })
    .gte("login_at", sevenDaysAgo.toISOString())
    .eq("status", "success");

  const avgLoginsPerDay = Math.round((sevenDayCount || 0) / 7);

  return {
    todayLogins: todayCount || 0,
    loginGrowth: parseFloat(loginGrowth),
    blockedAttempts: blockedToday || 0,
    blockedGrowth: parseFloat(blockedGrowth),
    afterHoursToday: afterHoursToday || 0,
    uniqueUsers,
    peakHour: peakHourStr,
    avgLoginsPerDay,
  };
}

/**
 * Get user's own login history
 */
export async function getMyLoginHistory(filters?: {
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}) {
  const user = await requireAuth();
  const supabase = await createClient();

  const page = filters?.page || 1;
  const pageSize = filters?.pageSize || 20;
  const offset = (page - 1) * pageSize;

  let query = supabase
    .from("login_logs")
    .select("*", { count: "exact" })
    .eq("user_id", user.id)
    .order("login_at", { ascending: false });

  if (filters?.startDate) {
    query = query.gte("login_at", filters.startDate);
  }

  if (filters?.endDate) {
    const endDateTime = new Date(filters.endDate);
    endDateTime.setDate(endDateTime.getDate() + 1);
    query = query.lt("login_at", endDateTime.toISOString());
  }

  const { data, error, count } = await query.range(offset, offset + pageSize - 1);

  if (error) throw new Error(error.message);

  return {
    data: (data || []) as LoginLog[],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}
