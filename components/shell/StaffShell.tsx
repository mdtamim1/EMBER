'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Bell, Clock, LayoutGrid, LogOut, Shield } from 'lucide-react';
import { AvatarFireRing } from '@/components/ui/AvatarFireRing';
import { EmberLogo } from '@/components/ui/EmberLogo';
import { cn } from '@/lib/utils';
import { DhakaClockPill } from './DhakaClockPill';
import { MobileBottomNav, type StaffNavKey } from './MobileBottomNav';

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
  className?: string;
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
  className,
}: StaffShellProps) {
  return (
    <div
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
          <Link href="/" className="shrink-0">
            <EmberLogo size="sm" showWordmark subtitle="Staff Portal" />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <DhakaClockPill compact className="hidden xs:inline-flex sm:inline-flex" />

            {canSwitchToAdmin && (
              <Link
                href="/admin"
                title="Switch to Admin Panel"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-[#D7C7BF] transition hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]"
              >
                <Shield className="h-3.5 w-3.5 text-[#FFB347]" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}

            <Link
              href="/design-preview"
              title="Design Preview"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#D7C7BF] transition hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]"
            >
              <LayoutGrid className="h-4 w-4" />
            </Link>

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

            {showSignOut && (
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  title="Sign out"
                  aria-label="Sign out"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#D7C7BF] transition hover:border-[#E5231B]/50 hover:text-[#FF6B6B]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            )}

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
