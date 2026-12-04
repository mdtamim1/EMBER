'use client';

import { useCallback, useState } from 'react';
import { FaceEnrollmentCapture } from '@/components/attendance/FaceEnrollmentCapture';
import { Modal, useToast } from '@/components/ui';
import type { FaceAngleSample } from '@/features/attendance';

interface AdminFaceEnrollmentModalProps {
  open: boolean;
  staff: { id: string; name: string } | null;
  onClose: () => void;
  onEnrolled: () => void;
}

export function AdminFaceEnrollmentModal({
  open,
  staff,
  onClose,
  onEnrolled,
}: AdminFaceEnrollmentModalProps) {
  const { pushToast } = useToast();
  const [saving, setSaving] = useState(false);

  const handleComplete = useCallback(
    async (collected: FaceAngleSample[], previewPhoto?: string) => {
      if (!staff) return;
      setSaving(true);
      try {
        const res = await fetch('/api/admin/enroll-face', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            staffId: staff.id,
            samples: collected,
            photoDataUrl: previewPhoto,
          }),
        });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload.error ?? 'Failed to save face enrollment.');
        }

        pushToast({
          title: `Face enrolled for ${staff.name}`,
          description: '5 multi-angle embeddings saved securely.',
          variant: 'success',
        });
        onEnrolled();
        onClose();
      } catch (err) {
        pushToast({
          title: 'Enrollment failed',
          description: err instanceof Error ? err.message : 'Please recapture all 5 angles.',
          variant: 'error',
        });
      } finally {
        setSaving(false);
      }
    },
    [onClose, onEnrolled, pushToast, staff],
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={staff ? `Update Face Setup · ${staff.name}` : 'Face Setup'}
      subtitle="5-angle facial verification stored securely server-side"
      size="md"
    >
      <FaceEnrollmentCapture
        active={Boolean(open && staff)}
        saving={saving}
        savingLabel="Saving 5 face angles..."
        onComplete={handleComplete}
      />
    </Modal>
  );
}
