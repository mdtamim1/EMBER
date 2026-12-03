'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useToast } from '@/components/ui/Toast';
import { configureNativeShell, isNativeApp } from '@/lib/capacitor';

export const EMBER_NATIVE_BACK_EVENT = 'ember:native-back';
export const EMBER_APP_RESUMED_EVENT = 'ember:app-resumed';

const ROOT_EXIT_PATHS = new Set(['/', '/login', '/staff', '/admin']);

export function CapacitorBridge() {
  const router = useRouter();
  const { pushToast } = useToast();
  const lastBackPressMsRef = useRef<number>(0);

  useEffect(() => {
    if (!isNativeApp()) return;

    void configureNativeShell();

    const handles: PluginListenerHandle[] = [];
    let disposed = false;

    async function bindListeners() {
      try {
        const backHandle = await App.addListener('backButton', ({ canGoBack }) => {
          const backEvent = new CustomEvent(EMBER_NATIVE_BACK_EVENT, { cancelable: true });
          window.dispatchEvent(backEvent);
          if (backEvent.defaultPrevented) {
            return;
          }

          // Close any open modal dialog cleanly before navigating history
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
            router.push('/');
            return;
          }

          const now = Date.now();
          if (now - lastBackPressMsRef.current < 2000) {
            void App.exitApp();
            return;
          }

          lastBackPressMsRef.current = now;
          pushToast({
            title: 'Press back again to exit EMBER',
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
              router.push(`${parsed.pathname}${parsed.search}`);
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
      for (const handle of handles) {
        void handle.remove();
      }
    };
  }, [pushToast, router]);

  return null;
}
