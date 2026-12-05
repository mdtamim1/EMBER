import { describe, expect, it } from 'vitest';
import {
  buildFaceEnrollmentPayload,
  compareProbeAgainstEnrollment,
  cosineSimilarity,
  EMBEDDING_DIMENSION,
  normalizeEmbedding,
} from '../biometrics';
import { computeEyeAspectRatio, LivenessTracker } from '../liveness';

function makeVector(seed: number, angleShift = 0): number[] {
  const vec = new Array<number>(EMBEDDING_DIMENSION);
  for (let i = 0; i < EMBEDDING_DIMENSION; i += 1) {
    vec[i] = Math.sin((i + 1) * seed + angleShift * 0.05) + Math.cos(i * 0.37 * seed);
  }
  return normalizeEmbedding(vec);
}

describe('Face biometric vector math', () => {
  it('builds 5-angle enrollment payload and rejects identical vectors', () => {
    const same = makeVector(1.23);
    expect(() =>
      buildFaceEnrollmentPayload([
        { angle: 'center', embedding: same },
        { angle: 'left', embedding: same },
        { angle: 'right', embedding: same },
        { angle: 'up', embedding: same },
        { angle: 'down', embedding: same },
      ]),
    ).toThrow(/identical/i);

    const valid = buildFaceEnrollmentPayload([
      { angle: 'center', embedding: makeVector(1.23, 0) },
      { angle: 'left', embedding: makeVector(1.23, 0.8) },
      { angle: 'right', embedding: makeVector(1.23, -0.8) },
      { angle: 'up', embedding: makeVector(1.23, 0.4) },
      { angle: 'down', embedding: makeVector(1.23, -0.4) },
    ]);

    expect(valid.samples).toHaveLength(5);
    expect(valid.centroid).toHaveLength(EMBEDDING_DIMENSION);
  });

  it('matches same-person probe cleanly and rejects different-person probe', () => {
    const enrolled = buildFaceEnrollmentPayload([
      { angle: 'center', embedding: makeVector(2.1, 0) },
      { angle: 'left', embedding: makeVector(2.1, 0.7) },
      { angle: 'right', embedding: makeVector(2.1, -0.7) },
      { angle: 'up', embedding: makeVector(2.1, 0.3) },
      { angle: 'down', embedding: makeVector(2.1, -0.3) },
    ]);

    const samePersonProbe = makeVector(2.1, 0.15);
    const strangerProbe = makeVector(7.85, 0);

    const sameResult = compareProbeAgainstEnrollment(samePersonProbe, enrolled);
    const strangerResult = compareProbeAgainstEnrollment(strangerProbe, enrolled);

    expect(sameResult.score).toBeGreaterThan(0.95);
    expect(strangerResult.score).toBeLessThan(0.65);
    expect(cosineSimilarity(samePersonProbe, enrolled.centroid)).toBeGreaterThan(0.95);
  });
});

