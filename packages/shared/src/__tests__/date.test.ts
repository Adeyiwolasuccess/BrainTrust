import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatLocalDate,
  getDayOfWeek,
  getLogicalDate,
  getWeekDates,
  getWeekStart,
  isInRolloverWindow,
} from '../date.js';

describe('date utilities', () => {
  it('formats local date without UTC conversion', () => {
    const dt = new Date(2027, 0, 5, 23, 45, 0);
    expect(formatLocalDate(dt)).toBe('2027-01-05');
  });

  it('respects day rollover hour boundary (default 3 AM)', () => {
    const beforeRollover = new Date(2027, 0, 2, 2, 59, 0);
    const atRollover = new Date(2027, 0, 2, 3, 0, 0);

    expect(isInRolloverWindow(beforeRollover, 3)).toBe(true);
    expect(getLogicalDate(beforeRollover, 3)).toBe('2027-01-01');

    expect(isInRolloverWindow(atRollover, 3)).toBe(false);
    expect(getLogicalDate(atRollover, 3)).toBe('2027-01-02');
  });

  it('rolls back across year boundary correctly', () => {
    const lateNewYears = new Date(2027, 0, 1, 1, 30, 0);
    expect(getLogicalDate(lateNewYears, 3)).toBe('2026-12-31');
  });

  it('disables rollover window when rolloverHour is 0', () => {
    const midnight = new Date(2027, 0, 1, 0, 1, 0);
    expect(isInRolloverWindow(midnight, 0)).toBe(false);
    expect(getLogicalDate(midnight, 0)).toBe('2027-01-01');
  });

  it('adds days safely across leap years and month boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('computes Monday-Sunday week bounds accurately', () => {
    // 2027-01-03 is a Sunday
    expect(getDayOfWeek('2027-01-03')).toBe(0);
    expect(getWeekStart('2027-01-03')).toBe('2026-12-28');
    expect(getWeekStart('2027-01-04')).toBe('2027-01-04');
    expect(getWeekDates('2027-01-04')).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
    ]);
  });
});
