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
  ChevronLeft,
  ChevronRight,
  Eye,
  PenLine,
  Save,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { PageHeader } from '../components/PageHeader.js';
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
      return { bg: 'var(--bt-accent)', border: 'var(--bt-accent)', text: 'var(--bt-on-accent)', symbol: '✓' };
    case 'partial':
      return { bg: 'var(--bt-warn-soft)', border: 'var(--bt-warn)', text: 'var(--bt-warn)', symbol: '½' };
    case 'skipped':
      return { bg: 'var(--bt-danger-soft)', border: 'var(--bt-danger)', text: 'var(--bt-danger)', symbol: '×' };
    case 'rest':
      return { bg: 'var(--bt-surface-2)', border: 'var(--bt-border-strong)', text: 'var(--bt-text-muted)', symbol: 'R' };
    default:
      return { bg: 'var(--bt-bg)', border: 'var(--bt-border)', text: 'var(--bt-text-muted)', symbol: '' };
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
  const [activeTab, setActiveTab] = useState<'week' | 'trends'>('week');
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
      onToast('Saved weekly reflection.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !review) {
    return (
      <div className="bt-card p-8 text-center text-[14px] text-[var(--bt-text-muted)]">
        Loading weekly review...
      </div>
    );
  }

  const topFriction = review.frictionSummary[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${formatShortDate(review.weekStart)} – ${formatShortDate(review.weekEnd)}`}
        stats={[
          { value: `${review.totalFocusMinutes}m`, label: 'focus' },
          { value: `${review.overallCompletionRate}%`, label: 'consistency' },
          { value: review.wordsLogged, label: 'words' },
          topFriction
            ? { value: `${topFriction.label} (${topFriction.count}×)`, label: 'top friction', emphasis: 'warn' }
            : { value: 'No friction tagged', label: '' },
        ]}
        secondaryActions={(
          <>
            <div className="inline-flex items-center gap-1">
              <button
                onClick={() => setWeekRef(addDays(review.weekStart, -7))}
                className="bt-btn bt-btn-ghost p-2"
                title="Previous week"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setWeekRef(undefined)}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px]"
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

            <div className="inline-flex p-0.5 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
              <button
                onClick={() => setActiveTab('week')}
                className="bt-btn px-3 py-1.5 text-[12px] rounded-[8px]"
                style={{
                  backgroundColor: activeTab === 'week' ? 'var(--bt-surface)' : 'transparent',
                  color: activeTab === 'week' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                }}
              >
                Week
              </button>
              <button
                onClick={() => setActiveTab('trends')}
                className="bt-btn px-3 py-1.5 text-[12px] rounded-[8px]"
                style={{
                  backgroundColor: activeTab === 'trends' ? 'var(--bt-surface)' : 'transparent',
                  color: activeTab === 'trends' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                }}
              >
                Trends
              </button>
            </div>
          </>
        )}
        primaryAction={activeTab === 'week' ? (
          <button
            onClick={() => void handleSaveReflection()}
            disabled={saving}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-[14px]"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Reflection'}
          </button>
        ) : undefined}
      />

      {activeTab === 'week' ? (
        <>
          {/* Interactive 7-Day Habit Matrix */}
          <section className="bt-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-[18px] font-semibold">Habit Matrix</h2>
                {selectedTrackId && (
                  <button
                    onClick={() => setSelectedTrackId(null)}
                    className="text-[12px] font-medium px-2 py-0.5 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] text-[var(--bt-text)] cursor-pointer"
                  >
                    Clear filter ×
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--bt-text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[4px] bg-[var(--bt-accent)]" /> Done
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[4px] bg-[var(--bt-warn-soft)] border border-[var(--bt-warn)]" /> Floor
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[4px] bg-[var(--bt-danger-soft)] border border-[var(--bt-danger)]" /> Skip
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[4px] bg-[var(--bt-surface-2)] border border-[var(--bt-border-strong)]" /> Rest
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-[var(--bt-text-muted)]">
                    <th className="text-left font-medium pb-2 pr-3 min-w-[180px]">Commitment</th>
                    {review.weekDates.map((d) => {
                      const isToday = d === logicalDate;
                      return (
                        <th key={d} className="text-center font-medium pb-2 px-1">
                          <div className={isToday ? 'text-[var(--bt-accent)] font-semibold' : ''}>
                            {DAY_LABELS[getDayOfWeek(d)]}
                          </div>
                          <div className="font-mono text-[12px] text-[var(--bt-text-muted)]">{d.slice(8)}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bt-border)]">
                  {matrixCommitments.map((row) => (
                    <tr key={row.commitment.id}>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: row.track.color }} />
                          <span className="text-[14px] font-medium truncate max-w-[220px]">{row.commitment.title}</span>
                        </div>
                      </td>
                      {review.weekDates.map((d) => {
                        const status = checkInMap.get(`${row.commitment.id}::${d}`) ?? null;
                        const style = getCellStyle(status);
                        return (
                          <td key={d} className="py-2 px-1 text-center">
                            <button
                              onClick={() => void handleToggleCell(row, d)}
                              className="w-8 h-8 rounded-[8px] border font-bold text-[12px] inline-flex items-center justify-center transition-colors cursor-pointer"
                              style={{
                                backgroundColor: style.bg,
                                borderColor: style.border,
                                color: style.text,
                              }}
                              title={`${row.commitment.title} · ${d}: ${status ?? 'unlogged'}`}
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
                <h2 className="text-[18px] font-semibold">Track Balance</h2>
                <span className="text-[12px] text-[var(--bt-text-muted)]">Click to filter</span>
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
                      className="w-full text-left p-3 rounded-[12px] border transition-colors cursor-pointer space-y-1.5"
                      style={{
                        borderColor: isSelected ? 'var(--bt-border-strong)' : 'var(--bt-border)',
                        backgroundColor: 'var(--bt-surface-2)',
                      }}
                    >
                      <div className="flex items-center justify-between text-[12px] gap-2">
                        <div className="flex items-center gap-2 text-[14px] font-medium">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                          <span>{t.trackName}</span>
                        </div>
                        <div className="font-mono tabular-nums text-[var(--bt-text-muted)]">
                          <span className="text-[var(--bt-text)] font-semibold">{t.actualFocusMinutes}m</span> / {t.plannedMinutes}m
                          <span className="ml-2">({t.completionRate}%)</span>
                        </div>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bt-bg)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${focusPct}%`, backgroundColor: t.color }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-3 text-[12px] text-[var(--bt-text-muted)]">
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
              <h2 className="text-[18px] font-semibold">Friction</h2>

              {review.frictionSummary.length === 0 ? (
                <p className="text-[12px] text-[var(--bt-text-muted)]">
                  No friction tagged this week.
                </p>
              ) : (
                <div className="space-y-3">
                  {review.frictionSummary.map((item) => (
                    <div key={item.tag} className="space-y-1">
                      <div className="flex justify-between text-[12px]">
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
                <div className="text-[12px] font-semibold text-[var(--bt-text-muted)]">Scoreboard</div>
                {review.commitments.map((row) => (
                  <div key={row.commitment.id} className="flex items-center justify-between text-[12px]">
                    <span className="truncate pr-2 text-[var(--bt-text)]">{row.commitment.title}</span>
                    {row.weeklyQuota ? (
                      <span className="font-mono font-medium shrink-0 text-[var(--bt-text-muted)]">
                        {row.weeklyQuota.completed + row.weeklyQuota.partial}/{row.weeklyQuota.quota} wk
                      </span>
                    ) : (
                      <span className="font-mono font-medium shrink-0 text-[var(--bt-text-muted)]">
                        {row.streak.currentStreak}d
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Weekly Reflection */}
          <section className="bt-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[18px] font-semibold">Weekly Reflection</h2>
              <div className="inline-flex p-0.5 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                <button
                  onClick={() => setReflectionMode('write')}
                  className="bt-btn px-2.5 py-1 text-[12px] rounded-[8px]"
                  style={{
                    backgroundColor: reflectionMode === 'write' ? 'var(--bt-surface)' : 'transparent',
                    color: reflectionMode === 'write' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                  }}
                >
                  <PenLine className="w-3 h-3" /> Write
                </button>
                <button
                  onClick={() => setReflectionMode('preview')}
                  className="bt-btn px-2.5 py-1 text-[12px] rounded-[8px]"
                  style={{
                    backgroundColor: reflectionMode === 'preview' ? 'var(--bt-surface)' : 'transparent',
                    color: reflectionMode === 'preview' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                  }}
                >
                  <Eye className="w-3 h-3" /> Preview
                </button>
              </div>
            </div>

            {reflectionMode === 'write' ? (
              <textarea
                value={reflectionBody}
                onChange={(e) => setReflectionBody(e.target.value)}
                rows={12}
                className="w-full bt-input p-3.5 text-[12px] font-mono leading-relaxed resize-y"
              />
            ) : (
              <div className="min-h-[240px] p-4 rounded-[12px] border border-[var(--bt-border)] bg-[var(--bt-bg)]">
                <MarkdownPreview
                  content={reflectionBody}
                  onToggleCheckbox={(idx) => setReflectionBody((prev) => toggleMarkdownCheckboxLine(prev, idx))}
                />
              </div>
            )}
          </section>
        </>
      ) : trends ? (
        <section className="bt-card p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-semibold">8-Week Trends</h2>
            <span className="text-[12px] font-mono text-[var(--bt-text-muted)]">Rolling 56 days</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[var(--bt-text-muted)]">
                Weekly Focus Minutes
              </div>
              <div className="h-44 flex items-end gap-2 pt-3 px-2 rounded-[12px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                {(() => {
                  const maxMins = Math.max(60, ...trends.weeks.map((w) => w.focusMinutes));
                  return trends.weeks.map((w) => {
                    const pct = Math.round((w.focusMinutes / maxMins) * 100);
                    return (
                      <div key={w.weekStart} className="flex-1 flex flex-col items-center gap-1 h-full justify-end pb-2">
                        <span className="text-[12px] font-mono text-[var(--bt-text-muted)] tabular-nums">
                          {w.focusMinutes > 0 ? w.focusMinutes : ''}
                        </span>
                        <div className="w-full flex-1 flex items-end">
                          <div
                            className="w-full rounded-t-[4px] transition-all"
                            style={{
                              height: `${Math.max(w.focusMinutes > 0 ? 8 : 2, pct)}%`,
                              backgroundColor: w.focusMinutes > 0 ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
                              opacity: w.focusMinutes > 0 ? 0.9 : 0.45,
                            }}
                            title={`${w.weekStart}: ${w.focusMinutes}m focus · ${w.completionRate}% consistency`}
                          />
                        </div>
                        <span className="text-[12px] font-mono text-[var(--bt-text-muted)]">
                          {w.weekStart.slice(5)}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px] text-[var(--bt-text-muted)]">
                <span className="font-medium">56-Day Consistency</span>
                <span>Low → High</span>
              </div>
              <div className="p-3 rounded-[12px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] grid grid-cols-14 gap-1.5">
                {trends.heatmap.map((d) => {
                  const score = (d.completedCount * 2) + d.partialCount + (d.focusMinutes > 0 ? 1 : 0);
                  const opacity = score === 0 ? 0.16 : score === 1 ? 0.35 : score <= 3 ? 0.65 : 1;
                  return (
                    <div
                      key={d.date}
                      className="aspect-square rounded-[4px]"
                      style={{
                        backgroundColor: score === 0 ? 'var(--bt-border-strong)' : 'var(--bt-accent)',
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
      ) : null}
    </div>
  );
}
