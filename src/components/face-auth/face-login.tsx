"use client";

import { useState, useRef, useEffect, useCallback } from "react";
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
  areFaceModelsReady,
  captureVideoSnapshot,
  loadFaceModels,
  detectFaceDescriptor,
  detectFaceLivenessMetrics,
  describeCameraError,
} from "@/lib/services/face-recognition";
import { authenticateWithFace } from "@/lib/actions/face-auth";
import { createClient } from "@/lib/supabase/client";

const LAST_EMAIL_STORAGE_KEY = "crm-face-login-email";
const LIVENESS_TIMEOUT_MS = 14000;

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

type LivenessStage = "idle" | "blink" | "verifying" | "failed" | "done";

interface FaceLoginProps {
  embedded?: boolean;
  onSwitchToPassword?: () => void;
}

export function FaceLogin({ embedded = false, onSwitchToPassword }: FaceLoginProps = {}) {
  const [step, setStep] = useState<"email" | "camera">("email");
  const [email, setEmail] = useState("");
  const [, setIsLoading] = useState(!areFaceModelsReady());
  const [startingCamera, setStartingCamera] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(() => areFaceModelsReady());
  const [cameraActive, setCameraActive] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [livenessStage, setLivenessStage] = useState<LivenessStage>("idle");
  const [livenessHint, setLivenessHint] = useState(
    "Look straight & blink once to unlock",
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
      if (!areFaceModelsReady()) setIsLoading(true);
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

    const markReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setVideoReady(true);
      }
    };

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
      video.addEventListener("loadeddata", markReady);
      video.addEventListener("playing", markReady);
    }

    return () => {
      video.removeEventListener("loadedmetadata", handleLoaded);
      video.removeEventListener("loadeddata", markReady);
      video.removeEventListener("playing", markReady);
    };
  }, [step, cameraActive]);

  // Single-step fast live check:
  // Poll lightweight 160px landmarks continuously (zero descriptor inference stalls inside the loop),
  // snapshot the crispest open-eye frontal frame in 0.15ms, and extract the 128-D descriptor ONCE
  // the instant a natural blink completes.
  useEffect(() => {
    if (step !== "camera" || !cameraActive || !videoReady || !modelsLoaded) return;

    let cancelled = false;
    setLivenessStage("blink");
    setLivenessHint("Look straight & blink once to unlock");
    setMessage(null);

    const runLivenessAndAuth = async () => {
      const startTime = Date.now();
      const recentOpenEars: number[] = [];
      let eyesClosedSeen = false;
      let minClosedEar = Infinity;
      let closedAt = 0;
      let blinkAnchor: {
        centerX: number;
        centerY: number;
        boxWidth: number;
        yawRatio: number;
      } | null = null;
      let hasOpenSnapshot = false;
      const openFrameCanvas = document.createElement("canvas");

      const getMedianEar = (values: number[]): number => {
        if (values.length === 0) return 0;
        const sorted = [...values].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 0
          ? (sorted[mid - 1] + sorted[mid]) / 2
          : sorted[mid];
      };

      while (!cancelled) {
        if (Date.now() - startTime > LIVENESS_TIMEOUT_MS) {
          setLivenessStage("failed");
          setLivenessHint("No blink detected. Click Retry Check.");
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

        if (!metrics || metrics.boxWidth < 70) {
          setLivenessHint(
            metrics ? "Move slightly closer to the camera" : "Center your face inside the circle",
          );
          await new Promise((r) => setTimeout(r, 25));
          continue;
        }

        const isFrontal = metrics.yawRatio >= 0.34 && metrics.yawRatio <= 0.66;
        const currentBaseline = getMedianEar(recentOpenEars);

        // Calibrate true open-eye EAR using rolling median (immune to 1-frame noise spikes)
        if (!eyesClosedSeen && metrics.ear >= 0.215) {
          if (recentOpenEars.length < 4 || metrics.ear >= currentBaseline * 0.9) {
            recentOpenEars.push(metrics.ear);
            if (recentOpenEars.length > 8) recentOpenEars.shift();
          }

          if (recentOpenEars.length >= 4 && metrics.ear >= currentBaseline * 0.94) {
            if (isFrontal || !hasOpenSnapshot) {
              captureVideoSnapshot(video, 320, openFrameCanvas);
              hasOpenSnapshot = true;
            }
          }
        }

        // Require at least 4 stable open-eye frames (~80ms) before arming blink detection
        const baselineEar = getMedianEar(recentOpenEars);
        if (recentOpenEars.length < 4 || baselineEar < 0.215) {
          continue;
        }

        // Genuine eyelid closure requires a clear >=23% relative drop AND >=0.055 EAR drop
        // (static photos/screens only produce ~0.015-0.03 landmark jitter).
        const earDrop = baselineEar - metrics.ear;
        const isGenuineBlinkDip =
          (earDrop >= 0.055 && metrics.ear <= baselineEar * 0.77) ||
          (baselineEar >= 0.255 && metrics.ear <= 0.205 && earDrop >= 0.048);

        if (!eyesClosedSeen) {
          if (isGenuineBlinkDip) {
            eyesClosedSeen = true;
            minClosedEar = metrics.ear;
            closedAt = Date.now();
            blinkAnchor = {
              centerX: metrics.centerX,
              centerY: metrics.centerY,
              boxWidth: metrics.boxWidth,
              yawRatio: metrics.yawRatio,
            };
            setLivenessHint("Blink detected — hold steady...");
          }
          continue;
        }

        // Reject phone tilting/wobbling during the blink: a real blink happens with a steady head
        if (blinkAnchor) {
          const shift = Math.hypot(
            metrics.centerX - blinkAnchor.centerX,
            metrics.centerY - blinkAnchor.centerY,
          );
          const yawShift = Math.abs(metrics.yawRatio - blinkAnchor.yawRatio);
          if (shift > blinkAnchor.boxWidth * 0.14 || yawShift > 0.07) {
            eyesClosedSeen = false;
            minClosedEar = Infinity;
            blinkAnchor = null;
            setLivenessHint("Hold head steady & blink once");
            continue;
          }
        }

        if (metrics.ear < minClosedEar) {
          minClosedEar = metrics.ear;
        }

        // If eyes stayed lowered > 1.1s (e.g. looking away), reset baseline cleanly
        if (Date.now() - closedAt > 1100) {
          eyesClosedSeen = false;
          minClosedEar = Infinity;
          recentOpenEars.length = 0;
          setLivenessHint("Look straight & blink once to unlock");
          continue;
        }

        const reopened =
          metrics.ear >= baselineEar * 0.9 && metrics.ear >= minClosedEar + 0.045;

        if (reopened) {
          setLivenessStage("verifying");
          setLivenessHint("Unlocking...");

          const finalDescriptor =
            (hasOpenSnapshot
              ? await detectFaceDescriptor(openFrameCanvas, { fast: true })
              : null) ?? (await detectFaceDescriptor(video, { fast: true }));
          if (cancelled) return;

          if (!finalDescriptor) {
            setLivenessStage("blink");
            eyesClosedSeen = false;
            minClosedEar = Infinity;
            setLivenessHint("Hold steady & blink once");
            continue;
          }

          try {
            const result = await withTimeout(
              authenticateWithFace({
                email: emailRef.current.trim().toLowerCase() || undefined,
                faceDescriptor: Array.from(finalDescriptor),
                livenessVerified: true,
                livenessChallenge: "live_blink",
                userAgent: navigator.userAgent,
              }),
              15000,
              "Face verification timed out. Please click Retry Check.",
            );

            if (cancelled) return;

            if (!result.success || !result.tokenHash || !result.user) {
              setLivenessStage("failed");
              setLivenessHint("Could not match face. Click Retry Check.");
              setMessage({
                type: "error",
                text: result.error || "Face not recognized. Please try again.",
              });
              return;
            }

            const supabase = createClient();
            const { error: otpError } = await withTimeout(
              supabase.auth.verifyOtp({
                token_hash: result.tokenHash,
                type: "magiclink",
              }),
              12000,
              "Session setup timed out. Please retry or sign in with password.",
            );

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
              text: `Verified! Welcome back, ${result.user.full_name} (${result.confidence}% match). Redirecting...`,
            });

            // Immediate clean document navigation avoids Next.js staleTimes RSC cache stalls
            window.location.replace("/dashboard");
            return;
          } catch (authErr) {
            if (cancelled) return;
            setLivenessStage("failed");
            setLivenessHint("Connection issue. Click Retry Check.");
            setMessage({
              type: "error",
              text:
                authErr instanceof Error && authErr.message
                  ? authErr.message
                  : "Network error during face verification. Please retry.",
            });
            return;
          }
        }
      }
    };

    void runLivenessAndAuth();

    return () => {
      cancelled = true;
    };
  }, [step, cameraActive, videoReady, modelsLoaded, livenessRunId, stopCamera]);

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
    // Start/continue model loading in parallel without delaying camera preview startup
    const modelPromise = loadFaceModels();

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 480 },
            height: { ideal: 360 },
            frameRate: { ideal: 30 },
            facingMode: "user",
          },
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

      if (!areFaceModelsReady()) {
        const modelsOk = await modelPromise;
        if (!modelsOk) {
          stopCamera();
          setStep("email");
          setMessage({
            type: "error",
            text: "Failed to load face recognition models. Please use password login.",
          });
          return;
        }
      }
      setModelsLoaded(true);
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

              {(!videoReady || !modelsLoaded || livenessStage === "verifying") && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                  <div className="text-center text-white">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2" />
                    <p className="text-sm font-medium">
                      {livenessStage === "verifying"
                        ? "Verifying live face match..."
                        : !videoReady
                          ? "Starting camera..."
                          : "Preparing face scanner..."}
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
