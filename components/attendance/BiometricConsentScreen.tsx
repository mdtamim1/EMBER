'use client';

import { useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, GlassCard, GlowButton, useToast } from '@/components/ui';

interface BiometricConsentScreenProps {
  onConsented: (consentedAt: string) => void;
  onCancel?: () => void;
}

export function BiometricConsentScreen({ onConsented, onCancel }: BiometricConsentScreenProps) {
  const { pushToast } = useToast();
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleAcceptConsent = async () => {
    if (!agreed) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/staff/biometric-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'v1.0' }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not save biometric consent.');
      }

      pushToast({
        title: 'Biometric Privacy Consent Recorded',
        description: 'Automated live check-in is now unlocked.',
        variant: 'success',
      });
      onConsented(payload.biometricConsentAt);
    } catch (err) {
      pushToast({
        title: 'Consent failed',
        description: err instanceof Error ? err.message : 'Unable to save consent.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard variant="ember" className="mx-auto w-full max-w-lg space-y-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#FFB347]/35 bg-[#FF6A1A]/15 text-[#FFB347]">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <div>
          <Badge variant="ember" className="mb-1.5">
            Privacy Notice · Policy v1.0
          </Badge>
          <h2 className="font-display text-lg font-bold text-[#FFF7F2]">
            Biometric Face Data Consent
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#D7C7BF]">
            EMBER uses on-device face landmarks and server-side mathematical embeddings exclusively
            to verify shop shift attendance and prevent proxy spoofing.
          </p>
        </div>
      </div>

      <ul className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0A0706]/65 p-4 text-xs text-[#D7C7BF]">
        <li className="flex items-start gap-2.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB347]" />
          <span>
            <strong className="text-[#FFF7F2]">Encrypted &amp; Private:</strong> Face templates are
            encrypted at rest (`AES-256-GCM`), and check-in selfies stay inside a private storage
            bucket accessible only via short-lived signed URLs.
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <span>
            <strong className="text-[#FFF7F2]">Live Anti-Spoof Only:</strong> Blink and subtle head
            turns run live in your browser to reject static photos or screen replays.
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8C4D]" />
          <span>
            <strong className="text-[#FFF7F2]">Right to Withdraw &amp; Purge:</strong> You may
            withdraw consent at any time in Profile, and the Shop Owner can permanently erase all
            biometric templates and capture photos on request.
          </span>
        </li>
      </ul>

      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-[#FFF7F2]">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#FF6A1A]"
        />
        <span>
          I understand and consent to EMBER processing my facial embedding and check-in photo solely
          for shop attendance verification.
        </span>
      </label>

      <div className="flex flex-wrap justify-end gap-2.5">
        {onCancel && (
          <GlowButton type="button" variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </GlowButton>
        )}
        <GlowButton
          type="button"
          variant="primary"
          size="md"
          disabled={!agreed}
          loading={submitting}
          leftIcon={<ShieldCheck className="h-4 w-4" />}
          onClick={handleAcceptConsent}
        >
          I Consent &amp; Enable Face Scan
        </GlowButton>
      </div>
    </GlassCard>
  );
}
