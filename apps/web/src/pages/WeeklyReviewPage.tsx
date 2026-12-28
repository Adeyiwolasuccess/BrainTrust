import { useCallback, useEffect, useState } from 'react';
import { addDays, formatShortDate, type WeeklyReviewResponse } from '@braintrust/shared';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Flame,
  Save,
  Scale,
} from 'lucide-react';
import { api } from '../lib/api.js';

export function WeeklyReviewPage({
  logicalDate,
  onToast,
}: {
  logicalDate: string;
  onToast: (message: string) => void;
}) {
  const [weekRef, setWeekRef] = useState<string | undefined>(undefined);
  const [review, setReview] = useState<WeeklyReviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reflectionBody, setReflectionBody] = useState('');
  const [saving, setSaving] = useState(false);

  const loadReview = useCallback(async (targetWeek?: string) => {
    setLoading(true);
    try {
      const res = await api.getWeeklyReview(targetWeek);
      setReview(res);
      setReflectionBody(res.reflectionNote?.body ?? res.reflectionTemplate);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReview(weekRef ?? logicalDate);
  }, [weekRef, logicalDate, loadReview]);

  const handleSaveReflection = async () => {
    if (!review) return;
    setSaving(true);
    try {
      await api.saveWeeklyReflection({
        weekStart: review.weekStart,
        body: reflectionBody,
        tags: ['weekly-review'],
      });
      await loadReview(review.weekStart);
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
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
            {formatShortDate(review.weekStart)} – {formatShortDate(review.weekEnd)}
          </h1>
          <p className="text-sm text-[var(--bt-text-muted)] mt-1">
            Spot when CS crowds out Data Science or Writing before a whole month slips by.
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
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)]">Total Focus</div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
            {review.totalFocusMinutes}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">m</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">{review.sessionsCompleted} sessions</div>
        </div>
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)]">Consistency</div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
            {review.overallCompletionRate}%
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Partial counts as 0.5×</div>
        </div>
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)]">Words Logged</div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
            {review.wordsLogged}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">w</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Across Writing goals</div>
        </div>
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)]">Top Friction</div>
          <div className="text-lg font-semibold mt-1 truncate">
            {review.frictionSummary[0]?.label ?? 'None'}
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">
            {review.frictionSummary[0] ? `${review.frictionSummary[0].count}× logged` : 'Clean week'}
          </div>
        </div>
      </div>

      {/* Track Balance Mirror + Friction Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 bt-card p-5 space-y-4">
          <div className="flex items-center gap-2 font-medium text-sm">
            <Scale className="w-4 h-4 text-[var(--bt-accent)]" />
            <span>Track Balance Mirror (Planned vs. Actual Focus)</span>
          </div>

          <div className="space-y-4">
            {review.trackBalance.map((t) => {
              const focusPct = t.plannedMinutes > 0
                ? Math.min(100, Math.round((t.actualFocusMinutes / t.plannedMinutes) * 100))
                : 0;
              return (
                <div key={t.trackId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 font-medium">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                      <span>{t.trackName}</span>
                    </div>
                    <div className="font-mono tabular-nums text-[var(--bt-text-muted)]">
                      <span className="text-[var(--bt-text)] font-medium">{t.actualFocusMinutes}m</span> / {t.plannedMinutes}m
                      <span className="ml-2 text-[var(--bt-text-faint)]">({t.completionRate}% check-in)</span>
                    </div>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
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
                </div>
              );
            })}
          </div>
        </section>

        <section className="xl:col-span-5 bt-card p-5 space-y-4">
          <div className="flex items-center gap-2 font-medium text-sm">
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
                      className="h-full rounded-full bg-[var(--bt-warn)]"
                      style={{ width: `${item.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-[var(--bt-border)] space-y-2">
            <div className="text-xs font-medium text-[var(--bt-text-muted)]">Commitment Scoreboard</div>
            {review.commitments.map((row) => (
              <div key={row.commitment.id} className="flex items-center justify-between text-xs">
                <span className="truncate pr-2">{row.commitment.title}</span>
                {row.weeklyQuota ? (
                  <span className="font-mono shrink-0" style={{ color: row.weeklyQuota.met ? 'var(--bt-success)' : 'var(--bt-text-muted)' }}>
                    {row.weeklyQuota.completed + row.weeklyQuota.partial}/{row.weeklyQuota.quota} wk
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 font-mono text-[var(--bt-warn)] shrink-0">
                    <Flame className="w-3 h-3" /> {row.streak.currentStreak}d
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Weekly Reflection Markdown Editor */}
      <section className="bt-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium">Weekly Reflection (Markdown Note)</h2>
            <p className="text-xs text-[var(--bt-text-faint)]">
              Saved directly into your Notes archive and exported with your Obsidian vault.
            </p>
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

        <textarea
          value={reflectionBody}
          onChange={(e) => setReflectionBody(e.target.value)}
          rows={12}
          className="w-full bt-input p-3.5 text-xs font-mono leading-relaxed resize-y"
        />
      </section>
    </div>
  );
}
