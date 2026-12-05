'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Flame,
  LocateFixed,
  MapPin,
  MapPinOff,
  RefreshCw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Badge, GlassCard, GlowButton, Input } from '@/components/ui';
import { SHOP_TIMEZONE } from '@/lib/constants';
import {
  evaluateShopGeofence,
  type DeviceCheckInLocation,
  type ShopGeofenceConfig,
} from '@/lib/geofence';
import {
  getCurrentDevicePosition,
  mapLocationError,
  type LocationErrorInfo,
} from '@/lib/geolocation';
import { triggerHaptic } from '@/lib/haptics';
import { enqueueOfflineCheckIn, getLocalOfflineContext } from '@/lib/offline-queue';
import {
  canvasToJpegDataUrl,
  captureVideoFrameCanvas,
  LivenessTracker,
  mapCameraError,
  requestFrontCameraStream,
  stopMediaStream,
  type CameraErrorInfo,
} from '@/features/attendance';
import {
  detectFastFaceFrame,
  extractFaceDescriptorFromInput,
  loadFastDetectorModels,
  preloadFaceModels,
} from '@/features/attendance/face-engine';
import { cn } from '@/lib/utils';
import { EmberParticleBurst } from './EmberParticleBurst';

type ScannerPhase =
  | 'initializing'
  | 'scanning'
  | 'submitting'
  | 'success'
  | 'queued_offline'
  | 'failed'
  | 'manual_submitted'
  | 'outside_geofence'
  | 'location_error'
  | 'camera_error';

interface QueuedOfflineResult {
  capturedAtIso: string;
  distanceMeters: number | null;
  queueCount: number;
}

interface CheckInSuccessResult {
  attendanceId: string;
  shiftCode: string;
  status: string;
  checkInTime: string;
  matchScore: number;
  distanceMeters?: number | null;
  photoSignedUrl: string | null;
  waitingForHandover: boolean;
}

interface CheckInFailureResult {
  error: string;
  matchScore?: number;
  threshold?: number;
  failedCount: number;
  canRequestManualReview: boolean;
  tips: string[];
}

interface FaceCheckInScannerProps {
  open: boolean;
  staffId?: string;
  geofence?: ShopGeofenceConfig;
  onClose: () => void;
  onSuccessComplete: () => void;
}

