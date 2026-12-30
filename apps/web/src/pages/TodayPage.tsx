import { useEffect, useMemo, useRef, useState } from 'react';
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
  CheckSquare,
  Code2,
  Eye,
  Heading2,
  Link2,
  Moon,
  MoreHorizontal,
  PenLine,
  Play,
  Plus,
  Save,
  SkipForward,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { PageHeader } from '../components/PageHeader.js';
import { RichMarkdownEditor } from '../components/RichMarkdownEditor.js';
import { usePomodoro } from '../context/PomodoroContext.js';
import { api } from '../lib/api.js';
import { playMicroSound, primeAudio } from '../lib/sound.js';

const FRICTION_KEYS = Object.keys(FRICTION_TAG_LABELS) as FrictionTag[];

function getQuickBumps(unit: CommitmentWithProgress['commitment']['metricUnit']): number[] {
  if (unit === 'minutes') return [15, 25];
  if (unit === 'words') return [100, 250];
  if (unit === 'sessions') return [1];
  return [];
}

function getUnitShort(unit: CommitmentWithProgress['commitment']['metricUnit']): string {
  if (unit === 'minutes') return 'm';
  if (unit === 'words') return 'w';
  return '';
}

function getGreeting(displayName: string, inRolloverWindow: boolean): string | undefined {
  const name = displayName.trim();
  if (!name) return undefined;
  const hour = new Date().getHours();
  if (inRolloverWindow || hour < 5) return `Good evening, ${name}`;
  if (hour < 12) return `Good morning, ${name}`;
  if (hour < 17) return `Good afternoon, ${name}`;
  return `Good evening, ${name}`;
}

