"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Camera, Check, X, Loader2, AlertTriangle, Scan } from "@/components/ui/icons";
import {
  loadFaceModels,
  captureAveragedFaceDescriptor,
  describeCameraError,
} from "@/lib/services/face-recognition";
import { registerUserFace, getUserFaceData, deleteFaceData } from "@/lib/actions/face-auth";
import { formatDateTime } from "@/lib/utils";

interface FaceRegistrationProps {
  userId: string;
}

interface EnrolledFaceInfo {
  id: string;
  registered_at: string;
  last_used_at: string | null;
  is_active: boolean;
}

export function FaceRegistration({ userId }: FaceRegistrationProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [startingCamera, setStartingCamera] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [hasFaceData, setHasFaceData] = useState(false);
  const [faceInfo, setFaceInfo] = useState<EnrolledFaceInfo | null>(null);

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

  const checkExistingFaceData = useCallback(async () => {
    try {
      const data = await getUserFaceData(userId);
      if (data) {
        setHasFaceData(true);
        setFaceInfo(data as EnrolledFaceInfo);
      } else {
        setHasFaceData(false);
        setFaceInfo(null);
      }
    } catch (error) {
      console.error("Error checking face data:", error);
    }
  }, [userId]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setIsLoading(true);
      const [, loaded] = await Promise.all([checkExistingFaceData(), loadFaceModels()]);
      if (!mounted) return;
      setModelsLoaded(loaded);
      setIsLoading(false);
      if (!loaded) {
        setMessage({
          type: "error",
          text: "Failed to load face recognition models. Please refresh the page and try again.",
        });
      }
    })();

    return () => {
      mounted = false;
      stopCamera();
    };
  }, [checkExistingFaceData, stopCamera]);

  // Attach MediaStream AFTER the <video> element mounts in the DOM
  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;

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
  }, [cameraActive]);

  const startCamera = async () => {
    setMessage(null);
    setConfirmingDelete(false);

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setMessage({
        type: "error",
        text: "Camera access requires HTTPS or localhost. Please open the app over https://.",
      });
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMessage({
        type: "error",
        text: "Your browser does not support webcam access.",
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
      setCameraActive(true);
    } catch (error) {
      console.error("Camera error:", error);
      setMessage({ type: "error", text: describeCameraError(error) });
    } finally {
      setStartingCamera(false);
    }
  };

  const captureFace = async () => {
    if (!videoRef.current || !modelsLoaded) return;

    setCapturing(true);
    setMessage(null);

    try {
      const descriptor = await captureAveragedFaceDescriptor(videoRef.current, 3);

      if (!descriptor) {
        setMessage({
          type: "error",
          text: "No clear face detected. Center your face inside the circle in good lighting and try again.",
        });
        return;
      }

      const result = await registerUserFace({
        userId,
        faceDescriptor: Array.from(descriptor),
        deviceInfo: {
          userAgent: navigator.userAgent,
          platform: navigator.platform,
        },
      });

      if (result.success) {
        stopCamera();
        await checkExistingFaceData();
        setMessage({
          type: "success",
          text: "Face unlock registered! You can now sign in from the Face Login screen.",
        });
      } else {
        setMessage({
          type: "error",
          text: result.error || "Failed to register face. Please try again.",
        });
      }
    } catch (error) {
      console.error("Capture error:", error);
      setMessage({ type: "error", text: "An error occurred while saving your face scan. Please try again." });
    } finally {
      setCapturing(false);
    }
  };

  const handleDeleteFace = async () => {
    setIsLoading(true);
    setMessage(null);
    try {
      await deleteFaceData(userId);
      setHasFaceData(false);
      setFaceInfo(null);
      setConfirmingDelete(false);
      setMessage({ type: "success", text: "Face authentication removed successfully." });
    } catch {
      setMessage({ type: "error", text: "Failed to remove face data." });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Scan className="h-5 w-5" />
          Face Unlock Settings
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Register your face for fast biometric login without typing your password
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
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

        {hasFaceData && faceInfo && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Check className="h-4 w-4 text-primary" />
                  Face Unlock Enabled
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Registered: {formatDateTime(faceInfo.registered_at)}
                </p>
                {faceInfo.last_used_at && (
                  <p className="text-xs text-muted-foreground">
                    Last used: {formatDateTime(faceInfo.last_used_at)}
                  </p>
                )}
              </div>
              {!confirmingDelete ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmingDelete(true)}
                  disabled={isLoading || cameraActive}
                  className="text-destructive hover:bg-destructive/10"
                >
                  <X className="h-4 w-4 mr-1" />
                  Remove
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={handleDeleteFace}
                    disabled={isLoading}
                  >
                    Confirm Remove
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={isLoading}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {cameraActive && (
          <div className="mx-auto max-w-xl space-y-3">
            <div className="relative aspect-video overflow-hidden rounded-xl border border-border bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full -scale-x-100 object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[80%] aspect-square max-h-72 max-w-72 rounded-full border-4 border-primary/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
              {(!videoReady || capturing) && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                  <div className="text-center">
                    <Loader2 className="mx-auto mb-2 h-7 w-7 animate-spin" />
                    <p className="text-xs font-medium">
                      {capturing ? "Scanning and verifying face..." : "Starting camera..."}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-center gap-2">
              <Button
                type="button"
                onClick={captureFace}
                disabled={capturing || !videoReady}
                size="lg"
              >
                {capturing ? (
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                ) : (
                  <Camera className="h-5 w-5 mr-2" />
                )}
                {capturing ? "Capturing..." : "Capture & Save Face"}
              </Button>
              <Button
                type="button"
                onClick={stopCamera}
                variant="outline"
                size="lg"
                disabled={capturing}
              >
                <X className="h-5 w-5 mr-2" />
                Cancel
              </Button>
            </div>
          </div>
        )}

        {!cameraActive && (
          <div className="space-y-2">
            <Button
              type="button"
              onClick={startCamera}
              disabled={isLoading || startingCamera || !modelsLoaded}
              variant={hasFaceData ? "outline" : "default"}
              className="w-full"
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
                  : hasFaceData
                    ? "Re-register Face"
                    : "Register Face"}
            </Button>

            <p className="text-xs text-center text-muted-foreground">
              Position yourself in a well-lit area, look straight at your camera, and allow browser camera permission when prompted.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
