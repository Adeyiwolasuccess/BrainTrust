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
  Share2,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { PageHeader } from '../components/PageHeader.js';
import { SegmentedControl } from '../components/SegmentedControl.js';
import { ShareProgressModal } from '../components/ShareProgressModal.js';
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
  cloudSyncUrl,
  onGoToTracks,
  onToast,
  onCelebrate,
  soundEnabled,
}: {
  logicalDate: string;
  cloudSyncUrl?: string;
  onGoToTracks: () => void;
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
  const [shareOpen, setShareOpen] = useState(false);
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
      <div className="bt-card p-8 text-center text-base text-[var(--bt-text-muted)]">
        Loading weekly review...
      </div>
    );
  }

  const topFriction = review.frictionSummary[0];
  const isEmpty = review.commitments.length === 0 && review.trackBalance.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${formatShortDate(review.weekStart)} – ${formatShortDate(review.weekEnd)}`}
        stats={!isEmpty ? [
          { value: `${review.totalFocusMinutes}m`, label: 'focus' },
          { value: `${review.overallCompletionRate}%`, label: 'consistency' },
          { value: review.wordsLogged, label: 'words' },
          topFriction
            ? { value: `${topFriction.label} (${topFriction.count}×)`, label: 'top friction', emphasis: 'warn' }
            : { value: 'No friction tagged', label: '' },
        ] : undefined}
        secondaryActions={!isEmpty ? (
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
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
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

            <SegmentedControl
              ariaLabel="Weekly review view"
              mode="tablist"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: 'week', label: 'Week' },
                { value: 'trends', label: 'Trends' },
              ]}
            />
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              Share
            </button>
          </>
        ) : undefined}
        primaryAction={!isEmpty && activeTab === 'week' ? (
          <button
            onClick={() => void handleSaveReflection()}
            disabled={saving}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-base"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Reflection'}
          </button>
        ) : undefined}
      />

      {isEmpty ? (
        <section className="bt-card p-10 text-center space-y-3">
          <p className="text-base text-[var(--bt-text-muted)]">
            No commitments to review yet. Add a track and commitment to start seeing weekly patterns.
          </p>
          <button onClick={onGoToTracks} className="bt-btn bt-btn-primary px-4 py-2 text-sm mx-auto">
            Go to Tracks & Goals
          </button>
        </section>
      ) : activeTab === 'week' ? (
        <>
          <section className="bt-card-elevated p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em]">Habit Matrix</h2>
                {selectedTrackId && (
                  <button
                    onClick={() => setSelectedTrackId(null)}
                    className="text-sm font-medium px-2.5 py-0.5 rounded-full bg-[var(--bt-surface-2)] border border-[var(--bt-border)] text-[var(--bt-text)] cursor-pointer"
                  >
                    Clear filter ×
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--bt-text-muted)]">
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
              <table className="w-full text-sm">
                <caption className="visually-hidden">Weekly habit check-in matrix</caption>
                <thead>
                  <tr className="text-[var(--bt-text-muted)]">
                    <th scope="col" className="text-left font-medium pb-2 pr-3 min-w-[10rem]">Commitment</th>
                    {review.weekDates.map((d) => {
                      const isToday = d === logicalDate;
                      return (
                        <th key={d} scope="col" className={`text-center font-medium pb-2.5 px-1 ${isToday ? 'rounded-t-[10px]' : ''}`} style={isToday ? { backgroundColor: 'var(--bt-accent-soft)' } : undefined}>
                          <div className={isToday ? 'text-[var(--bt-accent)] font-semibold' : ''}>
                            {DAY_LABELS[getDayOfWeek(d)]}
                          </div>
                          <div className="tabular-nums text-sm text-[var(--bt-text-muted)]">{d.slice(8)}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bt-border)]">
                  {matrixCommitments.map((row) => (
                    <tr key={row.commitment.id}>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: row.track.color, boxShadow: `0 0 6px ${row.track.color}80` }} aria-hidden="true" />
                          <span className="text-base font-medium truncate max-w-[14rem]">{row.commitment.title}</span>
                        </div>
                      </td>
                      {review.weekDates.map((d) => {
                        const isToday = d === logicalDate;
                        const status = checkInMap.get(`${row.commitment.id}::${d}`) ?? null;
                        const style = getCellStyle(status);
                        return (
                          <td key={d} className="py-2.5 px-1 text-center" style={isToday ? { backgroundColor: 'var(--bt-accent-soft)' } : undefined}>
                            <button
                              type="button"
                              onClick={() => void handleToggleCell(row, d)}
                              className="w-10 h-10 rounded-[10px] border font-bold text-sm inline-flex items-center justify-center transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-95 cursor-pointer"
                              style={{
                                backgroundColor: status === null ? 'var(--bt-input-bg)' : style.bg,
                                borderColor: style.border,
                                color: style.text,
                                boxShadow: status === 'done' ? '0 0 14px -2px var(--bt-accent-glow)' : undefined,
                              }}
                              aria-label={`${row.commitment.title}, ${d}: ${status ?? 'unlogged'}`}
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

          <div className="grid grid-cols-1 min-[1100px]:grid-cols-12 gap-5">
            <section className="min-[1100px]:col-span-7 bt-card overflow-hidden min-w-0">
              <div className="px-5 py-3.5 border-b border-[var(--bt-border)] flex flex-wrap items-center justify-between gap-2">
                <h2 className="bt-display text-[1.3rem] leading-tight font-medium tracking-[-0.015em]">Track Balance</h2>
                <span className="text-sm text-[var(--bt-text-muted)]">Click to filter</span>
              </div>

              <div className="divide-y divide-[var(--bt-border)]">
                {review.trackBalance.map((t) => {
                  const focusPct = t.plannedMinutes > 0
                    ? Math.min(100, Math.round((t.actualFocusMinutes / t.plannedMinutes) * 100))
                    : 0;
                  const isSelected = selectedTrackId === t.trackId;
                  return (
                    <button
                      key={t.trackId}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedTrackId(isSelected ? null : t.trackId)}
                      className="w-full text-left px-5 py-3.5 transition-colors duration-150 cursor-pointer space-y-2 relative hover:bg-[var(--bt-surface-2)]/60"
                      style={{
                        backgroundColor: isSelected ? 'var(--bt-accent-soft)' : undefined,
                      }}
                    >
                      {isSelected && (
                        <span
                          className="absolute left-0 top-0 bottom-0 w-0.5"
                          style={{ backgroundColor: t.color }}
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex flex-wrap items-center justify-between text-sm gap-2">
                        <div className="flex items-center gap-2 text-base font-medium min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t.color }} aria-hidden="true" />
                          <span className="truncate">{t.trackName}</span>
                        </div>
                        <div className="tabular-nums text-[var(--bt-text-muted)]">
                          <span className="text-[var(--bt-text)] font-semibold">{t.actualFocusMinutes}m</span> / {t.plannedMinutes}m
                          <span className="ml-2">({t.completionRate}%)</span>
                        </div>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{ width: `${focusPct}%`, backgroundColor: t.color }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-3 text-sm text-[var(--bt-text-muted)] tabular-nums">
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

            <section className="min-[1100px]:col-span-5 bt-card p-5 space-y-4 min-w-0">
              <h2 className="bt-display text-[1.3rem] leading-tight font-medium tracking-[-0.015em]">Friction</h2>

              {review.frictionSummary.length === 0 ? (
                <p className="text-sm text-[var(--bt-text-muted)]">
                  No friction tagged this week.
                </p>
              ) : (
                <div className="space-y-3">
                  {review.frictionSummary.map((item) => (
                    <div key={item.tag} className="space-y-1">
                      <div className="flex justify-between text-sm gap-2">
                        <span className="font-medium truncate">{item.label}</span>
                        <span className="tabular-nums text-[var(--bt-text-muted)] shrink-0">
                          {item.count}× ({item.percentage}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--bt-warn)] transition-[width] duration-300"
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-[var(--bt-border)] space-y-2">
                <div className="text-sm font-semibold text-[var(--bt-text-muted)]">Scoreboard</div>
                {review.commitments.map((row) => (
                  <div key={row.commitment.id} className="flex items-center justify-between text-sm gap-2">
                    <span className="truncate text-[var(--bt-text)]">{row.commitment.title}</span>
                    {row.weeklyQuota ? (
                      <span className="tabular-nums font-medium shrink-0 text-[var(--bt-text-muted)]">
                        {row.weeklyQuota.completed + row.weeklyQuota.partial}/{row.weeklyQuota.quota} wk
                      </span>
                    ) : (
                      <span className="tabular-nums font-medium shrink-0 text-[var(--bt-text-muted)]">
                        {row.streak.currentStreak}d
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="bt-card p-5 sm:p-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em]">Weekly Reflection</h2>
              <SegmentedControl
                ariaLabel="Reflection mode"
                mode="tablist"
                value={reflectionMode}
                onChange={setReflectionMode}
                options={[
                  { value: 'write', label: 'Write', icon: <PenLine className="w-3.5 h-3.5" aria-hidden="true" /> },
                  { value: 'preview', label: 'Preview', icon: <Eye className="w-3.5 h-3.5" aria-hidden="true" /> },
                ]}
              />
            </div>

            {reflectionMode === 'write' ? (
              <div className="pt-3 border-t border-[var(--bt-border)]">
                <textarea
                  aria-label="Weekly reflection Markdown"
                  value={reflectionBody}
                  onChange={(e) => setReflectionBody(e.target.value)}
                  rows={12}
                  className="w-full bg-transparent border-0 outline-none focus-visible:outline-2 focus-visible:outline-[var(--bt-accent)] rounded-[8px] p-1 text-base leading-[1.7] text-[var(--bt-text)] resize-y"
                />
              </div>
            ) : (
              <div className="min-h-[15rem] pt-3 border-t border-[var(--bt-border)]">
                <div className="max-w-[65ch]">
                  <MarkdownPreview
                    content={reflectionBody}
                    onToggleCheckbox={(idx) => setReflectionBody((prev) => toggleMarkdownCheckboxLine(prev, idx))}
                  />
                </div>
              </div>
            )}
          </section>
        </>
      ) : trends ? (
        <section className="bt-card-elevated p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em]">8-Week Trends</h2>
            <span className="text-sm tabular-nums text-[var(--bt-text-muted)]">Rolling 56 days</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-2 min-w-0">
              <div className="text-sm font-medium text-[var(--bt-text-muted)]">
                Weekly Focus Minutes
              </div>
              <div className="overflow-x-auto">
                <div className="h-44 min-w-[20rem] flex items-end gap-2 pt-3 px-3 rounded-[14px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                  {(() => {
                    const maxMins = Math.max(60, ...trends.weeks.map((w) => w.focusMinutes));
                    return trends.weeks.map((w) => {
                      const pct = Math.round((w.focusMinutes / maxMins) * 100);
                      return (
                        <div key={w.weekStart} className="flex-1 flex flex-col items-center gap-1 h-full justify-end pb-2">
                          <span className="text-sm text-[var(--bt-text-muted)] tabular-nums">
                            {w.focusMinutes > 0 ? w.focusMinutes : ''}
                          </span>
                          <div className="w-full flex-1 flex items-end">
                            <div
                              className="w-full rounded-t-[6px] transition-[height] duration-300"
                              style={{
                                height: `${Math.max(w.focusMinutes > 0 ? 8 : 2, pct)}%`,
                                backgroundColor: w.focusMinutes > 0 ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
                                opacity: w.focusMinutes > 0 ? 0.92 : 0.45,
                                boxShadow: w.focusMinutes > 0 ? '0 -2px 10px -2px var(--bt-accent-glow)' : undefined,
                              }}
                              title={`${w.weekStart}: ${w.focusMinutes}m focus · ${w.completionRate}% consistency`}
                            />
                          </div>
                          <span className="text-sm tabular-nums text-[var(--bt-text-muted)]">
                            {w.weekStart.slice(5)}
                          </span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>

            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between text-sm text-[var(--bt-text-muted)]">
                <span className="font-medium">56-Day Consistency</span>
                <span>Low → High</span>
              </div>
              <div className="overflow-x-auto">
                <div className="min-w-[18rem] p-3.5 rounded-[14px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] grid grid-cols-14 gap-1.5">
                  {trends.heatmap.map((d) => {
                    const score = (d.completedCount * 2) + d.partialCount + (d.focusMinutes > 0 ? 1 : 0);
                    const opacity = score === 0 ? 0.16 : score === 1 ? 0.35 : score <= 3 ? 0.65 : 1;
                    return (
                      <div
                        key={d.date}
                        className="aspect-square rounded-[5px]"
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
          </div>
        </section>
      ) : null}

      <ShareProgressModal
        open={shareOpen}
        weekStart={review.weekStart}
        cloudSyncUrl={cloudSyncUrl}
        onClose={() => setShareOpen(false)}
        onToast={onToast}
      />
    </div>
  );
}
