import type { ShiftCode, ShiftWindow } from '@/types';

export const SHOP_TIMEZONE = 'Asia/Dhaka' as const;
export const SHOP_CLOSED_WEEKDAY_INDEX = 5; // Friday (0 = Sun ... 5 = Fri)
export const SHOP_CLOSING_HOUR = 22;
export const SHIFT_REMINDER_LEAD_MINUTES = 15;

export const DEFAULT_VOICE_REMINDER_TEXT =
  'Apnar duty 15 minute por shuru hobe, dokane ashar jonno ready hon';

export const SHIFT_WINDOWS: Record<ShiftCode, ShiftWindow> = {
  A: {
    code: 'A',
    label: 'Morning Ignition',
    startTime: '07:00',
    endTime: '12:00',
    durationHours: 5,
    requiresHandover: true,
  },
  B: {
    code: 'B',
    label: 'Midday Blaze',
    startTime: '12:00',
    endTime: '17:00',
    durationHours: 5,
    requiresHandover: true,
  },
  C: {
    code: 'C',
    label: 'Closing Ember',
    startTime: '17:00',
    endTime: '22:00',
    durationHours: 5,
    requiresHandover: false, // Ends automatically at 22:00 shop close
  },
};

export const EMBER_COLORS = {
  obsidian: '#0A0706',
  charcoal: '#140F0D',
  charcoalElevated: '#1C1411',
  charcoalSoft: '#261B16',
  emberOrange: '#FF6A1A',
  flameRed: '#E5231B',
  moltenGold: '#FFB347',
  softWhite: '#FFF7F2',
  ashMuted: '#A8948B',
} as const;
