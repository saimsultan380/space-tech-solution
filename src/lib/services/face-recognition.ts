import * as faceapi from "face-api.js";

let modelsLoaded = false;
let loadingPromise: Promise<boolean> | null = null;

export async function loadFaceModels(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (modelsLoaded) return true;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      const MODEL_URL = "/models";

      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      ]);

      modelsLoaded = true;
      return true;
    } catch (error) {
      console.error("Failed to load face recognition models:", error);
      loadingPromise = null;
      return false;
    }
  })();

  return loadingPromise;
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

export async function detectFaceDescriptor(
  imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
): Promise<Float32Array | null> {
  try {
    if (imageElement instanceof HTMLVideoElement) {
      const ready = await waitForVideoReady(imageElement);
      if (!ready) return null;
    }

    // Fast pass with TinyFaceDetector
    const tinyDetection = await faceapi
      .detectSingleFace(
        imageElement,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }),
      )
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (tinyDetection) {
      return tinyDetection.descriptor;
    }

    // Accurate fallback with SSD MobileNet v1 (better in indoor / uneven lighting)
    const ssdDetection = await faceapi
      .detectSingleFace(
        imageElement,
        new faceapi.SsdMobilenetv1Options({ minConfidence: 0.4 }),
      )
      .withFaceLandmarks()
      .withFaceDescriptor();

    return ssdDetection ? ssdDetection.descriptor : null;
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
