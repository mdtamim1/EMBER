'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Bell, CalendarDays, Flame, Scale, Users } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { EMBER_SPRING } from '@/lib/motion';
import { cn } from '@/lib/utils';

export type StaffNavKey =
  'home' | 'duty' | 'hours' | 'accounts' | 'team' | 'ledger' | 'alerts' | 'profile';

interface MobileBottomNavProps {
  activeTab: StaffNavKey;
  onSelectTab?: (tab: StaffNavKey) => void;
  unreadAlerts?: number;
  className?: string;
}

const NAV_ITEMS: Array<{
  key: StaffNavKey;
  label: string;
  href: string;
  icon: typeof Flame;
}> = [
  { key: 'home', label: 'Home', href: '/staff', icon: Flame },
  { key: 'duty', label: 'My Duty', href: '/staff?tab=duty', icon: CalendarDays },
  { key: 'team', label: 'Team', href: '/staff?tab=team', icon: Users },
  { key: 'ledger', label: 'Ledger', href: '/staff?tab=ledger', icon: Scale },
  { key: 'alerts', label: 'Alerts', href: '/staff?tab=alerts', icon: Bell },
];

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  unreadAlerts = 2,
  className,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Staff navigation"
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t border-[#FF6A1A]/20 bg-[#120C0A]/90 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom,var(--safe-area-inset-bottom,0px)))] backdrop-blur-2xl',
        className,
      )}
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;

          const content = (
            <div className="relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition-colors">
              {isActive && (
                <motion.span
                  layoutId="ember-staff-bottom-pill"
                  transition={EMBER_SPRING}
                  className="absolute inset-0 rounded-xl border border-[#FF6A1A]/35 bg-gradient-to-b from-[#FF6A1A]/20 to-[#E5231B]/10 shadow-[0_0_20px_-6px_rgba(255,106,26,0.6)]"
                />
              )}
              <div className="relative z-10">
                <Icon
                  className={cn(
                    'h-5 w-5 transition-colors',
                    isActive ? 'text-[#FFB347]' : 'text-[#9B8A82]',
                  )}
                />
                {item.key === 'alerts' && unreadAlerts > 0 && (
                  <span className="absolute -top-1 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E5231B] px-1 text-[9px] font-bold text-white ring-2 ring-[#120C0A]">
                    {unreadAlerts}
                  </span>
                )}
              </div>
              <span
                className={cn(
                  'relative z-10 text-[10px] font-semibold tracking-wide',
                  isActive ? 'text-[#FFF7F2]' : 'text-[#9B8A82]',
                )}
              >
                {item.label}
              </span>
            </div>
          );

          if (onSelectTab) {
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onSelectTab(item.key);
                }}
                aria-current={isActive ? 'page' : undefined}
                className="cursor-pointer rounded-xl transition-transform active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A1A]"
              >
                {content}
              </button>
            );
          }

          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A1A] rounded-xl"
            >
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
