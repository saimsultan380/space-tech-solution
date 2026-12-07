"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Camera, Check, Loader2, AlertTriangle, Scan, ArrowLeft } from "@/components/ui/icons";
import {
  loadFaceModels,
  detectFaceDescriptor,
  describeCameraError,
} from "@/lib/services/face-recognition";
import { authenticateWithFace } from "@/lib/actions/face-auth";
import { createClient } from "@/lib/supabase/client";

const LAST_EMAIL_STORAGE_KEY = "crm-face-login-email";

export function FaceLogin() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "camera">("email");
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [startingCamera, setStartingCamera] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVideoReady(false);
    setCameraActive(false);
  }, []);

  useEffect(() => {
    try {
      const savedEmail = window.localStorage.getItem(LAST_EMAIL_STORAGE_KEY);
      if (savedEmail) setEmail(savedEmail);
    } catch {
      // ignore storage errors
    }

    let mounted = true;
    (async () => {
      setIsLoading(true);
      const loaded = await loadFaceModels();
      if (!mounted) return;
      setModelsLoaded(loaded);
      setIsLoading(false);
      if (!loaded) {
        setMessage({
          type: "error",
          text: "Failed to load face recognition models. Please use password login.",
        });
      }
    })();

    return () => {
      mounted = false;
      stopCamera();
    };
  }, [stopCamera]);

  // Attach MediaStream once the camera step's <video> mounts
  useEffect(() => {
    if (step !== "camera" || !cameraActive || !streamRef.current || !videoRef.current) return;

    const video = videoRef.current;
    video.srcObject = streamRef.current;

    const handleLoaded = () => {
      video
        .play()
        .then(() => setVideoReady(true))
        .catch(() => setVideoReady(true));
    };

    if (video.readyState >= 2) {
      handleLoaded();
    } else {
      video.addEventListener("loadedmetadata", handleLoaded);
    }

    return () => {
      video.removeEventListener("loadedmetadata", handleLoaded);
    };
  }, [step, cameraActive]);

  const beginCameraFlow = async () => {
    setMessage(null);

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setMessage({
        type: "error",
        text: "Camera access requires HTTPS or localhost. Please open the site over https://.",
      });
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMessage({
        type: "error",
        text: "Your browser does not support camera access. Please sign in with password.",
      });
      return;
    }

    setStartingCamera(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        });
      } catch (firstErr) {
        const errName = firstErr instanceof DOMException ? firstErr.name : "";
        if (errName === "OverconstrainedError" || errName === "ConstraintNotSatisfiedError") {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw firstErr;
        }
      }

      streamRef.current = stream;
      setVideoReady(false);
      setStep("camera");
      setCameraActive(true);
    } catch (error) {
      console.error("Camera error:", error);
      setMessage({ type: "error", text: describeCameraError(error) });
    } finally {
      setStartingCamera(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await beginCameraFlow();
  };

  const handleAuthenticate = async () => {
    if (!videoRef.current || !modelsLoaded) return;

    setAuthenticating(true);
    setMessage(null);

    try {
      const descriptor = await detectFaceDescriptor(videoRef.current);

      if (!descriptor) {
        setMessage({
          type: "error",
          text: "No face detected. Position your face clearly inside the circle with good lighting.",
        });
        setAuthenticating(false);
        return;
      }

      const result = await authenticateWithFace({
        email: email.trim().toLowerCase() || undefined,
        faceDescriptor: Array.from(descriptor),
        userAgent: navigator.userAgent,
      });

      if (!result.success || !result.tokenHash || !result.user) {
        setMessage({
          type: "error",
          text: result.error || "Face not recognized. Please try again.",
        });
        setAuthenticating(false);
        return;
      }

      const supabase = createClient();
      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash: result.tokenHash,
        type: "magiclink",
      });

      if (otpError) {
        console.error("Session OTP verification failed:", otpError);
        setMessage({
          type: "error",
          text: "Face matched, but establishing the session failed. Please try again or use password login.",
        });
        setAuthenticating(false);
        return;
      }

      try {
        window.localStorage.setItem(LAST_EMAIL_STORAGE_KEY, result.user.email);
      } catch {
        // ignore storage errors
      }

      stopCamera();
      setMessage({
        type: "success",
        text: `Welcome back, ${result.user.full_name}! (${result.confidence}% match) Redirecting...`,
      });

      setTimeout(() => {
        router.push("/dashboard");
        router.refresh();
      }, 600);
    } catch (error) {
      console.error("Authentication error:", error);
      setMessage({ type: "error", text: "Authentication failed. Please try again." });
      setAuthenticating(false);
    }
  };

  const handleBack = () => {
    stopCamera();
    setStep("email");
    setMessage(null);
  };

  return (
    <Card className="w-full max-w-md shadow-lg">
      <CardContent className="p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Scan className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-bold">Face Unlock</h2>
            <p className="text-sm text-muted-foreground">
              {step === "email"
                ? "Enter your email (optional) and scan your face"
                : "Center your face inside the circle"}
            </p>
          </div>
        </div>

        {message && (
          <div
            className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
              message.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            }`}
          >
            {message.type === "success" ? (
              <Check className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
        )}

        {step === "email" && (
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <Input
              type="email"
              label="Account Email (optional for quick unlock)"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
            />
            <Button
              type="submit"
              className="w-full"
              disabled={isLoading || startingCamera || !modelsLoaded}
            >
              {isLoading || startingCamera ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Camera className="h-4 w-4 mr-2" />
              )}
              {isLoading
                ? "Loading Face Models..."
                : startingCamera
                  ? "Opening Camera..."
                  : email.trim()
                    ? "Continue with Face Unlock"
                    : "Quick Face Scan"}
            </Button>
          </form>
        )}

        {step === "camera" && (
          <div className="space-y-4">
            <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full -scale-x-100 object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-48 w-48">
                  <div className="absolute inset-0 rounded-full border-4 border-primary/60 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  <div className="absolute inset-3 rounded-full border-2 border-primary/30 animate-pulse" />
                </div>
              </div>
              {(!videoReady || authenticating) && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                  <div className="text-center text-white">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2" />
                    <p className="text-sm font-medium">
                      {authenticating ? "Verifying your face..." : "Starting camera..."}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                onClick={handleBack}
                variant="outline"
                className="flex-1"
                disabled={authenticating}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Button>
              <Button
                type="button"
                onClick={handleAuthenticate}
                disabled={authenticating || !cameraActive || !videoReady}
                className="flex-1"
              >
                {authenticating ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Scan className="h-4 w-4 mr-2" />
                )}
                {authenticating ? "Verifying..." : "Unlock Now"}
              </Button>
            </div>

            <p className="text-xs text-center text-muted-foreground">
              Look directly at the camera inside the guide circle and click Unlock Now.
            </p>
          </div>
        )}

        <div className="pt-4 border-t border-border text-center">
          <Link href="/login" className="text-sm text-primary hover:underline">
            ← Sign in with email & password instead
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
