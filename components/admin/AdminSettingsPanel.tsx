'use client';

import { useState, type FormEvent } from 'react';
import { Clock, Settings, ShieldCheck, Volume2 } from 'lucide-react';
import { Badge, GlassCard, GlowButton, Input, useToast } from '@/components/ui';
import type { ShopBiometricSettings } from '@/server/attendance-service';
import { ShopGeofenceMapPicker } from './ShopGeofenceMapPicker';

interface AdminSettingsPanelProps {
  settings: ShopBiometricSettings;
  onRefresh: () => void;
}

export function AdminSettingsPanel({ settings, onRefresh }: AdminSettingsPanelProps) {
  const { pushToast } = useToast();

  const [thresholdDraft, setThresholdDraft] = useState(settings.faceMatchThreshold);
  const [reminderMinDraft, setReminderMinDraft] = useState(settings.shiftReminderMinutes);
  const [handoverTimeoutDraft, setHandoverTimeoutDraft] = useState(settings.handoverTimeoutMinutes);
  const [swapExpiryDraft, setSwapExpiryDraft] = useState(settings.swapExpiryMinutesBeforeShift);
  const [shopOpenDraft, setShopOpenDraft] = useState(settings.shopOpenTime);
  const [shopCloseDraft, setShopCloseDraft] = useState(settings.shopCloseTime);
  const [voiceTextDraft, setVoiceTextDraft] = useState(settings.voiceReminderText);
  const [geofenceEnabledDraft, setGeofenceEnabledDraft] = useState(settings.geofenceEnabled);
  const [shopLatitudeDraft, setShopLatitudeDraft] = useState<number | null>(settings.shopLatitude);
  const [shopLongitudeDraft, setShopLongitudeDraft] = useState<number | null>(
    settings.shopLongitude,
  );
  const [shopRadiusDraft, setShopRadiusDraft] = useState(settings.shopRadiusMeters);
  const [shopLocationLabelDraft, setShopLocationLabelDraft] = useState(settings.shopLocationLabel);
  const [saving, setSaving] = useState(false);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          faceMatchThreshold: thresholdDraft,
          shiftReminderMinutes: reminderMinDraft,
          handoverTimeoutMinutes: handoverTimeoutDraft,
          swapExpiryMinutesBeforeShift: swapExpiryDraft,
          shopOpenTime: shopOpenDraft,
          shopCloseTime: shopCloseDraft,
          voiceReminderText: voiceTextDraft.trim(),
          geofenceEnabled: geofenceEnabledDraft,
          shopLatitude: shopLatitudeDraft,
          shopLongitude: shopLongitudeDraft,
          shopRadiusMeters: shopRadiusDraft,
          shopLocationLabel: shopLocationLabelDraft.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not save shop settings.');

      pushToast({
        title: 'Shop Settings Saved & Logged',
        description: `${payload.geofenceEnabled ? `Geofence ON (${payload.shopRadiusMeters}m)` : 'Geofence OFF'} · Threshold ${(payload.faceMatchThreshold * 100).toFixed(0)}%, reminder ${payload.shiftReminderMinutes}m.`,
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save settings.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewVoice = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(voiceTextDraft);
      utterance.rate = 0.96;
      window.speechSynthesis.speak(utterance);
      pushToast({ title: 'Playing voice preview', description: voiceTextDraft, variant: 'ember' });
    }
  };

  return (
    <form onSubmit={handleSave} className="max-w-2xl space-y-5">
      <GlassCard variant="default" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[#FFB347]" />
            <h2 className="font-display text-base font-bold text-[#FFF7F2]">
              Shop Operations, Biometrics &amp; Voice Settings
            </h2>
          </div>
          <Badge variant="gold" icon={<ShieldCheck className="h-3 w-3" />}>
            Asia/Dhaka · Fridays Closed
          </Badge>
        </div>

        {/* Biometric Threshold */}
        <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#0A0706]/60 p-4">
          <div className="flex items-center justify-between">
            <label htmlFor="threshold-range" className="text-xs font-semibold text-[#D7C7BF]">
              Face Match Similarity Threshold
            </label>
            <span className="font-mono text-base font-bold text-[#FFB347]">
              {(thresholdDraft * 100).toFixed(0)}%
            </span>
          </div>
          <input
            id="threshold-range"
            type="range"
            min={0.6}
            max={0.95}
            step={0.01}
            value={thresholdDraft}
            onChange={(e) => setThresholdDraft(Number(e.target.value))}
            className="w-full accent-[#FF6A1A]"
          />
          <p className="text-[11px] text-[#9B8A82]">
            Rate limit: {settings.maxAttemptsPerWindow} fails / {settings.rateLimitWindowMinutes}m ·
            Manual review unlocks after {settings.failedAttemptsBeforeManualReview} failures.
          </p>
        </div>

        {/* Timing Controls */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Reminder (min early)"
            type="number"
            min={1}
            max={120}
            value={reminderMinDraft}
            onChange={(e) => setReminderMinDraft(Number(e.target.value))}
          />
          <Input
            label="Handover Timeout (m)"
            type="number"
            min={1}
            max={120}
            value={handoverTimeoutDraft}
            onChange={(e) => setHandoverTimeoutDraft(Number(e.target.value))}
          />
          <Input
            label="Swap Expiry Lead (m)"
            type="number"
            min={0}
            max={240}
            value={swapExpiryDraft}
            onChange={(e) => setSwapExpiryDraft(Number(e.target.value))}
          />
        </div>

        {/* Shop Hours */}
        <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#0A0706]/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#D7C7BF]">
            <Clock className="h-3.5 w-3.5 text-[#FFB347]" />
            Shop Operating Hours (Sat–Thu · Closes 22:00 Auto-Clamp)
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Shop Open Time"
              type="time"
              value={shopOpenDraft}
              onChange={(e) => setShopOpenDraft(e.target.value)}
            />
            <Input
              label="Shop Close Time"
              type="time"
              value={shopCloseDraft}
              onChange={(e) => setShopCloseDraft(e.target.value)}
            />
          </div>
        </div>

        {/* Voice Reminder Message */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="voice-message-input"
              className="text-xs font-semibold tracking-wide text-[#D7C7BF] uppercase"
            >
              Voice Reminder Message (Bangla / English)
            </label>
            <GlowButton
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Volume2 className="h-3.5 w-3.5 text-[#FFB347]" />}
              onClick={handlePreviewVoice}
            >
              Test Voice
            </GlowButton>
          </div>
          <textarea
            id="voice-message-input"
            rows={2}
            value={voiceTextDraft}
            onChange={(e) => setVoiceTextDraft(e.target.value)}
            maxLength={300}
            className="w-full rounded-xl border border-white/15 bg-[#140F0D] p-3 text-xs text-[#FFF7F2] focus:border-[#FF6A1A] focus:outline-none"
            required
          />
        </div>

        {/* Shop Geofence Map Selector */}
        <ShopGeofenceMapPicker
          enabled={geofenceEnabledDraft}
          latitude={shopLatitudeDraft}
          longitude={shopLongitudeDraft}
          radiusMeters={shopRadiusDraft}
          locationLabel={shopLocationLabelDraft}
          onChange={(next) => {
            setGeofenceEnabledDraft(next.enabled);
            setShopLatitudeDraft(next.latitude);
            setShopLongitudeDraft(next.longitude);
            setShopRadiusDraft(next.radiusMeters);
            setShopLocationLabelDraft(next.locationLabel);
          }}
        />

        <GlowButton type="submit" variant="primary" size="md" loading={saving}>
          Save All Shop Settings
        </GlowButton>
      </GlassCard>
    </form>
  );
}
