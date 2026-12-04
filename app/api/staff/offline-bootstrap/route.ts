import { NextResponse } from 'next/server';
import { getAdminOrSessionClient, loadShopBiometricSettings } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { signOfflineTimeAnchor } from '@/server/offline-time';
import { isShopOpen, toDhakaDateKey } from '@/server/time';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const serverNow = new Date();
  const serverNowMs = serverNow.getTime();
  const todayDhaka = toDhakaDateKey(serverNow);
  const db = await getAdminOrSessionClient();

  const [settings, scheduleRes, userRes] = await Promise.all([
    loadShopBiometricSettings(db),
    db
      .from('schedule')
      .select('id, shift_code, shift_date, status, is_friday_closed')
      .eq('shift_date', todayDhaka)
      .eq('assigned_staff_id', auth.session.userId)
      .order('shift_code', { ascending: true }),
    db.from('users').select('id, name, active').eq('id', auth.session.userId).maybeSingle(),
  ]);

  const anchorToken = signOfflineTimeAnchor({
    staffId: auth.session.userId,
    serverNowMs,
  });

  const activeSlot =
    scheduleRes.data?.find((s) => s.status === 'scheduled') ?? scheduleRes.data?.[0] ?? null;

  return NextResponse.json({
    staffId: auth.session.userId,
    staffName: userRes.data?.name ?? 'Oida Oiday Staff',
    active: userRes.data?.active ?? true,
    serverNowMs,
    todayDhaka,
    shopOpen: isShopOpen(serverNow),
    anchorToken,
    shopGeofence: {
      geofenceEnabled: settings.geofenceEnabled,
      shopLatitude: settings.shopLatitude,
      shopLongitude: settings.shopLongitude,
      shopRadiusMeters: settings.shopRadiusMeters,
      shopLocationLabel: settings.shopLocationLabel,
    },
    todayShift: activeSlot
      ? {
          id: activeSlot.id,
          shiftCode: activeSlot.shift_code,
          shiftDate: activeSlot.shift_date,
          status: activeSlot.status,
          isFridayClosed: activeSlot.is_friday_closed,
        }
      : null,
  });
}
