import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getSupabasePublicConfig } from '@/lib/env';
import type { Database } from '@/types/database';

const PERSISTENT_SESSION_MAX_AGE = 60 * 60 * 24 * 365; // 1 year until explicit Sign Out

export function toPersistentCookieOptions(value: string, options?: CookieOptions): CookieOptions {
  if (value === '' || options?.maxAge === 0) {
    return options ?? {};
  }
  return {
    path: '/',
    sameSite: 'lax',
    ...options,
    maxAge: Math.max(options?.maxAge ?? 0, PERSISTENT_SESSION_MAX_AGE),
  };
}

export async function createClient(): Promise<SupabaseClient<Database>> {
  const config = getSupabasePublicConfig();
  if (!config) {
    throw new Error(
      'Supabase server client is not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.',
    );
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(config.url, config.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, toPersistentCookieOptions(value, options));
          });
        } catch {
          // Server Components cannot mutate cookies directly; proxy handles session refresh.
        }
      },
    },
  });
}
