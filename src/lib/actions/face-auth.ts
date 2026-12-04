"use server";

import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

interface FaceRegistrationData {
  userId: string;
  faceDescriptor: number[];
  deviceInfo?: {
    userAgent: string;
    platform: string;
  };
}

interface FaceAuthAttempt {
  email: string;
  faceDescriptor: number[];
  ipAddress?: string;
  userAgent?: string;
}

export async function registerUserFace(data: FaceRegistrationData) {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.id !== data.userId) {
    throw new Error("Unauthorized");
  }

  // Deactivate any existing face data
  await supabase
    .from("user_face_data")
    .update({ is_active: false })
    .eq("user_id", data.userId)
    .eq("is_active", true);

  // Insert new face data
  const { data: faceData, error } = await supabase
    .from("user_face_data")
    .insert({
      user_id: data.userId,
      face_descriptor: data.faceDescriptor,
      device_info: data.deviceInfo,
      is_active: true,
    })
    .select()
    .single();

  if (error) {
    console.error("Failed to register face:", error);
    throw new Error("Failed to register face data");
  }

  return { success: true, faceId: faceData.id };
}

export async function authenticateWithFace(data: FaceAuthAttempt) {
  // Create admin client for authentication bypass
  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  try {
    // Find user by email
    const { data: userData, error: userError } = await supabaseAdmin
      .from("users")
      .select("id, email, full_name, role")
      .eq("email", data.email)
      .single();

    if (userError || !userData) {
      await logFaceAuthAttempt({
        userId: null,
        success: false,
        error: "User not found",
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      });
      return { success: false, error: "User not found" };
    }

    // Get user's registered face descriptor
    const { data: faceData, error: faceError } = await supabaseAdmin
      .from("user_face_data")
      .select("face_descriptor")
      .eq("user_id", userData.id)
      .eq("is_active", true)
      .single();

    if (faceError || !faceData) {
      await logFaceAuthAttempt({
        userId: userData.id,
        success: false,
        error: "No face data registered",
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      });
      return { success: false, error: "Face authentication not set up for this user" };
    }

    // Compare face descriptors using Euclidean distance
    const registeredDescriptor = faceData.face_descriptor as number[];
    const distance = calculateEuclideanDistance(
      registeredDescriptor,
      data.faceDescriptor
    );

    const threshold = 0.6; // Lower is more similar
    const isMatch = distance < threshold;

    if (isMatch) {
      // Update last used timestamp
      await supabaseAdmin
        .from("user_face_data")
        .update({ last_used_at: new Date().toISOString() })
        .eq("user_id", userData.id)
        .eq("is_active", true);

      // Log successful attempt
      await logFaceAuthAttempt({
        userId: userData.id,
        success: true,
        confidenceScore: distance,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      });

      // Create session token
      const { data: sessionData, error: sessionError } = await supabaseAdmin.auth.admin.createUser({
        email: userData.email,
        email_confirm: true,
        user_metadata: {
          full_name: userData.full_name,
          role: userData.role,
        },
      });

      if (sessionError) {
        return { success: false, error: "Failed to create session" };
      }

      return {
        success: true,
        user: {
          id: userData.id,
          email: userData.email,
          full_name: userData.full_name,
          role: userData.role,
        },
        confidence: (1 - distance).toFixed(2), // Convert to percentage
      };
    } else {
      // Log failed attempt
      await logFaceAuthAttempt({
        userId: userData.id,
        success: false,
        confidenceScore: distance,
        error: "Face not matched",
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      });

      return { success: false, error: "Face not recognized" };
    }
  } catch (error) {
    console.error("Face authentication error:", error);
    return { success: false, error: "Authentication failed" };
  }
}

export async function getUserFaceData(userId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("user_face_data")
    .select("id, registered_at, last_used_at, is_active")
    .eq("user_id", userId)
    .eq("is_active", true)
    .single();

  if (error) return null;
  return data;
}

export async function deleteFaceData(userId: string) {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.id !== userId) {
    throw new Error("Unauthorized");
  }

  const { error } = await supabase
    .from("user_face_data")
    .delete()
    .eq("user_id", userId);

  if (error) {
    throw new Error("Failed to delete face data");
  }

  return { success: true };
}

export async function getFaceAuthLogs(userId: string, limit: number = 20) {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  // Check if super admin or own logs
  const isSuperAdmin = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .single()
    .then(({ data }) => data?.role === "super_admin");

  if (!isSuperAdmin && user.id !== userId) {
    throw new Error("Unauthorized");
  }

  const { data, error } = await supabase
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

// Helper functions
function calculateEuclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error("Descriptors must have the same length");
  }

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.pow(a[i] - b[i], 2);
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
  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  await supabaseAdmin.from("face_auth_logs").insert({
    user_id: data.userId,
    success: data.success,
    confidence_score: data.confidenceScore,
    error_message: data.error,
    ip_address: data.ipAddress,
    user_agent: data.userAgent,
  });
}
