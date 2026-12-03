import { HomePortalClient, type HomeLiveStaffBadge } from '@/components/home/HomePortalClient';
import { getSupabasePublicConfig, hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { getInitials } from '@/lib/utils';
import { getAuthenticatedSession } from '@/server/auth';
import { toDhakaDateKey } from '@/server/time';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getAuthenticatedSession().catch(() => null);
  const liveStaff: HomeLiveStaffBadge[] = [];

  if (getSupabasePublicConfig() && (hasSupabaseServiceKey() || session)) {
    try {
      const db = hasSupabaseServiceKey() ? createAdminClient() : await createClient();
      const todayDhaka = toDhakaDateKey(new Date());

      const [{ data: profiles }, { data: todaySchedule }] = await Promise.all([
        db
          .from('staff_public_profiles')
          .select('id, name, role, active')
          .eq('active', true)
          .order('name'),
        db
          .from('schedule')
          .select('assigned_staff_id, status')
          .eq('shift_date', todayDhaka)
          .eq('is_friday_closed', false),
      ]);

      const statusByStaffId = new Map<string, 'on_duty' | 'waiting' | 'idle'>();
      for (const slot of todaySchedule ?? []) {
        if (!slot.assigned_staff_id) continue;
        if (slot.status === 'on_duty') {
          statusByStaffId.set(slot.assigned_staff_id, 'on_duty');
        } else if (
          slot.status === 'arrived' &&
          statusByStaffId.get(slot.assigned_staff_id) !== 'on_duty'
        ) {
          statusByStaffId.set(slot.assigned_staff_id, 'waiting');
        }
      }

      for (const profile of profiles ?? []) {
        liveStaff.push({
          id: profile.id,
          name: profile.name,
          initials: getInitials(profile.name),
          status: profile.role === 'admin' ? 'admin' : (statusByStaffId.get(profile.id) ?? 'idle'),
        });
      }
    } catch {
      // Render safely if database tables haven't been initialized yet
    }
  }

  return (
    <HomePortalClient
      liveStaff={liveStaff}
      signedInUser={
        session
          ? {
              name: session.profile.name,
              role: session.role,
            }
          : null
      }
    />
  );
}
