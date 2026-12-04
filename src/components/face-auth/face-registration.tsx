"use client";

import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Camera, Check, X, Loader2, AlertTriangle, Scan } from "@/components/ui/icons";
import { loadFaceModels, detectFaceDescriptor } from "@/lib/services/face-recognition";
import { registerUserFace, getUserFaceData, deleteFaceData } from "@/lib/actions/face-auth";

interface FaceRegistrationProps {
  userId: string;
}

export function FaceRegistration({ userId }: FaceRegistrationProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [hasFaceData, setHasFaceData] = useState(false);
  const [faceInfo, setFaceInfo] = useState<any>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    checkExistingFaceData();
    loadModels();

    return () => {
      stopCamera();
    };
  }, []);

  const loadModels = async () => {
    setIsLoading(true);
    const loaded = await loadFaceModels();
    setModelsLoaded(loaded);
    setIsLoading(false);
    
    if (!loaded) {
      setMessage({ type: "error", text: "Failed to load face recognition models" });
    }
  };

  const checkExistingFaceData = async () => {
    try {
      const data = await getUserFaceData(userId);
      if (data) {
        setHasFaceData(true);
        setFaceInfo(data);
      }
    } catch (error) {
      console.error("Error checking face data:", error);
    }
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        setCameraActive(true);
        setMessage(null);
      }
    } catch (error) {
      console.error("Camera error:", error);
      setMessage({ type: "error", text: "Failed to access camera. Please allow camera permissions." });
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const captureFace = async () => {
    if (!videoRef.current || !modelsLoaded) return;

    setCapturing(true);
    setMessage(null);

    try {
      const descriptor = await detectFaceDescriptor(videoRef.current);

      if (!descriptor) {
        setMessage({ type: "error", text: "No face detected. Please ensure your face is clearly visible." });
        setCapturing(false);
        return;
      }

      // Register face
      const result = await registerUserFace({
        userId,
        faceDescriptor: Array.from(descriptor),
        deviceInfo: {
          userAgent: navigator.userAgent,
          platform: navigator.platform,
        },
      });

      if (result.success) {
        setMessage({ type: "success", text: "Face registered successfully!" });
        setHasFaceData(true);
        stopCamera();
        await checkExistingFaceData();
      } else {
        setMessage({ type: "error", text: "Failed to register face. Please try again." });
      }
    } catch (error) {
      console.error("Capture error:", error);
      setMessage({ type: "error", text: "An error occurred. Please try again." });
    } finally {
      setCapturing(false);
    }
  };

  const handleDeleteFace = async () => {
    if (!confirm("Are you sure you want to remove face authentication? You'll need to re-register to use this feature.")) {
      return;
    }

    setIsLoading(true);
    try {
      await deleteFaceData(userId);
      setHasFaceData(false);
      setFaceInfo(null);
      setMessage({ type: "success", text: "Face authentication removed successfully." });
    } catch (error) {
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
          Face Authentication
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Register your face for quick and secure login
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Status Messages */}
        {message && (
          <div
            className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
              message.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            }`}
          >
            {message.type === "success" ? (
              <Check className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            <span>{message.text}</span>
          </div>
        )}

        {/* Existing Face Data Info */}
        {hasFaceData && faceInfo && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Check className="h-4 w-4 text-primary" />
                  Face Authentication Active
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Registered: {new Date(faceInfo.registered_at).toLocaleDateString()}
                </p>
                {faceInfo.last_used_at && (
                  <p className="text-xs text-muted-foreground">
                    Last used: {new Date(faceInfo.last_used_at).toLocaleDateString()}
                  </p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDeleteFace}
                disabled={isLoading}
                className="text-destructive hover:bg-destructive/10"
              >
                <X className="h-4 w-4 mr-1" />
                Remove
              </Button>
            </div>
          </div>
        )}

        {/* Camera View */}
        {cameraActive && (
          <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="h-48 w-48 rounded-full border-4 border-primary/50" />
            </div>
            <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2">
              <Button
                onClick={captureFace}
                disabled={capturing}
                size="lg"
                className="shadow-lg"
              >
                {capturing ? (
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                ) : (
                  <Camera className="h-5 w-5 mr-2" />
                )}
                {capturing ? "Capturing..." : "Capture Face"}
              </Button>
              <Button
                onClick={stopCamera}
                variant="outline"
                size="lg"
                className="shadow-lg"
              >
                <X className="h-5 w-5 mr-2" />
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        {!cameraActive && (
          <div className="space-y-2">
            {!hasFaceData && (
              <Button
                onClick={startCamera}
                disabled={isLoading || !modelsLoaded}
                className="w-full"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Camera className="h-4 w-4 mr-2" />
                )}
                {isLoading ? "Loading..." : "Register Face"}
              </Button>
            )}

            {hasFaceData && (
              <Button
                onClick={startCamera}
                disabled={isLoading || !modelsLoaded}
                variant="outline"
                className="w-full"
              >
                <Camera className="h-4 w-4 mr-2" />
                Re-register Face
              </Button>
            )}

            <p className="text-xs text-center text-muted-foreground">
              Make sure you're in a well-lit area and looking directly at the camera
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
