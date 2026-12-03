'use client';

import { useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { AlertTriangle, Gavel, ShieldAlert } from 'lucide-react';
import { AvatarFireRing, Badge, GlassCard, GlowButton, useToast } from '@/components/ui';
import { evaluateWaitingHandoverStatus } from '@/features/shifts/engine';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { getInitials } from '@/lib/utils';
import { formatSecondsAsClock, useLiveNowMs } from './shift-ui-helpers';

export interface AdminPendingHandoverItem {
  id: string;
  requestedAt: string;
  outgoingStaffName: string;
  incomingStaffName: string;
  incomingPhotoSignedUrl: string | null;
  shiftDate: string;
  outgoingShiftCode: string;
  incomingShiftCode: string;
  reminderCount: number;
}

interface AdminPendingHandoversPanelProps {
  handovers: AdminPendingHandoverItem[];
  handoverTimeoutMinutes: number;
  onActionComplete: () => void;
  showEmptyState?: boolean;
}

export function AdminPendingHandoversPanel({
  handovers,
  handoverTimeoutMinutes,
  onActionComplete,
  showEmptyState = false,
}: AdminPendingHandoversPanelProps) {
  const nowMs = useLiveNowMs();
  const { pushToast } = useToast();
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [overridingId, setOverridingId] = useState<string | null>(null);

  if (handovers.length === 0) {
    if (!showEmptyState) return null;
    return (
      <GlassCard variant="default" className="flex items-center justify-between">
        <div>
          <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
            Pending Handover Overrides (0)
          </h3>
          <p className="text-xs text-[#9B8A82]">
            No staff members are currently stuck waiting for outgoing approval.
          </p>
        </div>
        <Badge variant="approved">Clear</Badge>
      </GlassCard>
    );
  }

  const handleForceOverride = async (handoverId: string) => {
    const reason = (reasonById[handoverId] ?? '').trim();
    if (reason.length < 3) {
      pushToast({
        title: 'Override reason required',
        description: 'Enter a clear reason (min 3 characters) for the permanent audit log.',
        variant: 'warning',
      });
      return;
    }

    setOverridingId(handoverId);
    try {
      const res = await fetch('/api/admin/handovers/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoverId, reason }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Failed to override handover.');
      }

      pushToast({
        title: 'Handover Force-Approved',
        description: payload.ledgerEntry
          ? `Closed via Admin override · ${payload.ledgerEntry.minutes}m overlap recorded.`
          : 'Closed via Admin override and logged in audit trail.',
        variant: 'success',
      });
      setReasonById((prev) => {
        const next = { ...prev };
        delete next[handoverId];
        return next;
      });
      onActionComplete();
    } catch (err) {
      pushToast({
        title: 'Override failed',
        description: err instanceof Error ? err.message : 'Unable to override handover.',
        variant: 'error',
      });
    } finally {
      setOverridingId(null);
    }
  };

  return (
    <GlassCard variant="ember" animatedBorder className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-300" />
          <div>
            <h2 className="font-display text-base font-bold text-[#FFF7F2]">
              Pending Handovers Requiring Attention ({handovers.length})
            </h2>
            <p className="text-xs text-[#D7C7BF]">
              Override finalizes outgoing shift immediately with a mandatory reason in audit_log
            </p>
          </div>
        </div>
        <Badge variant="waiting" pulse icon={<AlertTriangle className="h-3 w-3" />}>
          Timeout: {handoverTimeoutMinutes}m
        </Badge>
      </div>

      <div className="space-y-3">
        {handovers.map((item) => {
          const evalStatus =
            nowMs !== null
              ? evaluateWaitingHandoverStatus(
                  new Date(item.requestedAt),
                  new Date(nowMs),
                  handoverTimeoutMinutes,
                )
              : null;

          return (
            <div
              key={item.id}
              className="space-y-3 rounded-2xl border border-white/10 bg-[#0A0706]/65 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {item.incomingPhotoSignedUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.incomingPhotoSignedUrl}
                      alt={item.incomingStaffName}
                      className="h-12 w-12 rounded-xl border border-[#FF6A1A]/35 -scale-x-100 object-cover"
                    />
                  ) : (
                    <AvatarFireRing
                      name={item.incomingStaffName}
                      initials={getInitials(item.incomingStaffName)}
                      status="waiting"
                      size="md"
                    />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-sm font-bold text-[#FFF7F2]">
                        {item.outgoingStaffName} (Shift {item.outgoingShiftCode}) →{' '}
                        {item.incomingStaffName} (Shift {item.incomingShiftCode})
                      </p>
                      {item.reminderCount > 0 && (
                        <Badge variant="waiting">{item.reminderCount} reminder(s)</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#FFB347]">
                      {item.shiftDate} · Checked in{' '}
                      {formatInTimeZone(new Date(item.requestedAt), SHOP_TIMEZONE, 'HH:mm:ss')} BDT
                    </p>
                  </div>
                </div>

                <Badge variant={evalStatus?.isOverdue ? 'rejected' : 'waiting'} pulse>
                  {evalStatus
                    ? `${evalStatus.isOverdue ? 'Overdue ' : 'Waiting '}${formatSecondsAsClock(evalStatus.elapsedSeconds)}`
                    : 'Pending'}
                </Badge>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={reasonById[item.id] ?? ''}
                  onChange={(e) =>
                    setReasonById((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Logged reason (e.g. Outgoing staff phone unreachable)"
                  maxLength={300}
                  className="flex-1 rounded-xl border border-white/12 bg-black/45 px-3.5 py-2 text-xs text-[#FFF7F2] placeholder:text-[#9B8A82] focus:border-[#FF6A1A] focus:outline-none"
                />
                <GlowButton
                  variant="danger"
                  size="sm"
                  loading={overridingId === item.id}
                  leftIcon={<Gavel className="h-3.5 w-3.5" />}
                  onClick={() => handleForceOverride(item.id)}
                >
                  Force Override Handover
                </GlowButton>
              </div>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
