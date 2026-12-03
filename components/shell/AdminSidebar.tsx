'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight,
  BarChart3,
  BellRing,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  History,
  LayoutDashboard,
  LogOut,
  Palette,
  ScanFace,
  Settings,
  Smartphone,
  Users,
} from 'lucide-react';
import { AvatarFireRing } from '@/components/ui/AvatarFireRing';
import { Badge } from '@/components/ui/Badge';
import { EmberLogo } from '@/components/ui/EmberLogo';
import { EMBER_SPRING } from '@/lib/motion';
import { cn } from '@/lib/utils';

export type AdminSectionKey =
  | 'dashboard'
  | 'schedule'
  | 'attendance'
  | 'staff'
  | 'swaps'
  | 'notifications'
  | 'reports'
  | 'audit'
  | 'settings';

interface AdminSidebarProps {
  activeSection: AdminSectionKey;
  onSelectSection?: (section: AdminSectionKey) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  adminName?: string;
  adminInitials?: string;
  showSignOut?: boolean;
  className?: string;
}

const ADMIN_NAV_ITEMS: Array<{
  key: AdminSectionKey;
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  badge?: string;
}> = [
  {
    key: 'dashboard',
    label: 'Control Center',
    href: '/admin',
    icon: LayoutDashboard,
    badge: 'Live',
  },
  { key: 'schedule', label: 'Schedule', href: '/admin?section=schedule', icon: CalendarRange },
  { key: 'attendance', label: 'Attendance', href: '/admin?section=attendance', icon: ScanFace },
  { key: 'staff', label: 'Staff Roster', href: '/admin?section=staff', icon: Users },
  { key: 'swaps', label: 'Swaps & Ledger', href: '/admin?section=swaps', icon: ArrowLeftRight },
  {
    key: 'notifications',
    label: 'Alerts & Push Log',
    href: '/admin?section=notifications',
    icon: BellRing,
  },
  { key: 'reports', label: 'Monthly Reports', href: '/admin?section=reports', icon: BarChart3 },
  { key: 'audit', label: 'Audit Log', href: '/admin?section=audit', icon: History },
  { key: 'settings', label: 'Shop Settings', href: '/admin?section=settings', icon: Settings },
];

export function AdminSidebar({
  activeSection,
  onSelectSection,
  collapsed = false,
  onToggleCollapse,
  adminName = 'Shop Owner',
  adminInitials = 'SO',
  showSignOut = false,
  className,
}: AdminSidebarProps) {
  return (
    <aside
      aria-label="Admin sidebar"
      className={cn(
        'relative flex h-full flex-col border-r border-[#FF6A1A]/16 bg-[#110C0A]/92 backdrop-blur-2xl transition-all duration-300',
        collapsed ? 'w-[84px]' : 'w-[264px]',
        className,
      )}
    >
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-5">
        <Link href="/" className="min-w-0 focus-visible:outline-none">
          <EmberLogo
            size="md"
            showWordmark={!collapsed}
            subtitle={collapsed ? undefined : 'Admin Command'}
          />
        </Link>

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#A8948B] transition hover:border-[#FF6A1A]/35 hover:text-[#FFF7F2] lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation */}
      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        {!collapsed && (
          <p className="px-3 pb-1 text-[10px] font-semibold tracking-[0.18em] text-[#9B8A82] uppercase">
            Shop Operations
          </p>
        )}

        {ADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.key;

          const inner = (
            <div
              className={cn(
                'relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                collapsed && 'justify-center px-0',
                isActive ? 'text-[#FFF7F2]' : 'text-[#A8948B] hover:text-[#FFF7F2]',
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="ember-admin-nav-active"
                  transition={EMBER_SPRING}
                  className="absolute inset-0 rounded-xl border border-[#FF6A1A]/35 bg-gradient-to-r from-[#FF6A1A]/20 via-[#FF6A1A]/10 to-transparent shadow-[0_0_24px_-8px_rgba(255,106,26,0.5)]"
                />
              )}
              <Icon
                className={cn(
                  'relative z-10 h-4 w-4 shrink-0',
                  isActive ? 'text-[#FFB347]' : 'text-current',
                )}
              />
              {!collapsed && <span className="relative z-10 flex-1 truncate">{item.label}</span>}
              {!collapsed && item.badge && (
                <Badge variant="ember" pulse className="relative z-10 px-2 py-0.5 text-[10px]">
                  {item.badge}
                </Badge>
              )}
            </div>
          );

          if (onSelectSection) {
            return (
              <button
                key={item.key}
                type="button"
                title={collapsed ? item.label : undefined}
                onClick={() => onSelectSection(item.key)}
                className="w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A1A] rounded-xl"
              >
                {inner}
              </button>
            );
          }

          return (
            <Link
              key={item.key}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A1A] rounded-xl"
            >
              {inner}
            </Link>
          );
        })}

        <div className="my-3 border-t border-white/[0.06] pt-3">
          {!collapsed && (
            <p className="px-3 pb-1 text-[10px] font-semibold tracking-[0.18em] text-[#9B8A82] uppercase">
              Portals & System
            </p>
          )}
          <Link
            href="/staff"
            title={collapsed ? 'Staff Portal' : undefined}
            className={cn(
              'flex min-h-[42px] items-center gap-3 rounded-xl px-3 py-2 text-sm text-[#A8948B] transition hover:bg-white/[0.04] hover:text-[#FFF7F2]',
              collapsed && 'justify-center px-0',
            )}
          >
            <Smartphone className="h-4 w-4 shrink-0 text-[#FF6A1A]" />
            {!collapsed && <span>Staff Portal View</span>}
          </Link>
          <Link
            href="/design-preview"
            title={collapsed ? 'Design Preview' : undefined}
            className={cn(
              'flex min-h-[42px] items-center gap-3 rounded-xl px-3 py-2 text-sm text-[#A8948B] transition hover:bg-white/[0.04] hover:text-[#FFF7F2]',
              collapsed && 'justify-center px-0',
            )}
          >
            <Palette className="h-4 w-4 shrink-0 text-[#FFB347]" />
            {!collapsed && <span>Design Preview</span>}
          </Link>
        </div>
      </div>

      {/* Owner footer card */}
      <div className="space-y-2 border-t border-white/[0.06] p-3">
        <div
          className={cn(
            'flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5',
            collapsed && 'justify-center p-2',
          )}
        >
          <AvatarFireRing name={adminName} initials={adminInitials} status="admin" size="sm" />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#FFF7F2]">{adminName}</p>
              <p className="truncate text-[11px] text-[#FFB347]">Shop Owner · Admin</p>
            </div>
          )}
        </div>
        {showSignOut && (
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className={cn(
                'flex w-full cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-[#D7C7BF] transition hover:border-[#E5231B]/45 hover:text-[#FF6B6B]',
                collapsed && 'justify-center px-0',
              )}
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </button>
          </form>
        )}
      </div>
    </aside>
  );
}
