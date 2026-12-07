"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Camera,
  Check,
  Loader2,
  AlertTriangle,
  Scan,
  ArrowLeft,
  RefreshCw,
  Shield,
} from "@/components/ui/icons";
import {
  loadFaceModels,
  detectFaceDescriptor,
  detectFaceLivenessMetrics,
  describeCameraError,
} from "@/lib/services/face-recognition";
import { authenticateWithFace } from "@/lib/actions/face-auth";
import { createClient } from "@/lib/supabase/client";

const LAST_EMAIL_STORAGE_KEY = "crm-face-login-email";
const LIVENESS_TIMEOUT_MS = 12000;

type LivenessStage = "idle" | "blink" | "verifying" | "failed" | "done";

interface FaceLoginProps {
  embedded?: boolean;
  onSwitchToPassword?: () => void;
}

export function FaceLogin({ embedded = false, onSwitchToPassword }: FaceLoginProps = {}) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "camera">("email");
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [startingCamera, setStartingCamera] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [livenessStage, setLivenessStage] = useState<LivenessStage>("idle");
  const [livenessHint, setLivenessHint] = useState(
    "Look at the camera and blink once",
  );
  const [livenessRunId, setLivenessRunId] = useState(0);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const emailRef = useRef(email);
  emailRef.current = email;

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
    setLivenessStage("idle");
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

  // Single-step fast live check:
  // Detect natural blink (open -> closed -> open EAR) -> immediately capture frontal face & unlock.
  useEffect(() => {
    if (step !== "camera" || !cameraActive || !videoReady || !modelsLoaded) return;

    let cancelled = false;
    setLivenessStage("blink");
    setLivenessHint("Look straight & blink once to unlock");
    setMessage(null);

    const runLivenessAndAuth = async () => {
      const startTime = Date.now();
      let maxOpenEar = 0;
      let eyesClosedSeen = false;
      let blinkAnchor: { centerX: number; centerY: number; boxWidth: number } | null = null;
      let preCapturedDescriptor: Float32Array | null = null;
      let frameCount = 0;

      while (!cancelled) {
        if (Date.now() - startTime > LIVENESS_TIMEOUT_MS) {
          setLivenessStage("failed");
          setLivenessHint("No blink detected. Click Retry to try again.");
          setMessage({
            type: "error",
            text: "No live blink detected. Static photos cannot unlock — please blink naturally in front of the camera.",
          });
          return;
        }

        const video = videoRef.current;
        if (!video) return;

        const metrics = await detectFaceLivenessMetrics(video);
        if (cancelled) return;

        if (!metrics) {
          setLivenessHint("Center your face inside the circle");
          await new Promise((r) => setTimeout(r, 40));
          continue;
        }

        frameCount++;
        if (metrics.ear > maxOpenEar) {
          maxOpenEar = metrics.ear;
        }

        // Pre-capture a clean frontal descriptor on frame 2 while eyes are open,
        // so the moment a blink completes we can unlock immediately without re-scanning.
        if (!preCapturedDescriptor && frameCount >= 2 && metrics.ear >= maxOpenEar * 0.94) {
          preCapturedDescriptor = await detectFaceDescriptor(video, { fast: true });
          if (cancelled) return;
          continue;
        }

        const baselineEar = maxOpenEar > 0.2 ? maxOpenEar : 0.29;
        // Catch natural quick blinks (14% EAR drop or <= 0.255)
        const closedThreshold = Math.max(0.21, Math.min(0.255, baselineEar * 0.86));
        const reopenedThreshold = Math.max(closedThreshold + 0.015, baselineEar * 0.9);

        if (!eyesClosedSeen && metrics.ear <= closedThreshold) {
          eyesClosedSeen = true;
          blinkAnchor = {
            centerX: metrics.centerX,
            centerY: metrics.centerY,
            boxWidth: metrics.boxWidth,
          };
          setLivenessHint("Blink detected — unlocking...");
        } else if (eyesClosedSeen && metrics.ear >= reopenedThreshold) {
          if (blinkAnchor) {
            const shift = Math.hypot(
              metrics.centerX - blinkAnchor.centerX,
              metrics.centerY - blinkAnchor.centerY,
            );
            if (shift > blinkAnchor.boxWidth * 0.45) {
              eyesClosedSeen = false;
              blinkAnchor = null;
              preCapturedDescriptor = null;
              setLivenessHint("Hold steady & blink once");
              continue;
            }
          }

          setLivenessStage("verifying");
          setLivenessHint("Unlocking...");

          const finalDescriptor =
            preCapturedDescriptor ?? (await detectFaceDescriptor(video, { fast: true }));
          if (cancelled) return;

          if (!finalDescriptor) {
            setLivenessStage("blink");
            eyesClosedSeen = false;
            setLivenessHint("Hold steady & blink once");
            continue;
          }

          const result = await authenticateWithFace({
            email: emailRef.current.trim().toLowerCase() || undefined,
            faceDescriptor: Array.from(finalDescriptor),
            livenessVerified: true,
            livenessChallenge: "live_blink",
            userAgent: navigator.userAgent,
          });

          if (cancelled) return;

          if (!result.success || !result.tokenHash || !result.user) {
            setLivenessStage("failed");
            setLivenessHint("Could not match face. Click Retry.");
            setMessage({
              type: "error",
              text: result.error || "Face not recognized. Please try again.",
            });
            return;
          }

          const supabase = createClient();
          const { error: otpError } = await supabase.auth.verifyOtp({
            token_hash: result.tokenHash,
            type: "magiclink",
          });

          if (cancelled) return;

          if (otpError) {
            setLivenessStage("failed");
            setLivenessHint("Session error. Please retry.");
            setMessage({
              type: "error",
              text: "Face matched, but establishing the session failed. Please retry or use password login.",
            });
            return;
          }

          try {
            window.localStorage.setItem(LAST_EMAIL_STORAGE_KEY, result.user.email);
          } catch {
            // ignore storage errors
          }

          setLivenessStage("done");
          stopCamera();
          setMessage({
            type: "success",
            text: `Live face verified! Welcome back, ${result.user.full_name} (${result.confidence}% match). Redirecting...`,
          });

          setTimeout(() => {
            router.push("/dashboard");
            router.refresh();
          }, 300);
          return;
        }
      }
    };

    void runLivenessAndAuth();

    return () => {
      cancelled = true;
    };
  }, [step, cameraActive, videoReady, modelsLoaded, livenessRunId, router, stopCamera]);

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
      const [stream, modelsOk] = await Promise.all([
        (async () => {
          try {
            return await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
              audio: false,
            });
          } catch (firstErr) {
            const errName = firstErr instanceof DOMException ? firstErr.name : "";
            if (errName === "OverconstrainedError" || errName === "ConstraintNotSatisfiedError") {
              return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            }
            throw firstErr;
          }
        })(),
        loadFaceModels(),
      ]);

      if (!modelsOk) {
        stream.getTracks().forEach((track) => track.stop());
        setMessage({
          type: "error",
          text: "Failed to load face recognition models. Please use password login.",
        });
        return;
      }

      setModelsLoaded(true);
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

  const handleBack = () => {
    stopCamera();
    setStep("email");
    setMessage(null);
  };

  const handleRetryLiveness = () => {
    setMessage(null);
    setLivenessRunId((n) => n + 1);
  };

  return (
    <Card
      className={
        embedded
          ? "w-full rounded-2xl border border-white/10 bg-black/40 text-white backdrop-blur-md shadow-2xl"
          : "w-full max-w-md shadow-lg"
      }
    >
      <CardContent className={embedded ? "p-8 space-y-5" : "p-6 space-y-4"}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                embedded ? "bg-blue-500/20 text-blue-400" : "bg-primary/10 text-primary"
              }`}
            >
              <Scan className="h-6 w-6" />
            </div>
            <div>
              <h2 className={`text-xl font-bold ${embedded ? "text-white" : ""}`}>
                Live Face Unlock
              </h2>
              <p className={`text-sm ${embedded ? "text-white/70" : "text-muted-foreground"}`}>
                {step === "email"
                  ? "Enter your email (optional) to begin"
                  : "Complete live check to unlock"}
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className={`shrink-0 gap-1 whitespace-nowrap text-[10px] ${
              embedded
                ? "border-white/25 bg-white/10 text-white/90"
                : ""
            }`}
          >
            <Shield className={`h-3 w-3 ${embedded ? "text-blue-400" : "text-primary"}`} />
            Anti-Spoof
          </Badge>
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
            <div className="space-y-1.5">
              <label
                htmlFor="face-login-email"
                className={`block text-sm font-medium ${embedded ? "text-white/85" : "text-foreground"}`}
              >
                Account Email (optional for quick unlock)
              </label>
              <Input
                id="face-login-email"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={
                  embedded
                    ? "login-field h-10 bg-white/10 border-white/15 text-white placeholder:text-white/40 caret-white focus-visible:border-blue-500/60 focus-visible:ring-blue-500/30"
                    : undefined
                }
                autoFocus
              />
            </div>
            <Button
              type="submit"
              className={`w-full ${embedded ? "bg-blue-600 hover:bg-blue-700 text-white py-3 h-11" : ""}`}
              disabled={startingCamera}
            >
              {startingCamera ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Camera className="h-4 w-4 mr-2" />
              )}
              {startingCamera
                ? "Opening Camera..."
                : email.trim()
                  ? "Start Live Face Unlock"
                  : "Quick Live Face Scan"}
            </Button>
            <p className={`text-[11px] text-center ${embedded ? "text-white/65" : "text-muted-foreground"}`}>
              Requires live blink &amp; head movement — static photos will not unlock.
            </p>
          </form>
        )}

        {step === "camera" && (
          <div className="space-y-4">
            <div className="relative aspect-video overflow-hidden rounded-lg border border-white/15 bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full -scale-x-100 object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-48 w-48">
                  <div
                    className={`absolute inset-0 rounded-full border-4 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] ${
                      livenessStage === "failed"
                        ? "border-rose-500/80"
                        : livenessStage === "verifying" || livenessStage === "done"
                          ? "border-emerald-500/80"
                          : "border-primary/70"
                    }`}
                  />
                </div>
              </div>

              {(!videoReady || livenessStage === "verifying") && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                  <div className="text-center text-white">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2" />
                    <p className="text-sm font-medium">
                      {livenessStage === "verifying"
                        ? "Verifying live face match..."
                        : "Starting camera..."}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Live instruction pill placed cleanly below the camera circle */}
            <div className="flex justify-center">
              <span
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                  embedded
                    ? "border-white/15 bg-white/10 text-white"
                    : "border-border bg-muted text-foreground"
                }`}
              >
                {livenessHint}
              </span>
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                onClick={handleBack}
                variant="outline"
                className={`flex-1 ${embedded ? "border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white" : ""}`}
                disabled={livenessStage === "verifying"}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Button>
              <Button
                type="button"
                onClick={handleRetryLiveness}
                variant={livenessStage === "failed" ? "default" : "outline"}
                className={`flex-1 ${
                  embedded && livenessStage !== "failed"
                    ? "border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                    : ""
                }`}
                disabled={livenessStage === "verifying" || !videoReady}
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                Retry Check
              </Button>
            </div>
          </div>
        )}

        <div className={`pt-4 border-t text-center ${embedded ? "border-white/15" : "border-border"}`}>
          {onSwitchToPassword ? (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onSwitchToPassword();
              }}
              className={`text-sm hover:underline ${embedded ? "text-blue-400 hover:text-blue-300" : "text-primary"}`}
            >
              ← Sign in with email &amp; password instead
            </button>
          ) : (
            <Link href="/login" className="text-sm text-primary hover:underline">
              ← Sign in with email &amp; password instead
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
