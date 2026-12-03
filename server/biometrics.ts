import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildFaceEnrollmentPayload,
  parseStoredEnrollment,
  type FaceAngleSample,
  type StoredFaceEnrollment,
} from '@/features/attendance/biometrics';
import type { Database } from '@/types/database';

interface EncryptedEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

function getOptionalEncryptionKey(): Buffer | null {
  const raw = process.env.FACE_EMBEDDING_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  return crypto.createHash('sha256').update(raw).digest();
}

export function isEmbeddingEncryptionEnabled(): boolean {
  return Boolean(getOptionalEncryptionKey());
}

/**
 * Deletes every private face-capture file belonging to a staff member from storage.
 */
export async function purgeUserFaceStorageFolder(
  client: SupabaseClient<Database>,
  staffId: string,
): Promise<number> {
  const { data: objects, error } = await client.storage
    .from('face-captures')
    .list(staffId, { limit: 1000 });

  if (error || !objects || objects.length === 0) {
    return 0;
  }

  const paths = objects
    .filter((obj) => Boolean(obj.name) && !obj.name.endsWith('/'))
    .map((obj) => `${staffId}/${obj.name}`);

  if (paths.length === 0) return 0;

  const { error: removeError } = await client.storage.from('face-captures').remove(paths);
  if (removeError) {
    throw new Error(`Failed to purge private face images: ${removeError.message}`);
  }
  return paths.length;
}

export function serializeEnrollmentForStorage(samples: FaceAngleSample[]): unknown {
  const payload = buildFaceEnrollmentPayload(samples);
  const key = getOptionalEncryptionKey();
  if (!key) {
    return payload;
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
  return envelope;
}

export function deserializeEnrollmentFromStorage(raw: unknown): StoredFaceEnrollment | null {
  if (!raw || typeof raw !== 'object') return null;

  const maybeEncrypted = raw as Partial<EncryptedEnvelope>;
  if (maybeEncrypted.alg === 'aes-256-gcm' && maybeEncrypted.ciphertext) {
    const key = getOptionalEncryptionKey();
    if (!key || !maybeEncrypted.iv || !maybeEncrypted.tag) {
      return null;
    }
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(maybeEncrypted.iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(maybeEncrypted.tag, 'base64'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(maybeEncrypted.ciphertext, 'base64')),
        decipher.final(),
      ]).toString('utf8');
      return parseStoredEnrollment(JSON.parse(decrypted));
    } catch {
      return null;
    }
  }

  return parseStoredEnrollment(raw);
}

export function decodeBase64Jpeg(dataUrl: string): { buffer: Buffer; mime: string } {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('Invalid image format. Expected base64 JPEG/PNG data URL.');
  }
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength < 1024 || buffer.byteLength > 2_000_000) {
    throw new Error('Captured photo size is out of acceptable range (1KB – 2MB).');
  }
  return { buffer, mime };
}
