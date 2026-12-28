import {
  FRICTION_TAG_LABELS,
  type CheckIn,
  type Commitment,
  type FocusSession,
  type FrictionSummaryItem,
  type FrictionTag,
  type QuotaInfo,
  type StreakInfo,
  type Track,
  type TrackBalanceItem,
} from './schemas.js';
import { addDays, getDayOfWeek, getWeekStart } from './date.js';

/**
 * Evaluates numeric progress against Target and optional Floor ("Minimum Viable Day").
 */
export function evaluateMetricStatus(
  metricValue: number,
  targetValue: number,
  floorValue: number | null,
): 'done' | 'partial' | null {
  if (metricValue >= targetValue) {
    return 'done';
  }
  if (floorValue !== null && metricValue >= floorValue) {
    return 'partial';
  }
  if (metricValue > 0) {
    return 'partial';
  }
  return null;
}

export function isCommitmentScheduledForDate(commitment: Commitment, logicalDate: string): boolean {
  if (commitment.scheduleType === 'weekly_quota') {
    return true;
  }
  const dow = getDayOfWeek(logicalDate);
  return commitment.daysOfWeek.includes(dow);
}

export function calculateWeeklyQuotaProgress(
  commitment: Commitment,
  checkInsInWeek: CheckIn[],
): QuotaInfo {
  const quota = commitment.weeklyQuotaCount ?? 1;
  let completed = 0;
  let partial = 0;
  for (const ci of checkInsInWeek) {
    if (ci.commitmentId !== commitment.id) continue;
    if (ci.status === 'done') completed += 1;
    else if (ci.status === 'partial') partial += 1;
  }
  return {
    completed,
    partial,
    quota,
    met: completed + partial >= quota,
  };
}

/**
 * Calculates scheduled streak & longest streak up to `upToDate`:
 * - Counts `'done'` and `'partial'` (Minimum Viable Day) as preserving momentum.
 * - `'rest'` days never increment and never break a streak.
 * - Missed scheduled days consume `graceDaysPerWeek` per Mon-Sun week before resetting.
 * - If today (`upToDate`) is scheduled and has no check-in yet, it does not break the streak.
 */
export function calculateScheduledStreak(
  commitment: Commitment,
  checkIns: CheckIn[],
  upToDate: string,
): StreakInfo {
  const relevant = checkIns.filter((ci) => ci.commitmentId === commitment.id);
  const byDate = new Map<string, CheckIn>();
  for (const ci of relevant) {
    byDate.set(ci.logicalDate, ci);
  }

  const currentWeekStart = getWeekStart(upToDate);

  // Earliest date we consider: either oldest check-in or 90 days before upToDate
  let earliest = upToDate;
  for (const ci of relevant) {
    if (ci.logicalDate < earliest) {
      earliest = ci.logicalDate;
    }
  }
  const floorWindow = addDays(upToDate, -365);
  if (earliest < floorWindow) {
    earliest = floorWindow;
  }

  // Forward pass to compute longestStreak and track grace usage per week
  let runningStreak = 0;
  let longestStreak = 0;
  const graceByWeek = new Map<string, number>();

  for (let d = earliest; d <= upToDate; d = addDays(d, 1)) {
    const ci = byDate.get(d);
    const scheduled = isCommitmentScheduledForDate(commitment, d);
    const wk = getWeekStart(d);
    const usedGrace = graceByWeek.get(wk) ?? 0;

    if (ci) {
      if (ci.status === 'done' || ci.status === 'partial') {
        runningStreak += 1;
        if (runningStreak > longestStreak) longestStreak = runningStreak;
      } else if (ci.status === 'rest') {
        // Rest day preserves streak neutrally
      } else if (ci.status === 'skipped') {
        if (scheduled && usedGrace < commitment.graceDaysPerWeek) {
          graceByWeek.set(wk, usedGrace + 1);
        } else if (scheduled) {
          runningStreak = 0;
        }
      }
      continue;
    }

    // No check-in logged
    if (!scheduled || d === upToDate) {
      continue;
    }
    if (usedGrace < commitment.graceDaysPerWeek) {
      graceByWeek.set(wk, usedGrace + 1);
    } else {
      runningStreak = 0;
    }
  }

  // Current streak is the running streak at upToDate if we also ensure weekly quota isn't weird.
  // For weekly_quota commitments, count consecutive active check-ins in reverse isn't meaningful;
  // counting qualifying days with grace or consecutive weeks is better. Keep runningStreak consistent
  // for scheduled commitments and return simple active days count for weekly_quota.
  if (commitment.scheduleType === 'weekly_quota') {
    const sortedDates = [...byDate.keys()].filter((d) => d <= upToDate).sort();
    let activeCount = 0;
    let bestWeekStreak = 0;
    let weekStreak = 0;
    const byWeek = new Map<string, CheckIn[]>();
    for (const d of sortedDates) {
      const ci = byDate.get(d);
      if (!ci) continue;
      const wk = getWeekStart(d);
      const list = byWeek.get(wk) ?? [];
      list.push(ci);
      byWeek.set(wk, list);
      if (ci.status === 'done' || ci.status === 'partial') activeCount += 1;
    }

    const quota = commitment.weeklyQuotaCount ?? 1;
    let wkCursor = currentWeekStart;
    const firstWk = sortedDates[0] ? getWeekStart(sortedDates[0]) : currentWeekStart;
    let currentWkStreak = 0;
    let broken = false;

    for (let wk = firstWk; wk <= currentWeekStart; wk = addDays(wk, 7)) {
      const list = byWeek.get(wk) ?? [];
      const hit = list.filter((c) => c.status === 'done' || c.status === 'partial').length;
      if (hit >= quota) {
        weekStreak += 1;
        if (weekStreak > bestWeekStreak) bestWeekStreak = weekStreak;
      } else if (wk !== currentWeekStart) {
        weekStreak = 0;
      }
    }

    while (wkCursor >= firstWk && !broken) {
      const list = byWeek.get(wkCursor) ?? [];
      const hit = list.filter((c) => c.status === 'done' || c.status === 'partial').length;
      if (hit >= quota) {
        currentWkStreak += 1;
      } else if (wkCursor !== currentWeekStart) {
        broken = true;
      }
      wkCursor = addDays(wkCursor, -7);
    }

    return {
      currentStreak: currentWkStreak,
      longestStreak: Math.max(bestWeekStreak, currentWkStreak, activeCount > 0 && bestWeekStreak === 0 ? 0 : 0),
      graceUsedThisWeek: 0,
    };
  }

  return {
    currentStreak: runningStreak,
    longestStreak,
    graceUsedThisWeek: graceByWeek.get(currentWeekStart) ?? 0,
  };
}

