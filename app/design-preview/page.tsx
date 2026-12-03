'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, LayoutGrid, ShieldCheck, Smartphone } from 'lucide-react';
import {
  DesignPreviewControlsSection,
  DesignPreviewHeroAndTokens,
  DesignPreviewMotionStatesSection,
} from '@/components/preview';
import { AdminShell, StaffShell, type AdminSectionKey, type StaffNavKey } from '@/components/shell';
import { PageTransition } from '@/components/three';
import { Badge, EmberLogo, GlassCard, GlowButton } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { FlameOrbMode } from '@/types';

type PreviewShellMode = 'standalone' | 'staff' | 'admin';

export default function DesignPreviewPage() {
  const [shellMode, setShellMode] = useState<PreviewShellMode>('standalone');
  const [orbMode, setOrbMode] = useState<FlameOrbMode>('idle');
  const [staffNav, setStaffNav] = useState<StaffNavKey>('home');
  const [adminSection, setAdminSection] = useState<AdminSectionKey>('dashboard');

  const content = (
    <PageTransition key={shellMode}>
      <div className="space-y-8">
        {/* Shell Mode Switcher Banner */}
        <GlassCard variant="default" padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Badge variant="ember">Preview Wrapper</Badge>
              <span className="text-xs text-[#D7C7BF]">
                Inspect components standalone or inside either role-aware layout shell
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0A0706]/70 p-1">
              <button
                type="button"
                onClick={() => setShellMode('standalone')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  shellMode === 'standalone'
                    ? 'bg-[#FF6A1A] font-semibold text-[#0A0706]'
                    : 'text-[#A8948B] hover:text-[#FFF7F2]',
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Standalone</span>
              </button>
              <button
                type="button"
                onClick={() => setShellMode('staff')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  shellMode === 'staff'
                    ? 'bg-[#FF6A1A] font-semibold text-[#0A0706]'
                    : 'text-[#A8948B] hover:text-[#FFF7F2]',
                )}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Staff Shell</span>
              </button>
              <button
                type="button"
                onClick={() => setShellMode('admin')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  shellMode === 'admin'
                    ? 'bg-[#FF6A1A] font-semibold text-[#0A0706]'
                    : 'text-[#A8948B] hover:text-[#FFF7F2]',
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Admin Shell</span>
              </button>
            </div>
          </div>
        </GlassCard>

        <DesignPreviewHeroAndTokens orbMode={orbMode} onOrbModeChange={setOrbMode} />

        <DesignPreviewControlsSection />

        <DesignPreviewMotionStatesSection />
      </div>
    </PageTransition>
  );

  if (shellMode === 'staff') {
    return (
      <StaffShell activeTab={staffNav} onSelectTab={setStaffNav} canSwitchToAdmin>
        {content}
      </StaffShell>
    );
  }

  if (shellMode === 'admin') {
    return (
      <AdminShell
        title="Design System in Admin Shell"
        subtitle="Desktop sidebar + live Dhaka telemetry active"
        activeSection={adminSection}
        onSelectSection={setAdminSection}
      >
        {content}
      </AdminShell>
    );
  }

  return (
    <div className="min-h-dvh text-[#FFF7F2]">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#0A0706]/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/">
              <GlowButton variant="ghost" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Home
              </GlowButton>
            </Link>
            <div className="h-5 w-px bg-white/10" />
            <EmberLogo size="sm" subtitle="Design Preview" />
          </div>

          <div className="flex items-center gap-2">
            <Link href="/staff">
              <GlowButton variant="secondary" size="sm">
                Staff View
              </GlowButton>
            </Link>
            <Link href="/admin">
              <GlowButton variant="primary" size="sm">
                Admin View
              </GlowButton>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{content}</main>
    </div>
  );
}
