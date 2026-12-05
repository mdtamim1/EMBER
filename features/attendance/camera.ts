'use client';

export interface CameraErrorInfo {
  code: string;
  title: string;
  message: string;
  tips: string[];
}

export async function requestFrontCameraStream(): Promise<MediaStream> {
  if (typeof window === 'undefined' || !navigator?.mediaDevices?.getUserMedia) {
    throw new Error('CAMERA_UNSUPPORTED');
  }
  if (!window.isSecureContext) {
    throw new Error('INSECURE_CONTEXT');
  }

  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, min: 15 },
      },
      audio: false,
    },
    {
      video: { facingMode: 'user' },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        throw err;
      }
    }
  }
  throw lastError;
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // Ignore already-stopped track errors
    }
  });
}

export function mapCameraError(err: unknown): CameraErrorInfo {
  const msg = err instanceof Error ? err.message : '';
  const name = err instanceof DOMException ? err.name : '';

  if (msg === 'INSECURE_CONTEXT') {
    return {
      code: 'INSECURE_CONTEXT',
      title: 'HTTPS Required for Camera',
      message: 'Mobile browsers block camera access on insecure HTTP origins.',
      tips: [
        'Open Oida Oiday over HTTPS or localhost.',
        'On iOS Safari and Android Chrome, camera permissions require a secure origin.',
      ],
    };
  }

  if (msg === 'CAMERA_UNSUPPORTED') {
    return {
      code: 'CAMERA_UNSUPPORTED',
      title: 'Camera API Unavailable',
      message: 'This browser does not expose live camera capture.',
      tips: [
        'Update to the latest iOS Safari or Android Chrome.',
        'Avoid embedded in-app webviews.',
      ],
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'PERMISSION_DENIED',
      title: 'Camera Permission Blocked',
      message: 'Oida Oiday needs front camera access to verify your face automatically.',
      tips: [
        'iPhone / iPad Safari: tap the "aA" or lock icon in the address bar → Website Settings → Camera → Allow.',
        'Android Chrome: tap the tune/lock icon beside the URL → Permissions → Allow Camera.',
      ],
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'CAMERA_BUSY',
      title: 'Camera In Use Elsewhere',
      message: 'Another app or tab is currently holding the camera.',
      tips: ['Close any background camera/video apps and tap Retry Camera.'],
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NO_CAMERA',
      title: 'No Front Camera Found',
      message: 'Could not detect a usable camera on this device.',
      tips: ['Check device hardware permissions or try switching to a mobile phone.'],
    };
  }

  return {
    code: 'CAMERA_ERROR',
    title: 'Unable to Start Camera',
    message: msg || 'An unexpected camera error occurred.',
    tips: ['Check camera permissions and tap Retry Camera.'],
  };
}

export function captureVideoFrameCanvas(
  video: HTMLVideoElement,
  maxDimension = 640,
): HTMLCanvasElement {
  const width = video.videoWidth || 640;
  const height = video.videoHeight || 480;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const targetWidth = Math.max(160, Math.round(width * scale));
  const targetHeight = Math.max(160, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for frame capture.');
  }

  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
  return canvas;
}

export function canvasToJpegDataUrl(canvas: HTMLCanvasElement, quality = 0.84): string {
  return canvas.toDataURL('image/jpeg', quality);
}

export function captureVideoFrameAsJpeg(
  video: HTMLVideoElement,
  maxDimension = 640,
  quality = 0.84,
): string {
  const canvas = captureVideoFrameCanvas(video, maxDimension);
  return canvasToJpegDataUrl(canvas, quality);
}
