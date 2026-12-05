import type { FaceAngle } from './biometrics';

export interface Point2D {
  x: number;
  y: number;
}

export interface HeadPoseMetrics {
  yawRatio: number; // < -0.15 left, > +0.15 right (camera coordinates)
  pitchRatio: number; // ~0.34-0.44 neutral; lower = up, higher = down
  leftEar: number;
  rightEar: number;
  avgEar: number;
  centerX: number;
  centerY: number;
}

export interface LivenessSnapshot {
  passed: boolean;
  blinkDetected: boolean;
  headTurnDetected: boolean;
  motionDetected: boolean;
  sampleFrames: number;
  durationMs: number;
  progress: number;
  prompt: string;
}

export interface LivenessProofPayload {
  blinkDetected: boolean;
  headTurnDetected: boolean;
  microMotionDetected?: boolean;
  motionVariance: number;
  sampleFrames: number;
  durationMs: number;
}

function distance2D(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Eye Aspect Ratio (EAR) from 6 eye contour points (36..41 or 42..47).
 */
export function computeEyeAspectRatio(eye: Point2D[]): number {
  if (eye.length !== 6) {
    throw new Error('Expected 6 eye landmark points.');
  }
  const verticalA = distance2D(eye[1], eye[5]);
  const verticalB = distance2D(eye[2], eye[4]);
  const horizontal = distance2D(eye[0], eye[3]);
  if (horizontal < 1e-5) return 0;
  return (verticalA + verticalB) / (2 * horizontal);
}

/**
 * Computes yaw/pitch proxy and EAR metrics from 68-point face landmarks.
 */
export function computeHeadPoseMetrics(landmarks: Point2D[]): HeadPoseMetrics {
  if (landmarks.length < 68) {
    throw new Error('Expected at least 68 facial landmarks.');
  }

  const leftEye = landmarks.slice(36, 42);
  const rightEye = landmarks.slice(42, 48);
  const leftEar = computeEyeAspectRatio(leftEye);
  const rightEar = computeEyeAspectRatio(rightEye);
  const avgEar = (leftEar + rightEar) / 2;

  const leftJaw = landmarks[0];
  const rightJaw = landmarks[16];
  const chin = landmarks[8];
  const noseTip = landmarks[30];

  const midJawX = (leftJaw.x + rightJaw.x) / 2;
  const halfJawWidth = Math.max(1, Math.abs(rightJaw.x - leftJaw.x) / 2);
  const yawRatio = (noseTip.x - midJawX) / halfJawWidth;

  const eyeCenterY = (leftEye[0].y + rightEye[3].y) / 2;
  const faceHeight = Math.max(1, chin.y - eyeCenterY);
  const pitchRatio = (noseTip.y - eyeCenterY) / faceHeight;

  return {
    yawRatio,
    pitchRatio,
    leftEar,
    rightEar,
    avgEar,
    centerX: noseTip.x,
    centerY: noseTip.y,
  };
}

export const ANGLE_GUIDE_LABELS: Record<FaceAngle, { title: string; instruction: string }> = {
  center: { title: 'Front Center', instruction: 'Look straight into the glowing ring' },
  left: { title: 'Left Profile', instruction: 'Turn your head gently to the left' },
  right: { title: 'Right Profile', instruction: 'Turn your head gently to the right' },
  up: { title: 'Tilt Up', instruction: 'Lift your chin slightly upward' },
  down: { title: 'Tilt Down', instruction: 'Lower your chin slightly downward' },
};

/**
 * Matches pose against guided 5-angle enrollment targets.
 * Note: front-facing video is mirrored in CSS, so yaw thresholds accommodate both directions cleanly.
 */
export function matchesTargetAngle(pose: HeadPoseMetrics, target: FaceAngle): boolean {
  switch (target) {
    case 'center':
      return Math.abs(pose.yawRatio) <= 0.14 && pose.pitchRatio >= 0.3 && pose.pitchRatio <= 0.48;
    case 'left':
      return pose.yawRatio <= -0.17 || pose.yawRatio >= 0.17;
    case 'right':
      return pose.yawRatio >= 0.17 || pose.yawRatio <= -0.17;
    case 'up':
      return pose.pitchRatio <= 0.32 && Math.abs(pose.yawRatio) <= 0.24;
    case 'down':
      return pose.pitchRatio >= 0.45 && Math.abs(pose.yawRatio) <= 0.24;
  }
}

/**
 * Stateful anti-spoof liveness tracker verifying natural blink or head-turn + subtle 3D motion.
 */
export class LivenessTracker {
  private startedAt = 0;
  private frames = 0;
  private openEarBaseline = 0;
  private minEarSeen = 1;
  private maxEarSeen = 0;
  private sawBlinkDip = false;
  private blinkDetected = false;
  private minYaw = 1;
  private maxYaw = -1;
  private minPitch = 1;
  private maxPitch = -1;
  private headTurnDetected = false;
  private microMotionDetected = false;
  private centers: Point2D[] = [];

  reset() {
    this.startedAt = 0;
    this.frames = 0;
    this.openEarBaseline = 0;
    this.minEarSeen = 1;
    this.maxEarSeen = 0;
    this.sawBlinkDip = false;
    this.blinkDetected = false;
    this.minYaw = 1;
    this.maxYaw = -1;
    this.minPitch = 1;
    this.maxPitch = -1;
    this.headTurnDetected = false;
    this.microMotionDetected = false;
    this.centers = [];
  }

  update(pose: HeadPoseMetrics, nowMs = Date.now()): LivenessSnapshot {
    if (this.startedAt === 0) {
      this.startedAt = nowMs;
    }
    this.frames += 1;
    this.centers.push({ x: pose.centerX, y: pose.centerY });
    if (this.centers.length > 24) {
      this.centers.shift();
    }

    // Track rolling open-eye baseline
    if (this.openEarBaseline === 0) {
      this.openEarBaseline = Math.max(0.2, pose.avgEar);
    } else if (pose.avgEar > this.openEarBaseline * 0.9) {
      this.openEarBaseline = this.openEarBaseline * 0.8 + pose.avgEar * 0.2;
    }

    this.minEarSeen = Math.min(this.minEarSeen, pose.avgEar);
    this.maxEarSeen = Math.max(this.maxEarSeen, pose.avgEar);
    const dipThreshold = Math.min(0.25, Math.max(0.17, this.openEarBaseline * 0.84));
    if (
      pose.avgEar <= dipThreshold ||
      (this.frames >= 2 && this.maxEarSeen - pose.avgEar >= 0.045)
    ) {
      this.sawBlinkDip = true;
    } else if (
      this.sawBlinkDip &&
      (pose.avgEar >= this.openEarBaseline * 0.86 || pose.avgEar - this.minEarSeen >= 0.025)
    ) {
      this.blinkDetected = true;
    }

    // Track natural head turn / nod excursion
    this.minYaw = Math.min(this.minYaw, pose.yawRatio);
    this.maxYaw = Math.max(this.maxYaw, pose.yawRatio);
    this.minPitch = Math.min(this.minPitch, pose.pitchRatio);
    this.maxPitch = Math.max(this.maxPitch, pose.pitchRatio);
    const yawExcursion = Math.max(0, this.maxYaw - this.minYaw);
    const pitchExcursion = Math.max(0, this.maxPitch - this.minPitch);
    const earExcursion = Math.max(0, this.maxEarSeen - this.minEarSeen);

    if (yawExcursion >= 0.12 || pitchExcursion >= 0.08) {
      this.headTurnDetected = true;
    }

    const motionVariance = this.computeMotionSpread();
    const durationMs = Math.max(0, nowMs - this.startedAt);
    const has3DFacialDynamic =
      earExcursion >= 0.022 || yawExcursion >= 0.05 || pitchExcursion >= 0.04;

    if (this.frames >= 4 && durationMs >= 160 && motionVariance >= 0.22 && has3DFacialDynamic) {
      this.microMotionDetected = true;
    }

    const motionDetected =
      this.frames >= 3 &&
      (motionVariance >= 0.22 ||
        earExcursion >= 0.04 ||
        yawExcursion >= 0.12 ||
        pitchExcursion >= 0.08);
    const challengePassed = this.blinkDetected || this.headTurnDetected || this.microMotionDetected;
    const passed = challengePassed && motionDetected && this.frames >= 4;

    let progress = 28;
    if (this.frames >= 2) progress = 52;
    if (motionDetected) progress = 76;
    if (challengePassed) progress = 94;
    if (passed) progress = 100;

    const prompt = passed
      ? 'Face locked — submitting superfast!'
      : challengePassed
        ? 'Locking crisp biometric frame...'
        : 'Look naturally at the camera';

    return {
      passed,
      blinkDetected: this.blinkDetected,
      headTurnDetected: this.headTurnDetected,
      motionDetected,
      sampleFrames: this.frames,
      durationMs,
      progress,
      prompt,
    };
  }

  getProof(nowMs = Date.now()): LivenessProofPayload {
    return {
      blinkDetected: this.blinkDetected,
      headTurnDetected: this.headTurnDetected,
      microMotionDetected: this.microMotionDetected,
      motionVariance: Number(this.computeMotionSpread().toFixed(3)),
      sampleFrames: this.frames,
      durationMs: this.startedAt > 0 ? Math.max(0, nowMs - this.startedAt) : 0,
    };
  }

  private computeMotionSpread(): number {
    if (this.centers.length < 3) return 0;
    let total = 0;
    for (let i = 1; i < this.centers.length; i += 1) {
      total += distance2D(this.centers[i - 1], this.centers[i]);
    }
    return total / (this.centers.length - 1);
  }
}
