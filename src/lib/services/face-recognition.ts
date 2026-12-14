import * as faceapi from "face-api.js";

let modelsLoaded = false;
let loadingPromise: Promise<boolean> | null = null;
let shadersWarmed = false;
let warmUpPromise: Promise<void> | null = null;
let ssdLoaded = false;

/**
 * Pre-compiles TensorFlow.js WebGL shaders on a tiny offscreen canvas so the
 * first live webcam frame & descriptor extraction run in ~15-70ms instead of
 * stalling for 2-3 seconds when the camera opens.
 */
export function warmUpFaceModels(): Promise<void> {
  if (typeof window === "undefined" || !modelsLoaded || shadersWarmed) {
    return Promise.resolve();
  }
  if (warmUpPromise) return warmUpPromise;

  warmUpPromise = (async () => {
    try {
      const dummy = document.createElement("canvas");
      dummy.width = 128;
      dummy.height = 128;
      const ctx = dummy.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, 128, 128);
      }

      await faceapi.nets.tinyFaceDetector.locateFaces(
        dummy,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.5 }),
      );
      await new Promise((r) => setTimeout(r, 16));

      await faceapi.nets.faceLandmark68Net.detectLandmarks(dummy);
      await new Promise((r) => setTimeout(r, 16));

      const rawDesc = await faceapi.nets.faceRecognitionNet.computeFaceDescriptor(dummy);
      void rawDesc;

      shadersWarmed = true;
    } catch {
      // Non-fatal: real inference will compile any remaining shaders lazily
    }
  })();

  return warmUpPromise;
}

/**
 * Loads only the fast, lightweight models (~6.9 MB vs ~12.6 MB):
 * TinyFaceDetector + FaceLandmark68 + FaceRecognition, then warms WebGL shaders.
 * SSD MobileNet is lazy-loaded only as a fallback for enrollment if needed.
 */
export async function loadFaceModels(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (modelsLoaded) {
    if (!shadersWarmed) void warmUpFaceModels();
    return true;
  }
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      const MODEL_URL = "/models";

      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);

      modelsLoaded = true;
      void warmUpFaceModels();
      return true;
    } catch (error) {
      console.error("Failed to load face recognition models:", error);
      loadingPromise = null;
      return false;
    }
  })();

  return loadingPromise;
}

export function areFaceModelsReady(): boolean {
  return modelsLoaded;
}

async function ensureSsdFallbackLoaded(): Promise<boolean> {
  if (ssdLoaded) return true;
  try {
    await faceapi.nets.ssdMobilenetv1.loadFromUri("/models");
    ssdLoaded = true;
    return true;
  } catch {
    return false;
  }
}

export async function waitForVideoReady(
  video: HTMLVideoElement,
  timeoutMs: number = 5000,
): Promise<boolean> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return true;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
      clearTimeout(timer);
      resolve(ok);
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        finish(true);
      }
    };
    const timer = setTimeout(() => {
      finish(video.videoWidth > 0 && video.videoHeight > 0);
    }, timeoutMs);

    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);
  });
}

let sharedWorkCanvas: HTMLCanvasElement | null = null;

/**
 * Copies the current video frame onto a downscaled canvas (~0.15ms 2D blit).
 * Pass a dedicated `destCanvas` when saving an open-eye snapshot across frames.
 */
export function captureVideoSnapshot(
  video: HTMLVideoElement,
  targetWidth: number = 320,
  destCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = destCanvas ?? (sharedWorkCanvas ??= document.createElement("canvas"));
  const scale = targetWidth / Math.max(1, video.videoWidth);
  const w = Math.max(1, Math.round(video.videoWidth * scale));
  const h = Math.max(1, Math.round(video.videoHeight * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  if (ctx) {
    ctx.drawImage(video, 0, 0, w, h);
  }
  return canvas;
}

export async function detectFaceDescriptor(
  imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  options?: { fast?: boolean },
): Promise<Float32Array | null> {
  try {
    if (warmUpPromise && !shadersWarmed) {
      await warmUpPromise;
    }

    let source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement = imageElement;
    if (imageElement instanceof HTMLVideoElement) {
      const ready = await waitForVideoReady(imageElement);
      if (!ready) return null;
      if (options?.fast) {
        source = captureVideoSnapshot(imageElement, 320);
      }
    }

    const primaryInputSize = options?.fast ? 224 : 416;
    const tinyDetection = await faceapi
      .detectSingleFace(
        source,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: primaryInputSize,
          scoreThreshold: 0.32,
        }),
      )
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (tinyDetection) {
      return tinyDetection.descriptor;
    }

    // Fast fallback at 320 inputSize (still ~85ms on TinyFaceDetector, avoids 5.6MB SSD download)
    if (options?.fast) {
      const retryDetection = await faceapi
        .detectSingleFace(
          source,
          new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.28 }),
        )
        .withFaceLandmarks()
        .withFaceDescriptor();
      return retryDetection ? retryDetection.descriptor : null;
    }

    // Accurate fallback with SSD MobileNet v1 (only for enrollment / non-fast mode)
    if (await ensureSsdFallbackLoaded()) {
      const ssdDetection = await faceapi
        .detectSingleFace(
          source,
          new faceapi.SsdMobilenetv1Options({ minConfidence: 0.4 }),
        )
        .withFaceLandmarks()
        .withFaceDescriptor();

      return ssdDetection ? ssdDetection.descriptor : null;
    }

    return null;
  } catch (error) {
    console.error("Face detection error:", error);
    return null;
  }
}

