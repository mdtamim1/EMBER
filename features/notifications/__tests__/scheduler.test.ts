import { describe, expect, it } from 'vitest';
import {
  buildShiftReminderKey,
  findDuePreShiftReminders,
  type ReminderScheduleSlot,
} from '../scheduler';

function dhaka(isoLocal: string): Date {
  return new Date(`${isoLocal}+06:00`);
}

describe('Phase 8 Pre-Shift Reminder Scheduler Engine', () => {
  it('triggers exactly 15 minutes before scheduled shift on open days using real swapped assignee', () => {
    const slots: ReminderScheduleSlot[] = [
      {
        id: 'sched-b-open',
        shiftDate: '2026-12-05', // Saturday
        shiftCode: 'B', // 12:00 BDT
        assignedStaffId: 'nabil', // e.g. swapped onto Nabil
        status: 'scheduled',
        isFridayClosed: false,
      },
      {
        id: 'sched-a-done',
        shiftDate: '2026-12-05',
        shiftCode: 'A',
        assignedStaffId: 'rafi',
        status: 'on_duty',
        isFridayClosed: false,
      },
    ];

    // At 11:44:59 BDT -> too early (> 15 min remaining)
    const tooEarly = findDuePreShiftReminders({
      slots,
      existingReminderKeys: new Set(),
      reminderMinutes: 15,
      now: dhaka('2026-12-05T11:44:59'),
    });
    expect(tooEarly).toHaveLength(0);

    // At exactly 11:45:00 BDT -> triggers for Nabil on Shift B
    const exact15Early = findDuePreShiftReminders({
      slots,
      existingReminderKeys: new Set(),
      reminderMinutes: 15,
      now: dhaka('2026-12-05T11:45:00'),
    });
    expect(exact15Early).toHaveLength(1);
    expect(exact15Early[0].staffId).toBe('nabil');
    expect(exact15Early[0].shiftCode).toBe('B');

    // Re-running with recorded reminderKey does not duplicate alerts
    const deduped = findDuePreShiftReminders({
      slots,
      existingReminderKeys: new Set([buildShiftReminderKey('sched-b-open', 'nabil', 15)]),
      reminderMinutes: 15,
      now: dhaka('2026-12-05T11:46:00'),
    });
    expect(deduped).toHaveLength(0);
  });

  it('never fires shift reminders on Fridays even if status or timestamp falls inside 15-min window', () => {
    const fridaySlot: ReminderScheduleSlot = {
      id: 'sched-fri',
      shiftDate: '2026-12-04', // Friday
      shiftCode: 'A', // 07:00 BDT
      assignedStaffId: 'rafi',
      status: 'scheduled',
      isFridayClosed: true,
    };

    const due = findDuePreShiftReminders({
      slots: [fridaySlot],
      existingReminderKeys: new Set(),
      reminderMinutes: 15,
      now: dhaka('2026-12-04T06:45:00'),
    });

    expect(due).toHaveLength(0);
  });

  it('triggers split-cover reminders at custom handover time (14:45 for 15:00) and skips absent_covered slots', () => {
    const slots: ReminderScheduleSlot[] = [
      {
        id: 'sched-b-absent',
        shiftDate: '2026-12-05',
        shiftCode: 'B',
        assignedStaffId: 'absent-staff',
        status: 'closed',
        isFridayClosed: false,
        splitRole: 'absent_covered',
      },
      {
        id: 'sched-c-split',
        shiftDate: '2026-12-05',
        shiftCode: 'C',
        assignedStaffId: 'closing-staff',
        status: 'scheduled',
        isFridayClosed: false,
        customStartTime: '15:00',
        customEndTime: '22:00',
        splitRole: 'evening_cover',
      },
    ];

    // Before 14:45 -> none due
    expect(
      findDuePreShiftReminders({
        slots,
        existingReminderKeys: new Set(),
        reminderMinutes: 15,
        now: dhaka('2026-12-05T14:44:59'),
      }),
    ).toHaveLength(0);

    // At 14:45 BDT -> fires for Shift C custom 15:00 start (and skips absent B)
    const dueAt1445 = findDuePreShiftReminders({
      slots,
      existingReminderKeys: new Set(),
      reminderMinutes: 15,
      now: dhaka('2026-12-05T14:45:00'),
    });
    expect(dueAt1445).toHaveLength(1);
    expect(dueAt1445[0].staffId).toBe('closing-staff');
    expect(dueAt1445[0].shiftCode).toBe('C');
    expect(dueAt1445[0].shiftStartAt.toISOString()).toBe(
      dhaka('2026-12-05T15:00:00').toISOString(),
    );
  });
});
