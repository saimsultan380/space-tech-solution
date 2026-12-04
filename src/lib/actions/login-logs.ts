"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth } from "@/lib/auth";
import type { LoginLog, LoginLogStatus } from "@/lib/types";

/**
 * Log a login attempt or access event
 * This runs server-side with admin client to bypass RLS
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

    const { error } = await supabase.from("login_logs").insert({
      user_id: userId,
      status,
      ip_address: ipAddress,
      user_agent: userAgent,
      reason,
      metadata,
    });

    if (error) {
      console.error("Failed to log login attempt:", error);
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (e) {
    console.error("Exception in logLoginAttempt:", e);
    return { ok: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

/**
 * Get login logs with optional filters
 * Super admin only
 */
export async function getLoginLogs(filters?: {
  userId?: string;
  status?: LoginLogStatus;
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

  if (filters?.startDate) {
    query = query.gte("login_at", filters.startDate);
  }

  if (filters?.endDate) {
    // Add one day to include the end date
    const endDateTime = new Date(filters.endDate);
    endDateTime.setDate(endDateTime.getDate() + 1);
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

  // Build date filter
  let dateFilter = "";
  if (filters?.startDate) {
    dateFilter += ` AND login_at >= '${filters.startDate}'`;
  }
  if (filters?.endDate) {
    const endDateTime = new Date(filters.endDate);
    endDateTime.setDate(endDateTime.getDate() + 1);
    dateFilter += ` AND login_at < '${endDateTime.toISOString()}'`;
  }

  // Get total logins today
  const today = new Date().toISOString().split("T")[0];
  const { count: todayCount } = await supabase
    .from("login_logs")
    .select("*", { count: "exact", head: true })
    .gte("login_at", today)
    .eq("status", "success");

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

  // Get yesterday's stats for comparison
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split("T")[0];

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
    const hour = new Date(log.login_at).getHours();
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
