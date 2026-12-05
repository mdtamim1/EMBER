'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Flame, RefreshCw } from 'lucide-react';
import { Badge, GlowButton, useToast } from '@/components/ui';
import {
  ANGLE_GUIDE_LABELS,
  captureVideoFrameAsJpeg,
  FACE_ANGLES,
  mapCameraError,
  matchesTargetAngle,
  requestFrontCameraStream,
  stopMediaStream,
  type CameraErrorInfo,
  type FaceAngle,
  type FaceAngleSample,
} from '@/features/attendance';
import {
  detectFastFaceFrame,
  extractFaceDescriptorFromInput,
  loadFastDetectorModels,
  preloadFaceModels,
} from '@/features/attendance/face-engine';
import { cn } from '@/lib/utils';

interface FaceEnrollmentCaptureProps {
  active: boolean;
  saving?: boolean;
  savingLabel?: string;
  onComplete: (samples: FaceAngleSample[], previewPhoto?: string) => void | Promise<void>;
  onCancel?: () => void;
}

export function FaceEnrollmentCapture({
  active,
  saving = false,
  savingLabel = 'Saving 5 face angles...',
  onComplete,
}: FaceEnrollmentCaptureProps) {
  const { pushToast } = useToast();
  const onCompleteRef = useRef(onComplete);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const extractingRef = useRef(false);
  const steadyFramesRef = useRef(0);
  const samplesRef = useRef<FaceAngleSample[]>([]);
  const centerPhotoRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const [stepIdx, setStepIdx] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [faceReady, setFaceReady] = useState(false);
  const [camError, setCamError] = useState<CameraErrorInfo | null>(null);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    extractingRef.current = false;
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const recordSample = useCallback(
    (angle: FaceAngle, embedding: number[], videoEl: HTMLVideoElement) => {
      if (angle === 'center') {
        centerPhotoRef.current = captureVideoFrameAsJpeg(videoEl);
      }
      const nextSamples = [
        ...samplesRef.current.filter((s) => s.angle !== angle),
        { angle, embedding },
      ];
      samplesRef.current = nextSamples;
      steadyFramesRef.current = 0;

      if (nextSamples.length >= FACE_ANGLES.length) {
        stopCamera();
        void onCompleteRef.current(nextSamples, centerPhotoRef.current);
      } else {
        setStepIdx(nextSamples.length);
      }
    },
    [stopCamera],
  );

  const startEnrollmentCamera = useCallback(async () => {
    stopCamera();
    samplesRef.current = [];
    centerPhotoRef.current = undefined;
    steadyFramesRef.current = 0;
    extractingRef.current = false;
    setStepIdx(0);
    setCamError(null);
    setCapturing(true);

    preloadFaceModels();

    try {
      const [stream] = await Promise.all([requestFrontCameraStream(), loadFastDetectorModels()]);
      streamRef.current = stream;

      if (!videoRef.current) return;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      activeRef.current = true;
      const tick = async () => {
        if (!activeRef.current || extractingRef.current || !videoRef.current) return;

        const targetAngle = FACE_ANGLES[samplesRef.current.length];
        if (!targetAngle) return;

        try {
          const detected = await detectFastFaceFrame(videoRef.current);
          if (!activeRef.current) return;

          if (detected && detected.detectionScore >= 0.42) {
            setFaceReady(true);
            if (matchesTargetAngle(detected.pose, targetAngle)) {
              steadyFramesRef.current += 1;
              if (steadyFramesRef.current >= 2 && videoRef.current) {
                extractingRef.current = true;
                const sample = await extractFaceDescriptorFromInput(videoRef.current);
                extractingRef.current = false;
                if (sample && activeRef.current && videoRef.current) {
                  recordSample(targetAngle, sample.embedding, videoRef.current);
                }
              }
            } else {
              steadyFramesRef.current = 0;
            }
          } else {
            setFaceReady(false);
            steadyFramesRef.current = 0;
          }
        } catch {
          extractingRef.current = false;
          // Skip transient frame read issue
        }

        if (activeRef.current && samplesRef.current.length < FACE_ANGLES.length) {
          scanTimerRef.current = window.setTimeout(tick, 45);
        }
      };

      scanTimerRef.current = window.setTimeout(tick, 80);
    } catch (err) {
      stopCamera();
      setCamError(mapCameraError(err));
    } finally {
      setCapturing(false);
    }
  }, [recordSample, stopCamera]);

  useEffect(() => {
    if (!active) {
      stopCamera();
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      void startEnrollmentCamera();
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [active, startEnrollmentCamera, stopCamera]);

  const handleManualAngleCapture = async () => {
    if (!videoRef.current) return;
    const targetAngle = FACE_ANGLES[samplesRef.current.length];
    if (!targetAngle) return;
    const detected = await extractFaceDescriptorFromInput(videoRef.current);
    if (!detected) {
      pushToast({
        title: 'No face detected',
        description: 'Center your face clearly in steady light before capturing.',
        variant: 'warning',
      });
      return;
    }
    recordSample(targetAngle, detected.embedding, videoRef.current);
  };

  const currentAngle = FACE_ANGLES[Math.min(stepIdx, FACE_ANGLES.length - 1)];
  const guide = ANGLE_GUIDE_LABELS[currentAngle];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-1.5">
        {FACE_ANGLES.map((angle, idx) => {
          const done = idx < stepIdx;
          const current = idx === stepIdx;
          return (
            <div
              key={angle}
              className={cn(
                'rounded-xl border px-2 py-1.5 text-center text-[11px] font-semibold capitalize transition-all',
                done
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                  : current
                    ? 'border-[#FF6A1A]/65 bg-[#FF6A1A]/20 text-[#FFB347]'
                    : 'border-white/10 bg-white/[0.03] text-[#9B8A82]',
              )}
            >
              {done ? '✓ ' : ''}
              {angle}
            </div>
          );
        })}
      </div>

      {camError ? (
        <div className="space-y-3 rounded-2xl border border-[#E5231B]/45 bg-[#2A1010]/60 p-4">
          <p className="font-display text-sm font-bold text-[#FFF7F2]">{camError.title}</p>
          <p className="text-xs text-[#D7C7BF]">{camError.message}</p>
          <GlowButton
            type="button"
            variant="primary"
            size="sm"
            onClick={startEnrollmentCamera}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Retry Camera
          </GlowButton>
        </div>
      ) : (
        <div className="flex flex-col items-center space-y-3">
          <div className="relative h-60 w-60 overflow-hidden rounded-full border-2 border-[#FF6A1A]/60 bg-[#0A0706] shadow-[0_0_36px_-8px_rgba(255,106,26,0.5)]">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full -scale-x-100 object-cover"
            />
            {(capturing || saving) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 backdrop-blur-sm">
                <Flame className="h-8 w-8 animate-pulse text-[#FFB347]" />
                <p className="mt-2 px-3 text-center text-xs font-semibold text-[#FFF7F2]">
                  {saving ? savingLabel : 'Warming camera & face verification...'}
                </p>
              </div>
            )}
          </div>

          <div className="text-center">
            <Badge variant={faceReady ? 'on_duty' : 'waiting'} pulse={faceReady}>
              {guide.title} ({stepIdx + 1}/5)
            </Badge>
            <p className="mt-1.5 text-xs text-[#D7C7BF]">{guide.instruction}</p>
          </div>

          <div className="flex w-full gap-2.5 pt-1">
            <GlowButton
              type="button"
              variant="secondary"
              size="sm"
              fullWidth
              disabled={saving || capturing}
              leftIcon={<Camera className="h-4 w-4" />}
              onClick={handleManualAngleCapture}
            >
              Capture {currentAngle} Manually
            </GlowButton>
            <GlowButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={startEnrollmentCamera}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
            >
              Restart
            </GlowButton>
          </div>
        </div>
      )}
    </div>
  );
}
