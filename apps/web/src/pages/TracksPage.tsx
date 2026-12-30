import { useEffect, useState } from 'react';
import {
  DAY_LABELS,
  type GoalStatus,
  type MetricUnit,
  type ScheduleType,
  type TodayResponse,
} from '@braintrust/shared';
import { Archive, CheckCircle2, Minus, PauseCircle, PlayCircle, Plus } from 'lucide-react';
import { ModalDialog } from '../components/ModalDialog.js';
import { PageHeader } from '../components/PageHeader.js';
import { SegmentedControl } from '../components/SegmentedControl.js';
import { api } from '../lib/api.js';
import { playMicroSound, primeAudio } from '../lib/sound.js';

const COLOR_PRESETS = ['#10B981', '#6366F1', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6'];
const GOAL_CYCLE: GoalStatus[] = ['active', 'completed', 'paused'];

type ActiveForm = 'commitment' | 'track' | 'goal' | null;

export function TracksPage({
  data,
  onRefresh,
  onToast,
  onCelebrate,
  soundEnabled,
}: {
  data: TodayResponse;
  onRefresh: () => void;
  onToast: (message: string) => void;
  onCelebrate: (color?: string) => void;
  soundEnabled: boolean;
}) {
  const [activeForm, setActiveForm] = useState<ActiveForm>(null);

  const [trackName, setTrackName] = useState('');
  const [trackColor, setTrackColor] = useState('#10B981');
  const [trackWeeklyMins, setTrackWeeklyMins] = useState('180');

  const [goalTrackId, setGoalTrackId] = useState(data.tracks[0]?.id ?? '');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDate, setGoalDate] = useState(`${new Date().getFullYear()}-12-31`);

  const [cTrackId, setCTrackId] = useState(data.tracks[0]?.id ?? '');
  const [cTitle, setCTitle] = useState('');
  const [cSchedule, setCSchedule] = useState<ScheduleType>('scheduled');
  const [cDays, setCDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [cQuota, setCQuota] = useState('3');
  const [cUnit, setCUnit] = useState<MetricUnit>('minutes');
  const [cTarget, setCTarget] = useState('45');
  const [cFloor, setCFloor] = useState('15');
  const [cGrace, setCGrace] = useState('1');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeForm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveForm(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeForm]);

  const openForm = (form: Exclude<ActiveForm, null>) => {
    setError(null);
    if ((form === 'goal' || form === 'commitment') && data.tracks.length === 0) {
      onToast('Create a track first.');
      setActiveForm('track');
      return;
    }
    if (form === 'goal' && (!goalTrackId || !data.tracks.some((t) => t.id === goalTrackId)) && data.tracks[0]) {
      setGoalTrackId(data.tracks[0].id);
    }
    if (form === 'commitment' && (!cTrackId || !data.tracks.some((t) => t.id === cTrackId)) && data.tracks[0]) {
      setCTrackId(data.tracks[0].id);
    }
    setActiveForm(form);
  };

  const handleAdjustTrackMinutes = async (trackId: string, current: number, delta: number) => {
    primeAudio();
    const next = Math.max(0, Math.min(10080, current + delta));
    await api.updateTrack(trackId, { weeklyTargetMinutes: next });
    if (soundEnabled) playMicroSound('bump');
    onRefresh();
  };

  const handleCycleGoalStatus = async (goalId: string, current: GoalStatus, trackColor?: string) => {
    primeAudio();
    const idx = GOAL_CYCLE.indexOf(current);
    const next = GOAL_CYCLE[(idx + 1) % GOAL_CYCLE.length] ?? 'active';
    await api.updateGoal(goalId, { status: next });
    if (next === 'completed') {
      if (soundEnabled) playMicroSound('done');
      onCelebrate(trackColor);
      onToast('Goal completed.');
    } else if (soundEnabled) {
      playMicroSound('check');
    }
    onRefresh();
  };

  const handleCreateTrack = async () => {
    if (!trackName.trim()) return;
    setError(null);
    try {
      await api.createTrack({
        name: trackName.trim(),
        color: trackColor,
        icon: 'compass',
        weeklyTargetMinutes: Math.max(0, Number(trackWeeklyMins) || 180),
      });
      setTrackName('');
      setActiveForm(null);
      if (soundEnabled) playMicroSound('check');
      onRefresh();
      onToast('Created new track.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create track');
    }
  };

  const handleCreateGoal = async () => {
    if (!goalTitle.trim() || !goalTrackId) return;
    setError(null);
    try {
      await api.createGoal({
        trackId: goalTrackId,
        title: goalTitle.trim(),
        description: '',
        targetDate: goalDate || null,
        status: 'active',
      });
      setGoalTitle('');
      setActiveForm(null);
      if (soundEnabled) playMicroSound('check');
      onRefresh();
      onToast('Created goal.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create goal');
    }
  };

  const handleCreateCommitment = async () => {
    if (!cTitle.trim() || !cTrackId) return;
    setError(null);
    try {
      const targetVal = Number(cTarget) || 1;
      const floorVal = cFloor.trim() ? Number(cFloor) : null;
      await api.createCommitment({
        trackId: cTrackId,
        goalId: null,
        title: cTitle.trim(),
        scheduleType: cSchedule,
        daysOfWeek: cSchedule === 'scheduled' ? cDays : [0, 1, 2, 3, 4, 5, 6],
        weeklyQuotaCount: cSchedule === 'weekly_quota' ? Number(cQuota) || 3 : null,
        metricUnit: cUnit,
        targetValue: targetVal,
        floorValue: floorVal,
        graceDaysPerWeek: Number(cGrace) || 0,
      });
      setCTitle('');
      setActiveForm(null);
      if (soundEnabled) playMicroSound('check');
      onRefresh();
      onToast('Added commitment.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add commitment');
    }
  };

  const toggleDay = (day: number) => {
    setCDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const activeGoalsCount = data.goals.filter((g) => g.status === 'active').length;
  const hasTracks = data.tracks.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tracks & Goals"
        stats={hasTracks ? [
          { value: data.tracks.length, label: data.tracks.length === 1 ? 'track' : 'tracks' },
          { value: data.commitments.length, label: data.commitments.length === 1 ? 'commitment' : 'commitments' },
          { value: activeGoalsCount, label: 'active goals' },
        ] : undefined}
        secondaryActions={hasTracks ? (
          <>
            <button onClick={() => openForm('track')} className="bt-btn bt-btn-ghost px-3 py-2 text-sm">
              <Plus className="w-4 h-4" /> Track
            </button>
            <button onClick={() => openForm('goal')} className="bt-btn bt-btn-ghost px-3 py-2 text-sm">
              <Plus className="w-4 h-4" /> Goal
            </button>
          </>
        ) : undefined}
        primaryAction={hasTracks ? (
          <button onClick={() => openForm('commitment')} className="bt-btn bt-btn-primary px-3.5 py-2 text-base">
            <Plus className="w-4 h-4" /> New Commitment
          </button>
        ) : (
          <button onClick={() => openForm('track')} className="bt-btn bt-btn-primary px-3.5 py-2 text-base">
            <Plus className="w-4 h-4" /> New Track
          </button>
        )}
      />

      {!hasTracks ? (
        <section className="bt-card p-10 text-center space-y-3">
          <p className="text-base text-[var(--bt-text-muted)]">
            No tracks yet. Create your first track to organize goals and weekly commitments.
          </p>
          <button type="button" onClick={() => openForm('track')} className="bt-btn bt-btn-ghost px-4 py-2 text-sm mx-auto">
            <Plus className="w-4 h-4" aria-hidden="true" /> Create First Track
          </button>
        </section>
      ) : (
        <>
          {/* Track Pillars Overview (Leads visually!) */}
          <section className="space-y-3.5">
            <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em]">Tracks</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {data.tracks.map((track) => {
                const trackCommitments = data.commitments.filter((c) => c.track.id === track.id);
                const trackGoals = data.goals.filter((g) => g.trackId === track.id);
                return (
                  <div
                    key={track.id}
                    className="bt-card overflow-hidden flex flex-col min-w-0"
                    style={{
                      borderTopWidth: '2px',
                      borderTopColor: track.color,
                      backgroundImage: `radial-gradient(ellipse 90% 65% at 0% 0% var(--in-oklab), color-mix(in oklab, ${track.color} 14%, transparent), transparent 68%)`,
                    }}
                  >
                    <div className="p-5 space-y-1.5 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: track.color, boxShadow: `0 0 8px ${track.color}99` }}
                          aria-hidden="true"
                        />
                        <div className="bt-display text-[1.25rem] leading-snug font-medium truncate">{track.name}</div>
                      </div>
                      <div className="text-sm text-[var(--bt-text-muted)] tabular-nums pl-4">
                        {trackCommitments.length} commitment{trackCommitments.length === 1 ? '' : 's'} · {trackGoals.length} goal{trackGoals.length === 1 ? '' : 's'}
                      </div>
                    </div>

                    <div className="px-4 py-2.5 border-t border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleAdjustTrackMinutes(track.id, track.weeklyTargetMinutes, -30)}
                        className="bt-chip p-1.5 rounded-full"
                        title="Decrease weekly target by 30m"
                        aria-label={`Decrease ${track.name} weekly target by 30 minutes`}
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <div className="text-center min-w-0">
                        <span className="text-base font-bold tabular-nums">{track.weeklyTargetMinutes}m</span>
                        <span className="text-sm text-[var(--bt-text-muted)] ml-1">/ wk</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleAdjustTrackMinutes(track.id, track.weeklyTargetMinutes, 30)}
                        className="bt-chip p-1.5 rounded-full"
                        title="Increase weekly target by 30m"
                        aria-label={`Increase ${track.name} weekly target by 30 minutes`}
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Commitments Ledger */}
          <section className="bt-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--bt-border)] flex items-center justify-between gap-2">
              <h2 className="bt-display text-[1.3rem] leading-tight font-medium tracking-[-0.015em]">Commitments</h2>
              <span className="text-sm text-[var(--bt-text-muted)] tabular-nums">{data.commitments.length} total</span>
            </div>
            {data.commitments.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-base text-[var(--bt-text-muted)]">
                  No commitments yet.
                </p>
                <button type="button" onClick={() => openForm('commitment')} className="bt-btn bt-btn-ghost px-3.5 py-1.5 text-sm mx-auto">
                  <Plus className="w-4 h-4" aria-hidden="true" /> Add Commitment
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <caption className="visually-hidden">Active commitments</caption>
                  <thead className="text-[var(--bt-text-muted)] border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)]">
                    <tr>
                      <th scope="col" className="py-2.5 px-5 font-medium">Track</th>
                      <th scope="col" className="py-2.5 px-5 font-medium">Commitment</th>
                      <th scope="col" className="py-2.5 px-5 font-medium">Schedule</th>
                      <th scope="col" className="py-2.5 px-5 font-medium">Target / Floor</th>
                      <th scope="col" className="py-2.5 px-5 font-medium">Grace</th>
                      <th scope="col" className="py-2.5 px-5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bt-border)]">
                    {data.commitments.map((row) => (
                      <tr key={row.commitment.id} className="hover:bg-[var(--bt-surface-2)] transition-colors duration-150">
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2 text-[var(--bt-text-muted)]">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: row.track.color, boxShadow: `0 0 6px ${row.track.color}80` }} aria-hidden="true" />
                            {row.track.name}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-base font-medium">{row.commitment.title}</td>
                        <td className="py-3.5 px-5 text-[var(--bt-text-muted)] whitespace-nowrap">
                          {row.commitment.scheduleType === 'weekly_quota'
                            ? `${row.commitment.weeklyQuotaCount}× / week`
                            : row.commitment.daysOfWeek.length === 7
                              ? 'Daily'
                              : row.commitment.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')}
                        </td>
                        <td className="py-3.5 px-5 tabular-nums whitespace-nowrap">
                          {row.commitment.targetValue} {row.commitment.metricUnit}
                          {row.commitment.floorValue ? ` (floor ${row.commitment.floorValue})` : ''}
                        </td>
                        <td className="py-3.5 px-5 tabular-nums whitespace-nowrap text-[var(--bt-text-muted)]">
                          {row.commitment.graceDaysPerWeek}d/wk
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.archiveCommitment(row.commitment.id);
                              onRefresh();
                              onToast(`Archived "${row.commitment.title}".`);
                            }}
                            className="inline-flex items-center gap-1 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer transition-colors duration-150"
                            title={`Archive ${row.commitment.title}`}
                          >
                            <Archive className="w-4 h-4" aria-hidden="true" /> Archive
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Goals List */}
          <section className="bt-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--bt-border)] flex items-center justify-between gap-2">
              <h2 className="bt-display text-[1.3rem] leading-tight font-medium tracking-[-0.015em]">Goals</h2>
              <span className="text-sm text-[var(--bt-text-muted)] tabular-nums">{data.goals.length} total</span>
            </div>
            {data.goals.length === 0 ? (
              <p className="p-6 text-sm text-[var(--bt-text-muted)] text-center">No goals yet.</p>
            ) : (
              <div className="divide-y divide-[var(--bt-border)]">
                {data.goals.map((g) => {
                  const track = data.tracks.find((t) => t.id === g.trackId);
                  const StatusIcon = g.status === 'completed'
                    ? CheckCircle2
                    : g.status === 'paused'
                      ? PauseCircle
                      : PlayCircle;
                  const statusColor = g.status === 'completed'
                    ? 'var(--bt-accent)'
                    : g.status === 'paused'
                      ? 'var(--bt-warn)'
                      : 'var(--bt-text-muted)';
                  return (
                    <div key={g.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--bt-surface-2)]/50 transition-colors duration-150 min-w-0">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {track && (
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: track.color }} aria-hidden="true" />
                          )}
                          <span className={`text-base font-medium break-words ${g.status === 'completed' ? 'line-through text-[var(--bt-text-muted)]' : ''}`}>
                            {g.title}
                          </span>
                          {track && (
                            <span className="text-sm text-[var(--bt-text-muted)]">{track.name}</span>
                          )}
                        </div>
                        {(g.description || g.targetDate) && (
                          <div className="text-sm text-[var(--bt-text-muted)] flex flex-wrap items-center gap-x-2 pl-4">
                            {g.description && <span>{g.description}</span>}
                            {g.targetDate && <span className="tabular-nums">Target {g.targetDate}</span>}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCycleGoalStatus(g.id, g.status, track?.color)}
                        className="bt-btn bt-btn-ghost px-2.5 py-1 text-sm capitalize shrink-0"
                        style={{
                          color: statusColor,
                          borderColor: g.status === 'paused' ? 'var(--bt-warn)' : 'var(--bt-border)',
                        }}
                        title="Cycle goal status"
                      >
                        <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" /> {g.status}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Create Modal */}
      <ModalDialog
        open={activeForm !== null}
        title={activeForm === 'commitment' ? 'New Commitment' : activeForm === 'track' ? 'New Track' : 'New Goal'}
        maxWidth="34rem"
        onClose={() => setActiveForm(null)}
        footer={activeForm ? (
          <>
            <button type="button" onClick={() => setActiveForm(null)} className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeForm === 'commitment') void handleCreateCommitment();
                else if (activeForm === 'track') void handleCreateTrack();
                else void handleCreateGoal();
              }}
              className="bt-btn bt-btn-primary px-4 py-1.5 text-sm"
            >
              {activeForm === 'commitment' ? 'Add Commitment' : activeForm === 'track' ? 'Create Track' : 'Add Goal'}
            </button>
          </>
        ) : undefined}
      >
        <div className="space-y-4">
          {error && (
            <div role="alert" className="p-2.5 rounded-[8px] border border-[var(--bt-danger)] bg-[var(--bt-danger-soft)] text-sm text-[var(--bt-danger)]">
              {error}
            </div>
          )}

          {activeForm === 'commitment' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="c-title" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Title</label>
                <input
                  id="c-title"
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder="Commitment title..."
                  className="bt-input w-full px-3 py-2 text-base"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="c-track" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Track</label>
                  <select id="c-track" value={cTrackId} onChange={(e) => setCTrackId(e.target.value)} className="bt-input w-full px-3 py-2 text-base">
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Schedule</span>
                  <SegmentedControl
                    ariaLabel="Schedule type"
                    fullWidth
                    size="md"
                    value={cSchedule}
                    onChange={setCSchedule}
                    options={[
                      { value: 'scheduled', label: 'Weekdays' },
                      { value: 'weekly_quota', label: 'Quota' },
                    ]}
                  />
                </div>
              </div>

              {cSchedule === 'scheduled' ? (
                <div className="flex flex-wrap gap-1.5">
                  {DAY_LABELS.map((label, idx) => {
                    const active = cDays.includes(idx);
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleDay(idx)}
                        className="px-2.5 py-1 rounded-[8px] text-sm font-medium border cursor-pointer transition-colors duration-150"
                        style={{
                          borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                          backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                          color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm">
                  <label htmlFor="c-quota" className="text-[var(--bt-text-muted)]">Quota times per week:</label>
                  <input
                    id="c-quota"
                    type="number"
                    min={1}
                    max={7}
                    value={cQuota}
                    onChange={(e) => setCQuota(e.target.value)}
                    className="bt-input w-20 px-2.5 py-1.5 tabular-nums"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="c-unit" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Unit</label>
                  <select id="c-unit" value={cUnit} onChange={(e) => setCUnit(e.target.value as MetricUnit)} className="bt-input w-full px-3 py-2 text-base">
                    <option value="minutes">Minutes</option>
                    <option value="words">Words</option>
                    <option value="sessions">Sessions</option>
                    <option value="boolean">Done / Not done</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="c-target" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Target</label>
                    <input
                      id="c-target"
                      type="number"
                      min={1}
                      value={cTarget}
                      onChange={(e) => setCTarget(e.target.value)}
                      className="bt-input w-full px-2.5 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="c-floor" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Floor</label>
                    <input
                      id="c-floor"
                      type="number"
                      min={1}
                      value={cFloor}
                      onChange={(e) => setCFloor(e.target.value)}
                      className="bt-input w-full px-2.5 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="c-grace" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Grace</label>
                    <input
                      id="c-grace"
                      type="number"
                      min={0}
                      max={3}
                      value={cGrace}
                      onChange={(e) => setCGrace(e.target.value)}
                      className="bt-input w-full px-2.5 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeForm === 'track' && (
            <div className="space-y-4">
              <div>
                <label htmlFor="track-name" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Name</label>
                <input
                  id="track-name"
                  value={trackName}
                  onChange={(e) => setTrackName(e.target.value)}
                  placeholder="Track name"
                  className="bt-input w-full px-3 py-2 text-base"
                  autoFocus
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2" role="radiogroup" aria-label="Track color">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={trackColor === c}
                      onClick={() => setTrackColor(c)}
                      className="w-7 h-7 rounded-full cursor-pointer transition-transform duration-150 hover:scale-105"
                      style={{
                        backgroundColor: c,
                        outline: trackColor === c ? '2px solid var(--bt-text)' : '2px solid transparent',
                        outlineOffset: '2px',
                      }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-2 text-sm text-[var(--bt-text-muted)]">
                  <label htmlFor="track-weekly-mins">min / wk</label>
                  <input
                    id="track-weekly-mins"
                    type="number"
                    value={trackWeeklyMins}
                    onChange={(e) => setTrackWeeklyMins(e.target.value)}
                    className="bt-input w-24 px-2.5 py-1.5 text-sm tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {activeForm === 'goal' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="goal-track" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Track</label>
                <select id="goal-track" value={goalTrackId} onChange={(e) => setGoalTrackId(e.target.value)} className="bt-input w-full px-3 py-2 text-base">
                  {data.tracks.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="goal-title" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Milestone</label>
                <input
                  id="goal-title"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Goal milestone..."
                  className="bt-input w-full px-3 py-2 text-base"
                  autoFocus
                />
              </div>
              <div>
                <label htmlFor="goal-date" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1">Target date</label>
                <input
                  id="goal-date"
                  type="date"
                  value={goalDate}
                  onChange={(e) => setGoalDate(e.target.value)}
                  className="bt-input w-full px-3 py-2 text-base tabular-nums"
                />
              </div>
            </div>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
