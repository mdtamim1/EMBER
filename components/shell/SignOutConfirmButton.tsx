'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { GlowButton } from '@/components/ui/GlowButton';
import { Modal } from '@/components/ui/Modal';
import { clearOfflineBootstrapContext } from '@/lib/offline-queue';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

interface SignOutConfirmButtonProps {
  variant?: 'icon' | 'sidebar' | 'button';
  collapsed?: boolean;
  className?: string;
}

export function SignOutConfirmButton({
  variant = 'icon',
  collapsed = false,
  className,
}: SignOutConfirmButtonProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleConfirmLogout = async () => {
    setSigningOut(true);
    try {
      await Promise.allSettled([
        clearOfflineBootstrapContext(),
        fetch('/auth/signout', { method: 'POST', credentials: 'same-origin' }),
        createClient().auth.signOut(),
      ]);
    } finally {
      window.location.replace('/login');
    }
  };

  return (
    <>
      {variant === 'icon' && (
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          title="Log out"
          aria-label="Log out"
          className={cn(
            'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#D7C7BF] transition hover:border-[#E5231B]/50 hover:text-[#FF6B6B]',
            className,
          )}
        >
          <LogOut className="h-4 w-4" />
        </button>
      )}

      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-[#D7C7BF] transition hover:border-[#E5231B]/45 hover:text-[#FF6B6B]',
            collapsed && 'justify-center px-0',
            className,
          )}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      )}

      {variant === 'button' && (
        <GlowButton
          type="button"
          variant="danger"
          size="sm"
          leftIcon={<LogOut className="h-3.5 w-3.5" />}
          onClick={() => setConfirmOpen(true)}
          className={className}
        >
          Log Out
        </GlowButton>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!signingOut) setConfirmOpen(false);
        }}
        title="Log Out of Oida Oiday"
        size="sm"
        footer={
          <>
            <GlowButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={signingOut}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </GlowButton>
            <GlowButton
              type="button"
              variant="danger"
              size="sm"
              loading={signingOut}
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
              onClick={handleConfirmLogout}
            >
              Yes, Log Out
            </GlowButton>
          </>
        }
      >
        <p className="font-semibold text-[#FFF7F2]">Are you sure for logging out?</p>
        <p className="mt-1.5 text-xs text-[#9B8A82]">
          You stay signed in automatically whenever you open the app until you confirm logging out.
        </p>
      </Modal>
    </>
  );
}
