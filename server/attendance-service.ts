import type { SupabaseClient } from '@supabase/supabase-js';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { decodeBase64Jpeg } from '@/server/biometrics';
import type { Database } from '@/types/database';

export interface ShopBiometricSettings {
  faceMatchThreshold: number;
  maxAttemptsPerWindow: number;
  rateLimitWindowMinutes: number;
  failedAttemptsBeforeManualReview: number;
  shiftReminderMinutes: number;
  handoverTimeoutMinutes: number;
  swapExpiryMinutesBeforeShift: number;
  voiceReminderText: string;
  shopOpenTime: string;
  shopCloseTime: string;
  geofenceEnabled: boolean;
  shopLatitude: number | null;
  shopLongitude: number | null;
  shopRadiusMeters: number;
  shopLocationLabel: string;
}

export async function getAdminOrSessionClient(): Promise<SupabaseClient<Database>> {
  if (hasSupabaseServiceKey()) {
    return createAdminClient();
  }
  return createClient();
}

export async function loadShopBiometricSettings(
  client: SupabaseClient<Database>,
): Promise<ShopBiometricSettings> {
  const envThreshold = Number(process.env.FACE_MATCH_THRESHOLD ?? '0.82');
  const defaultThreshold =
    Number.isFinite(envThreshold) && envThreshold >= 0.5 && envThreshold <= 0.99
      ? envThreshold
      : 0.82;

  const { data } = await client.from('shop_settings').select('*').eq('id', 1).maybeSingle();

  return {
    faceMatchThreshold: data?.face_match_threshold ?? defaultThreshold,
    maxAttemptsPerWindow: data?.max_face_attempts_per_window ?? 5,
    rateLimitWindowMinutes: data?.face_rate_limit_window_minutes ?? 10,
    failedAttemptsBeforeManualReview: data?.failed_attempts_before_manual_review ?? 3,
    shiftReminderMinutes: data?.shift_reminder_minutes ?? 15,
    handoverTimeoutMinutes: data?.handover_timeout_minutes ?? 15,
    swapExpiryMinutesBeforeShift: data?.swap_expiry_minutes_before_shift ?? 0,
    voiceReminderText:
      data?.voice_reminder_text ??
      'Apnar duty 15 minute por shuru hobe, dokane ashar jonno ready hon',
    shopOpenTime: data?.shop_open_time ?? '07:00',
    shopCloseTime: data?.shop_close_time ?? '22:00',
    geofenceEnabled: Boolean(data?.geofence_enabled),
    shopLatitude: typeof data?.shop_latitude === 'number' ? data.shop_latitude : null,
    shopLongitude: typeof data?.shop_longitude === 'number' ? data.shop_longitude : null,
    shopRadiusMeters: data?.shop_radius_meters ?? 50,
    shopLocationLabel: data?.shop_location_label ?? '',
  };
}

export async function uploadPrivateFaceCapture(
  client: SupabaseClient<Database>,
  staffId: string,
  prefix: 'checkin' | 'offline' | 'manual' | 'enrolled' | 'avatar',
  photoDataUrl: string,
): Promise<{ path: string; signedUrl: string | null }> {
  const { buffer, mime } = decodeBase64Jpeg(photoDataUrl);
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filePath = `${staffId}/${prefix}-${Date.now()}.${ext}`;

  const { error: uploadError } = await client.storage
    .from('face-captures')
    .upload(filePath, buffer, {
      contentType: mime,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Failed to save private face image: ${uploadError.message}`);
  }

  const { data: signedData } = await client.storage
    .from('face-captures')
    .createSignedUrl(filePath, 3600);

  return {
    path: filePath,
    signedUrl: signedData?.signedUrl ?? null,
  };
}

export async function createPrivateFaceSignedUrl(
  client: SupabaseClient<Database>,
  path: string | null,
  expiresInSeconds = 900,
): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await client.storage
    .from('face-captures')
    .createSignedUrl(path, expiresInSeconds);
  if (error) return null;
  return data.signedUrl;
}