export function TodayPage({
  data,
  onRefresh,
  onGoToFocus,
  onGoToTracks,
  onToast,
  onCelebrate,
  soundEnabled,
}: {
  data: TodayResponse;
  onRefresh: () => void;
  onGoToFocus: () => void;
  onGoToTracks: () => void;
  onToast: (message: string) => void;
  onCelebrate: (color?: string) => void;
  soundEnabled: boolean;
}) {
  const { startFocus } = usePomodoro();
  const [noteDraft, setNoteDraft] = useState(data.dailyNote.body);
  const [noteMode, setNoteMode] = useState<'write' | 'preview'>('write');
  const [noteDirty, setNoteDirty] = useState(false);
  const [noteSaveState, setNoteSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [trackFilter, setTrackFilter] = useState<string>('all');
  const [poppingId, setPoppingId] = useState<string | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const [tomorrowDraft, setTomorrowDraft] = useState<Array<{ title: string; trackId: string }>>([
    { title: '', trackId: '' },
    { title: '', trackId: '' },
    { title: '', trackId: '' },
  ]);
  const [savingTomorrow, setSavingTomorrow] = useState(false);

  const [todayIntentionInput, setTodayIntentionInput] = useState('');
  const [todayIntentionTrack, setTodayIntentionTrack] = useState(data.tracks[0]?.id ?? '');
  const [metricDrafts, setMetricDrafts] = useState<Record<string, string>>({});

  const loadedNoteIdRef = useRef(data.dailyNote.id);
  const wordCommitment = useMemo(
    () => data.commitments.find((c) => c.commitment.metricUnit === 'words') ?? null,
    [data.commitments],
  );

  useEffect(() => {
    if (!todayIntentionTrack && data.tracks[0]) {
      setTodayIntentionTrack(data.tracks[0].id);
    }
  }, [data.tracks, todayIntentionTrack]);

  useEffect(() => {
    if (loadedNoteIdRef.current !== data.dailyNote.id || !noteDirty) {
      loadedNoteIdRef.current = data.dailyNote.id;
      setNoteDraft(data.dailyNote.body);
      setNoteDirty(false);
      setNoteSaveState('saved');
    }
  }, [data.dailyNote.id, data.dailyNote.body, noteDirty]);

  useEffect(() => {
    if (!noteDirty) return;
    setNoteSaveState('dirty');
    const timer = window.setTimeout(async () => {
      setNoteSaveState('saving');
      try {
        await api.updateNote(data.dailyNote.id, { body: noteDraft });
        setNoteDirty(false);
        setNoteSaveState('saved');
      } catch {
        setNoteSaveState('dirty');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [noteDirty, noteDraft, data.dailyNote.id]);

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

  const momentumPct = useMemo(() => {
    const scheduled = data.commitments.filter((c) => c.scheduledToday);
    const commitmentTotal = scheduled.length;
    const commitmentScore = scheduled.reduce((acc, c) => {
      if (c.checkIn?.status === 'done' || c.checkIn?.status === 'rest') return acc + 1;
      if (c.checkIn?.status === 'partial') return acc + 0.55;
      return acc;
    }, 0);
    const intentionTotal = data.todayIntentions.length;
    const intentionScore = data.todayIntentions.filter((i) => i.completed).length;

    const total = commitmentTotal + intentionTotal;
    if (total === 0) return 0;
    return Math.min(100, Math.round(((commitmentScore + intentionScore) / total) * 100));
  }, [data.commitments, data.todayIntentions]);

  const commitmentsByTrack = useMemo(() => {
    const grouped = new Map<string, { track: TodayResponse['tracks'][number]; rows: CommitmentWithProgress[] }>();
    for (const row of data.commitments) {
      if (trackFilter !== 'all' && row.track.id !== trackFilter) continue;
      const entry = grouped.get(row.track.id) ?? { track: row.track, rows: [] };
      entry.rows.push(row);
      grouped.set(row.track.id, entry);
    }
    return [...grouped.values()];
  }, [data.commitments, trackFilter]);

  const triggerPop = (id: string) => {
    setPoppingId(id);
    window.setTimeout(() => {
      setPoppingId((prev) => (prev === id ? null : prev));
    }, 280);
  };

  const handleCheckIn = async (
    row: CommitmentWithProgress,
    status: CheckInStatus,
    overrides?: { metricValue?: number; frictionTag?: FrictionTag | null; note?: string },
  ) => {
    primeAudio();
    const prevStatus = row.checkIn?.status;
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

    triggerPop(row.commitment.id);
    if (status === 'done' && prevStatus !== 'done') {
      if (soundEnabled) playMicroSound('done');
      onCelebrate(row.track.color);
    } else if (soundEnabled) {
      playMicroSound(overrides?.metricValue !== undefined ? 'bump' : 'check');
    }

    onRefresh();
  };

  const handleQuickBump = async (row: CommitmentWithProgress, delta: number) => {
    const nextValue = Math.round(((row.checkIn?.metricValue ?? 0) + delta) * 100) / 100;
    const nextStatus: CheckInStatus = nextValue >= row.commitment.targetValue ? 'done' : 'partial';
    await handleCheckIn(row, nextStatus, { metricValue: nextValue });
    const unitShort = getUnitShort(row.commitment.metricUnit);
    onToast(`+${delta}${unitShort} logged (${nextValue}${unitShort} total).`);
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
    setNoteSaveState('saving');
    try {
      await api.updateNote(data.dailyNote.id, { body: noteDraft });
      setNoteDirty(false);
      setNoteSaveState('saved');
      onRefresh();
      onToast("Saved Today's Daily Note.");
    } catch {
      setNoteSaveState('dirty');
    }
  };

  const handleInsertNoteSnippet = (snippet: string) => {
    setNoteMode('write');
    setNoteDraft((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${snippet}`);
    setNoteDirty(true);
    window.setTimeout(() => noteTextareaRef.current?.focus(), 20);
  };

  const handleToggleDailyCheckbox = async (lineIndex: number) => {
    primeAudio();
    const updated = toggleMarkdownCheckboxLine(noteDraft, lineIndex);
    setNoteDraft(updated);
    if (soundEnabled) playMicroSound('check');
    await api.updateNote(data.dailyNote.id, { body: updated });
    setNoteDirty(false);
    setNoteSaveState('saved');
  };

  const handleCreditDailyNoteWords = async () => {
    if (!wordCommitment) return;
    const status: CheckInStatus = dailyWordCount >= wordCommitment.commitment.targetValue ? 'done' : 'partial';
    await api.upsertCheckIn({
      commitmentId: wordCommitment.commitment.id,
      logicalDate: data.logicalDate,
      status,
      metricValue: dailyWordCount,
      frictionTag: null,
      note: wordCommitment.checkIn?.note ?? '',
    });
    if (status === 'done') {
      if (soundEnabled) playMicroSound('done');
      onCelebrate(wordCommitment.track.color);
    } else if (soundEnabled) {
      playMicroSound('bump');
    }
    onRefresh();
    onToast(`Synced ${dailyWordCount} words to ${wordCommitment.commitment.title}.`);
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
    if (soundEnabled) playMicroSound('check');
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
      if (soundEnabled) playMicroSound('check');
      onRefresh();
      onToast("Saved tomorrow's Top 3.");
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

  const greeting = getGreeting(data.settings.displayName, data.inRolloverWindow);

  return (
    <div className="space-y-6">
      <PageHeader
        greeting={greeting}
        title={formatDisplayDate(data.logicalDate)}
        badge={data.inRolloverWindow ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] border border-[var(--bt-border)] bg-[var(--bt-surface-2)] text-sm text-[var(--bt-text-muted)]">
            <Moon className="w-3.5 h-3.5" />
            Before {data.settings.dayRolloverHour}:00
          </span>
        ) : undefined}
        stats={[
          { value: `${momentumPct}%`, label: 'today' },
          { value: `${data.summary.focusMinutes}m`, label: 'focus', onClick: onGoToFocus },
          { value: `${data.summary.completedCommitments}/${data.summary.scheduledCount}`, label: 'commitments' },
          {
            value: data.summary.wordsLogged,
            label: 'words',
            onClick: () => {
              setNoteMode('write');
              noteTextareaRef.current?.focus();
            },
          },
        ]}
        primaryAction={(
          <button
            onClick={async () => {
              await startFocus({ trackId: data.tracks[0]?.id ?? null, autoStart: false });
              onGoToFocus();
            }}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-base"
          >
            <Play className="w-4 h-4 fill-current" />
            Start Focus
          </button>
        )}
      />

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Top 3 + Slim Commitments */}
        <div className="xl:col-span-7 space-y-5 min-w-0">
          {/* Top 3 */}
          <section className="bt-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Top 3</h2>
              <span className="text-sm font-mono text-[var(--bt-text-muted)] tabular-nums">
                {data.todayIntentions.filter((i) => i.completed).length}/{data.todayIntentions.length || 3}
              </span>
            </div>

            {data.todayIntentions.length > 0 ? (
              <div className="space-y-2">
                {data.todayIntentions.map((item) => {
                  const track = data.tracks.find((t) => t.id === item.trackId);
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[var(--bt-bg)] border border-[var(--bt-border)] min-w-0 ${poppingId === item.id ? 'bt-pop' : ''}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <button
                          onClick={async () => {
                            primeAudio();
                            const nextDone = !item.completed;
                            await api.toggleIntention(item.id, nextDone);
                            triggerPop(item.id);
                            if (nextDone) {
                              if (soundEnabled) playMicroSound('done');
                              onCelebrate(track?.color);
                            } else if (soundEnabled) {
                              playMicroSound('check');
                            }
                            onRefresh();
                          }}
                          className="w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          style={{
                            borderColor: item.completed ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
                            backgroundColor: item.completed ? 'var(--bt-accent)' : 'var(--bt-surface)',
                            color: item.completed ? 'var(--bt-on-accent)' : 'transparent',
                          }}
                          aria-label={item.completed ? 'Mark incomplete' : 'Mark complete'}
                        >
                          {item.completed && <Check className="w-3 h-3 stroke-[3]" />}
                        </button>
                        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className={`text-base font-medium break-words ${item.completed ? 'line-through text-[var(--bt-text-muted)]' : ''}`}>
                            {item.title}
                          </span>
                          {track && (
                            <span className="inline-flex items-center gap-1 text-sm text-[var(--bt-text-muted)] shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: track.color }} />
                              {track.name}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={async () => {
                            await startFocus({
                              trackId: item.trackId ?? data.tracks[0]?.id ?? null,
                              commitmentId: item.commitmentId,
                              intention: item.title,
                              logicalDate: data.logicalDate,
                              autoStart: false,
                            });
                            onGoToFocus();
                          }}
                          className="bt-btn bt-btn-ghost p-1.5"
                          title="Focus on this task"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <button
                          onClick={() => void handleRemoveTodayIntention(item.id)}
                          className="text-base text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] px-1.5 py-0.5 cursor-pointer"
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
              <p className="text-sm text-[var(--bt-text-muted)]">
                Add up to three priorities for today.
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
                  placeholder="Add an intention..."
                  className="bt-input flex-1 px-3 py-1.5 text-base min-w-0"
                />
                {data.tracks.length > 0 && (
                  <select
                    value={todayIntentionTrack}
                    onChange={(e) => setTodayIntentionTrack(e.target.value)}
                    className="bt-input px-2.5 py-1.5 text-sm sm:max-w-[10rem]"
                  >
                    <option value="">No track</option>
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => void handleAddTodayIntention()}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm shrink-0"
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
            )}
          </section>

          {/* Commitments Empty State or Filter + Slim Rows */}
          {data.commitments.length === 0 ? (
            <section className="bt-card p-6 space-y-3 text-center">
              <p className="text-base text-[var(--bt-text-muted)]">
                No tracks or commitments yet.
              </p>
              <button
                onClick={onGoToTracks}
                className="bt-btn bt-btn-ghost px-4 py-2 text-sm mx-auto"
              >
                <Plus className="w-4 h-4" /> Set up tracks & commitments
              </button>
            </section>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setTrackFilter('all')}
                  className="px-2.5 py-1 rounded-[8px] text-sm font-medium border transition-colors cursor-pointer"
                  style={{
                    borderColor: trackFilter === 'all' ? 'var(--bt-border-strong)' : 'var(--bt-border)',
                    backgroundColor: trackFilter === 'all' ? 'var(--bt-surface-2)' : 'var(--bt-surface)',
                    color: trackFilter === 'all' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                  }}
                >
                  All ({data.commitments.length})
                </button>
                {data.tracks.map((track) => {
                  const count = data.commitments.filter((c) => c.track.id === track.id).length;
                  const active = trackFilter === track.id;
                  return (
                    <button
                      key={track.id}
                      onClick={() => setTrackFilter(active ? 'all' : track.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-sm font-medium border transition-colors cursor-pointer"
                      style={{
                        borderColor: active ? 'var(--bt-border-strong)' : 'var(--bt-border)',
                        backgroundColor: active ? 'var(--bt-surface-2)' : 'var(--bt-surface)',
                        color: active ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                      }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: track.color }} />
                      <span>{track.name} ({count})</span>
                    </button>
                  );
                })}
              </div>

              <section className="space-y-3">
                {commitmentsByTrack.map(({ track, rows }) => (
                  <div key={track.id} className="bt-card overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--bt-border)]">
                      <div className="flex items-center gap-2 text-base font-semibold min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: track.color }} />
                        <span className="truncate">{track.name}</span>
                      </div>
                      <span className="text-sm text-[var(--bt-text-muted)] font-mono shrink-0">
                        {Math.round(track.weeklyTargetMinutes / 60)}h / wk
                      </span>
                    </div>

                    <div className="divide-y divide-[var(--bt-border)]">
                      {rows.map((row) => {
                        const ci = row.checkIn;
                        const value = ci?.metricValue ?? 0;
                        const pct = Math.min(100, Math.round((value / row.commitment.targetValue) * 100));
                        const isDone = ci?.status === 'done';
                        const isPartial = ci?.status === 'partial';
                        const isSkipped = ci?.status === 'skipped';
                        const isRest = ci?.status === 'rest';
                        const bumps = getQuickBumps(row.commitment.metricUnit);
                        const firstBump = bumps[0];
                        const unitShort = getUnitShort(row.commitment.metricUnit);
                        const isExpanded = expandedRowId === row.commitment.id;
                        const showFriction = isSkipped || isPartial;

                        return (
                          <div key={row.commitment.id} className={`px-4 py-2.5 space-y-2 ${poppingId === row.commitment.id ? 'bt-pop' : ''}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <button
                                  onClick={() => {
                                    if (isDone) {
                                      setExpandedRowId(isExpanded ? null : row.commitment.id);
                                    } else {
                                      void handleCheckIn(row, 'done');
                                    }
                                  }}
                                  className="w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                                  style={{
                                    borderColor: isDone
                                      ? 'var(--bt-accent)'
                                      : isPartial
                                        ? 'var(--bt-warn)'
                                        : isSkipped
                                          ? 'var(--bt-danger)'
                                          : 'var(--bt-border-strong)',
                                    backgroundColor: isDone ? 'var(--bt-accent)' : 'transparent',
                                    color: isDone ? 'var(--bt-on-accent)' : 'transparent',
                                  }}
                                  title={isDone ? 'Completed — click for options' : 'Mark done'}
                                >
                                  {isDone && <Check className="w-3 h-3 stroke-[3]" />}
                                </button>

                                <span className={`text-base font-medium truncate ${isDone ? 'line-through text-[var(--bt-text-muted)]' : ''}`}>
                                  {row.commitment.title}
                                </span>

                                {row.commitment.metricUnit !== 'boolean' && (
                                  <div className="hidden sm:flex items-center gap-2 shrink-0 ml-1">
                                    <div className="w-16 h-1 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                                      <div
                                        className="h-full rounded-full transition-all duration-300"
                                        style={{
                                          width: `${pct}%`,
                                          backgroundColor: isPartial ? 'var(--bt-warn)' : 'var(--bt-accent)',
                                        }}
                                      />
                                    </div>
                                    <span className="text-sm font-mono tabular-nums text-[var(--bt-text-muted)]">
                                      {value}/{row.commitment.targetValue}{unitShort}
                                    </span>
                                  </div>
                                )}

                                <span className="hidden lg:inline text-sm font-mono text-[var(--bt-text-muted)] shrink-0">
                                  {isRest
                                    ? 'Rest'
                                    : row.weeklyQuota
                                      ? `${row.weeklyQuota.completed + row.weeklyQuota.partial}/${row.weeklyQuota.quota} wk`
                                      : `${row.streak.currentStreak}d`}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {firstBump !== undefined && (
                                  <button
                                    onClick={() => void handleQuickBump(row, firstBump)}
                                    className="bt-chip px-2 py-1 text-sm font-mono tabular-nums"
                                    title={`Log +${firstBump}${unitShort}`}
                                  >
                                    +{firstBump}{unitShort}
                                  </button>
                                )}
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
                                  className="bt-btn bt-btn-ghost p-1.5"
                                  title="Focus on this commitment"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                </button>
                                <button
                                  onClick={() => setExpandedRowId(isExpanded ? null : row.commitment.id)}
                                  className="bt-btn bt-btn-ghost p-1.5"
                                  style={{
                                    borderColor: isExpanded ? 'var(--bt-border-strong)' : undefined,
                                    backgroundColor: isExpanded ? 'var(--bt-surface-2)' : undefined,
                                  }}
                                  title="Details & status options"
                                  aria-label="Details and status options"
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="pl-6 pt-2 pb-1 space-y-2 border-t border-[var(--bt-border)]">
                                <div className="text-sm text-[var(--bt-text-muted)]">
                                  {formatScheduleLabel(row)} · Target {row.commitment.targetValue} {row.commitment.metricUnit}
                                  {row.commitment.floorValue ? ` · Floor ${row.commitment.floorValue}` : ''}
                                  {!row.scheduledToday ? ' · Optional today' : ''}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    onClick={() => void handleCheckIn(row, 'done')}
                                    className="bt-btn px-2.5 py-1 text-sm border"
                                    style={{
                                      borderColor: isDone ? 'var(--bt-accent)' : 'var(--bt-border)',
                                      backgroundColor: isDone ? 'var(--bt-accent-soft)' : 'transparent',
                                      color: isDone ? 'var(--bt-accent)' : 'var(--bt-text)',
                                    }}
                                  >
                                    Done
                                  </button>
                                  <button
                                    onClick={() => void handleCheckIn(row, 'partial')}
                                    className="bt-btn px-2.5 py-1 text-sm border"
                                    style={{
                                      borderColor: isPartial ? 'var(--bt-warn)' : 'var(--bt-border)',
                                      backgroundColor: isPartial ? 'var(--bt-warn-soft)' : 'transparent',
                                      color: isPartial ? 'var(--bt-warn)' : 'var(--bt-text)',
                                    }}
                                  >
                                    Partial
                                  </button>
                                  <button
                                    onClick={() => void handleCheckIn(row, 'skipped')}
                                    className="bt-btn px-2.5 py-1 text-sm border"
                                    style={{
                                      borderColor: isSkipped ? 'var(--bt-danger)' : 'var(--bt-border)',
                                      backgroundColor: isSkipped ? 'var(--bt-danger-soft)' : 'transparent',
                                      color: isSkipped ? 'var(--bt-danger)' : 'var(--bt-text-muted)',
                                    }}
                                  >
                                    <SkipForward className="w-3.5 h-3.5" /> Skip
                                  </button>
                                  <button
                                    onClick={() => void handleCheckIn(row, 'rest')}
                                    className="bt-btn px-2.5 py-1 text-sm border"
                                    style={{
                                      borderColor: isRest ? 'var(--bt-border-strong)' : 'var(--bt-border)',
                                      backgroundColor: isRest ? 'var(--bt-surface-2)' : 'transparent',
                                      color: isRest ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                                    }}
                                  >
                                    <Moon className="w-3.5 h-3.5" /> Rest
                                  </button>

                                  {bumps.slice(1).map((delta) => (
                                    <button
                                      key={delta}
                                      onClick={() => void handleQuickBump(row, delta)}
                                      className="bt-chip px-2 py-1 text-sm font-mono tabular-nums"
                                    >
                                      +{delta}{unitShort}
                                    </button>
                                  ))}

                                  {row.commitment.metricUnit !== 'boolean' && (
                                    <div className="flex items-center gap-1 ml-auto">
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
                                        className="bt-input w-20 px-2 py-1 text-sm font-mono tabular-nums text-right"
                                      />
                                      <button
                                        onClick={() => void handleMetricSave(row)}
                                        className="bt-btn bt-btn-ghost px-2.5 py-1 text-sm"
                                      >
                                        Log
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {showFriction && (
                              <div className="pl-6 flex flex-wrap items-center gap-1.5">
                                <span className="text-sm text-[var(--bt-text-muted)] mr-0.5">Why?</span>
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
                                      className="text-sm px-2 py-0.5 rounded-[8px] border cursor-pointer transition-colors"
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
            </>
          )}
        </div>

        {/* Right: Daily Note + Plan Tomorrow */}
        <div className="xl:col-span-5 space-y-5 min-w-0">
          <section className="bt-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Daily Note</h2>
              <span className="text-sm font-mono tabular-nums text-[var(--bt-text-muted)]">
                {noteSaveState === 'saving' ? 'Saving...' : noteSaveState === 'dirty' ? 'Edited' : 'Saved'} · {dailyWordCount}w
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-0.5 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                <button
                  onClick={() => setNoteMode('write')}
                  className="bt-btn px-2.5 py-1 text-sm rounded-[8px]"
                  style={{
                    backgroundColor: noteMode === 'write' ? 'var(--bt-surface)' : 'transparent',
                    color: noteMode === 'write' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                  }}
                >
                  <PenLine className="w-3.5 h-3.5" /> Write
                </button>
                <button
                  onClick={() => setNoteMode('preview')}
                  className="bt-btn px-2.5 py-1 text-sm rounded-[8px]"
                  style={{
                    backgroundColor: noteMode === 'preview' ? 'var(--bt-surface)' : 'transparent',
                    color: noteMode === 'preview' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                  }}
                >
                  <Eye className="w-3.5 h-3.5" /> Preview
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button onClick={() => handleInsertNoteSnippet('## ')} className="bt-chip px-2 py-1 text-sm" title="Insert heading">
                  <Heading2 className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => handleInsertNoteSnippet('- [ ] ')} className="bt-chip px-2 py-1 text-sm" title="Insert checklist">
                  <CheckSquare className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => handleInsertNoteSnippet('```\n\n```\n')} className="bt-chip px-2 py-1 text-sm" title="Insert code block">
                  <Code2 className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => handleInsertNoteSnippet('[[Note Title]]')} className="bt-chip px-2 py-1 text-sm" title="Insert wikilink">
                  <Link2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {noteMode === 'write' ? (
              <RichMarkdownEditor
                textareaRef={noteTextareaRef}
                value={noteDraft}
                onChange={(next) => {
                  setNoteDraft(next);
                  setNoteDirty(true);
                }}
                logicalDate={data.logicalDate}
                rows={12}
                className="p-3 text-sm"
                onSaveShortcut={() => void handleSaveDailyNote()}
                placeholder="Write notes, / for blocks, or [[links]]..."
              />
            ) : (
              <div className="min-h-[15rem] max-h-[26rem] overflow-y-auto p-3.5 rounded-[12px] border border-[var(--bt-border)] bg-[var(--bt-bg)]">
                <MarkdownPreview
                  content={noteDraft}
                  compact
                  onToggleCheckbox={(idx) => void handleToggleDailyCheckbox(idx)}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {wordCommitment ? (
                <button
                  onClick={() => void handleCreditDailyNoteWords()}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  Sync {dailyWordCount}w to {wordCommitment.commitment.title}
                </button>
              ) : <span />}
              <button
                onClick={() => void handleSaveDailyNote()}
                disabled={!noteDirty || noteSaveState === 'saving'}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
              >
                <Save className="w-3.5 h-3.5" />
                {noteSaveState === 'saving' ? 'Saving...' : noteDirty ? 'Save Now' : 'Saved'}
              </button>
            </div>
          </section>

          <section className="bt-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Plan Tomorrow</h2>
              <span className="text-sm font-mono text-[var(--bt-text-muted)]">{data.tomorrowDate}</span>
            </div>

            <div className="space-y-2">
              {tomorrowDraft.map((item, idx) => (
                <div key={idx} className="flex flex-wrap sm:flex-nowrap gap-2">
                  <span className="w-5 text-sm font-mono text-[var(--bt-text-muted)] flex items-center justify-center shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    value={item.title}
                    onChange={(e) =>
                      setTomorrowDraft((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row)),
                      )
                    }
                    placeholder={`Priority #${idx + 1}`}
                    className="bt-input flex-1 px-2.5 py-1.5 text-sm min-w-0"
                  />
                  {data.tracks.length > 0 && (
                    <select
                      value={item.trackId}
                      onChange={(e) =>
                        setTomorrowDraft((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, trackId: e.target.value } : row)),
                        )
                      }
                      className="bt-input px-2 py-1.5 text-sm w-28 shrink-0"
                    >
                      <option value="">No track</option>
                      {data.tracks.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => void handleSaveTomorrow()}
                disabled={savingTomorrow}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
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
