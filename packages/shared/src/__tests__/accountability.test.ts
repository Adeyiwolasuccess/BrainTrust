import { describe, expect, it } from 'vitest';
import {
  calculateScheduledStreak,
  calculateWeeklyQuotaProgress,
  computeWeeklyTrackBalance,
  evaluateMetricStatus,
  summarizeFrictionTags,
} from '../accountability.js';
import type { CheckIn, Commitment, FocusSession, Track } from '../schemas.js';

const baseCommitment: Commitment = {
  id: 'c1',
  trackId: 't1',
  goalId: null,
  title: 'Data Science Practice',
  scheduleType: 'scheduled',
  daysOfWeek: [1, 2, 3, 4, 5], // Mon-Fri
  weeklyQuotaCount: null,
  metricUnit: 'minutes',
  targetValue: 50,
  floorValue: 15,
  graceDaysPerWeek: 1,
  archived: false,
  createdAt: '2027-01-01T00:00:00.000Z',
};

function makeCheckIn(
  id: string,
  commitmentId: string,
  logicalDate: string,
  status: CheckIn['status'],
  metricValue = 50,
  frictionTag: CheckIn['frictionTag'] = null,
): CheckIn {
  return {
    id,
    commitmentId,
    logicalDate,
    status,
    metricValue,
    frictionTag,
    note: '',
    updatedAt: '2027-01-01T00:00:00.000Z',
  };
}

describe('accountability calculations', () => {
  it('evaluates Target vs Minimum Floor accurately', () => {
    expect(evaluateMetricStatus(0, 50, 15)).toBeNull();
    expect(evaluateMetricStatus(10, 50, 15)).toBe('partial');
    expect(evaluateMetricStatus(15, 50, 15)).toBe('partial');
    expect(evaluateMetricStatus(49, 50, 15)).toBe('partial');
    expect(evaluateMetricStatus(50, 50, 15)).toBe('done');
    expect(evaluateMetricStatus(75, 50, 15)).toBe('done');
  });

  it('preserves scheduled streak across partial (floor), rest, and 1 grace day', () => {
    // 2027-01-04 Mon, 05 Tue, 06 Wed, 07 Thu, 08 Fri
    const checkIns: CheckIn[] = [
      makeCheckIn('1', 'c1', '2027-01-04', 'done', 50),
      makeCheckIn('2', 'c1', '2027-01-05', 'partial', 20), // Floor keeps momentum
      // 2027-01-06 missed (uses 1 grace day)
      makeCheckIn('3', 'c1', '2027-01-07', 'rest', 0), // Rest preserves streak neutrally
      makeCheckIn('4', 'c1', '2027-01-08', 'done', 60),
    ];

    const result = calculateScheduledStreak(baseCommitment, checkIns, '2027-01-08');
    expect(result.currentStreak).toBe(3);
    expect(result.longestStreak).toBe(3);
    expect(result.graceUsedThisWeek).toBe(1);
  });

  it('resets scheduled streak after exceeding weekly grace days', () => {
    const checkIns: CheckIn[] = [
      makeCheckIn('1', 'c1', '2027-01-04', 'done', 50),
      makeCheckIn('2', 'c1', '2027-01-05', 'skipped', 0, 'cs_crunch'), // uses grace #1
      makeCheckIn('3', 'c1', '2027-01-06', 'skipped', 0, 'too_tired'), // exceeds grace -> resets
      makeCheckIn('4', 'c1', '2027-01-07', 'done', 50),
    ];

    const result = calculateScheduledStreak(baseCommitment, checkIns, '2027-01-07');
    expect(result.currentStreak).toBe(1);
    expect(result.longestStreak).toBe(1);
  });

  it('tracks flexible weekly quota progress', () => {
    const quotaCommitment: Commitment = {
      ...baseCommitment,
      id: 'c2',
      scheduleType: 'weekly_quota',
      weeklyQuotaCount: 3,
    };
    const checkIns = [
      makeCheckIn('1', 'c2', '2027-01-04', 'done'),
      makeCheckIn('2', 'c2', '2027-01-06', 'partial'),
      makeCheckIn('3', 'c2', '2027-01-08', 'done'),
    ];
    expect(calculateWeeklyQuotaProgress(quotaCommitment, checkIns)).toEqual({
      completed: 2,
      partial: 1,
      quota: 3,
      met: true,
    });
  });

  it('computes Planned vs Actual track balance and friction tag summary', () => {
    const tracks: Track[] = [
      {
        id: 't1',
        name: 'CS Degree (Y2)',
        slug: 'cs-degree',
        color: '#6366F1',
        icon: 'cpu',
        weeklyTargetMinutes: 300,
        sortOrder: 0,
        archived: false,
        createdAt: '2027-01-01T00:00:00.000Z',
      },
      {
        id: 't2',
        name: 'Writing',
        slug: 'writing',
        color: '#F59E0B',
        icon: 'pen-tool',
        weeklyTargetMinutes: 180,
        sortOrder: 1,
        archived: false,
        createdAt: '2027-01-01T00:00:00.000Z',
      },
    ];
    const commitments: Commitment[] = [
      baseCommitment,
      {
        ...baseCommitment,
        id: 'c-write',
        trackId: 't2',
        title: 'Daily Writing Draft',
        metricUnit: 'words',
        targetValue: 500,
        floorValue: 100,
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      },
    ];
    const weekDates = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'];
    const checkIns = [
      makeCheckIn('1', 'c1', '2027-01-04', 'done', 60),
      makeCheckIn('2', 'c1', '2027-01-05', 'skipped', 0, 'cs_crunch'),
      makeCheckIn('3', 'c-write', '2027-01-04', 'done', 620),
      makeCheckIn('4', 'c-write', '2027-01-05', 'partial', 180, 'cs_crunch'),
      makeCheckIn('5', 'c-write', '2027-01-06', 'skipped', 0, 'too_tired'),
    ];
    const focusSessions: FocusSession[] = [
      {
        id: 'fs1',
        trackId: 't1',
        commitmentId: 'c1',
        goalId: null,
        logicalDate: '2027-01-04',
        intention: 'Implement BFS',
        preset: '50/10',
        plannedMinutes: 50,
        actualMinutes: 55,
        overtimeMinutes: 5,
        status: 'completed',
        outcome: 'hit',
        reflection: '',
        startedAt: '2027-01-04T10:00:00.000Z',
        endedAt: '2027-01-04T10:55:00.000Z',
      },
    ];

    const balance = computeWeeklyTrackBalance(tracks, commitments, checkIns, focusSessions, weekDates);
    expect(balance[0]?.actualFocusMinutes).toBe(55);
    expect(balance[0]?.plannedMinutes).toBe(300);
    expect(balance[0]?.scheduledTotal).toBe(5);
    expect(balance[1]?.wordsLogged).toBe(800);
    expect(balance[1]?.scheduledTotal).toBe(7);

    const friction = summarizeFrictionTags(checkIns);
    expect(friction).toEqual([
      { tag: 'cs_crunch', label: 'Heavy workload', count: 2, percentage: 67 },
      { tag: 'too_tired', label: 'Too tired', count: 1, percentage: 33 },
    ]);
  });
});