describe('Liveness EAR blink & head-turn tracker', () => {
  it('detects blink + subtle motion and blocks static photo', () => {
    const openEye = [
      { x: 0, y: 10 },
      { x: 3, y: 6 },
      { x: 7, y: 6 },
      { x: 10, y: 10 },
      { x: 7, y: 14 },
      { x: 3, y: 14 },
    ];
    expect(computeEyeAspectRatio(openEye)).toBeGreaterThan(0.3);

    const tracker = new LivenessTracker();
    // Static photo frames -> no blink, no yaw change, no motion
    for (let i = 0; i < 6; i += 1) {
      const snap = tracker.update(
        {
          yawRatio: 0.01,
          pitchRatio: 0.38,
          leftEar: 0.32,
          rightEar: 0.32,
          avgEar: 0.32,
          centerX: 200,
          centerY: 200,
        },
        1000 + i * 120,
      );
      expect(snap.passed).toBe(false);
    }

    // Real human blinks and moves slightly
    tracker.update(
      {
        yawRatio: 0.03,
        pitchRatio: 0.38,
        leftEar: 0.14,
        rightEar: 0.14,
        avgEar: 0.14,
        centerX: 204,
        centerY: 202,
      },
      1800,
    );
    const finalSnap = tracker.update(
      {
        yawRatio: 0.02,
        pitchRatio: 0.38,
        leftEar: 0.32,
        rightEar: 0.32,
        avgEar: 0.32,
        centerX: 208,
        centerY: 204,
      },
      2000,
    );
    expect(finalSnap.blinkDetected).toBe(true);
    expect(finalSnap.passed).toBe(true);
  });

  it('unlocks superfast on live 3D micro-motion and steady blinks while blocking wobbled flat photos', () => {
    // 1. Hand-wobbled flat photo: center moves, but EAR / yaw / pitch stay flat -> blocked
    const flatWobbleTracker = new LivenessTracker();
    let wobbleSnap = flatWobbleTracker.update(
      {
        yawRatio: 0.01,
        pitchRatio: 0.38,
        leftEar: 0.31,
        rightEar: 0.31,
        avgEar: 0.31,
        centerX: 200,
        centerY: 200,
      },
      1000,
    );
    for (let i = 1; i <= 6; i += 1) {
      wobbleSnap = flatWobbleTracker.update(
        {
          yawRatio: 0.012,
          pitchRatio: 0.382,
          leftEar: 0.31,
          rightEar: 0.31,
          avgEar: 0.31,
          centerX: 200 + i * 2,
          centerY: 200 + (i % 2),
        },
        1000 + i * 60,
      );
      expect(wobbleSnap.passed).toBe(false);
    }

    // 2. Superfast live human natural look (~240ms across 5 high-FPS frames)
    const fastTracker = new LivenessTracker();
    const fastFrames = [
      { yawRatio: 0.01, pitchRatio: 0.38, avgEar: 0.31, centerX: 200, centerY: 200, t: 1000 },
      { yawRatio: 0.025, pitchRatio: 0.385, avgEar: 0.3, centerX: 200.6, centerY: 200.2, t: 1055 },
      { yawRatio: 0.045, pitchRatio: 0.39, avgEar: 0.282, centerX: 201.3, centerY: 200.5, t: 1110 },
      {
        yawRatio: 0.062,
        pitchRatio: 0.395,
        avgEar: 0.295,
        centerX: 201.8,
        centerY: 200.8,
        t: 1170,
      },
      {
        yawRatio: 0.072,
        pitchRatio: 0.392,
        avgEar: 0.312,
        centerX: 202.4,
        centerY: 201.0,
        t: 1225,
      },
    ];
    let fastSnap;
    for (const f of fastFrames) {
      fastSnap = fastTracker.update(
        {
          yawRatio: f.yawRatio,
          pitchRatio: f.pitchRatio,
          leftEar: f.avgEar,
          rightEar: f.avgEar,
          avgEar: f.avgEar,
          centerX: f.centerX,
          centerY: f.centerY,
        },
        f.t,
      );
    }
    expect(fastSnap?.passed).toBe(true);
    expect(fastTracker.getProof(1225).microMotionDetected).toBe(true);

    // 3. Steady desk stand blink (very low XY center drift) still passes cleanly
    const standTracker = new LivenessTracker();
    const standFrames = [
      { avgEar: 0.29, t: 1000 },
      { avgEar: 0.21, t: 1060 },
      { avgEar: 0.28, t: 1120 },
      { avgEar: 0.29, t: 1180 },
    ];
    let standSnap;
    for (const f of standFrames) {
      standSnap = standTracker.update(
        {
          yawRatio: 0.01,
          pitchRatio: 0.38,
          leftEar: f.avgEar,
          rightEar: f.avgEar,
          avgEar: f.avgEar,
          centerX: 200,
          centerY: 200,
        },
        f.t,
      );
    }
    expect(standSnap?.blinkDetected).toBe(true);
    expect(standSnap?.passed).toBe(true);
  });
});
