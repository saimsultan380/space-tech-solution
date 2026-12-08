"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth } from "@/lib/auth";
import type { OfficeHoursSettings, TemporaryAccess, ServerTime } from "@/lib/types";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getPktParts, minutesToTime24, timeToMinutes } from "@/lib/attendance-shift";

/** Returns the caller's public IP from request headers (for Office Network allowlist). */
export async function getClientPublicIp(): Promise<string | null> {
  try {
    const h = await headers();
    const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
    const real = h.get("x-real-ip")?.trim();
    const ip = fwd || real || null;
    if (!ip) return null;
    return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  } catch {
    return null;
  }
}

async function isWithinOfficeNetwork(): Promise<{
  allowed: boolean;
  reason?: string;
}> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("attendance_settings")
      .select("allowed_office_ips, enforce_office_network")
      .eq("id", 1)
      .maybeSingle();

    // If migration 062 has not been applied yet, do not block access.
    if (error || !data || !(data as any).enforce_office_network) {
      return { allowed: true };
    }

    const rawList = String((data as any).allowed_office_ips || "");
    const allowedIps = rawList
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (allowedIps.length === 0) {
      return { allowed: true };
    }

    const clientIp = await getClientPublicIp();
    if (!clientIp) {
      return {
        allowed: false,
        reason: "Could not verify office network IP address.",
      };
    }

    if (allowedIps.includes(clientIp)) {
      return { allowed: true };
    }

    return {
      allowed: false,
      reason: `Login restricted to Office Network. Your IP (${clientIp}) is not on the office allowlist.`,
    };
  } catch {
    return { allowed: true };
  }
}

/**
 * Get server time from database (Pakistan timezone)
 * This cannot be manipulated by client
 */
export async function getServerTime(): Promise<ServerTime> {
  const supabase = createAdminClient();

  const { data, error } = await supabase.rpc("get_server_time_pakistan");

  if (error) {
    console.error("Failed to get server time:", error);
    // Fallback to server-side Date (in PKT)
    const now = new Date();
    const pkt = getPktParts(now);
    return {
      timestamp: now.toISOString(),
      iso: now.toISOString(),
      date: pkt.date,
      time: `${minutesToTime24(pkt.minutes)}:00`,
      timezone: "Asia/Karachi",
    };
  }

  return data as unknown as ServerTime;
}

/**
 * Check if current time is within office hours
 * Uses server time only - cannot be manipulated by client
 */
export async function isWithinOfficeHours(): Promise<{
  allowed: boolean;
  settings: OfficeHoursSettings;
  serverTime: ServerTime;
  reason?: string;
}> {
  const supabase = createAdminClient();

  // Get settings first so we skip the server-time RPC when enforcement is off.
  const { data: settingsData, error: settingsError } = await supabase
    .from("attendance_settings")
    .select("dashboard_login_start_time, dashboard_login_end_time, enforce_office_hours")
    .eq("id", 1)
    .single();

  if (settingsError || !settingsData || !settingsData.enforce_office_hours) {
    const pkt = getPktParts();
    const nowIso = new Date().toISOString();
    return {
      allowed: true,
      settings: {
        dashboard_login_start_time: settingsData?.dashboard_login_start_time ?? "00:00:00",
        dashboard_login_end_time: settingsData?.dashboard_login_end_time ?? "23:59:59",
        enforce_office_hours: false,
      },
      serverTime: {
        timestamp: nowIso,
        iso: nowIso,
        date: pkt.date,
        time: `${minutesToTime24(pkt.minutes)}:00`,
        timezone: "Asia/Karachi",
      },
    };
  }

  const serverTime = await getServerTime();

  const settings: OfficeHoursSettings = {
    dashboard_login_start_time: settingsData.dashboard_login_start_time,
    dashboard_login_end_time: settingsData.dashboard_login_end_time,
    enforce_office_hours: settingsData.enforce_office_hours,
  };

  // Compare current PKT time with office hours (supports overnight windows, e.g. 7 PM - 6 AM).
  const nowMin = getPktParts().minutes;
  const startMin = timeToMinutes(settings.dashboard_login_start_time);
  const endMin = timeToMinutes(settings.dashboard_login_end_time);
  const currentTime = `${minutesToTime24(nowMin)}`;
  const startTime = settings.dashboard_login_start_time;
  const endTime = settings.dashboard_login_end_time;

  const isWithinHours =
    startMin === endMin
      ? true
      : startMin < endMin
        ? nowMin >= startMin && nowMin <= endMin
        : nowMin >= startMin || nowMin <= endMin;

  return {
    allowed: isWithinHours,
    settings,
    serverTime,
    reason: isWithinHours
      ? undefined
      : `Outside office hours (${startTime} - ${endTime}). Current time: ${currentTime}`,
  };
}

/**
 * Check if user has valid temporary access
 */
export async function hasTemporaryAccess(
  userId: string
): Promise<{ hasAccess: boolean; grant?: TemporaryAccess }> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("temporary_access")
    .select(
      `
      *,
      user:users!temporary_access_user_id_fkey(id, full_name, role),
      granter:users!temporary_access_granted_by_fkey(id, full_name, role)
    `
    )
    .eq("user_id", userId)
    .eq("revoked", false)
    .lte("valid_from", new Date().toISOString())
    .gte("valid_until", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Error checking temporary access:", error);
    return { hasAccess: false };
  }

  if (!data) {
    return { hasAccess: false };
  }

  // Normalize user data
  const grant: TemporaryAccess = {
    ...data,
    user: Array.isArray(data.user) ? data.user[0] : data.user,
    granter: Array.isArray(data.granter) ? data.granter[0] : data.granter,
  };

  return { hasAccess: true, grant };
}

