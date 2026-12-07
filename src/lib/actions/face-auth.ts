"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logLoginAttempt } from "@/lib/actions/login-logs";

interface FaceRegistrationData {
  userId: string;
  faceDescriptor: number[];
  deviceInfo?: {
    userAgent: string;
    platform: string;
  };
}

interface FaceAuthAttempt {
  email?: string;
  faceDescriptor: number[];
  livenessVerified?: boolean;
  livenessChallenge?: string;
  ipAddress?: string;
  userAgent?: string;
}

function isValidDescriptor(descriptor: unknown): descriptor is number[] {
  return (
    Array.isArray(descriptor) &&
    descriptor.length === 128 &&
    descriptor.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

function sanitizeIpForInet(ip?: string | null): string | null {
  if (!ip) return null;
  const trimmed = ip.trim();
  // Basic IPv4 / IPv6 check so PostgreSQL INET column never rejects malformed headers
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(trimmed) || /^[0-9a-fA-F:]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export async function registerUserFace(data: FaceRegistrationData) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id !== data.userId) {
    return { success: false, error: "Unauthorized" };
  }

  if (!isValidDescriptor(data.faceDescriptor)) {
    return { success: false, error: "Invalid face scan data. Please try capturing again." };
  }

  const supabaseAdmin = createAdminClient();

  // Deactivate any existing active face data for this user first (partial unique index)
  const { error: deactivateError } = await supabaseAdmin
    .from("user_face_data")
    .update({ is_active: false })
    .eq("user_id", data.userId)
    .eq("is_active", true);

  if (deactivateError) {
    console.error("Failed to deactivate previous face data:", deactivateError);
    return { success: false, error: "Failed to update existing face enrollment" };
  }

  const { data: faceData, error } = await supabaseAdmin
    .from("user_face_data")
    .insert({
      user_id: data.userId,
      face_descriptor: data.faceDescriptor,
      device_info: data.deviceInfo ?? null,
      is_active: true,
    })
    .select("id, registered_at")
    .single();

  if (error || !faceData) {
    console.error("Failed to register face:", error);
    return { success: false, error: "Failed to save face enrollment" };
  }

  revalidatePath("/dashboard/settings");
  return { success: true, faceId: faceData.id };
}

export async function authenticateWithFace(data: FaceAuthAttempt): Promise<{
  success: boolean;
  error?: string;
  tokenHash?: string;
  confidence?: number;
  user?: {
    id: string;
    email: string;
    full_name: string;
    role: string;
  };
}> {
  if (!data.livenessVerified) {
    return {
      success: false,
      error: "Live verification required. Photos and static images cannot be used to unlock.",
    };
  }

  if (!isValidDescriptor(data.faceDescriptor)) {
    return { success: false, error: "Invalid face scan. Please try again." };
  }

  const supabaseAdmin = createAdminClient();
  const normalizedEmail = data.email?.trim().toLowerCase() || "";

  try {
    let matchedUser: {
      id: string;
      email: string;
      full_name: string;
      role: string;
      is_active: boolean | null;
    } | null = null;
    let bestDistance = Infinity;

    // Look up the typed email (case-insensitive, exact). If it doesn't match any account
    // (typo / old email), fall back to face-only matching instead of failing.
    let userData: {
      id: string;
      email: string;
      full_name: string;
      role: string;
      is_active: boolean | null;
    } | null = null;
    if (normalizedEmail) {
      const { data: candidates } = await supabaseAdmin
        .from("users")
        .select("id, email, full_name, role, is_active")
        .is("deleted_at", null)
        .ilike("email", normalizedEmail.replace(/[\\%_]/g, (c) => `\\${c}`))
        .limit(1);
      userData = candidates?.[0] ?? null;
    }

    if (userData) {
      // 1-to-1 verification for a specific user email

      if (userData.is_active === false) {
        await logLoginAttempt({
          userId: userData.id,
          status: "blocked_inactive",
          userAgent: data.userAgent ?? null,
          reason: "Account inactive during face login",
        });
        return { success: false, error: "Your account is inactive. Please contact your administrator." };
      }

      const { data: faceData, error: faceError } = await supabaseAdmin
        .from("user_face_data")
        .select("face_descriptor")
        .eq("user_id", userData.id)
        .eq("is_active", true)
        .maybeSingle();

      if (faceError || !faceData || !isValidDescriptor(faceData.face_descriptor)) {
        await logFaceAuthAttempt({
          userId: userData.id,
          success: false,
          error: "No face data registered",
          ipAddress: data.ipAddress,
          userAgent: data.userAgent,
        });
        return {
          success: false,
          error: "Face unlock is not registered for this account yet. Sign in with password and register your face in Settings → Face Auth.",
        };
      }

      bestDistance = calculateEuclideanDistance(faceData.face_descriptor, data.faceDescriptor);
      const EMAIL_MATCH_THRESHOLD = 0.52;

      if (bestDistance >= EMAIL_MATCH_THRESHOLD) {
        await logFaceAuthAttempt({
          userId: userData.id,
          success: false,
          confidenceScore: bestDistance,
          error: "Face not matched",
          ipAddress: data.ipAddress,
          userAgent: data.userAgent,
        });
        return { success: false, error: "Face did not match. Ensure good lighting and look straight at the camera." };
      }

      matchedUser = userData;
    } else {
      // 1-to-N face unlock across active enrolled users (no email, or email not found)
      const { data: enrollments, error: enrollErr } = await supabaseAdmin
        .from("user_face_data")
        .select("user_id, face_descriptor, user:users(id, email, full_name, role, is_active)")
        .eq("is_active", true);

      if (enrollErr || !enrollments || enrollments.length === 0) {
        return {
          success: false,
          error: "No faces registered yet. Sign in with your password first and register your face in Settings → Face Auth.",
        };
      }

      let secondBestDistance = Infinity;
      for (const row of enrollments) {
        if (!isValidDescriptor(row.face_descriptor)) continue;
        const u = Array.isArray(row.user) ? row.user[0] : row.user;
        if (!u || u.is_active === false) continue;

        const dist = calculateEuclideanDistance(row.face_descriptor, data.faceDescriptor);
        if (dist < bestDistance) {
          secondBestDistance = bestDistance;
          bestDistance = dist;
          matchedUser = u;
        } else if (dist < secondBestDistance) {
          secondBestDistance = dist;
        }
      }

      const QUICK_MATCH_THRESHOLD = 0.46;
      const AMBIGUITY_MARGIN = 0.05;
      const unambiguous =
        secondBestDistance === Infinity || secondBestDistance - bestDistance >= AMBIGUITY_MARGIN;

      if (!matchedUser || bestDistance >= QUICK_MATCH_THRESHOLD || !unambiguous) {
        await logFaceAuthAttempt({
          userId: null,
          success: false,
          confidenceScore: Number.isFinite(bestDistance) ? bestDistance : undefined,
          error: !unambiguous ? "Ambiguous match - email required" : "Face not matched",
          ipAddress: data.ipAddress,
          userAgent: data.userAgent,
        });
        return {
          success: false,
          error: !unambiguous
            ? "Multiple similar profiles detected. Please enter your email and try again."
            : "Face not recognized. Try entering your email or ensure good lighting.",
        };
      }
    }

    // Update last_used_at
    await supabaseAdmin
      .from("user_face_data")
      .update({ last_used_at: new Date().toISOString() })
      .eq("user_id", matchedUser.id)
      .eq("is_active", true);

    // Issue a real one-time Supabase magiclink token hash so browser verifyOtp establishes full session cookies
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: matchedUser.email,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      console.error("Failed to generate face auth session link:", linkError);
      return { success: false, error: "Verified face, but failed to establish login session." };
    }

    await Promise.all([
      logFaceAuthAttempt({
        userId: matchedUser.id,
        success: true,
        confidenceScore: bestDistance,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      }),
      logLoginAttempt({
        userId: matchedUser.id,
        status: "success",
        userAgent: data.userAgent ?? null,
        metadata: {
          method: "face_unlock",
          liveness: data.livenessChallenge || "blink_and_head_turn",
          distance: Number(bestDistance.toFixed(4)),
        },
      }),
    ]);

    const confidencePct = Math.min(99, Math.max(60, Math.round((1 - bestDistance / 1.1) * 100)));

    return {
      success: true,
      tokenHash,
      confidence: confidencePct,
      user: {
        id: matchedUser.id,
        email: matchedUser.email,
        full_name: matchedUser.full_name,
        role: matchedUser.role,
      },
    };
  } catch (error) {
    console.error("Face authentication error:", error);
    return { success: false, error: "Authentication failed. Please try again." };
  }
}

