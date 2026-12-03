export type UserRole = 'admin' | 'staff';

export type ShiftCode = 'A' | 'B' | 'C';

export type ShiftLifecycleStatus = 'scheduled' | 'arrived' | 'on_duty' | 'handed_over' | 'closed';

export type AttendanceStatus = 'pending' | 'approved' | 'rejected';

export type SwapStatus = 'pending' | 'accepted' | 'rejected' | 'expired' | 'cancelled';

export interface StaffMember {
  id: string;
  name: string;
  role: UserRole;
  phone: string;
  initials: string;
  avatarTone: 'ember' | 'gold' | 'crimson';
  status: 'on_duty' | 'waiting' | 'idle' | 'off';
  currentShift?: ShiftCode;
  active: boolean;
}

export interface ShiftWindow {
  code: ShiftCode;
  label: string;
  startTime: string; // HH:mm in Asia/Dhaka
  endTime: string; // HH:mm in Asia/Dhaka
  durationHours: number;
  requiresHandover: boolean;
}
