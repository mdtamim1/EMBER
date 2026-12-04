'use client';

import { useEffect, useState } from 'react';
import { BellOff, BellRing, CheckCircle2, Smartphone } from 'lucide-react';
import { Badge, GlassCard, GlowButton, useToast } from '@/components/ui';
import {
  deliverImmediateNativeNotification,
  getNativeNotificationPermission,
  isNativeApp,
  requestNativeNotificationPermission,
} from '@/lib/capacitor';
import { registerEmberServiceWorker, urlBase64ToUint8Array } from '@/lib/pwa';

type PushState = 'checking' | 'unsupported' | 'denied' | 'unsubscribed' | 'subscribed';

interface PushSubscriptionPromptProps {
  compact?: boolean;
}

export function PushSubscriptionPrompt({ compact = false }: PushSubscriptionPromptProps) {
  const { pushToast } = useToast();
  const [pushState, setPushState] = useState<PushState>('checking');
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [deviceCount, setDeviceCount] = useState(0);
  const [nativeMode, setNativeMode] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    async function inspectPush() {
      if (isNativeApp()) {
        if (active) setNativeMode(true);
        const perm = await getNativeNotificationPermission();
        if (!active) return;
        if (perm === 'granted') {
          setDeviceCount(1);
          setPushState('subscribed');
        } else if (perm === 'denied') {
          setPushState('denied');
        } else {
          setPushState('unsubscribed');
        }
        return;
      }

      if (
        typeof window === 'undefined' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window) ||
        !window.isSecureContext
      ) {
        if (active) setPushState('unsupported');
        return;
      }

      if (Notification.permission === 'denied') {
        if (active) setPushState('denied');
        return;
      }

      try {
        const [metaRes, reg] = await Promise.all([
          fetch('/api/notifications/push/subscribe'),
          registerEmberServiceWorker(),
        ]);
        const meta = await metaRes.json();
        if (!active) return;

        setVapidPublicKey(meta.publicKey ?? null);
        setDeviceCount(meta.deviceCount ?? 0);

        if (!reg) {
          setPushState('unsupported');
          return;
        }

        const existingSub = await reg.pushManager.getSubscription();
        if (!active) return;
        setPushState(existingSub ? 'subscribed' : 'unsubscribed');
      } catch {
        if (active) setPushState('unsubscribed');
      }
    }

    const timer = window.setTimeout(() => {
      void inspectPush();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const handleEnablePush = async () => {
    if (nativeMode) {
      setBusy(true);
      try {
        const perm = await requestNativeNotificationPermission();
        if (perm !== 'granted') {
          setPushState(perm === 'denied' ? 'denied' : 'unsubscribed');
          pushToast({
            title: 'Notification permission needed',
            description:
              'Enable notifications for Oida Oiday in Android App Info -> Notifications.',
            variant: 'warning',
          });
          return;
        }
        setDeviceCount(1);
        setPushState('subscribed');
        await deliverImmediateNativeNotification({
          idKey: `native-test-${Date.now()}`,
          title: 'Oida Oiday Shift Alerts Activated',
          body: 'This Android device will notify you 15 min before scheduled shifts.',
          route: '/staff',
        });
        pushToast({
          title: 'Native Android Alerts Activated',
          description: '15-minute shift reminders & live handover notifications are ready.',
          variant: 'success',
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!vapidPublicKey) {
      pushToast({
        title: 'VAPID public key missing',
        description: 'Set NEXT_PUBLIC_VAPID_PUBLIC_KEY in .env.local and rebuild.',
        variant: 'warning',
      });
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushState(permission === 'denied' ? 'denied' : 'unsubscribed');
        pushToast({
          title: 'Notifications not granted',
          description: 'Allow notifications in browser settings to receive shift push reminders.',
          variant: 'warning',
        });
        return;
      }

      const reg = await registerEmberServiceWorker();
      if (!reg) {
        setPushState('unsupported');
        return;
      }

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      const json = subscription.toJSON();

      const res = await fetch('/api/notifications/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to register push endpoint.');

      setPushState('subscribed');
      setDeviceCount((prev) => Math.max(1, prev + 1));
      pushToast({
        title: 'Push Alerts Activated',
        description: 'This device will receive 15-minute shift & handover alerts even when closed.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Push subscription failed',
        description: err instanceof Error ? err.message : 'Unable to enable push.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) await sub.unsubscribe();

      await fetch('/api/notifications/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      });

      setPushState('unsubscribed');
      setDeviceCount((prev) => Math.max(0, prev - 1));
      pushToast({ title: 'Push alerts disabled on this device', variant: 'info' });
    } catch {
      pushToast({ title: 'Could not unsubscribe cleanly', variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleTestNativeNotification = async () => {
    setBusy(true);
    try {
      const ok = await deliverImmediateNativeNotification({
        idKey: `native-ping-${Date.now()}`,
        title: 'Oida Oiday Shift Alert Check',
        body: 'Mobile notifications, vibration, and channel alerts are active.',
        route: '/staff?tab=alerts',
      });
      pushToast({
        title: ok ? 'Test notification sent to drawer' : 'Unable to send test notification',
        variant: ok ? 'success' : 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  if (pushState === 'checking') {
    return null;
  }

  return (
    <GlassCard
      variant={pushState === 'unsubscribed' ? 'ember' : 'default'}
      className={compact ? 'p-3.5' : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FF6A1A]/35 bg-[#FF6A1A]/15 text-[#FFB347]">
            {pushState === 'subscribed' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            ) : pushState === 'denied' || pushState === 'unsupported' ? (
              <BellOff className="h-5 w-5 text-stone-400" />
            ) : (
              <BellRing className="h-5 w-5" />
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                {nativeMode ? 'Android Native Shift Alerts' : 'Device Web Push Reminders'}
              </h3>
              <Badge
                variant={
                  pushState === 'subscribed'
                    ? 'approved'
                    : pushState === 'denied'
                      ? 'rejected'
                      : pushState === 'unsupported'
                        ? 'neutral'
                        : 'waiting'
                }
              >
                {pushState === 'subscribed'
                  ? nativeMode
                    ? 'Active (Android App)'
                    : `Active (${deviceCount} device${deviceCount === 1 ? '' : 's'})`
                  : pushState === 'denied'
                    ? nativeMode
                      ? 'Blocked in App Settings'
                      : 'Blocked by Browser'
                    : pushState === 'unsupported'
                      ? 'HTTPS / PWA Required'
                      : 'Setup Recommended'}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-[#9B8A82]">
              {pushState === 'subscribed'
                ? '15-minute early shift alerts, handovers, and swaps deliver directly to this device.'
                : pushState === 'denied'
                  ? nativeMode
                    ? 'Open Android Settings -> Apps -> Oida Oiday -> Notifications and allow notifications.'
                    : 'Allow Notifications in your browser lock icon / site settings, then reload.'
                  : pushState === 'unsupported'
                    ? 'Install on Home Screen (HTTPS/localhost) to receive background Web Push alerts.'
                    : 'Enable instant notifications so you never miss your 15-minute early shift call.'}
            </p>
          </div>
        </div>

        {pushState === 'unsubscribed' && (
          <GlowButton
            variant="primary"
            size="sm"
            loading={busy}
            leftIcon={<Smartphone className="h-3.5 w-3.5" />}
            onClick={handleEnablePush}
          >
            {nativeMode ? 'Enable Native Alerts' : 'Enable Push Alerts'}
          </GlowButton>
        )}

        {pushState === 'subscribed' && !nativeMode && (
          <GlowButton variant="secondary" size="sm" loading={busy} onClick={handleDisablePush}>
            Disable on This Device
          </GlowButton>
        )}

        {pushState === 'subscribed' && nativeMode && (
          <GlowButton
            variant="secondary"
            size="sm"
            loading={busy}
            onClick={handleTestNativeNotification}
          >
            Test Alert Banner
          </GlowButton>
        )}
      </div>
    </GlassCard>
  );
}
