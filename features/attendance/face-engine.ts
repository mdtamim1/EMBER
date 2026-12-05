'use client';

import type * as FaceApiType from '@vladmandic/face-api';
import { computeHeadPoseMetrics, type HeadPoseMetrics, type Point2D } from './liveness';

let faceApiModulePromise: Promise<typeof FaceApiType> | null = null;
let fastModelsLoadedPromise: Promise<void> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;
let fastWarmupDone = false;
let recognitionWarmupDone = false;

async function getFaceApi(): Promise<typeof FaceApiType> {
  if (!faceApiModulePromise) {
    faceApiModulePromise = import('@vladmandic/face-api').catch((err) => {
      faceApiModulePromise = null;
      throw err;
    });
  }
  return faceApiModulePromise;
}

function createWarmupCanvas(size = 96): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

/**
 * Loads ONLY tinyFaceDetector (~193 KB) + faceLandmark68TinyNet (~77 KB)
 * so the live camera feed and 20 FPS face tracking start within ~200ms.
 */
export async function loadFastDetectorModels(): Promise<void> {
  if (!fastModelsLoadedPromise) {
    fastModelsLoadedPromise = (async () => {
      const faceapi = await getFaceApi();
      const modelUrl = '/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelUrl),
      ]);
      if (!fastWarmupDone) {
        fastWarmupDone = true;
        const warmupCanvas = createWarmupCanvas(96);
        if (warmupCanvas) {
          try {
            await faceapi
              .detectSingleFace(
                warmupCanvas,
                new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.5 }),
              )
              .withFaceLandmarks(true);
          } catch {
            // Optional shader warmup
          }
        }
      }
    })().catch((err) => {
      fastModelsLoadedPromise = null;
      throw err;
    });
  }
  return fastModelsLoadedPromise;
}

/**
 * Loads all biometric models including the 6.44 MB faceRecognitionNet in the background
 * so one-shot descriptor extraction runs without delay once a live face locks.
 */
export async function loadFaceModels(): Promise<void> {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      const faceapi = await getFaceApi();
      const modelUrl = '/models';
      await Promise.all([
        loadFastDetectorModels(),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
      ]);
      if (!recognitionWarmupDone) {
        recognitionWarmupDone = true;
        const warmupCanvas = createWarmupCanvas(112);
        if (warmupCanvas) {
          try {
            await faceapi.nets.faceRecognitionNet.computeFaceDescriptor(warmupCanvas);
          } catch {
            // Optional shader warmup
          }
        }
      }
    })().catch((err) => {
      modelsLoadedPromise = null;
      throw err;
    });
  }
  return modelsLoadedPromise;
}

/**
 * Safe background pre-loader invoked when the portal mounts so WebGL shaders and weights
 * are already warm before the staff member taps Check In.
 */
export function preloadFaceModels(): void {
  if (typeof window === 'undefined') return;
  void loadFaceModels().catch(() => {
    // Retryable on next explicit camera open if initial background fetch hit offline state.
  });
}

export interface FastDetectedFaceFrame {
  detectionScore: number;
  box: { x: number; y: number; width: number; height: number };
  pose: HeadPoseMetrics;
}

export interface DetectedFaceSample extends FastDetectedFaceFrame {
  embedding: number[];
}

function mapDetectionBoxAndPose(result: {
  detection: { score: number; box: { x: number; y: number; width: number; height: number } };
  landmarks: { positions: Array<{ x: number; y: number }> };
}): FastDetectedFaceFrame {
  const positions: Point2D[] = result.landmarks.positions.map((pt) => ({
    x: pt.x,
    y: pt.y,
  }));

  return {
    detectionScore: result.detection.score,
    box: {
      x: result.detection.box.x,
      y: result.detection.box.y,
      width: result.detection.box.width,
      height: result.detection.box.height,
    },
    pose: computeHeadPoseMetrics(positions),
  };
}

function isVideoReady(video: HTMLVideoElement): boolean {
  return video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
}

/**
 * Ultra-fast stage-1 tracking frame (detector + 68 tiny landmarks ONLY, no 6.44 MB ResNet).
 * Runs at ~15-25+ FPS on mobile hardware so micro-blinks & head motion lock rapidly.
 */
export async function detectFastFaceFrame(
  video: HTMLVideoElement,
): Promise<FastDetectedFaceFrame | null> {
  if (!isVideoReady(video)) {
    return null;
  }

  await loadFastDetectorModels();
  const faceapi = await getFaceApi();

  const result = await faceapi
    .detectSingleFace(
      video,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.38 }),
    )
    .withFaceLandmarks(true);

  if (!result) return null;
  return mapDetectionBoxAndPose(result);
}

/**
 * Stage-2 one-shot 128-dim face descriptor extraction from a crisp locked video or canvas frame.
 */
export async function extractFaceDescriptorFromInput(
  input: HTMLVideoElement | HTMLCanvasElement,
): Promise<DetectedFaceSample | null> {
  if (input instanceof HTMLVideoElement && !isVideoReady(input)) {
    return null;
  }

  await loadFaceModels();
  const faceapi = await getFaceApi();

  let result = await faceapi
    .detectSingleFace(
      input,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.35 }),
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!result) {
    result = await faceapi
      .detectSingleFace(
        input,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.3 }),
      )
      .withFaceLandmarks(true)
      .withFaceDescriptor();
  }

  if (!result) return null;

  return {
    ...mapDetectionBoxAndPose(result),
    embedding: Array.from(result.descriptor),
  };
}

export async function detectFaceFromVideo(
  video: HTMLVideoElement,
): Promise<DetectedFaceSample | null> {
  return extractFaceDescriptorFromInput(video);
}

/**
 * Extracts a 128-dim face descriptor from a previously captured JPEG data URL
 * (used when syncing cold-start 0-MB offline check-in selfies once internet returns).
 */
export async function detectFaceFromDataUrl(
  photoDataUrl: string,
): Promise<{ embedding: number[]; detectionScore: number } | null> {
  if (typeof window === 'undefined' || !photoDataUrl) return null;

  await loadFaceModels();
  const faceapi = await getFaceApi();

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode queued offline selfie photo.'));
    el.src = photoDataUrl;
  });

  let result = await faceapi
    .detectSingleFace(
      img,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.32 }),
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!result) {
    result = await faceapi
      .detectSingleFace(
        img,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.25 }),
      )
      .withFaceLandmarks(true)
      .withFaceDescriptor();
  }

  if (!result) return null;

  return {
    embedding: Array.from(result.descriptor),
    detectionScore: result.detection.score,
  };
}
