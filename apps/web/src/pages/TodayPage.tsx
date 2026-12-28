import { useEffect, useMemo, useState } from 'react';
import {
  countWords,
  DAY_LABELS,
  formatDisplayDate,
  FRICTION_TAG_LABELS,
  type CheckInStatus,
  type CommitmentWithProgress,
  type FrictionTag,
  type TodayResponse,
} from '@braintrust/shared';
import {
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Moon,
  PenLine,
  Play,
  Plus,
  Save,
  SkipForward,
  Sparkles,
  Target,
} from 'lucide-react';
import { TrackIcon } from '../components/TrackIcon.js';
import { api } from '../lib/api.js';
import { usePomodoro } from '../context/PomodoroContext.js';

const FRICTION_KEYS = Object.keys(FRICTION_TAG_LABELS) as FrictionTag[];

export function TodayPage({
  data,
  onRefresh,
  onGoToFocus,
  onToast,
}: {
  data: TodayResponse;
  onRefresh: () => void;
  onGoToFocus: () => void;
  onToast: (message: string) => void;
}) {
  const { startFocus } = usePomodoro();
  const [noteDraft, setNoteDraft] = useState(data.dailyNote.body);
  const [noteDirty, setNoteDirty] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const [tomorrowDraft, setTomorrowDraft] = useState<Array<{ title: string; trackId: string }>>([
    { title: '', trackId: '' },
    { title: '', trackId: '' },
    { title: '', trackId: '' },
  ]);
  const [savingTomorrow, setSavingTomorrow] = useState(false);

  const [todayIntentionInput, setTodayIntentionInput] = useState('');
  const [todayIntentionTrack, setTodayIntentionTrack] = useState(data.tracks[0]?.id ?? '');

  const [metricDrafts, setMetricDrafts] = useState<Record<string, string>>({});
  const [expandedFriction, setExpandedFriction] = useState<string | null>(null);

  useEffect(() => {
    setNoteDraft(data.dailyNote.body);
    setNoteDirty(false);
  }, [data.dailyNote.id, data.dailyNote.body]);

  useEffect(() => {
    const next = [0, 1, 2].map((i) => {
      const existing = data.tomorrowIntentions.find((item) => item.position === i + 1);
      return {
        title: existing?.title ?? '',
        trackId: existing?.trackId ?? '',
      };
    });
    setTomorrowDraft(next);
  }, [data.tomorrowDate, data.tomorrowIntentions]);

  useEffect(() => {
    const map: Record<string, string> = {};
    for (const row of data.commitments) {
      map[row.commitment.id] = row.checkIn ? String(row.checkIn.metricValue) : '';
    }
    setMetricDrafts(map);
  }, [data.commitments]);

  const dailyWordCount = useMemo(() => countWords(noteDraft), [noteDraft]);

  const commitmentsByTrack = useMemo(() => {
    const grouped = new Map<string, { track: TodayResponse['tracks'][number]; rows: CommitmentWithProgress[] }>();
    for (const row of data.commitments) {
      const entry = grouped.get(row.track.id) ?? { track: row.track, rows: [] };
      entry.rows.push(row);
      grouped.set(row.track.id, entry);
    }
    return [...grouped.values()];
  }, [data.commitments]);

  const handleCheckIn = async (
    row: CommitmentWithProgress,
    status: CheckInStatus,
    overrides?: { metricValue?: number; frictionTag?: FrictionTag | null; note?: string },
  ) => {
    const metricValue = overrides?.metricValue !== undefined
      ? overrides.metricValue
      : status === 'done'
        ? Math.max(row.checkIn?.metricValue ?? 0, row.commitment.targetValue)
        : status === 'partial'
          ? Math.max(row.checkIn?.metricValue ?? 0, row.commitment.floorValue ?? Math.round(row.commitment.targetValue / 2))
          : (row.checkIn?.metricValue ?? 0);

    const frictionTag = overrides?.frictionTag !== undefined
      ? overrides.frictionTag
      : (row.checkIn?.frictionTag ?? null);

    await api.upsertCheckIn({
      commitmentId: row.commitment.id,
      logicalDate: data.logicalDate,
      status,
      metricValue,
      frictionTag: status === 'skipped' || status === 'partial' ? frictionTag : null,
      note: overrides?.note ?? row.checkIn?.note ?? '',
    });

    if (status === 'skipped' || status === 'partial') {
      setExpandedFriction(row.commitment.id);
    } else {
      setExpandedFriction(null);
    }
    onRefresh();
  };

  const handleMetricSave = async (row: CommitmentWithProgress) => {
    const raw = metricDrafts[row.commitment.id] ?? '';
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return;
    const status: CheckInStatus = value >= row.commitment.targetValue
      ? 'done'
      : value > 0
        ? 'partial'
        : 'skipped';
    await handleCheckIn(row, status, { metricValue: value });
    onToast(`Logged ${value} ${row.commitment.metricUnit} for ${row.commitment.title}`);
  };

  const handleSaveDailyNote = async () => {
    setSavingNote(true);
    try {
      await api.updateNote(data.dailyNote.id, { body: noteDraft });
      setNoteDirty(false);
      onRefresh();
      onToast("Saved Today's Daily Note.");
    } finally {
      setSavingNote(false);
    }
  };

  const handleCreditDailyNoteWords = async () => {
    const writingCommitment = data.commitments.find((c) => c.commitment.metricUnit === 'words');
    if (!writingCommitment) {
      onToast('No word-based Writing commitment found.');
      return;
    }
    await api.upsertCheckIn({
      commitmentId: writingCommitment.commitment.id,
      logicalDate: data.logicalDate,
      status: dailyWordCount >= writingCommitment.commitment.targetValue ? 'done' : 'partial',
      metricValue: dailyWordCount,
      frictionTag: null,
      note: writingCommitment.checkIn?.note ?? '',
    });
    onRefresh();
    onToast(`Synced ${dailyWordCount} words to ${writingCommitment.commitment.title}!`);
  };

  const handleAddTodayIntention = async () => {
    const trimmed = todayIntentionInput.trim();
    if (!trimmed) return;
    const usedPositions = new Set(data.todayIntentions.map((i) => i.position));
    const freePos = ([1, 2, 3] as const).find((p) => !usedPositions.has(p));
    if (!freePos) {
      onToast('You already have Top 3 intentions for today.');
      return;
    }
    const items = [
      ...data.todayIntentions.map((i) => ({
        position: i.position,
        title: i.title,
        trackId: i.trackId,
        commitmentId: i.commitmentId,
        completed: i.completed,
      })),
      {
        position: freePos,
        title: trimmed,
        trackId: todayIntentionTrack || null,
        commitmentId: null,
        completed: false,
      },
    ];
    await api.saveIntentions({ logicalDate: data.logicalDate, items });
    setTodayIntentionInput('');
    onRefresh();
  };

  const handleRemoveTodayIntention = async (id: string) => {
    const remaining = data.todayIntentions.filter((i) => i.id !== id).map((i, idx) => ({
      position: (idx + 1) as 1 | 2 | 3,
      title: i.title,
      trackId: i.trackId,
      commitmentId: i.commitmentId,
      completed: i.completed,
    }));
    await api.saveIntentions({ logicalDate: data.logicalDate, items: remaining });
    onRefresh();
  };

  const handleSaveTomorrow = async () => {
    setSavingTomorrow(true);
    try {
      const items = tomorrowDraft
        .map((d, idx) => ({
          position: (idx + 1) as 1 | 2 | 3,
          title: d.title.trim(),
          trackId: d.trackId || null,
          commitmentId: null,
          completed: false,
        }))
        .filter((item) => item.title.length > 0);
      await api.saveIntentions({ logicalDate: data.tomorrowDate, items });
      onRefresh();
      onToast("Saved tomorrow's Top 3 Launchpad.");
    } finally {
      setSavingTomorrow(false);
    }
  };

  const formatScheduleLabel = (row: CommitmentWithProgress): string => {
    if (row.commitment.scheduleType === 'weekly_quota') {
      return `${row.commitment.weeklyQuotaCount ?? 1}× / week`;
    }
    if (row.commitment.daysOfWeek.length === 7) return 'Daily';
    return row.commitment.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ');
  };

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--bt-text-muted)] uppercase tracking-wider font-medium">
            <span>Today</span>
            {data.inRolloverWindow && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] normal-case tracking-normal">
                <Moon className="w-3 h-3" />
                Late-night window (before {data.settings.dayRolloverHour}:00 AM)
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
            {formatDisplayDate(data.logicalDate)}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={async () => {
              const firstTrack = data.tracks[0];
              if (!firstTrack) return;
              await startFocus({ trackId: firstTrack.id, autoStart: false });
              onGoToFocus();
            }}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-sm"
          >
            <Play className="w-4 h-4" />
            Open Focus Studio
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[var(--bt-accent)]" /> Focus Today
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
            {data.summary.focusMinutes}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">min</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">
            {data.summary.sessionsCompleted} completed session{data.summary.sessionsCompleted === 1 ? '' : 's'}
          </div>
        </div>
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--bt-success)]" /> Commitments
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
            {data.summary.completedCommitments}
            <span className="text-sm font-normal text-[var(--bt-text-muted)]">/{data.summary.scheduledCount}</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">
            {data.summary.partialCommitments > 0 ? `+${data.summary.partialCommitments} floor kept alive` : 'Target vs Floor'}
          </div>
        </div>
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5">
            <PenLine className="w-3.5 h-3.5 text-[var(--bt-warn)]" /> Words Logged
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
            {data.summary.wordsLogged}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">w</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Daily Note: {dailyWordCount}w</div>
        </div>
        <div className="bt-card p-3.5">
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-pink-400" /> Top 3 Launchpad
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
            {data.todayIntentions.filter((i) => i.completed).length}
            <span className="text-sm font-normal text-[var(--bt-text-muted)]">/{data.todayIntentions.length || 3}</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Clear first move</div>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Launchpad + Commitments */}
        <div className="xl:col-span-7 space-y-5">
          {/* Today's Top 3 Launchpad */}
          <section className="bt-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-medium text-sm">
                <Sparkles className="w-4 h-4 text-[var(--bt-accent)]" />
                <span>Top 3 Launchpad</span>
              </div>
              <span className="text-xs text-[var(--bt-text-faint)]">Click ▶ to launch Pomodoro</span>
            </div>

            {data.todayIntentions.length > 0 ? (
              <div className="space-y-2">
                {data.todayIntentions.map((item) => {
                  const track = data.tracks.find((t) => t.id === item.trackId);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          onClick={async () => {
                            await api.toggleIntention(item.id, !item.completed);
                            onRefresh();
                          }}
                          className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          style={{
                            borderColor: item.completed ? 'var(--bt-success)' : 'var(--bt-border-strong)',
                            backgroundColor: item.completed ? 'var(--bt-success)' : 'transparent',
                          }}
                        >
                          {item.completed && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>
                        <div className="min-w-0">
                          <div className={`text-sm truncate ${item.completed ? 'line-through text-[var(--bt-text-faint)]' : ''}`}>
                            {item.title}
                          </div>
                          {track && (
                            <span className="text-[11px]" style={{ color: track.color }}>
                              {track.name}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={async () => {
                            await startFocus({
                              trackId: item.trackId ?? data.tracks[0]?.id ?? '',
                              commitmentId: item.commitmentId,
                              intention: item.title,
                              logicalDate: data.logicalDate,
                              autoStart: false,
                            });
                            onGoToFocus();
                          }}
                          className="bt-btn bt-btn-ghost px-2.5 py-1 text-xs"
                          title="Focus on this intention"
                        >
                          <Play className="w-3 h-3" />
                          Focus
                        </button>
                        <button
                          onClick={() => void handleRemoveTodayIntention(item.id)}
                          className="text-xs text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] px-1.5 py-1 cursor-pointer"
                          title="Remove"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--bt-text-faint)]">
                Pick 1–3 concrete intentions below so you never stall wondering where to start.
              </p>
            )}

            {data.todayIntentions.length < 3 && (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  value={todayIntentionInput}
                  onChange={(e) => setTodayIntentionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAddTodayIntention();
                  }}
                  placeholder="Add an intention for today..."
                  className="bt-input flex-1 px-3 py-1.5 text-sm"
                />
                <select
                  value={todayIntentionTrack}
                  onChange={(e) => setTodayIntentionTrack(e.target.value)}
                  className="bt-input px-2.5 py-1.5 text-xs"
                >
                  {data.tracks.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <button
                  onClick={() => void handleAddTodayIntention()}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            )}
          </section>

          {/* Commitments grouped by Track */}
          <section className="space-y-3">
            {commitmentsByTrack.map(({ track, rows }) => (
              <div key={track.id} className="bt-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)]/60">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <TrackIcon name={track.icon} className="w-4 h-4" style={{ color: track.color }} />
                    <span>{track.name}</span>
                  </div>
                  <span className="text-[11px] text-[var(--bt-text-faint)] font-mono">
                    Weekly goal: {Math.round(track.weeklyTargetMinutes / 60)}h
                  </span>
                </div>

                <div className="divide-y divide-[var(--bt-border)]">
                  {rows.map((row) => {
                    const ci = row.checkIn;
                    const value = ci?.metricValue ?? 0;
                    const pct = Math.min(100, Math.round((value / row.commitment.targetValue) * 100));
                    const floorPct = row.commitment.floorValue
                      ? Math.min(100, Math.round((row.commitment.floorValue / row.commitment.targetValue) * 100))
                      : null;
                    const showFriction = expandedFriction === row.commitment.id
                      || ci?.status === 'skipped'
                      || ci?.status === 'partial';

                    return (
                      <div key={row.commitment.id} className="p-4 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-sm">{row.commitment.title}</span>
                              {!row.scheduledToday && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bt-surface-2)] text-[var(--bt-text-faint)]">
                                  Optional today
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--bt-text-muted)] mt-0.5">
                              <span>{formatScheduleLabel(row)}</span>
                              <span>
                                Target: {row.commitment.targetValue} {row.commitment.metricUnit}
                                {row.commitment.floorValue ? ` · Floor: ${row.commitment.floorValue}` : ''}
                              </span>
                              {row.weeklyQuota ? (
                                <span className="font-mono text-[11px]" style={{ color: row.weeklyQuota.met ? 'var(--bt-success)' : track.color }}>
                                  {row.weeklyQuota.completed + row.weeklyQuota.partial}/{row.weeklyQuota.quota} wk
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-[var(--bt-warn)]">
                                  <Flame className="w-3 h-3" /> {row.streak.currentStreak}d
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => void handleCheckIn(row, 'done')}
                              className="bt-btn px-2.5 py-1 text-xs border"
                              style={{
                                borderColor: ci?.status === 'done' ? 'var(--bt-success)' : 'var(--bt-border)',
                                backgroundColor: ci?.status === 'done' ? 'var(--bt-success-soft)' : 'transparent',
                                color: ci?.status === 'done' ? 'var(--bt-success)' : 'var(--bt-text)',
                              }}
                            >
                              Done
                            </button>
                            <button
                              onClick={() => void handleCheckIn(row, 'partial')}
                              className="bt-btn px-2.5 py-1 text-xs border"
                              style={{
                                borderColor: ci?.status === 'partial' ? 'var(--bt-warn)' : 'var(--bt-border)',
                                backgroundColor: ci?.status === 'partial' ? 'var(--bt-warn-soft)' : 'transparent',
                                color: ci?.status === 'partial' ? 'var(--bt-warn)' : 'var(--bt-text)',
                              }}
                              title="Minimum Viable Day (Floor)"
                            >
                              Partial
                            </button>
                            <button
                              onClick={() => void handleCheckIn(row, 'skipped')}
                              className="bt-btn px-2 py-1 text-xs border"
                              style={{
                                borderColor: ci?.status === 'skipped' ? 'var(--bt-danger)' : 'var(--bt-border)',
                                backgroundColor: ci?.status === 'skipped' ? 'var(--bt-danger-soft)' : 'transparent',
                                color: ci?.status === 'skipped' ? 'var(--bt-danger)' : 'var(--bt-text-muted)',
                              }}
                              title="Skip"
                            >
                              <SkipForward className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => void handleCheckIn(row, 'rest')}
                              className="bt-btn px-2 py-1 text-xs border"
                              style={{
                                borderColor: ci?.status === 'rest' ? 'var(--bt-accent)' : 'var(--bt-border)',
                                backgroundColor: ci?.status === 'rest' ? 'var(--bt-accent-soft)' : 'transparent',
                                color: ci?.status === 'rest' ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                              }}
                              title="Rest day (keeps streak neutral)"
                            >
                              <Moon className="w-3 h-3" />
                            </button>
                            <button
                              onClick={async () => {
                                await startFocus({
                                  trackId: track.id,
                                  commitmentId: row.commitment.id,
                                  goalId: row.commitment.goalId,
                                  intention: row.commitment.title,
                                  logicalDate: data.logicalDate,
                                  autoStart: false,
                                });
                                onGoToFocus();
                              }}
                              className="bt-btn bt-btn-ghost px-2 py-1 text-xs"
                              title="Start Pomodoro for this commitment"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Progress bar with Floor marker + numeric input */}
                        {row.commitment.metricUnit !== 'boolean' && (
                          <div className="flex items-center gap-3">
                            <div className="relative flex-1 h-2 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-200"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: ci?.status === 'done'
                                    ? 'var(--bt-success)'
                                    : ci?.status === 'partial'
                                      ? 'var(--bt-warn)'
                                      : track.color,
                                }}
                              />
                              {floorPct !== null && (
                                <div
                                  className="absolute top-0 bottom-0 w-0.5 bg-[var(--bt-text)]/60"
                                  style={{ left: `${floorPct}%` }}
                                  title={`Minimum Floor: ${row.commitment.floorValue}`}
                                />
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <input
                                type="number"
                                min={0}
                                value={metricDrafts[row.commitment.id] ?? ''}
                                onChange={(e) =>
                                  setMetricDrafts((prev) => ({ ...prev, [row.commitment.id]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleMetricSave(row);
                                }}
                                placeholder={String(row.commitment.targetValue)}
                                className="bt-input w-16 px-2 py-0.5 text-xs font-mono tabular-nums text-right"
                              />
                              <button
                                onClick={() => void handleMetricSave(row)}
                                className="text-[11px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] px-1 cursor-pointer"
                                title="Log metric"
                              >
                                {row.commitment.metricUnit}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Friction tag pills when Skipped or Partial */}
                        {showFriction && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className="text-[11px] text-[var(--bt-text-faint)] mr-1">Why?</span>
                            {FRICTION_KEYS.map((tag) => {
                              const active = ci?.frictionTag === tag;
                              return (
                                <button
                                  key={tag}
                                  onClick={() =>
                                    void handleCheckIn(row, ci?.status ?? 'skipped', {
                                      frictionTag: active ? null : tag,
                                    })
                                  }
                                  className="text-[11px] px-2 py-0.5 rounded-full border cursor-pointer transition-colors"
                                  style={{
                                    borderColor: active ? 'var(--bt-warn)' : 'var(--bt-border)',
                                    backgroundColor: active ? 'var(--bt-warn-soft)' : 'transparent',
                                    color: active ? 'var(--bt-warn)' : 'var(--bt-text-muted)',
                                  }}
                                >
                                  {FRICTION_TAG_LABELS[tag]}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        </div>

        {/* Right: Daily Note Scratchpad + Plan Tomorrow */}
        <div className="xl:col-span-5 space-y-5">
          <section className="bt-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-medium">Daily Note</h2>
                <p className="text-xs text-[var(--bt-text-faint)]">
                  Focus blocks & parked thoughts land here automatically.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
                {dailyWordCount}w
              </span>
            </div>

            <textarea
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                setNoteDirty(true);
              }}
              rows={13}
              className="w-full bt-input p-3 text-xs font-mono leading-relaxed resize-y"
              placeholder="Write rough study notes, essay fragments, or [[wikilinks]]..."
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={() => void handleCreditDailyNoteWords()}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
              >
                <PenLine className="w-3.5 h-3.5 text-[var(--bt-warn)]" />
                Sync {dailyWordCount}w to Writing
              </button>
              <button
                onClick={() => void handleSaveDailyNote()}
                disabled={!noteDirty || savingNote}
                className="bt-btn bt-btn-primary px-3 py-1.5 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                {savingNote ? 'Saving...' : noteDirty ? 'Save Note' : 'Saved'}
              </button>
            </div>
          </section>

          <section className="bt-card p-4 space-y-3">
            <div>
              <h2 className="text-sm font-medium">60-Second Plan Tomorrow ({data.tomorrowDate})</h2>
              <p className="text-xs text-[var(--bt-text-faint)]">
                Set tomorrow's Top 3 tonight so morning starts with zero friction.
              </p>
            </div>

            <div className="space-y-2">
              {tomorrowDraft.map((item, idx) => (
                <div key={idx} className="flex gap-2">
                  <span className="w-5 text-xs font-mono text-[var(--bt-text-faint)] flex items-center justify-center">
                    {idx + 1}.
                  </span>
                  <input
                    value={item.title}
                    onChange={(e) =>
                      setTomorrowDraft((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row)),
                      )
                    }
                    placeholder={`Tomorrow intention #${idx + 1}`}
                    className="bt-input flex-1 px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={item.trackId}
                    onChange={(e) =>
                      setTomorrowDraft((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, trackId: e.target.value } : row)),
                      )
                    }
                    className="bt-input px-2 py-1.5 text-xs w-28"
                  >
                    <option value="">Track</option>
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => void handleSaveTomorrow()}
                disabled={savingTomorrow}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                {savingTomorrow ? 'Saving...' : 'Save Tomorrow Plan'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