/**
 * Captures multiple descriptors separated by a short delay and returns their average
 * for a more stable enrollment template.
 */
export async function captureAveragedFaceDescriptor(
  video: HTMLVideoElement,
  samples: number = 3,
): Promise<Float32Array | null> {
  const collected: Float32Array[] = [];

  for (let i = 0; i < samples; i++) {
    const desc = await detectFaceDescriptor(video);
    if (desc && desc.length === 128) {
      collected.push(desc);
    }
    if (i < samples - 1) {
      await new Promise((r) => setTimeout(r, 180));
    }
  }

  if (collected.length === 0) return null;
  if (collected.length === 1) return collected[0];

  const averaged = new Float32Array(128);
  for (const desc of collected) {
    for (let j = 0; j < 128; j++) {
      averaged[j] += desc[j];
    }
  }
  for (let j = 0; j < 128; j++) {
    averaged[j] /= collected.length;
  }
  return averaged;
}

export interface FaceLivenessMetrics {
  ear: number;
  yawRatio: number;
  boxWidth: number;
  centerX: number;
  centerY: number;
}

function pointDist(a: faceapi.Point, b: faceapi.Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function computeEyeAspectRatio(eye: faceapi.Point[]): number {
  if (eye.length < 6) return 0.3;
  const v1 = pointDist(eye[1], eye[5]);
  const v2 = pointDist(eye[2], eye[4]);
  const h = pointDist(eye[0], eye[3]);
  return h > 0 ? (v1 + v2) / (2 * h) : 0.3;
}

/**
 * Ultra-fast landmark-only pass (~10-18ms on 256px canvas) for real-time blink detection.
 */
export async function detectFaceLivenessMetrics(
  video: HTMLVideoElement,
): Promise<FaceLivenessMetrics | null> {
  try {
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    if (warmUpPromise && !shadersWarmed) {
      await warmUpPromise;
    }

    const canvas = captureVideoSnapshot(video, 256);
    const detection = await faceapi
      .detectSingleFace(
        canvas,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.32 }),
      )
      .withFaceLandmarks();

    if (!detection) return null;

    const leftEar = computeEyeAspectRatio(detection.landmarks.getLeftEye());
    const rightEar = computeEyeAspectRatio(detection.landmarks.getRightEye());
    const ear = (leftEar + rightEar) / 2;

    const positions = detection.landmarks.positions;
    const leftJaw = positions[0];
    const rightJaw = positions[16];
    const noseTip = positions[30];
    const jawSpan = Math.max(1, rightJaw.x - leftJaw.x);
    const yawRatio = (noseTip.x - leftJaw.x) / jawSpan;
    const box = detection.detection.box;

    return {
      ear,
      yawRatio,
      boxWidth: box.width,
      centerX: box.x + box.width / 2,
      centerY: box.y + box.height / 2,
    };
  } catch {
    return null;
  }
}

export function compareFaceDescriptors(
  descriptor1: Float32Array,
  descriptor2: Float32Array,
  threshold: number = 0.52,
): boolean {
  const distance = faceapi.euclideanDistance(descriptor1, descriptor2);
  return distance < threshold;
}

export function describeCameraError(error: unknown): string {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "Camera access requires HTTPS or localhost. Please open the site over a secure https:// URL.";
  }
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return "Camera API is not supported in this browser or context.";
  }

  const name = error instanceof DOMException ? error.name : (error as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was blocked. Click the lock/tune icon in your browser address bar, set Camera to 'Allow', and reload the page.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found on this device. Please connect a webcam and try again.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your camera is currently in use by another application (e.g., Zoom, Teams, or another tab). Close it and try again.";
  }
  if (name === "OverconstrainedError") {
    return "Your camera does not support the requested video settings. Retrying with default camera settings failed.";
  }
  return "Unable to access camera. Please allow camera permission in your browser site settings and try again.";
}