export function FaceCheckInScanner({
  open,
  staffId,
  geofence,
  onClose,
  onSuccessComplete,
}: FaceCheckInScannerProps) {
  const geofenceRef = useRef(geofence);
  const staffIdRef = useRef(staffId);
  const onSuccessCompleteRef = useRef(onSuccessComplete);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef(new LivenessTracker());
  const locationRef = useRef<DeviceCheckInLocation | null>(null);
  const locationPromiseRef = useRef<Promise<DeviceCheckInLocation> | null>(null);
  const sessionIdRef = useRef(0);
  const scanTimerRef = useRef<number | null>(null);
  const loopActiveRef = useRef(false);
  const extractingDescriptorRef = useRef(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    geofenceRef.current = geofence;
    staffIdRef.current = staffId;
    onSuccessCompleteRef.current = onSuccessComplete;
  }, [geofence, staffId, onSuccessComplete]);

  const [phase, setPhase] = useState<ScannerPhase>('initializing');
  const [statusPrompt, setStatusPrompt] = useState('Starting front camera & biometric engine...');
  const [livenessProgress, setLivenessProgress] = useState(10);
  const [faceDetected, setFaceDetected] = useState(false);
  const [blinkOk, setBlinkOk] = useState(false);
  const [turnOk, setTurnOk] = useState(false);
  const [cameraError, setCameraError] = useState<CameraErrorInfo | null>(null);
  const [locationError, setLocationError] = useState<LocationErrorInfo | null>(null);
  const [geofenceVerified, setGeofenceVerified] = useState(false);
  const [geofenceStatusText, setGeofenceStatusText] = useState<string | null>(null);
  const [geofenceBlockInfo, setGeofenceBlockInfo] = useState<{
    message: string;
    distanceMeters: number | null;
    maxRadiusMeters: number;
    shopLabel: string;
  } | null>(null);
  const [successResult, setSuccessResult] = useState<CheckInSuccessResult | null>(null);
  const [queuedOfflineResult, setQueuedOfflineResult] = useState<QueuedOfflineResult | null>(null);
  const [failureResult, setFailureResult] = useState<CheckInFailureResult | null>(null);
  const [manualNote, setManualNote] = useState('');
  const [manualPhotoUrl, setManualPhotoUrl] = useState<string | null>(null);
  const [submittingManual, setSubmittingManual] = useState(false);

  const teardownCamera = useCallback(() => {
    sessionIdRef.current += 1;
    loopActiveRef.current = false;
    extractingDescriptorRef.current = false;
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

  const submitAutomatedScan = useCallback(
    async (embedding: number[] | null, photoDataUrl: string) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setPhase('submitting');
      setStatusPrompt('Verifying face match...');

      const activeGeofence = geofenceRef.current;
      const activeStaffId = staffIdRef.current;
      const livenessProof = trackerRef.current.getProof();
      teardownCamera();

      try {
        let activeLocation = locationRef.current;
        if (
          activeGeofence?.geofenceEnabled &&
          (!activeLocation ||
            (activeLocation.capturedAtMs !== undefined &&
              Date.now() - activeLocation.capturedAtMs > 90_000))
        ) {
          try {
            activeLocation = locationPromiseRef.current
              ? await locationPromiseRef.current
              : await getCurrentDevicePosition();
            locationRef.current = activeLocation;
            locationPromiseRef.current = null;
          } catch (locErr) {
            setLocationError(mapLocationError(locErr));
            setPhase('location_error');
            return;
          }
        }

        if (activeGeofence?.geofenceEnabled) {
          const check = evaluateShopGeofence(activeGeofence, activeLocation, Date.now());
          if (!check.allowed) {
            triggerHaptic('warning');
            setGeofenceBlockInfo({
              message:
                check.reason ?? 'Attendance is only allowed inside the selected shop location.',
              distanceMeters: check.distanceMeters ?? null,
              maxRadiusMeters: activeGeofence.shopRadiusMeters,
              shopLabel: activeGeofence.shopLocationLabel || 'Shop Area',
            });
            setPhase('outside_geofence');
            return;
          }
        }

        const captureNonce =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const capturedAtMs = Date.now();
        const queueOfflineFallback = async () => {
          const resolvedStaffId = activeStaffId ?? getLocalOfflineContext()?.staffId;
          if (!resolvedStaffId) {
            throw new Error('Internet required for your first sign-in scan.');
          }
          const qRes = await enqueueOfflineCheckIn({
            queueId: captureNonce,
            staffId: resolvedStaffId,
            captureNonce,
            capturedAtMs,
            photoDataUrl,
            embedding,
            livenessProof,
            location: activeLocation ?? null,
            mode: 'live_fallback',
          });
          triggerHaptic('celebrate');
          const dist = activeGeofence?.geofenceEnabled
            ? (evaluateShopGeofence(activeGeofence, activeLocation, capturedAtMs).distanceMeters ??
              null)
            : null;
          setQueuedOfflineResult({
            capturedAtIso: new Date(capturedAtMs).toISOString(),
            distanceMeters: dist,
            queueCount: qRes.queueCount,
          });
          setPhase('queued_offline');
          onSuccessCompleteRef.current();
        };

        if ((typeof navigator !== 'undefined' && !navigator.onLine) || !embedding) {
          await queueOfflineFallback();
          return;
        }

        let res: Response;
        try {
          res = await fetch('/api/attendance/check-in', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              embedding,
              photoDataUrl,
              livenessProof,
              captureNonce,
              capturedAtMs,
              ...(activeLocation ? { location: activeLocation } : {}),
            }),
          });
        } catch {
          await queueOfflineFallback();
          return;
        }

        if (res.status >= 502 && res.status <= 504) {
          await queueOfflineFallback();
          return;
        }

        const payload = await res.json();

        if (res.ok && payload.matched) {
          triggerHaptic('celebrate');
          setSuccessResult({
            attendanceId: payload.attendanceId,
            shiftCode: payload.shiftCode,
            status: payload.status,
            checkInTime: payload.checkInTime,
            matchScore: payload.matchScore,
            distanceMeters:
              typeof payload.distanceMeters === 'number' ? payload.distanceMeters : null,
            photoSignedUrl: payload.photoSignedUrl ?? photoDataUrl,
            waitingForHandover: Boolean(payload.waitingForHandover),
          });
          setPhase('success');
          onSuccessCompleteRef.current();
          return;
        }

        if (payload.outsideGeofence) {
          triggerHaptic('warning');
          setGeofenceBlockInfo({
            message: payload.error ?? 'You must be inside the shop area to submit attendance.',
            distanceMeters:
              typeof payload.distanceMeters === 'number' ? payload.distanceMeters : null,
            maxRadiusMeters: payload.maxRadiusMeters ?? activeGeofence?.shopRadiusMeters ?? 50,
            shopLabel: activeGeofence?.shopLocationLabel || 'Shop Area',
          });
          setPhase('outside_geofence');
          return;
        }

        setManualPhotoUrl(photoDataUrl);
        setFailureResult({
          error: payload.error ?? 'Face did not verify cleanly.',
          matchScore: payload.matchScore,
          threshold: payload.threshold,
          failedCount: payload.failedCount ?? 1,
          canRequestManualReview: Boolean(payload.canRequestManualReview),
          tips: payload.tips ?? [
            'Move toward bright, even light.',
            'Keep your face centered inside the glowing fire ring.',
          ],
        });
        setPhase('failed');
      } catch (err) {
        setManualPhotoUrl(photoDataUrl);
        setFailureResult({
          error: err instanceof Error ? err.message : 'Network error during verification.',
          failedCount: 1,
          canRequestManualReview: false,
          tips: ['Check your mobile signal and tap Retry Scan.'],
        });
        setPhase('failed');
      } finally {
        submittingRef.current = false;
      }
    },
    [teardownCamera],
  );

  const startScannerSession = useCallback(async () => {
    teardownCamera();
    const activeSession = sessionIdRef.current;
    const activeGeofence = geofenceRef.current;
    trackerRef.current.reset();
    submittingRef.current = false;
    extractingDescriptorRef.current = false;
    locationRef.current = null;
    locationPromiseRef.current = null;

    setPhase('initializing');
    setCameraError(null);
    setLocationError(null);
    setGeofenceBlockInfo(null);
    setGeofenceVerified(false);
    setGeofenceStatusText(null);
    setSuccessResult(null);
    setQueuedOfflineResult(null);
    setFailureResult(null);
    setFaceDetected(false);
    setBlinkOk(false);
    setTurnOk(false);
    setLivenessProgress(18);
    setStatusPrompt('Opening front camera...');

    // Ensure full recognition net downloads in background without blocking camera preview.
    preloadFaceModels();

    if (activeGeofence?.geofenceEnabled) {
      if (activeGeofence.shopLatitude === null || activeGeofence.shopLongitude === null) {
        setGeofenceBlockInfo({
          message:
            'Shop Owner has not pinned the shop location on the map yet. Check-in is locked until shop coordinates are set.',
          distanceMeters: null,
          maxRadiusMeters: activeGeofence.shopRadiusMeters,
          shopLabel: activeGeofence.shopLocationLabel || 'Shop Area',
        });
        setPhase('outside_geofence');
        return;
      }

      setGeofenceStatusText('Checking shop location...');
      const locPromise = getCurrentDevicePosition();
      locationPromiseRef.current = locPromise;

      locPromise
        .then((livePos) => {
          if (sessionIdRef.current !== activeSession || submittingRef.current) return;
          const currentGeo = geofenceRef.current ?? activeGeofence;
          const check = evaluateShopGeofence(currentGeo, livePos, Date.now());
          if (!check.allowed) {
            teardownCamera();
            triggerHaptic('warning');
            setGeofenceBlockInfo({
              message:
                check.reason ?? 'Outside shop zone. Attendance is only allowed inside the shop.',
              distanceMeters: check.distanceMeters ?? null,
              maxRadiusMeters: currentGeo.shopRadiusMeters,
              shopLabel: currentGeo.shopLocationLabel || 'Shop Area',
            });
            setPhase('outside_geofence');
            return;
          }

          locationRef.current = livePos;
          locationPromiseRef.current = null;
          setGeofenceVerified(true);
          setGeofenceStatusText(
            `Shop Zone Verified · ${Math.round(check.distanceMeters ?? 0)}m (Max ${currentGeo.shopRadiusMeters}m)`,
          );
        })
        .catch((err) => {
          if (sessionIdRef.current !== activeSession || submittingRef.current) return;
          const msg = err instanceof Error ? err.message : String(err ?? '');
          locationPromiseRef.current = null;
          if (/PERMISSION_DENIED|MOCK_LOCATION|UNSUPPORTED|denied/i.test(msg)) {
            teardownCamera();
            setLocationError(mapLocationError(err));
            setPhase('location_error');
            return;
          }
          // Transient indoor GPS timeout should never interrupt an active face camera; re-acquired on submit.
          setGeofenceStatusText('GPS signal weak · will retry on check-in');
        });
    }

    try {
      const [stream] = await Promise.all([requestFrontCameraStream(), loadFastDetectorModels()]);
      if (sessionIdRef.current !== activeSession) {
        stopMediaStream(stream);
        return;
      }
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      // Wait briefly until first real video frame dimensions arrive (critical on Android WebView).
      if (video.readyState < 2 || video.videoWidth === 0) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            video.removeEventListener('loadeddata', finish);
            window.clearTimeout(fallbackTimer);
            resolve();
          };
          const fallbackTimer = window.setTimeout(finish, 900);
          video.addEventListener('loadeddata', finish, { once: true });
        });
      }

      if (sessionIdRef.current !== activeSession) {
        return;
      }

      setPhase('scanning');
      setStatusPrompt('Look naturally at the camera');
      loopActiveRef.current = true;

      const scanTick = async () => {
        if (
          !loopActiveRef.current ||
          submittingRef.current ||
          extractingDescriptorRef.current ||
          !videoRef.current
        ) {
          return;
        }

        try {
          const detected = await detectFastFaceFrame(videoRef.current);
          if (!loopActiveRef.current || submittingRef.current) return;

          if (!detected) {
            setFaceDetected(false);
            setStatusPrompt('Center your face inside the glowing ring');
            setLivenessProgress((prev) => Math.max(18, prev - 3));
          } else {
            setFaceDetected(true);
            const liveness = trackerRef.current.update(detected.pose);
            setBlinkOk(liveness.blinkDetected);
            setTurnOk(liveness.headTurnDetected);
            setLivenessProgress(liveness.progress);
            setStatusPrompt(liveness.prompt);

            if (liveness.passed && detected.detectionScore >= 0.42 && videoRef.current) {
              extractingDescriptorRef.current = true;
              loopActiveRef.current = false;

              const snapshotCanvas = captureVideoFrameCanvas(videoRef.current, 560);
              const photoDataUrl = canvasToJpegDataUrl(snapshotCanvas, 0.84);
              setLivenessProgress(100);
              setStatusPrompt('Face locked — capturing superfast!');

              let extractedEmbedding: number[] | null = null;
              try {
                const sample = await extractFaceDescriptorFromInput(snapshotCanvas);
                if (sample) {
                  extractedEmbedding = sample.embedding;
                }
              } catch {
                // Handled smoothly below: retry if online, or queue offline fallback.
              }

              if (sessionIdRef.current !== activeSession) return;

              if (extractedEmbedding) {
                await submitAutomatedScan(extractedEmbedding, photoDataUrl);
                return;
              }

              if (typeof navigator !== 'undefined' && !navigator.onLine) {
                await submitAutomatedScan(null, photoDataUrl);
                return;
              }

              // Motion blur or edge crop on locked frame: resume instant tracking immediately.
              extractingDescriptorRef.current = false;
              loopActiveRef.current = true;
            }
          }
        } catch {
          extractingDescriptorRef.current = false;
          // Skip transient video frame glitch and continue polling
        }

        if (loopActiveRef.current && !submittingRef.current && !extractingDescriptorRef.current) {
          scanTimerRef.current = window.setTimeout(scanTick, 25);
        }
      };

      scanTimerRef.current = window.setTimeout(scanTick, 40);
    } catch (err) {
      teardownCamera();
      setCameraError(mapCameraError(err));
      setPhase('camera_error');
    }
  }, [submitAutomatedScan, teardownCamera]);

  useEffect(() => {
    if (!open) {
      teardownCamera();
      return;
    }
    void startScannerSession();
    return () => {
      teardownCamera();
    };
  }, [open, startScannerSession, teardownCamera]);

  const handleManualReviewSubmit = async () => {
    if (!manualPhotoUrl) return;
    setSubmittingManual(true);

    try {
      let activeLocation = locationRef.current;
      if (geofence?.geofenceEnabled) {
        activeLocation = await getCurrentDevicePosition();
        locationRef.current = activeLocation;
        const check = evaluateShopGeofence(geofence, activeLocation, Date.now());
        if (!check.allowed) {
          setGeofenceBlockInfo({
            message: check.reason ?? 'You must be inside the shop area to submit attendance.',
            distanceMeters: check.distanceMeters ?? null,
            maxRadiusMeters: geofence.shopRadiusMeters,
            shopLabel: geofence.shopLocationLabel || 'Shop Area',
          });
          setPhase('outside_geofence');
          return;
        }
      }

      const res = await fetch('/api/attendance/manual-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoDataUrl: manualPhotoUrl,
          note: manualNote,
          ...(activeLocation ? { location: activeLocation } : {}),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Failed to submit manual review.');
      }
      setPhase('manual_submitted');
      onSuccessComplete();
    } catch (err) {
      setFailureResult((prev) =>
        prev
          ? {
              ...prev,
              error: err instanceof Error ? err.message : 'Manual review failed.',
            }
          : null,
      );
    } finally {
      setSubmittingManual(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Automated Face Check-In"
      className="fixed inset-0 z-[90] flex flex-col bg-[#0A0706] text-[#FFF7F2]"
    >
      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between border-b border-white/[0.08] bg-[#0A0706]/85 px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF6A1A]/18 text-[#FFB347]">
            <Flame className="h-4 w-4" />
          </span>
          <div>
            <p className="font-display text-sm font-bold text-[#FFF7F2]">
              Oida Oiday Face Check-In
            </p>
            <p className="text-[11px] text-[#9B8A82]">Automatic liveness &amp; biometric match</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            teardownCamera();
            onClose();
          }}
          aria-label="Close scanner"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-[#D7C7BF] transition hover:border-[#FF6A1A]/50 hover:text-[#FFF7F2]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Main Viewport */}
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6">
        {(phase === 'initializing' || phase === 'scanning' || phase === 'submitting') && (
          <div className="flex w-full max-w-md flex-col items-center space-y-6">
            {/* 3D-Styled Scanning Ring & Camera Viewport */}
            <div className="relative flex h-80 w-72 items-center justify-center sm:h-96 sm:w-80">
              {/* Animated fire conic progress ring */}
              <div
                aria-hidden="true"
                className={cn(
                  'absolute inset-0 rounded-[46%] p-[3px] transition-all duration-300',
                  faceDetected
                    ? 'shadow-[0_0_52px_rgba(255,106,26,0.58)]'
                    : 'shadow-[0_0_24px_rgba(255,106,26,0.22)]',
                )}
                style={{
                  background: `conic-gradient(#FFB347 ${livenessProgress * 3.6}deg, rgba(255,106,26,0.16) 0deg)`,
                }}
              >
                <div className="h-full w-full rounded-[45%] bg-[#0A0706]" />
              </div>

              {/* Live mirrored front video */}
              <div className="relative h-[calc(100%-14px)] w-[calc(100%-14px)] overflow-hidden rounded-[44%] border border-[#FF6A1A]/30 bg-[#140F0D]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full -scale-x-100 object-cover"
                />

                {/* Scanning horizontal laser sweep */}
                {phase === 'scanning' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 animate-pulse bg-gradient-to-r from-transparent via-[#FFB347] to-transparent opacity-80"
                  />
                )}

                {phase !== 'scanning' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 backdrop-blur-sm">
                    <Flame className="h-9 w-9 animate-pulse text-[#FF6A1A]" />
                    <p className="mt-2 text-xs font-medium text-[#FFF7F2]">
                      {phase === 'initializing' ? 'Starting Camera...' : 'Verifying on Server...'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Live Status & Liveness Indicators */}
            <div className="w-full space-y-3 text-center">
              <p className="font-display text-base font-semibold text-[#FFF7F2]">{statusPrompt}</p>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <Badge variant={faceDetected ? 'on_duty' : 'neutral'} pulse={faceDetected}>
                  {faceDetected ? 'Face Locked' : 'Looking for Face'}
                </Badge>
                <Badge
                  variant={blinkOk || turnOk ? 'approved' : 'waiting'}
                  icon={<Eye className="h-3 w-3" />}
                >
                  {blinkOk ? 'Blink Verified' : turnOk ? 'Motion Verified' : 'Fast Auto-Lock'}
                </Badge>
                {geofenceStatusText && (
                  <Badge
                    variant={geofenceVerified ? 'approved' : 'waiting'}
                    icon={<MapPin className="h-3 w-3" />}
                  >
                    {geofenceStatusText}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        )}

        {phase === 'success' && successResult && (
          <div className="relative w-full max-w-md">
            <GlassCard variant="ember" animatedBorder className="relative space-y-5 text-center">
              <EmberParticleBurst />

              <div className="relative z-10 flex flex-col items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/18 text-emerald-300">
                  <CheckCircle2 className="h-8 w-8" />
                </div>

                <div>
                  <Badge variant={successResult.waitingForHandover ? 'waiting' : 'on_duty'} pulse>
                    {successResult.waitingForHandover
                      ? `Shift ${successResult.shiftCode} · Waiting Handover Approval`
                      : `Shift ${successResult.shiftCode} · On Duty`}
                  </Badge>
                  <h2 className="mt-2 font-display text-2xl font-bold text-[#FFF7F2]">
                    Check-In Verified
                  </h2>
                </div>

                {successResult.photoSignedUrl && (
                  <div className="overflow-hidden rounded-2xl border border-[#FF6A1A]/40 bg-[#140F0D] p-1 shadow-[0_0_30px_-8px_rgba(255,106,26,0.5)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={successResult.photoSignedUrl}
                      alt="Verified check-in frame"
                      className="h-36 w-36 rounded-xl -scale-x-100 object-cover"
                    />
                  </div>
                )}

                <div className="grid w-full grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-[#0A0706]/60 p-3.5 text-left">
                  <div>
                    <p className="text-[11px] text-[#9B8A82]">Server Time (Dhaka)</p>
                    <p className="font-mono text-base font-bold text-[#FFB347]">
                      {formatInTimeZone(
                        new Date(successResult.checkInTime),
                        SHOP_TIMEZONE,
                        'HH:mm:ss',
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#9B8A82]">Face Match Score</p>
                    <p className="font-mono text-base font-bold text-emerald-300">
                      {(successResult.matchScore * 100).toFixed(1)}%
                      {successResult.distanceMeters !== null &&
                        successResult.distanceMeters !== undefined && (
                          <span className="ml-1.5 text-xs text-[#D7C7BF]">
                            ({Math.round(successResult.distanceMeters)}m)
                          </span>
                        )}
                    </p>
                  </div>
                </div>

                <GlowButton
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() => {
                    onClose();
                  }}
                >
                  Back to Staff Portal
                </GlowButton>
              </div>
            </GlassCard>
          </div>
        )}

        {phase === 'queued_offline' && queuedOfflineResult && (
          <div className="relative w-full max-w-md">
            <GlassCard variant="ember" animatedBorder className="relative space-y-4 text-center">
              <div className="relative z-10 flex flex-col items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FFB347]/45 bg-[#FF6A1A]/18 text-[#FFB347]">
                  <CheckCircle2 className="h-8 w-8" />
                </div>

                <div>
                  <Badge variant="waiting" pulse>
                    Saved Offline · Waiting for Internet ({queuedOfflineResult.queueCount} queued)
                  </Badge>
                  <h2 className="mt-2 font-display text-2xl font-bold text-[#FFF7F2]">
                    Check-In Locked Offline
                  </h2>
                  <p className="mt-1 text-xs text-[#D7C7BF]">
                    Your selfie and exact shop time are saved safely. Oida Oiday will upload them
                    automatically as soon as mobile data or Wi-Fi connects.
                  </p>
                </div>

                <div className="grid w-full grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-[#0A0706]/60 p-3.5 text-left">
                  <div>
                    <p className="text-[11px] text-[#9B8A82]">Captured Time (Dhaka)</p>
                    <p className="font-mono text-base font-bold text-[#FFB347]">
                      {formatInTimeZone(
                        new Date(queuedOfflineResult.capturedAtIso),
                        SHOP_TIMEZONE,
                        'HH:mm:ss',
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#9B8A82]">Shop GPS Distance</p>
                    <p className="font-mono text-base font-bold text-emerald-300">
                      {queuedOfflineResult.distanceMeters !== null
                        ? `${Math.round(queuedOfflineResult.distanceMeters)}m`
                        : 'Verified'}
                    </p>
                  </div>
                </div>

                <GlowButton variant="primary" size="lg" fullWidth onClick={onClose}>
                  Back to Staff Portal
                </GlowButton>
              </div>
            </GlassCard>
          </div>
        )}

        {phase === 'failed' && failureResult && (
          <div className="w-full max-w-md space-y-4">
            <GlassCard
              variant="elevated"
              className="space-y-4 border-[#E5231B]/45 bg-gradient-to-b from-[#2A1010]/70 to-[#140F0D]/95"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5231B]/40 bg-[#E5231B]/18 text-[#FF6B6B]">
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-[#FFF7F2]">
                    Scan Did Not Match
                  </h2>
                  <p className="mt-0.5 text-xs text-[#D7C7BF]">{failureResult.error}</p>
                </div>
              </div>

              {failureResult.matchScore !== undefined && failureResult.threshold !== undefined && (
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0A0706]/60 px-3.5 py-2.5 text-xs">
                  <span className="text-[#9B8A82]">
                    Score:{' '}
                    <strong className="text-[#FF6B6B]">
                      {(failureResult.matchScore * 100).toFixed(1)}%
                    </strong>
                  </span>
                  <span className="text-[#9B8A82]">
                    Required:{' '}
                    <strong className="text-[#FFB347]">
                      {(failureResult.threshold * 100).toFixed(0)}%
                    </strong>
                  </span>
                </div>
              )}

              <ul className="space-y-1.5 rounded-xl border border-white/[0.07] bg-[#0A0706]/50 p-3 text-xs text-[#D7C7BF]">
                {failureResult.tips.map((tip, idx) => (
                  <li key={idx}>• {tip}</li>
                ))}
              </ul>

              <GlowButton
                variant="primary"
                size="lg"
                fullWidth
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={startScannerSession}
              >
                Retry Automated Face Scan
              </GlowButton>

              {failureResult.canRequestManualReview && manualPhotoUrl && (
                <div className="space-y-3 border-t border-white/10 pt-4">
                  <Badge variant="waiting">
                    {failureResult.failedCount} failed attempts · Fallback unlocked
                  </Badge>
                  <p className="text-xs text-[#D7C7BF]">
                    Send this captured photo to the Shop Owner for manual attendance approval:
                  </p>
                  <Input
                    label="Optional Note for Admin"
                    placeholder="e.g., Shop front light is dim today"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                  />
                  <GlowButton
                    variant="gold"
                    size="md"
                    fullWidth
                    loading={submittingManual}
                    leftIcon={<Send className="h-4 w-4" />}
                    onClick={handleManualReviewSubmit}
                  >
                    Send Manual Review Request
                  </GlowButton>
                </div>
              )}
            </GlassCard>
          </div>
        )}

        {phase === 'manual_submitted' && (
          <GlassCard variant="ember" className="w-full max-w-md space-y-4 text-center">
            <Badge variant="waiting" pulse>
              Pending Admin Review
            </Badge>
            <h2 className="font-display text-xl font-bold text-[#FFF7F2]">Manual Check-In Sent</h2>
            <p className="text-xs leading-relaxed text-[#D7C7BF]">
              Your captured photo and server timestamp were sent to the Shop Owner. The Admin Panel
              will update as soon as it is approved.
            </p>
            <GlowButton variant="primary" size="md" fullWidth onClick={onClose}>
              Return to Staff Portal
            </GlowButton>
          </GlassCard>
        )}

        {phase === 'outside_geofence' && geofenceBlockInfo && (
          <GlassCard variant="elevated" className="w-full max-w-md space-y-4 border-[#E5231B]/50">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E5231B]/18 text-[#FF6B6B]">
                <MapPinOff className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-[#FFF7F2]">
                  Outside Shop Boundary
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#D7C7BF]">
                  {geofenceBlockInfo.message}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#0A0706]/65 p-3 text-xs">
              <div>
                <p className="text-[11px] text-[#9B8A82]">Your Distance</p>
                <p className="font-mono text-sm font-bold text-[#FF6B6B]">
                  {geofenceBlockInfo.distanceMeters !== null
                    ? `${Math.round(geofenceBlockInfo.distanceMeters)}m away`
                    : 'Not inside shop'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#9B8A82]">Allowed Shop Zone</p>
                <p className="font-mono text-sm font-bold text-[#FFB347]">
                  Within {geofenceBlockInfo.maxRadiusMeters}m
                </p>
              </div>
            </div>

            <div className="flex gap-2.5">
              <GlowButton variant="ghost" size="md" onClick={onClose}>
                Cancel
              </GlowButton>
              <GlowButton
                variant="primary"
                size="md"
                fullWidth
                leftIcon={<LocateFixed className="h-4 w-4" />}
                onClick={startScannerSession}
              >
                Re-check Inside Shop
              </GlowButton>
            </div>
          </GlassCard>
        )}

        {phase === 'location_error' && locationError && (
          <GlassCard variant="elevated" className="w-full max-w-md space-y-4 border-amber-400/45">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/18 text-amber-300">
                <LocateFixed className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-[#FFF7F2]">
                  {locationError.title}
                </h2>
                <p className="mt-1 text-xs text-[#D7C7BF]">{locationError.message}</p>
              </div>
            </div>

            <ul className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0A0706]/60 p-3 text-xs text-[#D7C7BF]">
              {locationError.tips.map((tip, i) => (
                <li key={i}>• {tip}</li>
              ))}
            </ul>

            <div className="flex gap-2.5">
              <GlowButton variant="ghost" size="md" onClick={onClose}>
                Cancel
              </GlowButton>
              <GlowButton
                variant="primary"
                size="md"
                fullWidth
                leftIcon={<LocateFixed className="h-4 w-4" />}
                onClick={startScannerSession}
              >
                Re-check Location
              </GlowButton>
            </div>
          </GlassCard>
        )}

        {phase === 'camera_error' && cameraError && (
          <GlassCard variant="elevated" className="w-full max-w-md space-y-4 border-[#E5231B]/45">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E5231B]/18 text-[#FF6B6B]">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-[#FFF7F2]">
                  {cameraError.title}
                </h2>
                <p className="mt-1 text-xs text-[#D7C7BF]">{cameraError.message}</p>
              </div>
            </div>

            <ul className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0A0706]/60 p-3 text-xs text-[#D7C7BF]">
              {cameraError.tips.map((tip, i) => (
                <li key={i}>• {tip}</li>
              ))}
            </ul>

            <div className="flex gap-2.5">
              <GlowButton variant="ghost" size="md" onClick={onClose}>
                Cancel
              </GlowButton>
              <GlowButton
                variant="primary"
                size="md"
                fullWidth
                leftIcon={<Camera className="h-4 w-4" />}
                onClick={startScannerSession}
              >
                Retry Camera
              </GlowButton>
            </div>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
