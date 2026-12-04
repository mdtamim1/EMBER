'use client';

import type * as FaceApiType from '@vladmandic/face-api';
import { computeHeadPoseMetrics, type HeadPoseMetrics, type Point2D } from './liveness';

let faceApiModulePromise: Promise<typeof FaceApiType> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;

async function getFaceApi(): Promise<typeof FaceApiType> {
  if (!faceApiModulePromise) {
    faceApiModulePromise = import('@vladmandic/face-api');
  }
  return faceApiModulePromise;
}

export async function loadFaceModels(): Promise<void> {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      const faceapi = await getFaceApi();
      const modelUrl = '/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelUrl),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
      ]);
    })();
  }
  return modelsLoadedPromise;
}

export interface DetectedFaceSample {
  detectionScore: number;
  box: { x: number; y: number; width: number; height: number };
  pose: HeadPoseMetrics;
  embedding: number[];
}

export async function detectFaceFromVideo(
  video: HTMLVideoElement,
): Promise<DetectedFaceSample | null> {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }

  await loadFaceModels();
  const faceapi = await getFaceApi();

  const result = await faceapi
    .detectSingleFace(
      video,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }),
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!result) return null;

  const positions: Point2D[] = result.landmarks.positions.map((pt) => ({
    x: pt.x,
    y: pt.y,
  }));

  const pose = computeHeadPoseMetrics(positions);
  const embedding = Array.from(result.descriptor);

  return {
    detectionScore: result.detection.score,
    box: {
      x: result.detection.box.x,
      y: result.detection.box.y,
      width: result.detection.box.width,
      height: result.detection.box.height,
    },
    pose,
    embedding,
  };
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

  const result = await faceapi
    .detectSingleFace(
      img,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 }),
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!result) return null;

  return {
    embedding: Array.from(result.descriptor),
    detectionScore: result.detection.score,
  };
}
