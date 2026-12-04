'use client';

import { useRef, useState, useSyncExternalStore, type ReactNode, type TouchEvent } from 'react';
import Link from 'next/link';
import { Bell, Clock, Flame, RefreshCw, Shield, Wallet } from 'lucide-react';
import { AvatarFireRing } from '@/components/ui/AvatarFireRing';
import { EmberLogo } from '@/components/ui/EmberLogo';
import { isAndroidAppUserAgent } from '@/lib/app-context';
import { isNativeApp } from '@/lib/capacitor';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { DhakaClockPill } from './DhakaClockPill';
import { MobileBottomNav, type StaffNavKey } from './MobileBottomNav';
import { SignOutConfirmButton } from './SignOutConfirmButton';

interface StaffShellProps {
  children: ReactNode;
  activeTab?: StaffNavKey;
  onSelectTab?: (tab: StaffNavKey) => void;
  staffName?: string;
  staffInitials?: string;
  staffPhotoUrl?: string | null;
  staffStatus?: 'on_duty' | 'waiting' | 'idle';
  unreadAlerts?: number;
  canSwitchToAdmin?: boolean;
  showSignOut?: boolean;
  containedPreview?: boolean;
  onPullToRefresh?: () => void;
  className?: string;
}

function subscribeNoop() {
  return () => undefined;
}

function getAppModeSnapshot(): boolean {
  return isNativeApp() || isAndroidAppUserAgent(navigator.userAgent);
}

function getAppModeServerSnapshot(): boolean {
  return false;
}

