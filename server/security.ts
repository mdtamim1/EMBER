import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const PIN_PREFIX = 'scrypt';
const SALT_BYTES = 16;
const KEY_LENGTH = 64;

const RATE_LIMIT_BUCKETS = new Map<string, number[]>();

/**
 * Hash a 4-6 digit staff PIN with a per-PIN random salt using scrypt.
 * Format: `scrypt:<saltHex>:<derivedHex>`.
 */
export function hashStaffPin(pin: string): string {
  const cleaned = pin.trim();
  if (!/^\d{4,6}$/.test(cleaned)) {
    throw new Error('PIN must be 4 to 6 numeric digits.');
  }
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derived = scryptSync(cleaned, salt, KEY_LENGTH).toString('hex');
  return `${PIN_PREFIX}:${salt}:${derived}`;
}

export function verifyStaffPin(pin: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== PIN_PREFIX) return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;

  const expected = Buffer.from(hexDigest, 'hex');
  const actual = scryptSync(pin.trim(), salt, expected.length);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/**
 * Constant-time CRON_SECRET verification supporting `x-cron-secret` or `Authorization: Bearer`.
 */
export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const headerSecret = request.headers.get('x-cron-secret')?.trim();
  const authHeader = request.headers.get('authorization')?.trim();
  const bearer = authHeader?.replace(/^Bearer\s+/i, '').trim();
  const candidate = headerSecret || bearer || '';
  if (!candidate) return false;

  const secretDigest = createHash('sha256').update(secret).digest();
  const candidateDigest = createHash('sha256').update(candidate).digest();
  return timingSafeEqual(secretDigest, candidateDigest);
}

/**
 * Lightweight sliding-window per-key rate limiter for sensitive API endpoints.
 */
export function consumeRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now(),
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const cutoff = nowMs - windowMs;
  const timestamps = (RATE_LIMIT_BUCKETS.get(key) ?? []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxRequests) {
    RATE_LIMIT_BUCKETS.set(key, timestamps);
    const oldest = timestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  timestamps.push(nowMs);
  RATE_LIMIT_BUCKETS.set(key, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitStore(): void {
  RATE_LIMIT_BUCKETS.clear();
}

/**
 * Guards against replayed/stale biometric captures submitted outside a narrow freshness window.
 */
export function verifyBiometricCaptureFreshness(
  capturedAtMs: number | undefined,
  serverNowMs: number,
  maxAgeMs = 120_000,
): { valid: boolean; reason?: string } {
  if (capturedAtMs === undefined) {
    return { valid: true };
  }
  if (!Number.isFinite(capturedAtMs)) {
    return { valid: false, reason: 'Invalid biometric capture timestamp.' };
  }
  const skewAheadMs = capturedAtMs - serverNowMs;
  if (skewAheadMs > 30_000) {
    return { valid: false, reason: 'Capture timestamp is ahead of authoritative server time.' };
  }
  const ageMs = serverNowMs - capturedAtMs;
  if (ageMs > maxAgeMs) {
    return {
      valid: false,
      reason: 'Captured biometric frame expired. Please scan live inside the ring again.',
    };
  }
  return { valid: true };
}