/**
 * Mark temporary access as used
 */
export async function markTemporaryAccessUsed(userId: string): Promise<void> {
  const supabase = createAdminClient();

  await supabase.rpc("mark_temporary_access_used", { p_user_id: userId });
}

/**
 * Check if user can access dashboard.
 * Checks office hours, office network IP allowlist, and temporary access grants.
 */
export async function canAccessDashboard(
  userId: string,
  userRole: string
): Promise<{
  allowed: boolean;
  reason?: string;
  blockReason?: "hours" | "network";
  usedTemporaryAccess?: boolean;
}> {
  // Super admin always allowed
  if (userRole === "super_admin") {
    return { allowed: true };
  }

  const [officeHoursCheck, networkCheck] = await Promise.all([
    isWithinOfficeHours(),
    isWithinOfficeNetwork(),
  ]);

  if (officeHoursCheck.allowed && networkCheck.allowed) {
    return { allowed: true };
  }

  // Outside office hours or outside office network: check temporary access override
  const tempAccess = await hasTemporaryAccess(userId);
  if (tempAccess.hasAccess) {
    await markTemporaryAccessUsed(userId);
    return { allowed: true, usedTemporaryAccess: true };
  }

  if (!networkCheck.allowed) {
    return {
      allowed: false,
      blockReason: "network",
      reason: networkCheck.reason,
    };
  }

  return {
    allowed: false,
    blockReason: "hours",
    reason: officeHoursCheck.reason,
  };
}

/**
 * Get office hours settings
 */
export async function getOfficeHoursSettings(): Promise<OfficeHoursSettings> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("attendance_settings")
    .select("dashboard_login_start_time, dashboard_login_end_time, enforce_office_hours")
    .eq("id", 1)
    .single();

  if (error || !data) {
    return {
      dashboard_login_start_time: "09:00:00",
      dashboard_login_end_time: "18:00:00",
      enforce_office_hours: false,
    };
  }

  return {
    dashboard_login_start_time: data.dashboard_login_start_time,
    dashboard_login_end_time: data.dashboard_login_end_time,
    enforce_office_hours: data.enforce_office_hours,
  };
}

/**
 * Update office hours settings (super admin only)
 */
export async function updateOfficeHoursSettings(settings: Partial<OfficeHoursSettings>) {
  const user = await requireAuth();

  if (user.role !== "super_admin") {
    throw new Error("Unauthorized: Only super admins can update office hours");
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from("attendance_settings")
    .update(settings)
    .eq("id", 1);

  if (error) throw new Error(error.message);

  revalidatePath("/dashboard/settings");
  return { ok: true };
}

/**
 * Grant temporary access to a user (super admin only)
 */
export async function grantTemporaryAccess({
  userId,
  validFrom,
  validUntil,
  reason,
}: {
  userId: string;
  validFrom: string;
  validUntil: string;
  reason?: string;
}): Promise<{ ok: boolean; error?: string; id?: string }> {
  try {
    const user = await requireAuth();

    if (user.role !== "super_admin") {
      return { ok: false, error: "Unauthorized: Only super admins can grant temporary access" };
    }

    const supabase = await createClient();

    const { data, error } = await supabase
      .from("temporary_access")
      .insert({
        user_id: userId,
        granted_by: user.id,
        valid_from: validFrom,
        valid_until: validUntil,
        reason,
      })
      .select()
      .single();

    if (error) return { ok: false, error: error.message };

    revalidatePath("/dashboard/users");
    revalidatePath("/dashboard/login-logs");

    return { ok: true, id: data.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

/**
 * Revoke temporary access (super admin only)
 */
export async function revokeTemporaryAccess(accessId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const user = await requireAuth();

    if (user.role !== "super_admin") {
      return { ok: false, error: "Unauthorized: Only super admins can revoke temporary access" };
    }

    const supabase = await createClient();

    const { error } = await supabase
      .from("temporary_access")
      .update({
        revoked: true,
        revoked_at: new Date().toISOString(),
        revoked_by: user.id,
      })
      .eq("id", accessId);

    if (error) return { ok: false, error: error.message };

    revalidatePath("/dashboard/users");
    revalidatePath("/dashboard/login-logs");

    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

/**
 * Get all active temporary access grants (super admin only)
 */
export async function getActiveTemporaryAccess() {
  const user = await requireAuth();

  if (user.role !== "super_admin") {
    throw new Error("Unauthorized");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("temporary_access")
    .select(
      `
      *,
      user:users!temporary_access_user_id_fkey(id, full_name, role, email),
      granter:users!temporary_access_granted_by_fkey(id, full_name, role)
    `
    )
    .eq("revoked", false)
    .gte("valid_until", new Date().toISOString())
    .order("valid_from", { ascending: true });

  if (error) throw new Error(error.message);

  // Normalize user data
  return (data || []).map((grant: any) => ({
    ...grant,
    user: Array.isArray(grant.user) ? grant.user[0] : grant.user,
    granter: Array.isArray(grant.granter) ? grant.granter[0] : grant.granter,
  })) as TemporaryAccess[];
}
