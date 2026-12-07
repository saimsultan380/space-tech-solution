"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { recordFailedLogin, recordPasswordLogin } from "@/lib/actions/login-logs";
import { Lock, Scan } from "@/components/ui/icons";
import LoginPageComponent from "@/components/ui/login-portal";
import { FaceLogin } from "@/components/face-auth/face-login";
import { loadFaceModels } from "@/lib/services/face-recognition";

export default function LoginPage() {
  const [authMethod, setAuthMethod] = useState<"password" | "face">("password");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("inactive") === "1") {
        setError("Your session has expired. Please sign in again.");
      }
      if (params.get("method") === "face") {
        setAuthMethod("face");
      }
    }

    // Warm up lightweight face recognition models in the background so Face Unlock opens immediately
    const timer = setTimeout(() => {
      void loadFaceModels();
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  const handleLogin = async (email: string, password: string, remember: boolean) => {
    setLoading(true);
    setError("");
    setSuccess(false);

    const supabase = createClient();
    const { data: authData, error: authError } =
      await supabase.auth.signInWithPassword({
        email,
        password,
      });

    if (authError) {
      void recordFailedLogin(email);
      setError("Invalid email or password");
      setLoading(false);
      return;
    }

    try {
      const userId = authData.user?.id;
      if (userId) {
        const { data: profile } = await supabase
          .from("users")
          .select("is_active")
          .eq("id", userId)
          .single();

        if (profile?.is_active === false) {
          await supabase.auth.signOut();
          setError("Invalid email or password");
          setLoading(false);
          return;
        }
      }
    } catch {
      // ignore and continue
    }

    void recordPasswordLogin();
    setSuccess(true);
    setTimeout(() => {
      router.push("/dashboard");
      router.refresh();
    }, 800);
  };

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center px-4 py-12 bg-slate-950">
      <LoginPageComponent.VideoBackground videoUrl="/login-bg-video.mp4" />

      <div className="relative z-20 w-full max-w-md animate-fadeIn space-y-3">
        {/* Direct Login Method Selector: Password & Live Face Unlock */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1.5 backdrop-blur-md shadow-2xl">
          <button
            type="button"
            onClick={() => setAuthMethod("password")}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
              authMethod === "password"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-white/75 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Lock className="h-4 w-4" />
            Password
          </button>
          <button
            type="button"
            onClick={() => setAuthMethod("face")}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
              authMethod === "face"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-white/75 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Scan className="h-4 w-4" />
            Face Unlock
          </button>
        </div>

        {authMethod === "password" ? (
          <LoginPageComponent.LoginForm
            onSubmit={handleLogin}
            isSubmitting={loading}
            isSuccess={success}
            error={error}
          />
        ) : (
          <FaceLogin
            embedded
            onSwitchToPassword={() => setAuthMethod("password")}
          />
        )}
      </div>

      <footer className="absolute bottom-4 left-0 right-0 text-center text-white/60 text-sm z-20">
        © 2026 Space Tech Solution. All rights reserved.
      </footer>
    </div>
  );
}
