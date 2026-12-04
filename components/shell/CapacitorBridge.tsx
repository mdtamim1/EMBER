'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { WifiOff } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { AppUpdateChecker } from '@/components/shell/AppUpdateChecker';
import { configureNativeShell, isNativeApp } from '@/lib/capacitor';
import { triggerHaptic } from '@/lib/haptics';

export const EMBER_NATIVE_BACK_EVENT = 'ember:native-back';
export const EMBER_APP_RESUMED_EVENT = 'ember:app-resumed';

const ROOT_EXIT_PATHS = new Set(['/', '/login', '/staff', '/admin']);

export function CapacitorBridge() {
  const router = useRouter();
  const { pushToast } = useToast();
  const lastBackPressMsRef = useRef<number>(0);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const syncOffline = () => setIsOffline(!navigator.onLine);
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => {
      setIsOffline(false);
      router.refresh();
    };

    const timer = window.setTimeout(syncOffline, 0);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [router]);

  useEffect(() => {
    if (!isNativeApp()) return;

    document.documentElement.classList.add('ember-native-app');
    void configureNativeShell();

    const preventNonInputContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"], .select-text')) {
        return;
      }
      event.preventDefault();
    };

    window.addEventListener('contextmenu', preventNonInputContextMenu);

    const handles: PluginListenerHandle[] = [];
    let disposed = false;

    async function bindListeners() {
      try {
        const backHandle = await App.addListener('backButton', ({ canGoBack }) => {
          triggerHaptic('tap');

          const backEvent = new CustomEvent(EMBER_NATIVE_BACK_EVENT, { cancelable: true });
          window.dispatchEvent(backEvent);
          if (backEvent.defaultPrevented) {
            return;
          }

          const openDialogClose = document.querySelector<HTMLButtonElement>(
            '[role="dialog"][aria-modal="true"] button[aria-label*="Close" i]',
          );
          if (openDialogClose) {
            openDialogClose.click();
            return;
          }

          const pathname = window.location.pathname;
          const hasSubRouteQuery = window.location.search.includes('tab=');
          if (canGoBack && (!ROOT_EXIT_PATHS.has(pathname) || hasSubRouteQuery)) {
            window.history.back();
            return;
          }

          if (!ROOT_EXIT_PATHS.has(pathname)) {
            router.push('/staff');
            return;
          }

          const now = Date.now();
          if (now - lastBackPressMsRef.current < 2000) {
            void App.exitApp();
            return;
          }

          lastBackPressMsRef.current = now;
          pushToast({
            title: 'Press back again to exit Oida Oiday',
            variant: 'info',
            durationMs: 1900,
          });
        });

        const stateHandle = await App.addListener('appStateChange', ({ isActive }) => {
          if (!isActive) return;
          void configureNativeShell();
          window.dispatchEvent(new CustomEvent(EMBER_APP_RESUMED_EVENT));
          router.refresh();
        });

        const urlHandle = await App.addListener('appUrlOpen', ({ url }) => {
          try {
            const parsed = new URL(url);
            if (parsed.pathname && parsed.pathname !== '/') {
              const nextPath = parsed.pathname.startsWith('/admin')
                ? '/staff'
                : `${parsed.pathname}${parsed.search}`;
              router.push(nextPath);
            }
          } catch {
            // Ignore malformed custom URL payloads
          }
        });

        const notifHandle = await LocalNotifications.addListener(
          'localNotificationActionPerformed',
          ({ notification }) => {
            const targetRoute =
              typeof notification.extra?.route === 'string'
                ? notification.extra.route
                : '/staff?tab=alerts';
            router.push(targetRoute);
          },
        );

        if (disposed) {
          void backHandle.remove();
          void stateHandle.remove();
          void urlHandle.remove();
          void notifHandle.remove();
          return;
        }

        handles.push(backHandle, stateHandle, urlHandle, notifHandle);
      } catch {
        // Ignore if plugin registration is unavailable in web preview
      }
    }

    void bindListeners();

    return () => {
      disposed = true;
      document.documentElement.classList.remove('ember-native-app');
      window.removeEventListener('contextmenu', preventNonInputContextMenu);
      for (const handle of handles) {
        void handle.remove();
      }
    };
  }, [pushToast, router]);

  return (
    <>
      <AppUpdateChecker />
      {isOffline && (
        <div
          role="status"
          aria-live="assertive"
          className="fixed inset-x-3 top-[calc(0.5rem+env(safe-area-inset-top,var(--safe-area-inset-top,0px)))] z-[95] mx-auto flex max-w-md items-center justify-center gap-2 rounded-full border border-[#E5231B]/50 bg-[#1B0C0B]/95 px-4 py-2 text-xs font-semibold text-[#FFE0D6] shadow-lg backdrop-blur-xl"
        >
          <WifiOff className="h-3.5 w-3.5 text-[#FF6B6B]" />
          <span>No internet connection · Waiting to reconnect</span>
        </div>
      )}
    </>
  );
}
