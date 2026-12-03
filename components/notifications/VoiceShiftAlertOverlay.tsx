'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, CheckCircle2, Volume2, X } from 'lucide-react';
import { FlameOrb } from '@/components/three';
import { Badge, GlowButton, useToast } from '@/components/ui';
import { triggerHaptic } from '@/lib/haptics';
import { EMBER_SPRING } from '@/lib/motion';
import type { Database } from '@/types/database';

type NotificationRow = Database['public']['Tables']['notifications']['Row'];

interface VoiceShiftAlertOverlayProps {
  notifications: NotificationRow[];
  voiceAlertsEnabled: boolean;
  defaultVoiceText: string;
  onAcknowledgeComplete: () => void;
}

function playFallbackEmberChime() {
  if (typeof window === 'undefined' || !window.AudioContext) return;
  try {
    const ctx = new window.AudioContext();
    const t = ctx.currentTime;
    for (const [offset, freq] of [
      [0, 523.25],
      [0.16, 659.25],
      [0.32, 783.99],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + offset);
      gain.gain.setValueAtTime(0.11, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.38);
    }
  } catch {
    // Ignore autoplay errors when user has not interacted yet
  }
}

export function VoiceShiftAlertOverlay({
  notifications,
  voiceAlertsEnabled,
  defaultVoiceText,
  onAcknowledgeComplete,
}: VoiceShiftAlertOverlayProps) {
  const { pushToast } = useToast();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const spokenNotificationIdRef = useRef<string | null>(null);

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

  const speakAlert = useCallback((textToSpeak: string) => {
    if (typeof window === 'undefined') return;
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        const voices = window.speechSynthesis.getVoices();
        const preferredVoice =
          voices.find((v) => v.lang.toLowerCase().startsWith('bn')) ??
          voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        if (preferredVoice) utterance.voice = preferredVoice;
        utterance.rate = 0.94;
        utterance.pitch = 1.02;
        utterance.onerror = () => playFallbackEmberChime();
        window.speechSynthesis.speak(utterance);
        return;
      } catch {
        playFallbackEmberChime();
        return;
      }
    }
    playFallbackEmberChime();
  }, []);

  useEffect(() => {
    if (!activeAlert || !voiceAlertsEnabled) return;
    if (spokenNotificationIdRef.current === activeAlert.id) return;
    spokenNotificationIdRef.current = activeAlert.id;

    const text = activeAlert.voice_text || defaultVoiceText;
    const raf = window.requestAnimationFrame(() => {
      speakAlert(text);
    });

    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [activeAlert, defaultVoiceText, speakAlert, voiceAlertsEnabled]);

  const handleConfirmComing = async () => {
    if (!activeAlert) return;
    setConfirming(true);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    try {
      const res = await fetch('/api/notifications/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId: activeAlert.id }),
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        throw new Error(errPayload.error ?? 'Could not confirm alert.');
      }

      setDismissedIds((prev) => [...prev, activeAlert.id]);
      triggerHaptic('success');
      pushToast({
        title: "Confirmed: I'm coming!",
        description: 'Logged in delivery telemetry. See you at check-in.',
        variant: 'success',
      });
      onAcknowledgeComplete();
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
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
                setDismissedIds((prev) => [...prev, activeAlert.id]);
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

              <GlowButton
                variant="secondary"
                size="sm"
                fullWidth
                leftIcon={<Volume2 className="h-4 w-4 text-[#FFB347]" />}
                onClick={() => speakAlert(activeAlert.voice_text || defaultVoiceText)}
              >
                Replay Voice Alert
              </GlowButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
