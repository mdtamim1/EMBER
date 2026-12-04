import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from '@/lib/env';
import type { Database } from '@/types/database';

const PERSISTENT_SESSION_MAX_AGE = 60 * 60 * 24 * 365; // 1 year until explicit Sign Out

let browserClient: SupabaseClient<Database> | null = null;

export function createClient(): SupabaseClient<Database> {
  if (browserClient) return browserClient;

  const config = getSupabasePublicConfig();
  if (!config) {
    throw new Error(
      'Supabase client is not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.',
    );
  }

  browserClient = createBrowserClient<Database>(config.url, config.key, {
    cookieOptions: {
      maxAge: PERSISTENT_SESSION_MAX_AGE,
      path: '/',
      sameSite: 'lax',
    },
  });
  return browserClient;
}
