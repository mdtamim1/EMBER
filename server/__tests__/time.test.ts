import { describe, expect, it } from 'vitest';
import {
  clampToClosingTime,
  getCurrentShift,
  getShiftWindowBounds,
  isShopOpen,
  toDhakaDateKey,
} from '../time';

describe('Asia/Dhaka shop time utilities', () => {
  it('isShopOpen returns false on Fridays and true Saturday-Thursday', () => {
    // 2026-12-04 is Friday in Asia/Dhaka
    expect(isShopOpen('2026-12-04')).toBe(false);
    // Thursday 18:15 UTC == Friday 00:15 Asia/Dhaka
    expect(isShopOpen(new Date('2026-12-03T18:15:00.000Z'))).toBe(false);

    expect(isShopOpen('2026-12-03')).toBe(true);
    expect(isShopOpen('2026-12-05')).toBe(true);
  });

  it('getCurrentShift resolves A, B, C and boundaries in Asia/Dhaka', () => {
    expect(getCurrentShift(new Date('2026-12-03T06:59:59+06:00'))).toBeNull();
    expect(getCurrentShift(new Date('2026-12-03T07:00:00+06:00'))).toBe('A');
    expect(getCurrentShift(new Date('2026-12-03T11:59:59+06:00'))).toBe('A');
    expect(getCurrentShift(new Date('2026-12-03T12:00:00+06:00'))).toBe('B');
    expect(getCurrentShift(new Date('2026-12-03T16:59:59+06:00'))).toBe('B');
    expect(getCurrentShift(new Date('2026-12-03T17:00:00+06:00'))).toBe('C');
    expect(getCurrentShift(new Date('2026-12-03T21:59:59+06:00'))).toBe('C');
    expect(getCurrentShift(new Date('2026-12-03T22:00:00+06:00'))).toBeNull();
    expect(getCurrentShift(new Date('2026-12-03T23:30:00+06:00'))).toBeNull();

    // Friday midday is still closed
    expect(getCurrentShift(new Date('2026-12-04T13:00:00+06:00'))).toBeNull();
  });

  it('clampToClosingTime caps timestamps after 22:00 Asia/Dhaka', () => {
    const beforeClose = new Date('2026-12-03T21:14:00+06:00');
    expect(clampToClosingTime(beforeClose).toISOString()).toBe(beforeClose.toISOString());

    const afterClose = new Date('2026-12-03T22:47:12+06:00');
    const expectedClose = new Date('2026-12-03T22:00:00.000+06:00');
    expect(clampToClosingTime(afterClose).toISOString()).toBe(expectedClose.toISOString());
  });

  it('getShiftWindowBounds and toDhakaDateKey align to Asia/Dhaka', () => {
    expect(toDhakaDateKey(new Date('2026-12-03T19:30:00.000Z'))).toBe('2026-12-04');

    const bounds = getShiftWindowBounds('2026-12-05', 'A');
    expect(bounds.start.toISOString()).toBe(new Date('2026-12-05T07:00:00+06:00').toISOString());
    expect(bounds.end.toISOString()).toBe(new Date('2026-12-05T12:00:00+06:00').toISOString());
  });
});
