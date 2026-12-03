import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildFaceEnrollmentPayload,
  EMBEDDING_DIMENSION,
  FACE_ANGLES,
} from '@/features/attendance/biometrics';
import { toPersistentCookieOptions } from '@/lib/supabase/server';
import {
  deserializeEnrollmentFromStorage,
  serializeEnrollmentForStorage,
} from '@/server/biometrics';
import {
  consumeRateLimit,
  hashStaffPin,
  isAuthorizedCronRequest,
  resetRateLimitStore,
  verifyBiometricCaptureFreshness,
  verifyStaffPin,
} from '../security';

describe('server/security PIN hashing', () => {
  it('hashes and verifies a valid 4-6 digit PIN with unique salts', () => {
    const hash1 = hashStaffPin('4829');
    const hash2 = hashStaffPin('4829');

    expect(hash1).toMatch(/^scrypt:[a-f0-9]+:[a-f0-9]+$/);
    expect(hash1).not.toBe(hash2);
    expect(verifyStaffPin('4829', hash1)).toBe(true);
    expect(verifyStaffPin('4829', hash2)).toBe(true);
    expect(verifyStaffPin('9999', hash1)).toBe(false);
    expect(verifyStaffPin('123456', hashStaffPin('123456'))).toBe(true);
  });

  it('rejects malformed PINs and malformed stored hashes safely', () => {
    expect(() => hashStaffPin('12')).toThrow();
    expect(() => hashStaffPin('12ab')).toThrow();
    expect(verifyStaffPin('4829', null)).toBe(false);
    expect(verifyStaffPin('4829', 'plain:abc:def')).toBe(false);
  });
});

describe('server/security cron secret & rate limiter & replay freshness', () => {
  const originalCronSecret = process.env.CRON_SECRET;
  const originalEncryptionKey = process.env.FACE_EMBEDDING_ENCRYPTION_KEY;

  afterEach(() => {
    resetRateLimitStore();
    process.env.CRON_SECRET = originalCronSecret;
    process.env.FACE_EMBEDDING_ENCRYPTION_KEY = originalEncryptionKey;
  });

  it('validates CRON_SECRET safely via bearer or custom header', () => {
    process.env.CRON_SECRET = 'ember-prod-cron-secret-key';

    const validBearer = new Request('https://ember.example/api/shifts/auto-close', {
      headers: { Authorization: 'Bearer ember-prod-cron-secret-key' },
    });
    const validCustom = new Request('https://ember.example/api/shifts/auto-close', {
      headers: { 'x-cron-secret': 'ember-prod-cron-secret-key' },
    });
    const badSecret = new Request('https://ember.example/api/shifts/auto-close', {
      headers: { Authorization: 'Bearer wrong-secret' },
    });

    expect(isAuthorizedCronRequest(validBearer)).toBe(true);
    expect(isAuthorizedCronRequest(validCustom)).toBe(true);
    expect(isAuthorizedCronRequest(badSecret)).toBe(false);
  });

  it('enforces sliding-window rate limits per key cleanly', () => {
    const baseMs = 1_700_000_000_000;
    expect(consumeRateLimit('pin:u1', 2, 60_000, baseMs).allowed).toBe(true);
    expect(consumeRateLimit('pin:u1', 2, 60_000, baseMs + 1000).allowed).toBe(true);

    const blocked = consumeRateLimit('pin:u1', 2, 60_000, baseMs + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // Next window opens cleanly
    expect(consumeRateLimit('pin:u1', 2, 60_000, baseMs + 61_000).allowed).toBe(true);
  });

  it('rejects stale or future-spoofed biometric capture timestamps', () => {
    const serverNow = 1_700_000_000_000;
    expect(verifyBiometricCaptureFreshness(serverNow - 15_000, serverNow).valid).toBe(true);
    expect(verifyBiometricCaptureFreshness(serverNow - 180_000, serverNow).valid).toBe(false);
    expect(verifyBiometricCaptureFreshness(serverNow + 60_000, serverNow).valid).toBe(false);
  });

  it('encrypts and decrypts face embeddings with AES-256-GCM when key is configured', () => {
    process.env.FACE_EMBEDDING_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    const samples = FACE_ANGLES.map((angle, idx) => ({
      angle,
      embedding: Array.from({ length: EMBEDDING_DIMENSION }, (_, i) =>
        i === 0 ? 1 : i === idx + 1 ? 0.08 : 0,
      ),
    }));

    const stored = serializeEnrollmentForStorage(samples) as Record<string, unknown>;
    expect(stored.alg).toBe('aes-256-gcm');
    expect(typeof stored.ciphertext).toBe('string');

    const roundtrip = deserializeEnrollmentFromStorage(stored);
    expect(roundtrip).not.toBeNull();
    expect(roundtrip?.samples).toHaveLength(FACE_ANGLES.length);
    expect(roundtrip?.samples[0]?.embedding[0]).toBeCloseTo(1);

    // Wrong key cannot decrypt encrypted envelope
    process.env.FACE_EMBEDDING_ENCRYPTION_KEY = 'different-wrong-key';
    expect(deserializeEnrollmentFromStorage(stored)).toBeNull();

    // Unencrypted fallback helper still produces valid structure when needed
    expect(buildFaceEnrollmentPayload(samples).samples).toHaveLength(FACE_ANGLES.length);
  });

  it('enforces 1-year persistent cookie maxAge unless explicitly clearing cookie', () => {
    const persistent = toPersistentCookieOptions('jwt-token-value', { httpOnly: true });
    expect(persistent.maxAge).toBeGreaterThanOrEqual(60 * 60 * 24 * 365);
    expect(persistent.path).toBe('/');

    const clearedByEmpty = toPersistentCookieOptions('', { maxAge: 0 });
    expect(clearedByEmpty.maxAge).toBe(0);

    const clearedByZero = toPersistentCookieOptions('token', { maxAge: 0 });
    expect(clearedByZero.maxAge).toBe(0);
  });
});
