"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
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

  let reqIp: string | null = data.ipAddress ?? null;
  let reqUa: string | null = data.userAgent ?? null;
  try {
    const h = await headers();
    if (!reqIp) {
      reqIp = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
    }
    if (!reqUa) {
      reqUa = h.get("user-agent") || null;
    }
  } catch {
    // ignore outside request context
  }

  try {
    type CandidateUser = {
      id: string;
      email: string;
      full_name: string;
      role: string;
      is_active: boolean | null;
    };

    let matchedUser: CandidateUser | null = null;
    let bestDistance = Infinity;

    // Fetch active enrolled faces (and optional typed-email user check) in a single parallel roundtrip
    const [emailLookupRes, enrollmentsRes] = await Promise.all([
      normalizedEmail
        ? supabaseAdmin
            .from("users")
            .select("id, email, full_name, role, is_active")
            .is("deleted_at", null)
            .ilike("email", normalizedEmail.replace(/[\\%_]/g, (c) => `\\${c}`))
            .limit(1)
        : Promise.resolve({ data: null }),
      supabaseAdmin
        .from("user_face_data")
        .select("user_id, face_descriptor, user:users(id, email, full_name, role, is_active)")
        .eq("is_active", true),
    ]);

    const userData: CandidateUser | null = emailLookupRes.data?.[0] ?? null;
    const enrollments = enrollmentsRes.data ?? [];

    if (userData) {
      // 1-to-1 verification for a specific user email
      if (userData.is_active === false) {
        after(async () => {
          await logLoginAttempt({
            userId: userData.id,
            status: "blocked_inactive",
            ipAddress: reqIp,
            userAgent: reqUa,
            reason: "Account inactive during face login",
          });
        });
        return { success: false, error: "Your account is inactive. Please contact your administrator." };
      }

      const enrolledRow = enrollments.find((row) => row.user_id === userData.id);

      if (!enrolledRow || !isValidDescriptor(enrolledRow.face_descriptor)) {
        after(async () => {
          await logFaceAuthAttempt({
            userId: userData.id,
            success: false,
            error: "No face data registered",
            ipAddress: reqIp ?? undefined,
            userAgent: reqUa ?? undefined,
          });
        });
        return {
          success: false,
          error: "Face unlock is not registered for this account yet. Sign in with password and register your face in Settings → Face Auth.",
        };
      }

      bestDistance = calculateEuclideanDistance(enrolledRow.face_descriptor, data.faceDescriptor);
      const EMAIL_MATCH_THRESHOLD = 0.52;

      if (bestDistance >= EMAIL_MATCH_THRESHOLD) {
        after(async () => {
          await logFaceAuthAttempt({
            userId: userData.id,
            success: false,
            confidenceScore: bestDistance,
            error: "Face not matched",
            ipAddress: reqIp ?? undefined,
            userAgent: reqUa ?? undefined,
          });
        });
        return { success: false, error: "Face did not match. Ensure good lighting and look straight at the camera." };
      }

      matchedUser = userData;
    } else {
      // 1-to-N face unlock across active enrolled users (no email, or email typo fallback)
      if (enrollmentsRes.error || enrollments.length === 0) {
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

      const QUICK_MATCH_THRESHOLD = 0.47;
      const AMBIGUITY_MARGIN = 0.05;
      const unambiguous =
        secondBestDistance === Infinity || secondBestDistance - bestDistance >= AMBIGUITY_MARGIN;

      if (!matchedUser || bestDistance >= QUICK_MATCH_THRESHOLD || !unambiguous) {
        const errLabel = !unambiguous ? "Ambiguous match - email required" : "Face not matched";
        const distForLog = Number.isFinite(bestDistance) ? bestDistance : undefined;
        after(async () => {
          await logFaceAuthAttempt({
            userId: null,
            success: false,
            confidenceScore: distForLog,
            error: errLabel,
            ipAddress: reqIp ?? undefined,
            userAgent: reqUa ?? undefined,
          });
        });
        return {
          success: false,
          error: !unambiguous
            ? "Multiple similar profiles detected. Please enter your email and try again."
            : "Face not recognized. Try entering your email or ensure good lighting.",
        };
      }
    }

    // Issue the one-time Supabase magiclink token hash immediately without waiting on audit writes
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: matchedUser.email,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      console.error("Failed to generate face auth session link:", linkError);
      return { success: false, error: "Verified face, but failed to establish login session." };
    }

    const verifiedUserId = matchedUser.id;
    const verifiedDistance = bestDistance;

    // Run last_used_at update + face_auth_logs + login_logs + after-hours notifications
    // in the background after returning tokenHash so unlock feels instantaneous.
    after(async () => {
      await Promise.allSettled([
        supabaseAdmin
          .from("user_face_data")
          .update({ last_used_at: new Date().toISOString() })
          .eq("user_id", verifiedUserId)
          .eq("is_active", true),
        logFaceAuthAttempt({
          userId: verifiedUserId,
          success: true,
          confidenceScore: verifiedDistance,
          ipAddress: reqIp ?? undefined,
          userAgent: reqUa ?? undefined,
        }),
        logLoginAttempt({
          userId: verifiedUserId,
          status: "success",
          ipAddress: reqIp,
          userAgent: reqUa,
          metadata: {
            method: "face_unlock",
            liveness: data.livenessChallenge || "live_blink",
            distance: Number(verifiedDistance.toFixed(4)),
          },
        }),
      ]);
    });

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
