import { redirect } from 'next/navigation';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { UserRole } from '@/types';
import type { Database } from '@/types/database';

export type UserProfileRow = Database['public']['Tables']['users']['Row'];

export interface AuthenticatedSessionContext {
  userId: string;
  role: UserRole;
  profile: UserProfileRow;
  profileSynced: boolean;
}

export async function getAuthenticatedSession(): Promise<AuthenticatedSessionContext | null> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  let userId = claimsData?.claims?.sub ?? null;
  let jwtRole = (claimsData?.claims?.app_metadata as { role?: string } | undefined)?.role;
  let authUserEmail: string | undefined;
  let authUserMeta: Record<string, unknown> | undefined;

  if (!userId) {
    const { data: userData } = await supabase.auth.getUser();
    if (userData?.user) {
      userId = userData.user.id;
      jwtRole = (userData.user.app_metadata as { role?: string } | undefined)?.role;
      authUserEmail = userData.user.email ?? undefined;
      authUserMeta = userData.user.user_metadata;
    }
  }

  if (!userId) {
    return null;
  }

  const profileQueryClient = hasSupabaseServiceKey() ? createAdminClient() : supabase;
  const { data: initialProfile, error } = await profileQueryClient
    .from('users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  let profile = initialProfile;
  let profileSynced = Boolean(profile);

  // Attempt self-healing profile sync when user exists in Auth without a public.users row yet
  if (!profile && !error) {
    if (!authUserMeta) {
      const { data: userData } = await supabase.auth.getUser();
      authUserEmail = userData?.user?.email ?? authUserEmail;
      authUserMeta = userData?.user?.user_metadata;
      jwtRole = jwtRole ?? (userData?.user?.app_metadata as { role?: string } | undefined)?.role;
    }

    const fallbackName =
      typeof authUserMeta?.name === 'string' && authUserMeta.name.trim().length > 0
        ? authUserMeta.name.trim()
        : (authUserEmail?.split('@')[0] ?? 'Shop Staff');
    const fallbackPhone =
      typeof authUserMeta?.phone === 'string' && authUserMeta.phone.trim().length > 0
        ? authUserMeta.phone.trim()
        : `acct-${userId.replace(/-/g, '').slice(0, 12)}`;
    const insertRole: UserRole = jwtRole === 'admin' ? 'admin' : 'staff';

    const { data: createdProfile, error: createErr } = await profileQueryClient
      .from('users')
      .insert({
        id: userId,
        role: insertRole,
        name: fallbackName,
        phone: fallbackPhone,
        active: true,
      })
      .select('*')
      .maybeSingle();

    if (!createErr && createdProfile) {
      profile = createdProfile;
      profileSynced = true;
    } else {
      // Fall back to a verified Auth-backed session profile so RLS sync delay never triggers a redirect loop
      const nowIso = new Date().toISOString();
      profile = {
        id: userId,
        role: insertRole,
        name: fallbackName,
        phone: fallbackPhone,
        active: true,
        biometric_consent_at: null,
        biometric_consent_version: null,
        can_enter_daily_settlement: false,
        created_at: nowIso,
        face_embedding: null,
        face_enrolled_at: null,
        face_enrolled_by: null,
        face_sample_count: 0,
        monthly_base_salary_bdt: 0,
        photo_url: null,
        pin_hash: null,
        pin_updated_at: null,
        updated_at: nowIso,
        voice_alerts_enabled: true,
      };
      profileSynced = false;
    }
  }

  if (profile && !profile.active) {
    return null;
  }

  if (!profile) {
    return null;
  }

  const role: UserRole = jwtRole === 'admin' || profile.role === 'admin' ? 'admin' : 'staff';

  return {
    userId,
    role,
    profile,
    profileSynced,
  };
}

export async function requireAuthenticatedRole(
  requiredRole?: UserRole,
): Promise<AuthenticatedSessionContext> {
  const session = await getAuthenticatedSession();
  if (!session) {
    redirect('/login?error=deactivated');
  }
  if (requiredRole === 'admin' && session.role !== 'admin') {
    redirect('/staff');
  }
  return session;
}

export async function requireApiAuth(
  requiredRole?: UserRole,
): Promise<
  { ok: true; session: AuthenticatedSessionContext } | { ok: false; status: number; error: string }
> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }
  if (requiredRole === 'admin' && session.role !== 'admin') {
    return { ok: false, status: 403, error: 'Admin access required.' };
  }
  return { ok: true, session };
}
