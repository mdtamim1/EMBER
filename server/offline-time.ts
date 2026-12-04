import crypto from 'node:crypto';

export interface SignedOfflineAnchorPayload {
  staffId: string;
  serverNowMs: number;
  nonce: string;
}

function getAnchorSigningSecret(): string {
  const key =
    process.env.CRON_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.FACE_EMBEDDING_ENCRYPTION_KEY?.trim() ||
    'ember-offline-anchor-dev-key';
  return key;
}

function computeHmac(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getAnchorSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function signOfflineTimeAnchor(params: { staffId: string; serverNowMs: number }): string {
  const payload: SignedOfflineAnchorPayload = {
    staffId: params.staffId,
    serverNowMs: Math.round(params.serverNowMs),
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = computeHmac(encoded);
  return `${encoded}.${sig}`;
}

export function verifyOfflineTimeAnchor(
  token: string | null | undefined,
  expectedStaffId: string,
): SignedOfflineAnchorPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = computeHmac(encoded);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<SignedOfflineAnchorPayload>;
    if (
      typeof parsed.staffId !== 'string' ||
      parsed.staffId !== expectedStaffId ||
      typeof parsed.serverNowMs !== 'number' ||
      !Number.isFinite(parsed.serverNowMs)
    ) {
      return null;
    }
    return {
      staffId: parsed.staffId,
      serverNowMs: parsed.serverNowMs,
      nonce: typeof parsed.nonce === 'string' ? parsed.nonce : '',
    };
  } catch {
    return null;
  }
}
