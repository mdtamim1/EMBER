'use client';

import { useState, type ReactNode } from 'react';
import { Bell, Menu, X } from 'lucide-react';
import { AvatarFireRing } from '@/components/ui/AvatarFireRing';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { AdminSidebar, type AdminSectionKey } from './AdminSidebar';
import { DhakaClockPill } from './DhakaClockPill';

interface AdminShellProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  activeSection?: AdminSectionKey;
  onSelectSection?: (section: AdminSectionKey) => void;
  adminName?: string;
  adminInitials?: string;
  showSignOut?: boolean;
  containedPreview?: boolean;
  className?: string;
}

export function AdminShell({
  children,
  title = 'Control Center',
  subtitle = 'Live shop floor telemetry · Asia/Dhaka',
  activeSection = 'dashboard',
  onSelectSection,
  adminName = 'Shop Owner',
  adminInitials = 'SO',
  showSignOut = false,
  containedPreview = false,
  className,
}: AdminShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div
      className={cn(
        'relative flex',
        containedPreview
          ? 'min-h-[620px] overflow-hidden rounded-3xl border border-[#FF6A1A]/20 bg-[#0A0706]'
          : 'min-h-dvh',
        className,
      )}
    >
      {/* Desktop Sidebar */}
      <div className="hidden lg:block lg:shrink-0">
        <div className={containedPreview ? 'h-full' : 'sticky top-0 h-dvh'}>
          <AdminSidebar
            activeSection={activeSection}
            onSelectSection={onSelectSection}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((prev) => !prev)}
            adminName={adminName}
            adminInitials={adminInitials}
            showSignOut={showSignOut}
          />
        </div>
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />
          <div className="relative z-10 h-full w-72">
            <AdminSidebar
              activeSection={activeSection}
              onSelectSection={(sec) => {
                onSelectSection?.(sec);
                setMobileMenuOpen(false);
              }}
              adminName={adminName}
              adminInitials={adminInitials}
              showSignOut={showSignOut}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close sidebar"
              className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1C1411] text-[#FFF7F2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            'sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-white/[0.07] bg-[#0E0908]/85 px-4 pb-3.5 backdrop-blur-xl sm:px-6',
            containedPreview
              ? 'pt-3.5'
              : 'pt-[max(0.875rem,env(safe-area-inset-top,var(--safe-area-inset-top,0px)))]',
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[#FFF7F2] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display truncate text-lg font-bold text-[#FFF7F2] sm:text-xl">
                  {title}
                </h1>
                <Badge variant="gold" className="hidden sm:inline-flex">
                  Owner
                </Badge>
              </div>
              <p className="truncate text-xs text-[#9B8A82]">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <DhakaClockPill className="hidden md:inline-flex" />

            <button
              type="button"
              aria-label="Admin notifications"
              className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[#D7C7BF] transition hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]"
            >
              <Bell className="h-4 w-4" />
              <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-[#E5231B]" />
            </button>

            <AvatarFireRing
              name={adminName}
              initials={adminInitials}
              status="admin"
              size="sm"
              className="lg:hidden"
            />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
