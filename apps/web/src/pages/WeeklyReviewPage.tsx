import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  DAY_LABELS,
  formatShortDate,
  getDayOfWeek,
  type CheckInStatus,
  type CommitmentWithProgress,
  type HabitTrendsResponse,
  type WeeklyReviewResponse,
} from '@braintrust/shared';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  PenLine,
  Save,
  Scale,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { api } from '../lib/api.js';
import { playMicroSound, primeAudio } from '../lib/sound.js';

const STATUS_CYCLE: Array<CheckInStatus | null> = ['done', 'partial', 'skipped', 'rest', null];

function nextStatusInCycle(current: CheckInStatus | null): CheckInStatus {
  if (!current) return 'done';
  const idx = STATUS_CYCLE.indexOf(current);
  const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
  return next ?? 'done';
}

function getCellStyle(status: CheckInStatus | null): { bg: string; border: string; text: string; symbol: string } {
  switch (status) {
    case 'done':
      return { bg: 'var(--bt-success)', border: 'var(--bt-success)', text: '#ffffff', symbol: '✓' };
    case 'partial':
      return { bg: 'var(--bt-warn)', border: 'var(--bt-warn)', text: '#ffffff', symbol: '½' };
    case 'skipped':
      return { bg: 'var(--bt-danger-soft)', border: 'var(--bt-danger)', text: 'var(--bt-danger)', symbol: '×' };
    case 'rest':
      return { bg: 'var(--bt-accent-soft)', border: 'var(--bt-accent)', text: 'var(--bt-accent)', symbol: 'R' };
    default:
      return { bg: 'var(--bt-surface-2)', border: 'var(--bt-border)', text: 'var(--bt-text-faint)', symbol: '' };
  }
}

