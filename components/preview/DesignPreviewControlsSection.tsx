'use client';

import { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  KeyRound,
  Phone,
  ScanFace,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  AvatarFireRing,
  Badge,
  GlassCard,
  GlowButton,
  Input,
  Modal,
  useToast,
} from '@/components/ui';

export function DesignPreviewControlsSection() {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [pinValue, setPinValue] = useState('4829');
  const [phoneValue, setPhoneValue] = useState('+880 1712-441101');
  const [errorField, setErrorField] = useState('');

  const triggerLoadingDemo = () => {
    setLoadingDemo(true);
    window.setTimeout(() => {
      setLoadingDemo(false);
      pushToast({
        title: 'Face check-in verified (97.2%)',
        description: 'Recorded at 12:00 Asia/Dhaka · Waiting for outgoing handover approval.',
        variant: 'success',
      });
    }, 1100);
  };

  return (
    <div className="space-y-6">
      {/* Buttons & Hero Check-In CTA */}
      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard variant="default" className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[#FFF7F2]">
                Glow Buttons & Hero Check-In
              </h3>
              <p className="text-xs text-[#9B8A82]">
                Hover sheen sweep, spring micro-press, and loading state
              </p>
            </div>
            <Badge variant="ember">Interactive</Badge>
          </div>

          <GlowButton
            variant="primary"
            size="hero"
            fullWidth
            loading={loadingDemo}
            onClick={triggerLoadingDemo}
            leftIcon={<ScanFace className="h-6 w-6" />}
          >
            Tap to Check In (Face Scan)
          </GlowButton>

          <div className="flex flex-wrap items-center gap-2.5">
            <GlowButton variant="primary" size="md" leftIcon={<Sparkles className="h-4 w-4" />}>
              Primary
            </GlowButton>
            <GlowButton variant="gold" size="md">
              Gold Action
            </GlowButton>
            <GlowButton variant="secondary" size="md">
              Secondary
            </GlowButton>
            <GlowButton variant="danger" size="md">
              Reject / Alert
            </GlowButton>
            <GlowButton variant="ghost" size="md">
              Ghost
            </GlowButton>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-white/[0.06] pt-4">
            <GlowButton
              variant="secondary"
              size="sm"
              onClick={() => setModalOpen(true)}
              leftIcon={<UserCheck className="h-3.5 w-3.5 text-[#FFB347]" />}
            >
              Open Handover Modal
            </GlowButton>
            <GlowButton
              variant="secondary"
              size="sm"
              onClick={() =>
                pushToast({
                  title: 'Shift starts in 15 minutes',
                  description: 'Apnar duty 15 minute por shuru hobe, dokane ashar jonno ready hon.',
                  variant: 'ember',
                })
              }
              leftIcon={<BellRing className="h-3.5 w-3.5 text-[#FF6A1A]" />}
            >
              Trigger Ember Toast
            </GlowButton>
            <GlowButton
              variant="secondary"
              size="sm"
              onClick={() =>
                pushToast({
                  title: 'Handover waiting 18 min',
                  description: 'Incoming Shift B check-in awaits outgoing approval.',
                  variant: 'warning',
                })
              }
            >
              Warning Toast
            </GlowButton>
            <GlowButton
              variant="secondary"
              size="sm"
              onClick={() =>
                pushToast({
                  title: 'Face liveness check failed',
                  description: 'Move closer to soft light and blink naturally.',
                  variant: 'error',
                })
              }
            >
              Error Toast
            </GlowButton>
          </div>
        </GlassCard>

        {/* Badges & Avatar Fire Rings */}
        <GlassCard variant="default" className="space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-[#FFF7F2]">
              Avatar Fire Rings & Domain Badges
            </h3>
            <p className="text-xs text-[#9B8A82]">
              Live visual status across staff portals and the admin feed
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 rounded-2xl border border-white/[0.06] bg-[#0A0706]/55 p-4">
            <div className="flex flex-col items-center gap-1.5">
              <AvatarFireRing name="Shift A Staff" initials="SA" status="on_duty" size="lg" />
              <span className="text-[11px] text-emerald-300">On Duty</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <AvatarFireRing name="Shift B Staff" initials="SB" status="waiting" size="lg" />
              <span className="text-[11px] text-amber-300">Waiting</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <AvatarFireRing name="Shift C Staff" initials="SC" status="idle" size="lg" />
              <span className="text-[11px] text-[#9B8A82]">Standby</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <AvatarFireRing name="Shop Owner" initials="SO" status="admin" size="lg" />
              <span className="text-[11px] text-[#FFB347]">Owner</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant="on_duty" pulse>
              On Duty · Shift A
            </Badge>
            <Badge variant="waiting" pulse>
              Waiting for Approval
            </Badge>
            <Badge variant="late">Late +18m</Badge>
            <Badge variant="swapped">Duty Swapped</Badge>
            <Badge variant="closed">Friday Closed</Badge>
            <Badge variant="approved" icon={<CheckCircle2 className="h-3 w-3" />}>
              Approved
            </Badge>
            <Badge variant="rejected" icon={<ShieldAlert className="h-3 w-3" />}>
              Rejected
            </Badge>
            <Badge variant="ember">Ember Core</Badge>
            <Badge variant="gold">Paid Favour</Badge>
          </div>
        </GlassCard>
      </div>

      {/* Inputs */}
      <GlassCard variant="default" className="space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-[#FFF7F2]">Form Inputs</h3>
          <p className="text-xs text-[#9B8A82]">
            High-contrast inputs sized for quick thumb entry on mobile devices
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label="Staff Phone Number"
            value={phoneValue}
            onChange={(e) => setPhoneValue(e.target.value)}
            leftIcon={<Phone className="h-4 w-4" />}
            helperText="Used for SMS/push alerts and login"
          />
          <Input
            label="4-Digit Security PIN"
            type="password"
            value={pinValue}
            onChange={(e) => setPinValue(e.target.value)}
            leftIcon={<KeyRound className="h-4 w-4" />}
            helperText="Tap eye icon to reveal PIN"
          />
          <Input
            label="Validation Error Preview"
            value={errorField}
            onChange={(e) => setErrorField(e.target.value)}
            placeholder="Enter override reason..."
            error="Override reason is required for admin audit logs"
          />
        </div>
      </GlassCard>

      {/* Interactive Handover Modal Preview */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Approve Shift Handover?"
        subtitle="Sabbir Hossain arrived at 12:14 (Asia/Dhaka) for Shift B. Approving starts Sabbir's duty and logs +14 min covered time."
        footer={
          <>
            <GlowButton variant="ghost" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </GlowButton>
            <GlowButton
              variant="primary"
              size="sm"
              onClick={() => {
                setModalOpen(false);
                pushToast({
                  title: 'Handover approved',
                  description: 'Sabbir is now On Duty · +14 min added to your owed ledger.',
                  variant: 'success',
                });
              }}
            >
              Confirm & Hand Over
            </GlowButton>
          </>
        }
      >
        <div className="flex items-center gap-4 rounded-2xl border border-[#FF6A1A]/20 bg-[#0A0706]/65 p-4">
          <AvatarFireRing name="Sabbir Hossain" initials="SH" status="waiting" size="lg" />
          <div className="space-y-1">
            <p className="font-display text-sm font-semibold text-[#FFF7F2]">Sabbir Hossain</p>
            <p className="text-xs text-[#A8948B]">Face confidence 96.4% · Liveness verified</p>
            <Badge variant="waiting" pulse>
              Waiting for approval
            </Badge>
          </div>
        </div>
      </Modal>
    </div>
  );
}