export function computeWeeklyTrackBalance(
  tracks: Track[],
  commitments: Commitment[],
  checkIns: CheckIn[],
  focusSessions: FocusSession[],
  weekDates: string[],
): TrackBalanceItem[] {
  const weekSet = new Set(weekDates);
  const commitmentById = new Map<string, Commitment>();
  for (const c of commitments) {
    commitmentById.set(c.id, c);
  }

  return tracks
    .filter((t) => !t.archived)
    .map((track) => {
      const trackCommitments = commitments.filter((c) => c.trackId === track.id && !c.archived);
      const trackCheckIns = checkIns.filter((ci) => {
        const c = commitmentById.get(ci.commitmentId);
        return c !== undefined && c.trackId === track.id && weekSet.has(ci.logicalDate);
      });

      let scheduledTotal = 0;
      let completedCount = 0;
      let partialCount = 0;
      let skippedCount = 0;
      let wordsLogged = 0;

      for (const c of trackCommitments) {
        if (c.scheduleType === 'weekly_quota') {
          scheduledTotal += c.weeklyQuotaCount ?? 1;
        } else {
          for (const d of weekDates) {
            if (isCommitmentScheduledForDate(c, d)) {
              scheduledTotal += 1;
            }
          }
        }
      }

      for (const ci of trackCheckIns) {
        const c = commitmentById.get(ci.commitmentId);
        if (ci.status === 'done') completedCount += 1;
        else if (ci.status === 'partial') partialCount += 1;
        else if (ci.status === 'skipped') skippedCount += 1;
        else if (ci.status === 'rest') {
          if (scheduledTotal > 0) scheduledTotal -= 1;
        }

        if (c && c.metricUnit === 'words') {
          wordsLogged += ci.metricValue;
        }
      }

      const effectiveCompleted = completedCount + partialCount * 0.5;
      const completionRate = scheduledTotal > 0
        ? Math.min(100, Math.round((effectiveCompleted / scheduledTotal) * 100))
        : 0;

      const actualFocusMinutes = Math.round(
        focusSessions
          .filter((s) => s.trackId === track.id && s.status === 'completed' && weekSet.has(s.logicalDate))
          .reduce((acc, s) => acc + s.actualMinutes, 0),
      );

      return {
        trackId: track.id,
        trackName: track.name,
        color: track.color,
        plannedMinutes: track.weeklyTargetMinutes,
        actualFocusMinutes,
        scheduledTotal,
        completedCount,
        partialCount,
        skippedCount,
        completionRate,
        wordsLogged: Math.round(wordsLogged),
      };
    });
}

export function summarizeFrictionTags(checkIns: CheckIn[]): FrictionSummaryItem[] {
  const counts = new Map<FrictionTag, number>();
  let total = 0;

  for (const ci of checkIns) {
    if ((ci.status === 'skipped' || ci.status === 'partial') && ci.frictionTag) {
      counts.set(ci.frictionTag, (counts.get(ci.frictionTag) ?? 0) + 1);
      total += 1;
    }
  }

  return [...counts.entries()]
    .map(([tag, count]) => ({
      tag,
      label: FRICTION_TAG_LABELS[tag],
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
