"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Lock, Scan } from "@/components/ui/icons";
import LoginPageComponent from "@/components/ui/login-portal";
import { FaceLogin } from "@/components/face-auth/face-login";
import { loadFaceModels } from "@/lib/services/face-recognition";

function withTimeout<T>(promise: PromiseLike<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    Promise.resolve(promise).then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function trackPasswordLogin(payload: { status: "success" | "failed"; email?: string }) {
  try {
    void fetch("/api/auth/login-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // never block login flow on audit logging
  }
}

export default function LoginPage() {
  const [authMethod, setAuthMethod] = useState<"password" | "face">("password");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let initialMethod: "password" | "face" = "password";
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("inactive") === "1") {
        setError("Your session has expired. Please sign in again.");
      }
      if (params.get("method") === "face") {
        initialMethod = "face";
        setAuthMethod("face");
      }
    }

    if (initialMethod === "face") {
      void loadFaceModels();
      return;
    }

    // Defer heavy face model loading until idle so password login never faces
    // network or main-thread contention when the login screen first opens.
    let idleHandle: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const timer = setTimeout(() => {
      if (typeof win.requestIdleCallback === "function") {
        idleHandle = win.requestIdleCallback(() => {
          void loadFaceModels();
        }, { timeout: 4000 });
      } else {
        void loadFaceModels();
      }
    }, 2500);

    return () => {
      clearTimeout(timer);
      if (idleHandle !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleHandle);
      }
    };
  }, []);

  const handleLogin = async (email: string, password: string, _remember: boolean) => {
    if (loading) return;
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !password) {
      setError("Please enter both email and password.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess(false);

    try {
      const supabase = createClient();
      const { data: authData, error: authError } = await withTimeout(
        supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        }),
        15000,
        "Sign-in timed out. Please check your internet connection and try again.",
      );

      if (authError) {
        trackPasswordLogin({ status: "failed", email: normalizedEmail });
        setError("Invalid email or password");
        setLoading(false);
        return;
      }

      // Fast bounded active-account check (dashboard requireAuth() also enforces this server-side)
      try {
        const userId = authData.user?.id;
        if (userId) {
          const { data: profile } = await withTimeout(
            supabase
              .from("users")
              .select("is_active")
              .eq("id", userId)
              .maybeSingle(),
            2500,
            "Profile check timeout",
          );

          if (profile?.is_active === false) {
            await supabase.auth.signOut();
            setError("Your account is inactive. Please contact your administrator.");
            setLoading(false);
            return;
          }
        }
      } catch {
        // Non-blocking: server-side requireAuth() on /dashboard validates is_active
      }

      trackPasswordLogin({ status: "success" });
      setSuccess(true);

      // Full document navigation bypasses Next.js client RSC staleTimes cache and
      // sends the fresh @supabase/ssr auth cookies cleanly on the first request.
      window.location.replace("/dashboard");

      // Safety fallback in case browser navigation is interrupted
      setTimeout(() => {
        setLoading(false);
      }, 5000);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Unable to sign in right now. Please try again.",
      );
      setLoading(false);
      setSuccess(false);
    }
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
            onMouseEnter={() => void loadFaceModels()}
            onFocus={() => void loadFaceModels()}
            onClick={() => {
              void loadFaceModels();
              setAuthMethod("face");
            }}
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