export function WeeklyReviewPage({
  logicalDate,
  onToast,
  onCelebrate,
  soundEnabled,
}: {
  logicalDate: string;
  onToast: (message: string) => void;
  onCelebrate: (color?: string) => void;
  soundEnabled: boolean;
}) {
  const [weekRef, setWeekRef] = useState<string | undefined>(undefined);
  const [review, setReview] = useState<WeeklyReviewResponse | null>(null);
  const [trends, setTrends] = useState<HabitTrendsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reflectionBody, setReflectionBody] = useState('');
  const [reflectionMode, setReflectionMode] = useState<'write' | 'preview'>('write');
  const [saving, setSaving] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

  const loadReview = useCallback(async (targetWeek?: string, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [res, trendRes] = await Promise.all([
        api.getWeeklyReview(targetWeek),
        api.getHabitTrends(8, targetWeek),
      ]);
      setReview(res);
      setTrends(trendRes);
      if (!silent) {
        setReflectionBody(res.reflectionNote?.body ?? res.reflectionTemplate);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReview(weekRef ?? logicalDate);
  }, [weekRef, logicalDate, loadReview]);

  const checkInMap = useMemo(() => {
    const map = new Map<string, CheckInStatus>();
    if (!review) return map;
    for (const ci of review.weekCheckIns) {
      map.set(`${ci.commitmentId}::${ci.logicalDate}`, ci.status);
    }
    return map;
  }, [review]);

  const matrixCommitments = useMemo(() => {
    if (!review) return [];
    if (!selectedTrackId) return review.commitments;
    return review.commitments.filter((c) => c.track.id === selectedTrackId);
  }, [review, selectedTrackId]);

  const handleToggleCell = async (row: CommitmentWithProgress, dateStr: string) => {
    if (!review) return;
    primeAudio();
    const key = `${row.commitment.id}::${dateStr}`;
    const current = checkInMap.get(key) ?? null;
    const next = nextStatusInCycle(current);
    const metricValue = next === 'done'
      ? row.commitment.targetValue
      : next === 'partial'
        ? (row.commitment.floorValue ?? Math.round(row.commitment.targetValue / 2))
        : 0;

    await api.upsertCheckIn({
      commitmentId: row.commitment.id,
      logicalDate: dateStr,
      status: next,
      metricValue,
      frictionTag: null,
      note: '',
    });

    if (next === 'done') {
      if (soundEnabled) playMicroSound('done');
      onCelebrate(row.track.color);
    } else if (soundEnabled) {
      playMicroSound('check');
    }

    await loadReview(review.weekStart, true);
  };

  const handleSaveReflection = async () => {
    if (!review) return;
    setSaving(true);
    try {
      await api.saveWeeklyReflection({
        weekStart: review.weekStart,
        body: reflectionBody,
        tags: ['weekly-review'],
      });
      await loadReview(review.weekStart, true);
      onToast('Saved Weekly Review reflection to Notes.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !review) {
    return (
      <div className="bt-card p-8 text-center text-sm text-[var(--bt-text-muted)]">
        Loading weekly review...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Week Nav */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs text-[var(--bt-text-muted)] uppercase tracking-wider font-medium">
            Honest Weekly Review
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            {formatShortDate(review.weekStart)} – {formatShortDate(review.weekEnd)}
          </h1>
          <p className="text-sm text-[var(--bt-text-muted)] mt-1">
            Click any day square in the matrix to log or cycle status — Track Balance updates instantly.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setWeekRef(addDays(review.weekStart, -7))}
            className="bt-btn bt-btn-ghost p-2"
            title="Previous week"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => setWeekRef(undefined)}
            className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
          >
            This Week
          </button>
          <button
            onClick={() => setWeekRef(addDays(review.weekStart, 7))}
            className="bt-btn bt-btn-ghost p-2"
            title="Next week"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 to-violet-500" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">Total Focus</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {review.totalFocusMinutes}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">m</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">{review.sessionsCompleted} sessions</div>
        </div>
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">Consistency</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {review.overallCompletionRate}%
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Partial counts as 0.5×</div>
        </div>
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 to-orange-400" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">Words Logged</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {review.wordsLogged}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">w</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Across Writing goals</div>
        </div>
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 to-pink-400" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">Top Friction</div>
          <div className="text-lg font-bold mt-1 truncate">
            {review.frictionSummary[0]?.label ?? 'None'}
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">
            {review.frictionSummary[0] ? `${review.frictionSummary[0].count}× logged` : 'Clean week'}
          </div>
        </div>
      </div>

      {/* Interactive 7-Day Habit Matrix */}
      <section className="bt-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <CalendarDays className="w-4 h-4 text-[var(--bt-accent)]" />
            <span>Interactive 7-Day Habit Matrix</span>
            {selectedTrackId && (
              <button
                onClick={() => setSelectedTrackId(null)}
                className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] cursor-pointer"
              >
                Clear filter ×
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--bt-text-faint)]">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[var(--bt-success)]" /> Done</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[var(--bt-warn)]" /> Floor</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[var(--bt-danger-soft)] border border-[var(--bt-danger)]" /> Skip</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[var(--bt-accent-soft)] border border-[var(--bt-accent)]" /> Rest</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[var(--bt-text-faint)]">
                <th className="text-left font-medium pb-2 pr-3 min-w-[180px]">Commitment</th>
                {review.weekDates.map((d) => {
                  const isToday = d === logicalDate;
                  return (
                    <th key={d} className="text-center font-medium pb-2 px-1">
                      <div className={isToday ? 'text-[var(--bt-accent)] font-bold' : ''}>
                        {DAY_LABELS[getDayOfWeek(d)]}
                      </div>
                      <div className="font-mono text-[10px] opacity-75">{d.slice(8)}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bt-border)]/60">
              {matrixCommitments.map((row) => (
                <tr key={row.commitment.id}>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: row.track.color }} />
                      <span className="font-medium truncate max-w-[200px]">{row.commitment.title}</span>
                    </div>
                  </td>
                  {review.weekDates.map((d) => {
                    const status = checkInMap.get(`${row.commitment.id}::${d}`) ?? null;
                    const style = getCellStyle(status);
                    return (
                      <td key={d} className="py-2 px-1 text-center">
                        <button
                          onClick={() => void handleToggleCell(row, d)}
                          className="w-8 h-8 rounded-lg border font-bold text-xs inline-flex items-center justify-center transition-all hover:scale-110 active:scale-95 cursor-pointer"
                          style={{
                            backgroundColor: style.bg,
                            borderColor: style.border,
                            color: style.text,
                          }}
                          title={`${row.commitment.title} · ${d}: ${status ?? 'unlogged'} (click to cycle)`}
                        >
                          {style.symbol}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Track Balance Mirror + Friction Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 bt-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Scale className="w-4 h-4 text-[var(--bt-accent)]" />
              <span>Track Balance Mirror (Planned vs. Actual Focus)</span>
            </div>
            <span className="text-[11px] text-[var(--bt-text-faint)]">Click track to filter matrix</span>
          </div>

          <div className="space-y-2.5">
            {review.trackBalance.map((t) => {
              const focusPct = t.plannedMinutes > 0
                ? Math.min(100, Math.round((t.actualFocusMinutes / t.plannedMinutes) * 100))
                : 0;
              const isSelected = selectedTrackId === t.trackId;
              return (
                <button
                  key={t.trackId}
                  onClick={() => setSelectedTrackId(isSelected ? null : t.trackId)}
                  className="w-full text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5"
                  style={{
                    borderColor: isSelected ? t.color : 'transparent',
                    backgroundColor: isSelected ? `${t.color}14` : 'var(--bt-surface-2)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                      <span>{t.trackName}</span>
                    </div>
                    <div className="font-mono tabular-nums text-[var(--bt-text-muted)]">
                      <span className="text-[var(--bt-text)] font-semibold">{t.actualFocusMinutes}m</span> / {t.plannedMinutes}m
                      <span className="ml-2 text-[var(--bt-text-faint)]">({t.completionRate}% check-in)</span>
                    </div>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--bt-bg)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${focusPct}%`, backgroundColor: t.color }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-[var(--bt-text-faint)]">
                    <span>{t.completedCount} done</span>
                    <span>{t.partialCount} partial</span>
                    <span>{t.skippedCount} skipped</span>
                    {t.wordsLogged > 0 && <span>{t.wordsLogged} words</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="xl:col-span-5 bt-card p-5 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 text-[var(--bt-warn)]" />
            <span>Why Did I Miss? (Friction Tags)</span>
          </div>

          {review.frictionSummary.length === 0 ? (
            <p className="text-xs text-[var(--bt-text-faint)]">
              No friction tags logged this week. Tag skipped or partial check-ins in Today view to spot your real bottlenecks.
            </p>
          ) : (
            <div className="space-y-3">
              {review.frictionSummary.map((item) => (
                <div key={item.tag} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{item.label}</span>
                    <span className="font-mono text-[var(--bt-text-muted)]">
                      {item.count}× ({item.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--bt-warn)] transition-all duration-300"
                      style={{ width: `${item.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-[var(--bt-border)] space-y-2">
            <div className="text-xs font-semibold text-[var(--bt-text-muted)]">Commitment Scoreboard</div>
            {review.commitments.map((row) => (
              <div key={row.commitment.id} className="flex items-center justify-between text-xs">
                <span className="truncate pr-2">{row.commitment.title}</span>
                {row.weeklyQuota ? (
                  <span className="font-mono font-semibold shrink-0" style={{ color: row.weeklyQuota.met ? 'var(--bt-success)' : 'var(--bt-text-muted)' }}>
                    {row.weeklyQuota.completed + row.weeklyQuota.partial}/{row.weeklyQuota.quota} wk
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-[var(--bt-warn)] shrink-0">
                    <Flame className="w-3 h-3" /> {row.streak.currentStreak}d
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Weekly Reflection Markdown Editor with Write | Preview */}
      <section className="bt-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Weekly Reflection (Markdown Note)</h2>
            <p className="text-xs text-[var(--bt-text-faint)]">
              Saved directly into your Notes archive and exported with your Obsidian vault.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
              <button
                onClick={() => setReflectionMode('write')}
                className="bt-btn px-2.5 py-1 text-xs rounded-md"
                style={{
                  backgroundColor: reflectionMode === 'write' ? 'var(--bt-surface)' : 'transparent',
                  color: reflectionMode === 'write' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
                }}
              >
                <PenLine className="w-3 h-3" /> Write
              </button>
              <button
                onClick={() => setReflectionMode('preview')}
                className="bt-btn px-2.5 py-1 text-xs rounded-md"
                style={{
                  backgroundColor: reflectionMode === 'preview' ? 'var(--bt-surface)' : 'transparent',
                  color: reflectionMode === 'preview' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
                }}
              >
                <Eye className="w-3 h-3" /> Preview
              </button>
            </div>
            <button
              onClick={() => void handleSaveReflection()}
              disabled={saving}
              className="bt-btn bt-btn-primary px-3.5 py-1.5 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Reflection'}
            </button>
          </div>
        </div>

        {reflectionMode === 'write' ? (
          <textarea
            value={reflectionBody}
            onChange={(e) => setReflectionBody(e.target.value)}
            rows={12}
            className="w-full bt-input p-3.5 text-xs font-mono leading-relaxed resize-y"
          />
        ) : (
          <div className="min-h-[240px] p-4 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-bg)]">
            <MarkdownPreview
              content={reflectionBody}
              onToggleCheckbox={(idx) => setReflectionBody((prev) => toggleMarkdownCheckboxLine(prev, idx))}
            />
          </div>
        )}
      </section>

      {/* Multi-Week Momentum Trends & 56-Day Activity Heatmap */}
      {trends && (
        <section className="bt-card p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Multi-Week Trends & Activity Heatmap</h2>
              <p className="text-xs text-[var(--bt-text-faint)]">
                Rolling 8-week focus hours and 56-day check-in consistency.
              </p>
            </div>
            <span className="text-[11px] font-mono text-[var(--bt-text-faint)]">
              Last 8 weeks
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* 8-week bar chart */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--bt-text-faint)]">
                Weekly Focus Minutes
              </div>
              <div className="h-36 flex items-end gap-2 pt-3 px-2 rounded-xl bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                {(() => {
                  const maxMins = Math.max(60, ...trends.weeks.map((w) => w.focusMinutes));
                  return trends.weeks.map((w) => {
                    const pct = Math.round((w.focusMinutes / maxMins) * 100);
                    return (
                      <div key={w.weekStart} className="flex-1 flex flex-col items-center gap-1 h-full justify-end pb-2">
                        <span className="text-[10px] font-mono text-[var(--bt-text-muted)] tabular-nums">
                          {w.focusMinutes > 0 ? w.focusMinutes : ''}
                        </span>
                        <div className="w-full flex-1 flex items-end">
                          <div
                            className="w-full rounded-t-md transition-all"
                            style={{
                              height: `${Math.max(w.focusMinutes > 0 ? 8 : 2, pct)}%`,
                              backgroundColor: w.focusMinutes > 0 ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
                              opacity: w.focusMinutes > 0 ? 0.9 : 0.45,
                            }}
                            title={`${w.weekStart}: ${w.focusMinutes}m focus · ${w.completionRate}% completion`}
                          />
                        </div>
                        <span className="text-[9px] font-mono text-[var(--bt-text-faint)]">
                          {w.weekStart.slice(5)}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* 56-day heatmap */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--bt-text-faint)]">
                  56-Day Consistency Heatmap
                </span>
                <span className="text-[10px] text-[var(--bt-text-faint)]">Light → Active</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--bt-surface-2)] border border-[var(--bt-border)] grid grid-cols-14 gap-1.5">
                {trends.heatmap.map((d) => {
                  const score = (d.completedCount * 2) + d.partialCount + (d.focusMinutes > 0 ? 1 : 0);
                  const opacity = score === 0 ? 0.14 : score === 1 ? 0.35 : score <= 3 ? 0.62 : 0.95;
                  return (
                    <div
                      key={d.date}
                      className="aspect-square rounded-[4px] transition-transform hover:scale-125"
                      style={{
                        backgroundColor: score === 0 ? 'var(--bt-border-strong)' : 'var(--bt-success)',
                        opacity,
                      }}
                      title={`${d.date}: ${d.focusMinutes}m · ${d.completedCount} done · ${d.partialCount} partial`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
