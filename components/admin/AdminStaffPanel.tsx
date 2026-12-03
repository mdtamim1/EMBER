'use client';

import { useState, type FormEvent } from 'react';
import {
  KeyRound,
  Pencil,
  Plus,
  ScanFace,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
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
import { getInitials } from '@/lib/utils';

export interface SafeAdminStaffMember {
  id: string;
  name: string;
  phone: string;
  role: string;
  active: boolean;
  photo_url: string | null;
  face_enrolled_at: string | null;
  face_sample_count: number;
  biometric_consent_at?: string | null;
  hasPin: boolean;
}

interface AdminStaffPanelProps {
  users: SafeAdminStaffMember[];
  onOpenEnrollModal: (target: { id: string; name: string }) => void;
  onRefresh: () => void;
}

export function AdminStaffPanel({ users, onOpenEnrollModal, onRefresh }: AdminStaffPanelProps) {
  const { pushToast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<SafeAdminStaffMember | null>(null);
  const [pinTarget, setPinTarget] = useState<SafeAdminStaffMember | null>(null);
  const [deleteBioTarget, setDeleteBioTarget] = useState<SafeAdminStaffMember | null>(null);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPhone, setNewPhone] = useState('+880');
  const [newRole, setNewRole] = useState<'staff' | 'admin'>('staff');
  const [newInitialPin, setNewInitialPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<'staff' | 'admin'>('staff');

  const [resetPinValue, setResetPinValue] = useState('');

  const staffOnly = users.filter((u) => u.role === 'staff' && u.active);
  const enrolledCount = staffOnly.filter((u) => Boolean(u.face_enrolled_at)).length;

  const handleCreateStaff = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          phone: newPhone.trim(),
          role: newRole,
          initialPin: newInitialPin.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not add staff.');

      pushToast({
        title: `${payload.user.name} added to shop roster`,
        variant: 'success',
      });
      setAddOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewPhone('+880');
      setNewInitialPin('');
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Add staff failed',
        description: err instanceof Error ? err.message : 'Unable to create user.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (member: SafeAdminStaffMember) => {
    setEditTarget(member);
    setEditName(member.name);
    setEditPhone(member.phone);
    setEditRole(member.role === 'admin' ? 'admin' : 'staff');
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_profile',
          userId: editTarget.id,
          name: editName.trim(),
          phone: editPhone.trim(),
          role: editRole,
          active: editTarget.active,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Update failed.');

      pushToast({ title: `${editName.trim()} updated`, variant: 'success' });
      setEditTarget(null);
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Unable to save edits.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (member: SafeAdminStaffMember) => {
    setBusyUserId(member.id);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_profile',
          userId: member.id,
          name: member.name,
          phone: member.phone,
          role: member.role === 'admin' ? 'admin' : 'staff',
          active: !member.active,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Status update failed.');

      pushToast({
        title: member.active ? `${member.name} deactivated` : `${member.name} reactivated`,
        variant: member.active ? 'warning' : 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Unable to toggle active status.',
        variant: 'error',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPin = async (clearOnly: boolean) => {
    if (!pinTarget) return;
    if (!clearOnly && !/^\d{4,6}$/.test(resetPinValue.trim())) {
      pushToast({ title: 'Enter a valid 4–6 digit PIN', variant: 'warning' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_pin',
          userId: pinTarget.id,
          newPin: clearOnly ? null : resetPinValue.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'PIN reset failed.');

      pushToast({
        title: clearOnly ? 'PIN cleared' : `PIN reset for ${pinTarget.name}`,
        variant: 'success',
      });
      setPinTarget(null);
      setResetPinValue('');
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'PIN reset failed',
        description: err instanceof Error ? err.message : 'Unable to reset PIN.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBiometrics = async () => {
    if (!deleteBioTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/biometrics/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: deleteBioTarget.id, deletePhotos: true }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to delete biometric data.');

      pushToast({
        title: `Biometrics purged for ${deleteBioTarget.name}`,
        description: `Removed encrypted face template, consent record, and ${payload.purgedPhotoCount} private photo(s).`,
        variant: 'success',
      });
      setDeleteBioTarget(null);
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Deletion failed',
        description: err instanceof Error ? err.message : 'Unable to purge biometric data.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Shop Staff Member"
        subtitle="Provisions Supabase Auth account (email/password) and public.users roster entry."
        size="sm"
      >
        <form onSubmit={handleCreateStaff} className="space-y-3.5">
          <Input
            label="Full Name"
            placeholder="e.g. Tariq Ahmed"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
          <Input
            label="Email Address"
            type="email"
            placeholder="tariq@ember.shop"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            required
          />
          <Input
            label="Password (6+ chars)"
            type="password"
            placeholder="Create login password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <Input
            label="Phone (E.164)"
            placeholder="+8801712441104"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <label className="text-xs font-semibold tracking-wide text-[#D7C7BF] uppercase">
              Role
            </label>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value === 'admin' ? 'admin' : 'staff')}
              className="h-11 w-full rounded-xl border border-white/15 bg-[#140F0D] px-3 text-sm text-[#FFF7F2]"
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin (Owner)</option>
            </select>
          </div>
          <Input
            label="Initial PIN (Optional 4–6 digits)"
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="Optional"
            value={newInitialPin}
            onChange={(e) => setNewInitialPin(e.target.value.replace(/\D/g, ''))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <GlowButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </GlowButton>
            <GlowButton type="submit" variant="primary" size="sm" loading={submitting}>
              Create Staff
            </GlowButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit ${editTarget?.name ?? 'Member'}`}
        size="sm"
      >
        <form onSubmit={handleSaveEdit} className="space-y-3.5">
          <Input
            label="Name"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
          />
          <Input
            label="Phone (E.164)"
            value={editPhone}
            onChange={(e) => setEditPhone(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <label className="text-xs font-semibold tracking-wide text-[#D7C7BF] uppercase">
              Role
            </label>
            <select
              value={editRole}
              onChange={(e) => setEditRole(e.target.value === 'admin' ? 'admin' : 'staff')}
              className="h-11 w-full rounded-xl border border-white/15 bg-[#140F0D] px-3 text-sm text-[#FFF7F2]"
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <GlowButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditTarget(null)}
            >
              Cancel
            </GlowButton>
            <GlowButton type="submit" variant="primary" size="sm" loading={submitting}>
              Save Changes
            </GlowButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(pinTarget)}
        onClose={() => {
          setPinTarget(null);
          setResetPinValue('');
        }}
        title={`Reset PIN · ${pinTarget?.name ?? ''}`}
        subtitle="Set a temporary 4–6 digit PIN or clear the existing PIN."
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="New 4–6 Digit PIN"
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="e.g. 1234"
            value={resetPinValue}
            onChange={(e) => setResetPinValue(e.target.value.replace(/\D/g, ''))}
            leftIcon={<KeyRound className="h-4 w-4" />}
          />
          <div className="flex flex-wrap justify-between gap-2">
            <GlowButton
              type="button"
              variant="danger"
              size="sm"
              loading={submitting}
              onClick={() => handleResetPin(true)}
            >
              Clear PIN
            </GlowButton>
            <GlowButton
              type="button"
              variant="primary"
              size="sm"
              loading={submitting}
              onClick={() => handleResetPin(false)}
            >
              Save New PIN
            </GlowButton>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteBioTarget)}
        onClose={() => setDeleteBioTarget(null)}
        title={`Delete Biometric Data · ${deleteBioTarget?.name ?? ''}`}
        subtitle="Permanently purges encrypted 5-angle embeddings, private face photos, scan telemetry, and consent record."
        size="sm"
      >
        <div className="space-y-4">
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-100">
            Attendance timestamps and duty swap ledger totals remain preserved for payroll
            accounting, while all facial biometric templates and stored selfies for{' '}
            <strong>{deleteBioTarget?.name}</strong> are permanently removed.
          </p>
          <div className="flex justify-end gap-2">
            <GlowButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setDeleteBioTarget(null)}
            >
              Cancel
            </GlowButton>
            <GlowButton
              type="button"
              variant="danger"
              size="sm"
              loading={submitting}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={handleDeleteBiometrics}
            >
              Permanently Delete Biometrics
            </GlowButton>
          </div>
        </div>
      </Modal>

      <GlassCard variant="default" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#FFF7F2]">
              Staff Roster, Biometric Enrollment &amp; PIN Control
            </h2>
            <p className="text-xs text-[#9B8A82]">
              Add/edit/deactivate shop staff, enroll 5 face angles, or reset security PINs
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="gold" icon={<ShieldCheck className="h-3 w-3" />}>
              {enrolledCount}/{staffOnly.length} Faces Enrolled
            </Badge>
            <GlowButton
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setAddOpen(true)}
            >
              Add Staff Member
            </GlowButton>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {users.map((u) => {
            const enrolled = Boolean(u.face_enrolled_at);

            return (
              <div
                key={u.id}
                className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#0A0706]/60 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AvatarFireRing
                      name={u.name}
                      initials={getInitials(u.name)}
                      status={
                        !u.active
                          ? 'idle'
                          : u.role === 'admin'
                            ? 'admin'
                            : enrolled
                              ? 'on_duty'
                              : 'waiting'
                      }
                      size="md"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-display text-sm font-bold text-[#FFF7F2]">{u.name}</p>
                        <Badge variant={u.role === 'admin' ? 'gold' : 'ember'}>{u.role}</Badge>
                        {!u.active && <Badge variant="rejected">Inactive</Badge>}
                      </div>
                      <p className="font-mono text-xs text-[#9B8A82]">{u.phone}</p>
                      <p className="mt-0.5 text-[11px] text-[#D7C7BF]">
                        {enrolled ? `Face (${u.face_sample_count} angles)` : 'Face pending'} ·{' '}
                        {u.biometric_consent_at ? 'Consented' : 'No consent'} ·{' '}
                        {u.hasPin ? 'PIN active' : 'No PIN'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
                  <GlowButton
                    variant={enrolled ? 'secondary' : 'primary'}
                    size="sm"
                    leftIcon={<ScanFace className="h-3.5 w-3.5" />}
                    onClick={() => onOpenEnrollModal({ id: u.id, name: u.name })}
                  >
                    {enrolled ? 'Re-Enroll Face' : 'Enroll Face'}
                  </GlowButton>

                  <GlowButton
                    variant="secondary"
                    size="sm"
                    leftIcon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(u)}
                  >
                    Edit
                  </GlowButton>

                  <GlowButton
                    variant="secondary"
                    size="sm"
                    leftIcon={<KeyRound className="h-3.5 w-3.5 text-[#FFB347]" />}
                    onClick={() => setPinTarget(u)}
                  >
                    Reset PIN
                  </GlowButton>

                  {(enrolled || u.biometric_consent_at || u.photo_url) && (
                    <GlowButton
                      variant="secondary"
                      size="sm"
                      leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-300" />}
                      onClick={() => setDeleteBioTarget(u)}
                    >
                      Delete Biometrics
                    </GlowButton>
                  )}

                  <GlowButton
                    variant={u.active ? 'danger' : 'secondary'}
                    size="sm"
                    loading={busyUserId === u.id}
                    leftIcon={
                      u.active ? (
                        <UserX className="h-3.5 w-3.5" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5" />
                      )
                    }
                    onClick={() => handleToggleActive(u)}
                  >
                    {u.active ? 'Deactivate' : 'Activate'}
                  </GlowButton>
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>
    </>
  );
}
