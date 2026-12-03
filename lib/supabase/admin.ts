import { createClient } from '@supabase/supabase-js';
import { getSupabaseServiceConfig } from '@/lib/env';
import type { Database } from '@/types/database';

/**
 * Server-only admin Supabase client using service/secret key.
 * Never import this file from client components.
 */
export function createAdminClient() {
  const { url, serviceKey } = getSupabaseServiceConfig();
  return createClient<Database>(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
