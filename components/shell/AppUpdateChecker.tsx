'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { ArrowDownToLine, CheckCircle2, Sparkles } from 'lucide-react';
import { Badge, GlowButton, Modal } from '@/components/ui';
import { isNativeApp } from '@/lib/capacitor';

interface VersionManifest {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  notes: string;
}

interface EmberUpdaterPluginInterface {
  canRequestPackageInstalls(): Promise<{ canInstall: boolean }>;
  downloadAndInstallApk(options: { apkUrl: string }): Promise<{
    status: 'installer_opened' | 'permission_required';
    apkReady?: boolean;
  }>;
  installDownloadedApk(): Promise<{
    status: 'installer_opened' | 'permission_required';
  }>;
  addListener(
    eventName: 'updateProgress',
    listenerFunc: (info: { stage: string; progress: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const EmberUpdater = registerPlugin<EmberUpdaterPluginInterface>('EmberUpdater');

export function AppUpdateChecker() {
  const [availableUpdate, setAvailableUpdate] = useState<VersionManifest | null>(null);
  const [installedLabel, setInstalledLabel] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusPhase, setStatusPhase] = useState<
    'idle' | 'downloading' | 'permission_needed' | 'browser_download' | 'installer_launched'
  >('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const dismissedCodeRef = useRef<number | null>(null);
  const awaitingPermissionRetryRef = useRef(false);

  const checkForUpdate = useCallback(async () => {
    if (!isNativeApp() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;

    try {
      const [info, res] = await Promise.all([
        App.getInfo(),
        fetch('/api/app-version', { cache: 'no-store' }),
      ]);
      if (!res.ok) return;
      const latest = (await res.json()) as VersionManifest;
      const installedCode = Number(info.build);

      if (!Number.isFinite(installedCode) || !Number.isFinite(latest.versionCode)) {
        return;
      }

      setInstalledLabel(`v${info.version} (build ${installedCode})`);

      if (latest.versionCode > installedCode && dismissedCodeRef.current !== latest.versionCode) {
        setAvailableUpdate(latest);
        setModalOpen(true);
      }
    } catch {
      // Fail silently offline or during transient checks
    }
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;

    let resumeHandle: PluginListenerHandle | null = null;
    let disposed = false;
    const initialTimer = window.setTimeout(() => {
      if (!disposed) {
        void checkForUpdate();
      }
    }, 250);

    const bind = async () => {
      try {
        resumeHandle = await App.addListener('appStateChange', ({ isActive }) => {
          if (!isActive || disposed) return;
          if (awaitingPermissionRetryRef.current && Capacitor.isPluginAvailable('EmberUpdater')) {
            awaitingPermissionRetryRef.current = false;
            void EmberUpdater.installDownloadedApk().then((r) => {
              if (r.status === 'installer_opened') {
                setStatusPhase('installer_launched');
              }
            });
            return;
          }
          void checkForUpdate();
        });
      } catch {
        // Ignore on unsupported runtime
      }
    };

    void bind();

    return () => {
      disposed = true;
      window.clearTimeout(initialTimer);
      if (resumeHandle) {
        void resumeHandle.remove();
      }
    };
  }, [checkForUpdate]);

  const handleStartUpdate = async () => {
    if (!availableUpdate) return;
    setErrorMessage(null);

    if (!Capacitor.isPluginAvailable('EmberUpdater')) {
      // Older APK build (<= 23) fallback: trigger Android browser APK download directly
      setStatusPhase('browser_download');
      const link = document.createElement('a');
      link.href = availableUpdate.apkUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }

    setDownloading(true);
    setStatusPhase('downloading');
    setProgress(4);

    let progressListener: PluginListenerHandle | null = null;
    try {
      progressListener = await EmberUpdater.addListener('updateProgress', (evt) => {
        if (typeof evt.progress === 'number') {
          setProgress(Math.max(0, Math.min(100, evt.progress)));
        }
      });

      const res = await EmberUpdater.downloadAndInstallApk({ apkUrl: availableUpdate.apkUrl });
      if (res.status === 'permission_required') {
        awaitingPermissionRetryRef.current = true;
        setStatusPhase('permission_needed');
      } else {
        setStatusPhase('installer_launched');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to download update right now. Try again.',
      );
      setStatusPhase('idle');
    } finally {
      setDownloading(false);
      if (progressListener) {
        void progressListener.remove();
      }
    }
  };

  const handleInstallReadyApk = async () => {
    setErrorMessage(null);
    try {
      const res = await EmberUpdater.installDownloadedApk();
      if (res.status === 'installer_opened') {
        setStatusPhase('installer_launched');
      } else {
        awaitingPermissionRetryRef.current = true;
        setStatusPhase('permission_needed');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Please restart download.');
    }
  };

  if (!availableUpdate || !modalOpen) return null;

  return (
    <Modal
      open={modalOpen}
      onClose={() => {
        if (downloading) return;
        dismissedCodeRef.current = availableUpdate.versionCode;
        setModalOpen(false);
      }}
      title="New App Update Ready"
      size="sm"
      footer={
        <>
          <GlowButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={downloading}
            onClick={() => {
              dismissedCodeRef.current = availableUpdate.versionCode;
              setModalOpen(false);
            }}
          >
            Later
          </GlowButton>
          {statusPhase === 'permission_needed' ? (
            <GlowButton
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={handleInstallReadyApk}
            >
              Install Downloaded Update
            </GlowButton>
          ) : (
            <GlowButton
              type="button"
              variant="primary"
              size="sm"
              loading={downloading}
              leftIcon={<ArrowDownToLine className="h-3.5 w-3.5" />}
              onClick={handleStartUpdate}
            >
              {downloading ? `Updating ${progress}%` : 'Update Now'}
            </GlowButton>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="on_duty" icon={<Sparkles className="h-3 w-3" />}>
            v{availableUpdate.versionName} (build {availableUpdate.versionCode})
          </Badge>
          {installedLabel && (
            <span className="text-[11px] text-[#9B8A82]">Installed: {installedLabel}</span>
          )}
        </div>

        <p className="text-xs leading-relaxed text-[#E7D8D0]">{availableUpdate.notes}</p>

        {statusPhase === 'downloading' && (
          <div className="space-y-1.5 rounded-xl border border-[#FF6A1A]/30 bg-[#0A0706]/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-[#FFB347]">
              <span>Downloading Oida Oiday update...</span>
              <span className="font-mono font-bold">{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FFB347] via-[#FF6A1A] to-[#E5231B] transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {statusPhase === 'permission_needed' && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
            Turn ON <strong>&quot;Allow from this source&quot;</strong> on the Android Settings
            screen that opened, then return here and tap <strong>Install Downloaded Update</strong>.
          </div>
        )}

        {statusPhase === 'browser_download' && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            Download started! Tap the completed <strong>EMBER-release.apk</strong> file in your
            phone notification bar to install this upgrade — future updates will install right
            inside the app.
          </div>
        )}

        {statusPhase === 'installer_launched' && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            Android Installer opened — tap <strong>Update / Install</strong> to finish!
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl border border-[#E5231B]/45 bg-[#E5231B]/10 p-2.5 text-xs text-[#FFB4B4]">
            {errorMessage}
          </div>
        )}
      </div>
    </Modal>
  );
}
