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
  CheckCircle2,
  CheckSquare,
  Clock,
  Code2,
  Eye,
  Flame,
  Heading2,
  Link2,
  Moon,
  PenLine,
  Play,
  Plus,
  Save,
  SkipForward,
  Sparkles,
  Target,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { RichMarkdownEditor } from '../components/RichMarkdownEditor.js';
import { TrackIcon } from '../components/TrackIcon.js';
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

function getGreeting(inRolloverWindow: boolean, displayName: string): string {
  const hour = new Date().getHours();
  let prefix = 'Good evening';
  if (inRolloverWindow || hour < 5) prefix = 'Late-night flow';
  else if (hour < 12) prefix = 'Good morning';
  else if (hour < 17) prefix = 'Good afternoon';
  const name = displayName.trim();
  return name ? `${prefix}, ${name}` : prefix;
}

function getMomentumMessage(pct: number): string {
  if (pct === 0) return 'Pick your first domino to get rolling';
  if (pct < 35) return 'Good start — momentum is building';
  if (pct < 70) return 'Solid groove — protect your floor';
  if (pct < 100) return 'Nearly locked in for today';
  return 'Crushing it today';
}

export function TodayPage({
  data,
  onRefresh,
  onGoToFocus,
  onToast,
  onCelebrate,
  soundEnabled,
}: {
  data: TodayResponse;
  onRefresh: () => void;
  onGoToFocus: () => void;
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

  const loadedNoteIdRef = useRef(data.dailyNote.id);

  useEffect(() => {
    if (loadedNoteIdRef.current !== data.dailyNote.id || !noteDirty) {
      loadedNoteIdRef.current = data.dailyNote.id;
      setNoteDraft(data.dailyNote.body);
      setNoteDirty(false);
      setNoteSaveState('saved');
    }
  }, [data.dailyNote.id, data.dailyNote.body, noteDirty]);

  // Debounced auto-save for Daily Note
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

  // Daily Momentum Ring computation
  const momentum = useMemo(() => {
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
    if (total === 0) return { pct: 0, doneCount: 0, totalCount: 0 };
    const pct = Math.min(100, Math.round(((commitmentScore + intentionScore) / total) * 100));
    return {
      pct,
      doneCount: Math.round(commitmentScore + intentionScore),
      totalCount: total,
    };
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
    }, 320);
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

    if (status === 'skipped' || status === 'partial') {
      setExpandedFriction(row.commitment.id);
    } else {
      setExpandedFriction(null);
    }
    onRefresh();
  };

  const handleQuickBump = async (row: CommitmentWithProgress, delta: number) => {
    const nextValue = Math.round(((row.checkIn?.metricValue ?? 0) + delta) * 100) / 100;
    const nextStatus: CheckInStatus = nextValue >= row.commitment.targetValue ? 'done' : 'partial';
    await handleCheckIn(row, nextStatus, { metricValue: nextValue });
    const unitShort = row.commitment.metricUnit === 'minutes' ? 'm' : row.commitment.metricUnit === 'words' ? 'w' : '';
    onToast(`+${delta}${unitShort} logged → ${nextValue}${unitShort} total!`);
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
    const writingCommitment = data.commitments.find((c) => c.commitment.metricUnit === 'words');
    if (!writingCommitment) {
      onToast('No word-based Writing commitment found.');
      return;
    }
    const status: CheckInStatus = dailyWordCount >= writingCommitment.commitment.targetValue ? 'done' : 'partial';
    await api.upsertCheckIn({
      commitmentId: writingCommitment.commitment.id,
      logicalDate: data.logicalDate,
      status,
      metricValue: dailyWordCount,
      frictionTag: null,
      note: writingCommitment.checkIn?.note ?? '',
    });
    if (status === 'done') {
      if (soundEnabled) playMicroSound('done');
      onCelebrate(writingCommitment.track.color);
    } else if (soundEnabled) {
      playMicroSound('bump');
    }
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

  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - momentum.pct / 100);

  return (
    <div className="space-y-6">
      {/* Header with Live Daily Momentum Ring */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
            <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
              <circle cx="32" cy="32" r={ringR} fill="none" stroke="var(--bt-surface-2)" strokeWidth="5.5" />
              <circle
                cx="32"
                cy="32"
                r={ringR}
                fill="none"
                stroke={momentum.pct >= 100 ? 'var(--bt-success)' : 'var(--bt-accent)'}
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
                className="transition-all duration-500"
              />
            </svg>
            <span className="absolute font-mono text-xs font-bold tabular-nums">{momentum.pct}%</span>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--bt-text-muted)] font-medium">
              <span className="font-semibold text-[var(--bt-text)]">
                {getGreeting(data.inRolloverWindow, data.settings.displayName)}
              </span>
              <span className="opacity-40">·</span>
              <span className="uppercase tracking-wider">{getMomentumMessage(momentum.pct)}</span>
              {data.inRolloverWindow && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
                  <Moon className="w-3 h-3" />
                  Before {data.settings.dayRolloverHour}:00 AM
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
              {formatDisplayDate(data.logicalDate)}
            </h1>
          </div>
        </div>

        <button
          onClick={async () => {
            const firstTrack = data.tracks[0];
            if (!firstTrack) return;
            await startFocus({ trackId: firstTrack.id, autoStart: false });
            onGoToFocus();
          }}
          className="bt-btn bt-btn-primary px-4 py-2.5 text-sm shrink-0"
        >
          <Play className="w-4 h-4 fill-current" />
          Open Focus Studio
        </button>
      </div>

      {/* Interactive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          onClick={onGoToFocus}
          className="bt-card bt-card-interactive p-4 text-left relative overflow-hidden cursor-pointer"
        >
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 to-violet-500" />
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5 font-medium">
            <Clock className="w-3.5 h-3.5 text-[var(--bt-accent)]" /> Focus Today
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
            {data.summary.focusMinutes}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">min</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">
            {data.summary.sessionsCompleted} completed session{data.summary.sessionsCompleted === 1 ? '' : 's'} →
          </div>
        </button>

        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--bt-success)]" /> Commitments
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
            {data.summary.completedCommitments}
            <span className="text-sm font-normal text-[var(--bt-text-muted)]">/{data.summary.scheduledCount}</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">
            {data.summary.partialCommitments > 0 ? `+${data.summary.partialCommitments} floor kept alive` : 'Target vs Floor'}
          </div>
        </div>

        <button
          onClick={() => {
            setNoteMode('write');
            noteTextareaRef.current?.focus();
          }}
          className="bt-card bt-card-interactive p-4 text-left relative overflow-hidden cursor-pointer"
        >
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 to-orange-400" />
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5 font-medium">
            <PenLine className="w-3.5 h-3.5 text-[var(--bt-warn)]" /> Words Logged
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
            {data.summary.wordsLogged}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">w</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Daily Note: {dailyWordCount}w →</div>
        </button>

        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-pink-500 to-rose-400" />
          <div className="text-xs text-[var(--bt-text-muted)] flex items-center gap-1.5 font-medium">
            <Target className="w-3.5 h-3.5 text-pink-500" /> Top 3 Launchpad
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
            {data.todayIntentions.filter((i) => i.completed).length}
            <span className="text-sm font-normal text-[var(--bt-text-muted)]">/{data.todayIntentions.length || 3}</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Clear first move</div>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Launchpad + Filter + Commitments */}
        <div className="xl:col-span-7 space-y-5">
          {/* Today's Top 3 Launchpad */}
          <section className="bt-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm">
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
                      className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[var(--bt-surface-2)] border border-[var(--bt-border)] transition-all hover:border-[var(--bt-border-strong)] ${poppingId === item.id ? 'bt-pop' : ''}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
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
                          className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-all hover:scale-110"
                          style={{
                            borderColor: item.completed ? 'var(--bt-success)' : 'var(--bt-border-strong)',
                            backgroundColor: item.completed ? 'var(--bt-success)' : 'var(--bt-surface)',
                          }}
                        >
                          {item.completed && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                        </button>
                        <div className="min-w-0">
                          <div className={`text-sm font-medium truncate ${item.completed ? 'line-through text-[var(--bt-text-faint)]' : ''}`}>
                            {item.title}
                          </div>
                          {track && (
                            <span className="text-[11px] font-medium" style={{ color: track.color }}>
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
                          <Play className="w-3 h-3 fill-current" />
                          Focus
                        </button>
                        <button
                          onClick={() => void handleRemoveTodayIntention(item.id)}
                          className="text-sm text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] px-1.5 py-0.5 cursor-pointer"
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
                  className="bt-input flex-1 px-3 py-2 text-sm"
                />
                <select
                  value={todayIntentionTrack}
                  onChange={(e) => setTodayIntentionTrack(e.target.value)}
                  className="bt-input px-2.5 py-2 text-xs"
                >
                  {data.tracks.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <button
                  onClick={() => void handleAddTodayIntention()}
                  className="bt-btn bt-btn-ghost px-3 py-2 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            )}
          </section>

          {/* Interactive Track Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setTrackFilter('all')}
              className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer"
              style={{
                borderColor: trackFilter === 'all' ? 'var(--bt-accent)' : 'var(--bt-border)',
                backgroundColor: trackFilter === 'all' ? 'var(--bt-accent-soft)' : 'var(--bt-surface)',
                color: trackFilter === 'all' ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer"
                  style={{
                    borderColor: active ? track.color : 'var(--bt-border)',
                    backgroundColor: active ? `${track.color}1e` : 'var(--bt-surface)',
                    color: active ? track.color : 'var(--bt-text-muted)',
                  }}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: track.color }} />
                  {track.name} ({count})
                </button>
              );
            })}
          </div>

          {/* Commitments grouped by Track */}
          <section className="space-y-3.5">
            {commitmentsByTrack.map(({ track, rows }) => (
              <div
                key={track.id}
                className="bt-card overflow-hidden relative"
                style={{ borderLeft: `4px solid ${track.color}` }}
              >
                <div
                  className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--bt-border)]"
                  style={{ background: `linear-gradient(90deg, ${track.color}14, transparent)` }}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold">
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
                    const hitTarget = value >= row.commitment.targetValue || ci?.status === 'done';
                    const hitFloor = row.commitment.floorValue !== null && value >= row.commitment.floorValue && !hitTarget;
                    const bumps = getQuickBumps(row.commitment.metricUnit);
                    const showFriction = expandedFriction === row.commitment.id
                      || ci?.status === 'skipped'
                      || ci?.status === 'partial';

                    return (
                      <div key={row.commitment.id} className={`p-4 space-y-2.5 ${poppingId === row.commitment.id ? 'bt-pop' : ''}`}>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm">{row.commitment.title}</span>
                              {hitTarget && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--bt-success-soft)] text-[var(--bt-success)]">
                                  Target ✓
                                </span>
                              )}
                              {hitFloor && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--bt-warn-soft)] text-[var(--bt-warn)]">
                                  Floor ✓
                                </span>
                              )}
                              {!row.scheduledToday && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bt-surface-2)] text-[var(--bt-text-faint)]">
                                  Optional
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
                                <span className="font-mono text-[11px] font-semibold" style={{ color: row.weeklyQuota.met ? 'var(--bt-success)' : track.color }}>
                                  {row.weeklyQuota.completed + row.weeklyQuota.partial}/{row.weeklyQuota.quota} wk
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold text-[var(--bt-warn)]">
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
                              <Play className="w-3 h-3 fill-current" />
                            </button>
                          </div>
                        </div>

                        {/* Progress bar + Floor marker + 1-click Quick-Bump Chips */}
                        {row.commitment.metricUnit !== 'boolean' && (
                          <div className="space-y-2">
                            <div className="flex items-center gap-3">
                              <div className="relative flex-1 h-2.5 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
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
                                    className="absolute top-0 bottom-0 w-0.5 bg-[var(--bt-text)]/50"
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

                            {bumps.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] uppercase tracking-wider text-[var(--bt-text-faint)] mr-0.5">Quick log</span>
                                {bumps.map((delta) => (
                                  <button
                                    key={delta}
                                    onClick={() => void handleQuickBump(row, delta)}
                                    className="bt-chip px-2 py-0.5 text-[11px] font-mono tabular-nums"
                                  >
                                    +{delta}{row.commitment.metricUnit === 'minutes' ? 'm' : row.commitment.metricUnit === 'words' ? 'w' : ''}
                                  </button>
                                ))}
                              </div>
                            )}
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
                                  className="text-[11px] px-2 py-0.5 rounded-full border cursor-pointer transition-all"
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

        {/* Right: Daily Note (Write/Preview + Auto-save) + Plan Tomorrow */}
        <div className="xl:col-span-5 space-y-5">
          <section className="bt-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Daily Note</h2>
                <p className="text-xs text-[var(--bt-text-faint)]">
                  Focus logs & parked thoughts auto-append here.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono tabular-nums text-[var(--bt-text-faint)]">
                  {noteSaveState === 'saving' ? 'Saving...' : noteSaveState === 'dirty' ? 'Edited' : 'Saved ✓'} · {dailyWordCount}w
                </span>
              </div>
            </div>

            {/* Mode switcher + Mini Markdown toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-0.5 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                <button
                  onClick={() => setNoteMode('write')}
                  className="bt-btn px-2.5 py-1 text-xs rounded-md"
                  style={{
                    backgroundColor: noteMode === 'write' ? 'var(--bt-surface)' : 'transparent',
                    color: noteMode === 'write' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
                  }}
                >
                  <PenLine className="w-3 h-3" /> Write
                </button>
                <button
                  onClick={() => setNoteMode('preview')}
                  className="bt-btn px-2.5 py-1 text-xs rounded-md"
                  style={{
                    backgroundColor: noteMode === 'preview' ? 'var(--bt-surface)' : 'transparent',
                    color: noteMode === 'preview' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
                  }}
                >
                  <Eye className="w-3 h-3" /> Preview
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button onClick={() => handleInsertNoteSnippet('## ')} className="bt-chip px-2 py-1 text-[11px]" title="Insert heading">
                  <Heading2 className="w-3 h-3" />
                </button>
                <button onClick={() => handleInsertNoteSnippet('- [ ] ')} className="bt-chip px-2 py-1 text-[11px]" title="Insert checklist">
                  <CheckSquare className="w-3 h-3" />
                </button>
                <button onClick={() => handleInsertNoteSnippet('```\n\n```\n')} className="bt-chip px-2 py-1 text-[11px]" title="Insert code block">
                  <Code2 className="w-3 h-3" />
                </button>
                <button onClick={() => handleInsertNoteSnippet('[[Note Title]]')} className="bt-chip px-2 py-1 text-[11px]" title="Insert wikilink">
                  <Link2 className="w-3 h-3" />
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
                rows={13}
                className="p-3 text-xs"
                onSaveShortcut={() => void handleSaveDailyNote()}
                placeholder="Write study notes, essay fragments, / for blocks (callout, todo, code), or [[wikilinks]]..."
              />
            ) : (
              <div className="min-h-[240px] max-h-[420px] overflow-y-auto p-3.5 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-bg)]">
                <MarkdownPreview
                  content={noteDraft}
                  compact
                  onToggleCheckbox={(idx) => void handleToggleDailyCheckbox(idx)}
                />
              </div>
            )}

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
                disabled={!noteDirty || noteSaveState === 'saving'}
                className="bt-btn bt-btn-primary px-3 py-1.5 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                {noteSaveState === 'saving' ? 'Saving...' : noteDirty ? 'Save Now' : 'Saved'}
              </button>
            </div>
          </section>

          <section className="bt-card p-4 space-y-3">
            <div>
              <h2 className="text-sm font-semibold">60-Second Plan Tomorrow ({data.tomorrowDate})</h2>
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
