'use client';

import { useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { Bell, CheckCheck, Volume2, VolumeX } from 'lucide-react';
import { PushSubscriptionPrompt } from '@/components/notifications/PushSubscriptionPrompt';
import { Badge, EmptyState, GlassCard, GlowButton, useToast } from '@/components/ui';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import type { Database } from '@/types/database';

type NotificationRow = Database['public']['Tables']['notifications']['Row'];

interface StaffNotificationsPanelProps {
  notifications: NotificationRow[];
  unreadCount: number;
  voiceAlertsEnabled: boolean;
  voiceReminderText: string;
  onRefresh: () => void;
}

function playFallbackChime() {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    for (const [offset, freq] of [
      [0, 523.25],
      [0.14, 659.25],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.08, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.28);
    }
  } catch {
    // Ignore audio context autoplay errors
  }
}

export function StaffNotificationsPanel({
  notifications,
  unreadCount,
  voiceAlertsEnabled,
  voiceReminderText,
  onRefresh,
}: StaffNotificationsPanelProps) {
  const { pushToast } = useToast();
  const [voiceDraft, setVoiceDraft] = useState(voiceAlertsEnabled);
  const [savingVoice, setSavingVoice] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const handleToggleVoice = async () => {
    const nextValue = !voiceDraft;
    setVoiceDraft(nextValue);
    setSavingVoice(true);
    try {
      const res = await fetch('/api/staff/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voiceAlertsEnabled: nextValue }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not save voice setting.');
      }
      pushToast({
        title: nextValue ? 'Voice alerts enabled' : 'Voice alerts muted',
        description: nextValue
          ? 'Shift reminders will speak aloud 15 minutes before duty.'
          : 'You will still receive silent visual alerts.',
        variant: nextValue ? 'success' : 'info',
      });
      onRefresh();
    } catch (err) {
      setVoiceDraft(!nextValue);
      pushToast({
        title: 'Failed to update voice preference',
        description: err instanceof Error ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setSavingVoice(false);
    }
  };

  const handlePreviewVoice = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(voiceReminderText);
      utterance.rate = 0.96;
      utterance.pitch = 1.02;
      window.speechSynthesis.speak(utterance);
      pushToast({
        title: 'Playing voice preview',
        description: voiceReminderText,
        variant: 'ember',
      });
      return;
    }

    playFallbackChime();
    pushToast({
      title: 'Played chime fallback',
      description: 'Speech synthesis is unavailable on this browser.',
      variant: 'info',
    });
  };

  const handleMarkSingleRead = async (id: string) => {
    setMarkingId(id);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Could not mark read',
        description: err instanceof Error ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      const res = await fetch('/api/notifications/read-all', { method: 'POST' });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Failed to clear unread badges.');
      }
      pushToast({
        title: 'All notifications marked read',
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Could not mark all read',
        description: err instanceof Error ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      <PushSubscriptionPrompt compact />

      <GlassCard variant="ember" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#FF6A1A]/35 bg-[#FF6A1A]/15 text-[#FFB347]">
              {voiceDraft ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                Voice Alert Reminders
              </h3>
              <p className="text-xs text-[#9B8A82]">
                Read aloud pre-shift reminders &amp; urgent handover pings
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <GlowButton
              variant="secondary"
              size="sm"
              onClick={handlePreviewVoice}
              leftIcon={<Volume2 className="h-3.5 w-3.5 text-[#FFB347]" />}
            >
              Test Voice
            </GlowButton>

            <button
              type="button"
              role="switch"
              aria-checked={voiceDraft}
              disabled={savingVoice}
              onClick={handleToggleVoice}
              className={cn(
                'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors disabled:opacity-60',
                voiceDraft
                  ? 'border-[#FF6A1A] bg-gradient-to-r from-[#FF6A1A] to-[#E5231B]'
                  : 'border-white/15 bg-white/10',
              )}
            >
              <span
                className={cn(
                  'h-5 w-5 rounded-full bg-white shadow transition-transform',
                  voiceDraft ? 'translate-x-5' : 'translate-x-0',
                )}
              />
            </button>
          </div>
        </div>
      </GlassCard>

      <GlassCard variant="default" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#FFB347]" />
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
              Notifications Inbox (RLS-Scoped)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <GlowButton
                variant="secondary"
                size="sm"
                loading={markingAll}
                leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
                onClick={handleMarkAllRead}
              >
                Mark All Read
              </GlowButton>
            )}
            <Badge variant={unreadCount > 0 ? 'ember' : 'approved'}>{unreadCount} unread</Badge>
          </div>
        </div>

        {notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="All caught up"
            description="Shift reminders, handover alerts, and swap updates will arrive here."
          />
        ) : (
          <div className="space-y-2.5">
            {notifications.map((notif) => (
              <div
                key={notif.id}
                className={cn(
                  'rounded-xl border p-3.5 transition',
                  notif.read_at
                    ? 'border-white/[0.06] bg-[#0A0706]/45'
                    : 'border-[#FF6A1A]/40 bg-[#FF6A1A]/[0.09]',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!notif.read_at && (
                        <span className="h-2 w-2 rounded-full bg-[#FF6A1A]" aria-hidden="true" />
                      )}
                      <p className="font-display text-xs font-bold text-[#FFF7F2]">{notif.title}</p>
                      <Badge variant={notif.read_at ? 'neutral' : 'ember'}>
                        {notif.type.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#D7C7BF]">{notif.body}</p>
                    <p className="mt-1 font-mono text-[10px] text-[#9B8A82]">
                      {formatInTimeZone(
                        new Date(notif.created_at),
                        SHOP_TIMEZONE,
                        'dd MMM yyyy · HH:mm',
                      )}{' '}
                      BDT
                    </p>
                  </div>

                  {!notif.read_at && (
                    <GlowButton
                      variant="secondary"
                      size="sm"
                      loading={markingId === notif.id}
                      leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
                      onClick={() => handleMarkSingleRead(notif.id)}
                    >
                      Mark read
                    </GlowButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
