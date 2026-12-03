import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default('EMBER'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_SHOP_NAME: z.string().min(1).default('EMBER Retail Flagship'),
  NEXT_PUBLIC_SHOP_TIMEZONE: z.string().min(1).default('Asia/Dhaka'),
  NEXT_PUBLIC_ENABLE_SPLASH: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  NEXT_PUBLIC_DEFAULT_PERFORMANCE_TIER: z.enum(['auto', 'high', 'balanced', 'low']).default('auto'),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(''),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().optional().default(''),
});

export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SHOP_NAME: process.env.NEXT_PUBLIC_SHOP_NAME,
  NEXT_PUBLIC_SHOP_TIMEZONE: process.env.NEXT_PUBLIC_SHOP_TIMEZONE,
  NEXT_PUBLIC_ENABLE_SPLASH: process.env.NEXT_PUBLIC_ENABLE_SPLASH,
  NEXT_PUBLIC_DEFAULT_PERFORMANCE_TIER: process.env.NEXT_PUBLIC_DEFAULT_PERFORMANCE_TIER,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
});

export function getSupabasePublicConfig(): { url: string; key: string } | null {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL.trim();
  const key = (
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ).trim();

  if (!url || !key) return null;
  return { url, key };
}

export function hasSupabaseServiceKey(): boolean {
  const pub = getSupabasePublicConfig();
  const serviceKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  return Boolean(pub && serviceKey);
}

export function getSupabaseServiceConfig(): { url: string; serviceKey: string } {
  const pub = getSupabasePublicConfig();
  const serviceKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();

  if (!pub || !serviceKey) {
    throw new Error(
      'Missing Supabase configuration. Ensure NEXT_PUBLIC_SUPABASE_URL, publishable/anon key, and SUPABASE_SERVICE_ROLE_KEY are set in .env.local.',
    );
  }

  return { url: pub.url, serviceKey };
}

export function getVapidPublicKey(): string | null {
  const key = publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY.trim();
  return key || null;
}

export function getVapidServerConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey = publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY.trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? '').trim();
  const subject = (process.env.VAPID_SUBJECT ?? 'mailto:admin@ember-shop.local').trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}