export async function getUserFaceData(userId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.id !== userId) {
    return null;
  }

  const supabaseAdmin = createAdminClient();
  const { data, error } = await supabaseAdmin
    .from("user_face_data")
    .select("id, registered_at, last_used_at, is_active")
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();

  if (error) return null;
  return data;
}

export async function deleteFaceData(userId: string) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id !== userId) {
    throw new Error("Unauthorized");
  }

  const supabaseAdmin = createAdminClient();
  const { error } = await supabaseAdmin
    .from("user_face_data")
    .delete()
    .eq("user_id", userId);

  if (error) {
    throw new Error("Failed to delete face data");
  }

  revalidatePath("/dashboard/settings");
  return { success: true };
}

export async function getFaceAuthLogs(userId: string, limit: number = 20) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  const supabaseAdmin = createAdminClient();
  const { data: requester } = await supabaseAdmin
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (requester?.role !== "super_admin" && user.id !== userId) {
    throw new Error("Unauthorized");
  }

  const { data, error } = await supabaseAdmin
    .from("face_auth_logs")
    .select("*")
    .eq("user_id", userId)
    .order("attempt_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error("Failed to fetch auth logs");
  }

  return data;
}

function calculateEuclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error("Descriptors must have the same length");
  }

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }

  return Math.sqrt(sum);
}

async function logFaceAuthAttempt(data: {
  userId: string | null;
  success: boolean;
  confidenceScore?: number;
  error?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  try {
    const supabaseAdmin = createAdminClient();
    await supabaseAdmin.from("face_auth_logs").insert({
      user_id: data.userId,
      success: data.success,
      confidence_score: data.confidenceScore ?? null,
      error_message: data.error ?? null,
      ip_address: sanitizeIpForInet(data.ipAddress),
      user_agent: data.userAgent ?? null,
    });
  } catch (err) {
    console.error("Failed to write face_auth_logs:", err);
  }
}
