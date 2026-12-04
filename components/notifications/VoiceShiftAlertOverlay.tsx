'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, CheckCircle2, Volume2, VolumeX, X } from 'lucide-react';
import { FlameOrb } from '@/components/three';
import { Badge, GlowButton, useToast } from '@/components/ui';
import { playEmberAlarmRing, speakEmberReminder } from '@/lib/alarm-sound';
import { triggerHaptic } from '@/lib/haptics';
import { EMBER_SPRING } from '@/lib/motion';
import type { Database } from '@/types/database';

type NotificationRow = Database['public']['Tables']['notifications']['Row'];

interface VoiceShiftAlertOverlayProps {
  notifications: NotificationRow[];
  voiceAlertsEnabled: boolean;
  defaultVoiceText: string;
  onAcknowledgeComplete: () => void;
  onDismissLocalAlert?: (id: string) => void;
}

export function VoiceShiftAlertOverlay({
  notifications,
  voiceAlertsEnabled,
  defaultVoiceText,
  onAcknowledgeComplete,
  onDismissLocalAlert,
}: VoiceShiftAlertOverlayProps) {
  const { pushToast } = useToast();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [mutedRing, setMutedRing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const activeSoundTimerRef = useRef<number | null>(null);
  const voiceTimeoutRef = useRef<number | null>(null);

  const activeAlert = useMemo(() => {
    return (
      notifications.find(
        (n) =>
          !n.read_at &&
          !dismissedIds.includes(n.id) &&
          (n.type === 'shift_reminder' || n.type === 'handover_overdue'),
      ) ?? null
    );
  }, [notifications, dismissedIds]);

  const ringAndSpeak = useCallback(
    (textToSpeak: string) => {
      playEmberAlarmRing();
      triggerHaptic('warning');
      if (voiceTimeoutRef.current !== null) {
        window.clearTimeout(voiceTimeoutRef.current);
      }
      if (voiceAlertsEnabled) {
        voiceTimeoutRef.current = window.setTimeout(() => {
          speakEmberReminder(textToSpeak);
        }, 1050);
      }
    },
    [voiceAlertsEnabled],
  );

  const stopAlarmLoop = useCallback(() => {
    if (activeSoundTimerRef.current !== null) {
      window.clearInterval(activeSoundTimerRef.current);
      activeSoundTimerRef.current = null;
    }
    if (voiceTimeoutRef.current !== null) {
      window.clearTimeout(voiceTimeoutRef.current);
      voiceTimeoutRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    stopAlarmLoop();
    if (!activeAlert || mutedRing) return;

    const text = activeAlert.voice_text || defaultVoiceText;
    const raf = window.requestAnimationFrame(() => {
      ringAndSpeak(text);
    });

    // Repeat alarm bell + voice reminder every 8.5s until confirmed or muted
    activeSoundTimerRef.current = window.setInterval(() => {
      ringAndSpeak(text);
    }, 8500);

    return () => {
      window.cancelAnimationFrame(raf);
      stopAlarmLoop();
    };
  }, [activeAlert, defaultVoiceText, mutedRing, ringAndSpeak, stopAlarmLoop]);

  const handleConfirmComing = async () => {
    if (!activeAlert) return;
    setConfirming(true);
    stopAlarmLoop();

    try {
      const isLocalSynthetic = activeAlert.id.startsWith('local-alarm:');
      if (isLocalSynthetic) {
        onDismissLocalAlert?.(activeAlert.id);
      } else {
        const res = await fetch('/api/notifications/acknowledge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId: activeAlert.id }),
        });
        if (!res.ok) {
          const errPayload = await res.json().catch(() => ({}));
          throw new Error(errPayload.error ?? 'Could not confirm alert.');
        }
      }

      setDismissedIds((prev) => [...prev, activeAlert.id]);
      setMutedRing(false);
      triggerHaptic('success');
      pushToast({
        title: "Confirmed: I'm coming!",
        description: 'Duty alarm silenced. See you at check-in.',
        variant: 'success',
      });
      if (!isLocalSynthetic) {
        onAcknowledgeComplete();
      }
    } catch (err) {
      pushToast({
        title: 'Confirmation failed',
        description: err instanceof Error ? err.message : 'Unable to confirm.',
        variant: 'error',
      });
    } finally {
      setConfirming(false);
    }
  };

  return (
    <AnimatePresence>
      {activeAlert && (
        <motion.div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="voice-alert-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xl"
        >
          <motion.div
            initial={{ scale: 0.92, y: 18, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 10, opacity: 0 }}
            transition={EMBER_SPRING}
            className="ember-glass-elevated ember-animated-border relative w-full max-w-md overflow-hidden rounded-3xl p-6 text-center shadow-[0_0_80px_-10px_rgba(255,106,26,0.75)]"
          >
            <button
              type="button"
              onClick={() => {
                stopAlarmLoop();
                if (activeAlert.id.startsWith('local-alarm:')) {
                  onDismissLocalAlert?.(activeAlert.id);
                }
                setDismissedIds((prev) => [...prev, activeAlert.id]);
                setMutedRing(false);
              }}
              aria-label="Snooze alert"
              className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#9B8A82] hover:text-[#FFF7F2]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex justify-center">
              <Badge variant="ember" pulse icon={<BellRing className="h-3 w-3" />}>
                Shift Voice Reminder
              </Badge>
            </div>

            <div className="my-4 flex justify-center">
              <FlameOrb mode="scanning" size="md" />
            </div>

            <h2 id="voice-alert-title" className="font-display text-2xl font-bold text-[#FFF7F2]">
              {activeAlert.title}
            </h2>
            <p className="mt-2 text-sm text-[#D7C7BF]">{activeAlert.body}</p>

            <div className="mt-4 rounded-2xl border border-[#FF6A1A]/35 bg-[#0A0706]/70 p-3.5 text-xs text-[#FFE099]">
              &ldquo;{activeAlert.voice_text || defaultVoiceText}&rdquo;
            </div>

            <div className="mt-5 space-y-2.5">
              <GlowButton
                variant="primary"
                size="hero"
                fullWidth
                loading={confirming}
                leftIcon={<CheckCircle2 className="h-5 w-5" />}
                onClick={handleConfirmComing}
              >
                I&apos;m coming
              </GlowButton>

              <div className="grid grid-cols-2 gap-2">
                <GlowButton
                  variant="secondary"
                  size="sm"
                  fullWidth
                  leftIcon={<Volume2 className="h-4 w-4 text-[#FFB347]" />}
                  onClick={() => {
                    setMutedRing(false);
                    ringAndSpeak(activeAlert.voice_text || defaultVoiceText);
                  }}
                >
                  Replay Alarm
                </GlowButton>

                <GlowButton
                  variant="secondary"
                  size="sm"
                  fullWidth
                  leftIcon={<VolumeX className="h-4 w-4 text-[#9B8A82]" />}
                  onClick={() => {
                    if (mutedRing) {
                      setMutedRing(false);
                    } else {
                      setMutedRing(true);
                      stopAlarmLoop();
                    }
                  }}
                >
                  {mutedRing ? 'Unmute Ring' : 'Mute Ring'}
                </GlowButton>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
