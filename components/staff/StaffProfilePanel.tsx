'use client';

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { Camera, KeyRound, LogOut, Phone, ShieldAlert, ShieldCheck, Volume2 } from 'lucide-react';
import { SignOutConfirmButton } from '@/components/shell/SignOutConfirmButton';
import { TiltCard } from '@/components/three';
import { AvatarFireRing, Badge, GlassCard, GlowButton, Input, useToast } from '@/components/ui';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { getInitials } from '@/lib/utils';
import type { UserRole } from '@/types';

interface StaffProfilePanelProps {
  userName: string;
  userPhone: string;
  role: UserRole;
  photoSignedUrl: string | null;
  hasFaceEnrolled: boolean;
  faceSampleCount: number;
  biometricConsentAt: string | null;
  voiceAlertsEnabled: boolean;
  hasPinConfigured: boolean;
  pinUpdatedAt: string | null;
  onOpenAlertsTab: () => void;
  onRefresh: () => void;
}

async function compressAvatarFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable.');

    const minDim = Math.min(img.width, img.height);
    const sx = (img.width - minDim) / 2;
    const sy = (img.height - minDim) / 2;
    ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);

    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function StaffProfilePanel({
  userName,
  userPhone,
  role,
  photoSignedUrl,
  hasFaceEnrolled,
  faceSampleCount,
  biometricConsentAt,
  voiceAlertsEnabled,
  hasPinConfigured,
  pinUpdatedAt,
  onOpenAlertsTab,
  onRefresh,
}: StaffProfilePanelProps) {
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(photoSignedUrl);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [updatingConsent, setUpdatingConsent] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinError, setPinError] = useState('');

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadingPhoto(true);
    try {
      const photoDataUrl = await compressAvatarFile(file);
      const res = await fetch('/api/staff/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoDataUrl }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Upload failed.');
      }

      if (payload.photoSignedUrl) {
        setPreviewPhotoUrl(payload.photoSignedUrl);
      } else {
        setPreviewPhotoUrl(photoDataUrl);
      }
      pushToast({
        title: 'Profile photo updated',
        description: 'Stored securely in private storage.',
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Could not update photo',
        description: err instanceof Error ? err.message : 'Try a smaller JPEG/PNG image.',
        variant: 'error',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleChangePin = async (event: FormEvent) => {
    event.preventDefault();
    setPinError('');

    if (!/^\d{4,6}$/.test(newPin.trim())) {
      setPinError('Enter a 4 to 6 digit numeric PIN.');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setPinError('New PIN and confirmation do not match.');
      return;
    }

    setSavingPin(true);
    try {
      const res = await fetch('/api/staff/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPin: hasPinConfigured ? currentPin.trim() : undefined,
          newPin: newPin.trim(),
          confirmPin: confirmPin.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not update PIN.');
      }

      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      pushToast({
        title: hasPinConfigured ? 'Security PIN changed' : 'Security PIN created',
        description: 'Hashed with scrypt on the server and logged safely.',
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save PIN.';
      setPinError(message);
      pushToast({
        title: 'PIN update failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <div className="space-y-5">
      <TiltCard variant="ember" animatedBorder className="space-y-5">
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          <div className="relative">
            <AvatarFireRing
              name={userName}
              initials={getInitials(userName)}
              photoUrl={previewPhotoUrl}
              status="on_duty"
              size="xl"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h2 className="font-display text-xl font-bold text-[#FFF7F2]">{userName}</h2>
              <Badge variant={role === 'admin' ? 'gold' : 'ember'}>{role}</Badge>
            </div>

            <p className="flex items-center justify-center gap-1.5 font-mono text-xs text-[#FFB347] sm:justify-start">
              <Phone className="h-3.5 w-3.5" />
              {userPhone}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 sm:justify-start">
              <Badge
                variant={hasFaceEnrolled ? 'approved' : 'waiting'}
                icon={<ShieldCheck className="h-3 w-3" />}
              >
                {hasFaceEnrolled
                  ? `Face Enrolled (${faceSampleCount} angles)`
                  : 'Face Enrollment Pending'}
              </Badge>

              <button
                type="button"
                onClick={onOpenAlertsTab}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-[#D7C7BF] transition hover:border-[#FF6A1A]/40 hover:text-[#FFF7F2]"
              >
                <Volume2 className="h-3 w-3 text-[#FFB347]" />
                Voice Alerts: {voiceAlertsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={handlePhotoChange}
            />
            <GlowButton
              variant="secondary"
              size="sm"
              loading={uploadingPhoto}
              leftIcon={<Camera className="h-4 w-4 text-[#FFB347]" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Update Photo
            </GlowButton>
          </div>
        </div>
      </TiltCard>

      <GlassCard variant="default" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#FFB347]" />
            <h3 className="font-display text-base font-bold text-[#FFF7F2]">
              {hasPinConfigured ? 'Change Staff PIN' : 'Set Staff PIN'}
            </h3>
          </div>
          {pinUpdatedAt ? (
            <Badge variant="approved">
              Updated {formatInTimeZone(new Date(pinUpdatedAt), SHOP_TIMEZONE, 'dd MMM HH:mm')}
            </Badge>
          ) : (
            <Badge variant="waiting">Not configured yet</Badge>
          )}
        </div>

        <form onSubmit={handleChangePin} className="space-y-3.5">
          {hasPinConfigured && (
            <Input
              label="Current PIN"
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="Enter current PIN"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
              leftIcon={<KeyRound className="h-4 w-4" />}
              required
            />
          )}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Input
              label="New PIN (4–6 digits)"
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="e.g. 4829"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              leftIcon={<KeyRound className="h-4 w-4" />}
              required
            />
            <Input
              label="Confirm PIN"
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="Re-enter PIN"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              leftIcon={<KeyRound className="h-4 w-4" />}
              required
            />
          </div>

          {pinError && <p className="text-xs font-medium text-[#FF6B6B]">{pinError}</p>}

          <GlowButton
            type="submit"
            variant="primary"
            size="md"
            loading={savingPin}
            leftIcon={<KeyRound className="h-4 w-4" />}
          >
            {hasPinConfigured ? 'Update Security PIN' : 'Save Security PIN'}
          </GlowButton>
        </form>
      </GlassCard>

      <GlassCard variant="default" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {biometricConsentAt ? (
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-300" />
            )}
            <h3 className="font-display text-base font-bold text-[#FFF7F2]">
              Biometric Privacy &amp; Face Data Consent
            </h3>
          </div>
          <Badge variant={biometricConsentAt ? 'approved' : 'waiting'}>
            {biometricConsentAt
              ? `Consented ${formatInTimeZone(new Date(biometricConsentAt), SHOP_TIMEZONE, 'dd MMM yyyy')}`
              : 'Consent Needed'}
          </Badge>
        </div>

        <p className="text-xs leading-relaxed text-[#D7C7BF]">
          Your 5-angle facial template is stored encrypted at rest solely for shop attendance
          check-in. Check-in photos are stored inside a private bucket signed only for verification.
          You can withdraw biometric consent at any time or ask the Shop Owner to permanently purge
          your face data.
        </p>

        <div className="flex flex-wrap gap-2">
          {biometricConsentAt ? (
            <GlowButton
              type="button"
              variant="secondary"
              size="sm"
              loading={updatingConsent}
              onClick={async () => {
                setUpdatingConsent(true);
                try {
                  const res = await fetch('/api/staff/biometric-consent', { method: 'DELETE' });
                  const payload = await res.json();
                  if (!res.ok) throw new Error(payload.error ?? 'Could not withdraw consent.');
                  pushToast({
                    title: 'Biometric consent withdrawn',
                    description: 'Ask the Shop Owner if you also want stored templates purged.',
                    variant: 'info',
                  });
                  onRefresh();
                } catch (err) {
                  pushToast({
                    title: 'Action failed',
                    description: err instanceof Error ? err.message : 'Unable to update consent.',
                    variant: 'error',
                  });
                } finally {
                  setUpdatingConsent(false);
                }
              }}
            >
              Withdraw Biometric Consent
            </GlowButton>
          ) : (
            <GlowButton
              type="button"
              variant="primary"
              size="sm"
              loading={updatingConsent}
              leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
              onClick={async () => {
                setUpdatingConsent(true);
                try {
                  const res = await fetch('/api/staff/biometric-consent', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ version: 'v1.0' }),
                  });
                  const payload = await res.json();
                  if (!res.ok) throw new Error(payload.error ?? 'Could not record consent.');
                  pushToast({ title: 'Biometric consent recorded', variant: 'success' });
                  onRefresh();
                } catch (err) {
                  pushToast({
                    title: 'Action failed',
                    description: err instanceof Error ? err.message : 'Unable to record consent.',
                    variant: 'error',
                  });
                } finally {
                  setUpdatingConsent(false);
                }
              }}
            >
              Grant Biometric Consent
            </GlowButton>
          )}
        </div>
      </GlassCard>

      <GlassCard variant="default" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <LogOut className="h-4 w-4 text-[#FF6B6B]" />
          <div>
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">Account Session</h3>
            <p className="text-xs text-[#9B8A82]">
              You stay signed in automatically until you manually confirm logging out.
            </p>
          </div>
        </div>
        <SignOutConfirmButton variant="button" />
      </GlassCard>
    </div>
  );
}