export function StaffShell({
  children,
  activeTab = 'home',
  onSelectTab,
  staffName = 'Staff Member',
  staffInitials = 'SM',
  staffPhotoUrl = null,
  staffStatus = 'idle',
  unreadAlerts = 0,
  canSwitchToAdmin = false,
  showSignOut = false,
  containedPreview = false,
  onPullToRefresh,
  className,
}: StaffShellProps) {
  const hideAdminInApp = useSyncExternalStore(
    subscribeNoop,
    getAppModeSnapshot,
    getAppModeServerSnapshot,
  );
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const crossedThresholdRef = useRef(false);

  const canPull = Boolean(onPullToRefresh) && !containedPreview && !refreshing;

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!canPull || window.scrollY > 2 || document.querySelector('[role="dialog"]')) {
      touchStartRef.current = null;
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    crossedThresholdRef.current = false;
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || !canPull) return;
    const touch = event.touches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
      if (pullDistance > 0) setPullDistance(0);
      return;
    }
    const clamped = Math.min(82, Math.round(dy * 0.45));
    setPullDistance(clamped);
    if (clamped >= 56 && !crossedThresholdRef.current) {
      crossedThresholdRef.current = true;
      triggerHaptic('tap');
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current) return;
    touchStartRef.current = null;
    if (pullDistance >= 56 && onPullToRefresh) {
      setRefreshing(true);
      setPullDistance(48);
      triggerHaptic('success');
      onPullToRefresh();
      window.setTimeout(() => {
        setRefreshing(false);
        setPullDistance(0);
      }, 750);
    } else {
      setPullDistance(0);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className={cn(
        'relative flex flex-col',
        containedPreview
          ? 'min-h-[640px] overflow-hidden rounded-3xl border border-[#FF6A1A]/20 bg-[#0A0706]'
          : 'min-h-dvh',
        className,
      )}
    >
      {/* Top Staff Header */}
      <header
        className={cn(
          'sticky top-0 z-30 border-b border-white/[0.07] bg-[#0E0908]/85 px-4 pb-3 backdrop-blur-xl',
          containedPreview
            ? 'pt-3'
            : 'pt-[max(0.75rem,env(safe-area-inset-top,var(--safe-area-inset-top,0px)))]',
        )}
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <Link href="/staff" className="shrink-0">
            <EmberLogo size="sm" showWordmark subtitle="Staff Portal" />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <DhakaClockPill compact className="hidden xs:inline-flex sm:inline-flex" />

            {canSwitchToAdmin && !hideAdminInApp && (
              <Link
                href="/admin"
                title="Switch to Admin Panel"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-[#D7C7BF] transition hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]"
              >
                <Shield className="h-3.5 w-3.5 text-[#FFB347]" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}

            {onSelectTab && (
              <button
                type="button"
                onClick={() => onSelectTab('accounts')}
                aria-label="Open Money Hishab"
                className={cn(
                  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition',
                  activeTab === 'accounts'
                    ? 'border-[#FF6A1A]/60 bg-[#FF6A1A]/20 text-[#FFF7F2]'
                    : 'border-white/10 bg-white/[0.04] text-[#D7C7BF] hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]',
                )}
              >
                <Wallet className="h-3.5 w-3.5 text-[#FFB347]" />
                <span className="hidden sm:inline">Hishab</span>
              </button>
            )}

            {onSelectTab && (
              <button
                type="button"
                onClick={() => onSelectTab('hours')}
                aria-label="Open My Hours"
                className={cn(
                  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition',
                  activeTab === 'hours'
                    ? 'border-[#FF6A1A]/60 bg-[#FF6A1A]/20 text-[#FFF7F2]'
                    : 'border-white/10 bg-white/[0.04] text-[#D7C7BF] hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]',
                )}
              >
                <Clock className="h-3.5 w-3.5 text-[#FFB347]" />
                <span className="hidden sm:inline">Hours</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectTab?.('alerts')}
              aria-label="Open alerts"
              className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#D7C7BF] transition hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]"
            >
              <Bell className="h-4 w-4" />
              {unreadAlerts > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#FF6A1A]" />
              )}
            </button>

            {showSignOut && <SignOutConfirmButton variant="icon" />}

            {onSelectTab ? (
              <button
                type="button"
                onClick={() => onSelectTab('profile')}
                aria-label="Open profile"
                title="Profile & Security PIN"
                className={cn(
                  'cursor-pointer rounded-full transition focus-visible:ring-2 focus-visible:ring-[#FF6A1A] focus-visible:outline-none',
                  activeTab === 'profile' && 'ring-2 ring-[#FFB347]',
                )}
              >
                <AvatarFireRing
                  name={staffName}
                  initials={staffInitials}
                  photoUrl={staffPhotoUrl}
                  status={staffStatus}
                  size="sm"
                />
              </button>
            ) : (
              <AvatarFireRing
                name={staffName}
                initials={staffInitials}
                photoUrl={staffPhotoUrl}
                status={staffStatus}
                size="sm"
              />
            )}
          </div>
        </div>
      </header>

      {/* Main content */}
      <main
        className={cn(
          'relative z-10 mx-auto w-full max-w-2xl flex-1 px-4 pt-5',
          containedPreview ? 'pb-24' : 'pb-28',
        )}
      >
        {(pullDistance > 12 || refreshing) && (
          <div
            className="mb-3 flex items-center justify-center transition-all duration-150"
            style={{ opacity: refreshing ? 1 : Math.min(1, pullDistance / 52) }}
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#FF6A1A]/35 bg-[#19100D]/95 px-3.5 py-1.5 text-xs font-medium text-[#FFE099] shadow-lg">
              {refreshing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#FF6A1A]" />
              ) : (
                <Flame className="h-3.5 w-3.5 text-[#FF6A1A]" />
              )}
              <span>
                {refreshing
                  ? 'Syncing shifts...'
                  : pullDistance >= 56
                    ? 'Release to refresh'
                    : 'Pull down to refresh'}
              </span>
            </div>
          </div>
        )}
        {children}
      </main>

      {/* Mobile Bottom Nav */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        unreadAlerts={unreadAlerts}
        className={containedPreview ? 'sticky bottom-0' : undefined}
      />
    </div>
  );
}
