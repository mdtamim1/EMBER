'use client';

import { useMemo, useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { BellRing, CheckCircle2, Play, Radio, Send } from 'lucide-react';
import { PushSubscriptionPrompt } from '@/components/notifications/PushSubscriptionPrompt';
import { Badge, EmptyState, GlassCard, GlowButton, useToast } from '@/components/ui';
import { SHOP_TIMEZONE } from '@/lib/constants';
import type { ShiftCode } from '@/types';
import type { Database } from '@/types/database';

type DeliveryRow = Database['public']['Tables']['notification_deliveries']['Row'];

interface StaffTargetOption {
  id: string;
  name: string;
  role: string;
  active: boolean;
}

interface AdminNotificationsPanelProps {
  deliveries: DeliveryRow[];
  users: StaffTargetOption[];
  reminderMinutes: number;
  onRefresh: () => void;
}

export function AdminNotificationsPanel({
  deliveries,
  users,
  reminderMinutes,
  onRefresh,
}: AdminNotificationsPanelProps) {
  const { pushToast } = useToast();
  const userNameMap = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);
  const staffPool = useMemo(() => users.filter((u) => u.active && u.role === 'staff'), [users]);

  const [testStaffId, setTestStaffId] = useState<string>(staffPool[0]?.id ?? '');
  const [testShiftCode, setTestShiftCode] = useState<ShiftCode>('A');
  const [sendingTest, setSendingTest] = useState(false);
  const [runningCron, setRunningCron] = useState(false);
  const [channelFilter, setChannelFilter] = useState<string>('all');

  const filteredDeliveries = useMemo(() => {
    if (channelFilter === 'all') return deliveries;
    return deliveries.filter((d) => d.channel === channelFilter);
  }, [deliveries, channelFilter]);

  const handleRunCronScheduler = async () => {
    setRunningCron(true);
    try {
      const res = await fetch('/api/notifications/scheduler', { method: 'POST' });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Scheduler failed.');

      pushToast({
        title:
          payload.dispatchedCount > 0
            ? `Dispatched ${payload.dispatchedCount} shift reminder(s)`
            : `No shifts due inside ${payload.reminderMinutes}m window right now`,
        description: 'Checked open-day scheduled shifts (including swaps) with Friday exclusion.',
        variant: payload.dispatchedCount > 0 ? 'success' : 'info',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Scheduler error',
        description: err instanceof Error ? err.message : 'Unable to run reminder scheduler.',
        variant: 'error',
      });
    } finally {
      setRunningCron(false);
    }
  };

  const handleSendTestReminder = async () => {
    if (!testStaffId) {
      pushToast({ title: 'Pick a target staff member', variant: 'warning' });
      return;
    }

    setSendingTest(true);
    try {
      const res = await fetch('/api/notifications/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testStaffId, testShiftCode }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not dispatch test alert.');

      pushToast({
        title: '15-Min Test Push & Voice Alert Sent',
        description: `Dispatched to ${userNameMap.get(testStaffId) ?? 'staff'} (Push delivered: ${payload.pushSent ?? 0}).`,
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Test alert failed',
        description: err instanceof Error ? err.message : 'Unable to send test reminder.',
        variant: 'error',
      });
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="space-y-6">
      <PushSubscriptionPrompt />

      {/* 15-Minute Early Scheduler & Test Dispatch */}
      <GlassCard variant="ember" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-[#FFB347]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#FFF7F2]">
                Pre-Shift Reminder Scheduler ({reminderMinutes}m Early · Open Days Only)
              </h2>
              <p className="text-xs text-[#D7C7BF]">
                Reads live assigned schedule (including accepted swaps), skips Fridays, pushes to
                devices &amp; triggers glowing Bangla/English Voice Alert
              </p>
            </div>
          </div>

          <GlowButton
            variant="secondary"
            size="sm"
            loading={runningCron}
            leftIcon={<Play className="h-3.5 w-3.5 text-[#FFB347]" />}
            onClick={handleRunCronScheduler}
          >
            Run Scheduler Tick Now
          </GlowButton>
        </div>

        <div className="grid gap-3 rounded-2xl border border-white/10 bg-[#0A0706]/65 p-3.5 sm:grid-cols-3">
          <select
            aria-label="Test reminder staff"
            value={testStaffId}
            onChange={(e) => setTestStaffId(e.target.value)}
            className="h-10 rounded-xl border border-white/15 bg-black/50 px-3 text-xs text-[#FFF7F2]"
          >
            {staffPool.map((u) => (
              <option key={u.id} value={u.id}>
                Target: {u.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Test shift code"
            value={testShiftCode}
            onChange={(e) => setTestShiftCode(e.target.value as ShiftCode)}
            className="h-10 rounded-xl border border-white/15 bg-black/50 px-3 text-xs text-[#FFF7F2]"
          >
            <option value="A">Shift A (07:00–12:00)</option>
            <option value="B">Shift B (12:00–17:00)</option>
            <option value="C">Shift C (17:00–22:00)</option>
          </select>

          <GlowButton
            variant="primary"
            size="sm"
            loading={sendingTest}
            leftIcon={<Send className="h-3.5 w-3.5" />}
            onClick={handleSendTestReminder}
          >
            Trigger 15-Min Test Alert
          </GlowButton>
        </div>
      </GlassCard>

      {/* Admin Notification Delivery Log */}
      <GlassCard variant="default" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-base font-bold text-[#FFF7F2]">
              Notification Delivery Log ({filteredDeliveries.length})
            </h3>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'in_app', 'web_push', 'voice_ack'] as const).map((channel) => (
              <button
                key={channel}
                type="button"
                onClick={() => setChannelFilter(channel)}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  channelFilter === channel
                    ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                    : 'border-white/10 bg-[#0A0706]/60 text-[#9B8A82]'
                }`}
              >
                {channel === 'all' ? 'All Channels' : channel.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {filteredDeliveries.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="No deliveries logged yet"
            description="Shift reminders, Web Push dispatches, failed face scan alerts, and 'I'm coming' confirmations appear here."
          />
        ) : (
          <div className="space-y-2.5">
            {filteredDeliveries.map((row) => {
              const targetName = userNameMap.get(row.user_id) ?? 'Staff';
              return (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0A0706]/60 p-3 text-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#FFF7F2]">{targetName}</span>
                      <Badge variant="gold">{row.channel.replace('_', ' ')}</Badge>
                      <Badge variant="ember">{row.event_type.replace(/_/g, ' ')}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-[#9B8A82]">
                      {row.endpoint_host ? `Host: ${row.endpoint_host}` : 'In-App / Telemetry'}
                      {row.error_message ? ` · ${row.error_message}` : ''}
                      {row.acknowledged_at
                        ? ` · Confirmed at ${formatInTimeZone(new Date(row.acknowledged_at), SHOP_TIMEZONE, 'HH:mm:ss')} BDT`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        row.status === 'acknowledged' || row.status === 'sent'
                          ? 'approved'
                          : row.status === 'skipped'
                            ? 'neutral'
                            : 'rejected'
                      }
                    >
                      {row.status}
                    </Badge>
                    <span className="font-mono text-[11px] text-[#FFB347]">
                      {formatInTimeZone(new Date(row.created_at), SHOP_TIMEZONE, 'dd MMM HH:mm:ss')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
