import { useEffect, useState } from 'react';
import {
  DAY_LABELS,
  type GoalStatus,
  type MetricUnit,
  type ScheduleType,
  type TodayResponse,
} from '@braintrust/shared';
import { Archive, CheckCircle2, Minus, PauseCircle, PlayCircle, Plus, X } from 'lucide-react';
import { PageHeader } from '../components/PageHeader.js';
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
          <button onClick={() => openForm('track')} className="bt-btn bt-btn-ghost px-4 py-2 text-sm mx-auto">
            <Plus className="w-4 h-4" /> Create First Track
          </button>
        </section>
      ) : (
        <>
          {/* Commitments Table */}
          <section className="bt-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--bt-border)] flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Commitments</h2>
              <span className="text-sm text-[var(--bt-text-muted)] font-mono">{data.commitments.length} total</span>
            </div>
            {data.commitments.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-base text-[var(--bt-text-muted)]">
                  No commitments yet.
                </p>
                <button onClick={() => openForm('commitment')} className="bt-btn bt-btn-ghost px-3.5 py-1.5 text-sm mx-auto">
                  <Plus className="w-4 h-4" /> Add Commitment
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-[var(--bt-text-muted)] border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Track</th>
                      <th className="py-2.5 px-4 font-medium">Commitment</th>
                      <th className="py-2.5 px-4 font-medium">Schedule</th>
                      <th className="py-2.5 px-4 font-medium">Target / Floor</th>
                      <th className="py-2.5 px-4 font-medium">Grace</th>
                      <th className="py-2.5 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bt-border)]">
                    {data.commitments.map((row) => (
                      <tr key={row.commitment.id} className="hover:bg-[var(--bt-surface-2)]/60 transition-colors">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-[var(--bt-text-muted)]">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: row.track.color }} />
                            {row.track.name}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-base font-medium">{row.commitment.title}</td>
                        <td className="py-2.5 px-4 text-[var(--bt-text-muted)] whitespace-nowrap">
                          {row.commitment.scheduleType === 'weekly_quota'
                            ? `${row.commitment.weeklyQuotaCount}× / week`
                            : row.commitment.daysOfWeek.length === 7
                              ? 'Daily'
                              : row.commitment.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                          {row.commitment.targetValue} {row.commitment.metricUnit}
                          {row.commitment.floorValue ? ` (floor ${row.commitment.floorValue})` : ''}
                        </td>
                        <td className="py-2.5 px-4 font-mono whitespace-nowrap">{row.commitment.graceDaysPerWeek}d/wk</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={async () => {
                              await api.archiveCommitment(row.commitment.id);
                              onRefresh();
                              onToast(`Archived "${row.commitment.title}".`);
                            }}
                            className="inline-flex items-center gap-1 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer transition-colors"
                            title="Archive commitment"
                          >
                            <Archive className="w-4 h-4" /> Archive
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Tracks Overview */}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Tracks</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {data.tracks.map((track) => {
                const trackCommitments = data.commitments.filter((c) => c.track.id === track.id);
                const trackGoals = data.goals.filter((g) => g.trackId === track.id);
                return (
                  <div key={track.id} className="bt-card p-4 space-y-3 min-w-0">
                    <div className="flex items-center gap-2 text-base font-semibold min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: track.color }} />
                      <span className="truncate">{track.name}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 p-2 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                      <button
                        onClick={() => void handleAdjustTrackMinutes(track.id, track.weeklyTargetMinutes, -30)}
                        className="bt-chip p-1.5"
                        title="Decrease weekly target by 30m"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="text-center min-w-0">
                        <div className="font-mono text-base font-bold tabular-nums">{track.weeklyTargetMinutes}m</div>
                        <div className="text-sm text-[var(--bt-text-muted)]">per week</div>
                      </div>
                      <button
                        onClick={() => void handleAdjustTrackMinutes(track.id, track.weeklyTargetMinutes, 30)}
                        className="bt-chip p-1.5"
                        title="Increase weekly target by 30m"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="text-sm text-[var(--bt-text-muted)]">
                      {trackCommitments.length} commitment{trackCommitments.length === 1 ? '' : 's'} · {trackGoals.length} goal{trackGoals.length === 1 ? '' : 's'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Goals List */}
          <section className="bt-card p-4 space-y-3">
            <h2 className="text-lg font-semibold">Goals</h2>
            {data.goals.length === 0 ? (
              <p className="text-sm text-[var(--bt-text-muted)]">No goals yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
                    <div key={g.id} className="bt-card-subtle p-3.5 space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="inline-flex items-center gap-1.5 text-[var(--bt-text-muted)] truncate">
                          {track && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: track.color }} />}
                          {track?.name ?? 'Track'}
                        </span>
                        <button
                          onClick={() => void handleCycleGoalStatus(g.id, g.status, track?.color)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] font-medium capitalize border cursor-pointer transition-colors shrink-0"
                          style={{
                            color: statusColor,
                            borderColor: g.status === 'paused' ? 'var(--bt-warn)' : 'var(--bt-border)',
                            backgroundColor: 'var(--bt-surface)',
                          }}
                          title="Cycle goal status"
                        >
                          <StatusIcon className="w-3.5 h-3.5" /> {g.status}
                        </button>
                      </div>
                      <div className={`text-base font-semibold break-words ${g.status === 'completed' ? 'line-through text-[var(--bt-text-muted)]' : ''}`}>
                        {g.title}
                      </div>
                      {g.description && <div className="text-sm text-[var(--bt-text-muted)]">{g.description}</div>}
                      {g.targetDate && <div className="font-mono text-sm text-[var(--bt-text-muted)]">Target: {g.targetDate}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Modal */}
      {activeForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActiveForm(null);
          }}
        >
          <div className="bt-card w-full max-w-lg p-5 space-y-4 bt-page-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">
                {activeForm === 'commitment' ? 'New Commitment' : activeForm === 'track' ? 'New Track' : 'New Goal'}
              </h2>
              <button
                onClick={() => setActiveForm(null)}
                className="p-1.5 rounded-[8px] hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-[8px] border border-[var(--bt-danger)] bg-[var(--bt-danger-soft)] text-sm text-[var(--bt-danger)]">
                {error}
              </div>
            )}

            {activeForm === 'commitment' && (
              <div className="space-y-3">
                <input
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder="Commitment title..."
                  className="bt-input w-full px-3 py-2 text-base"
                  autoFocus
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select value={cTrackId} onChange={(e) => setCTrackId(e.target.value)} className="bt-input px-3 py-2 text-base">
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <select value={cSchedule} onChange={(e) => setCSchedule(e.target.value as ScheduleType)} className="bt-input px-3 py-2 text-base">
                    <option value="scheduled">Scheduled weekdays</option>
                    <option value="weekly_quota">Flexible weekly quota</option>
                  </select>
                </div>

                {cSchedule === 'scheduled' ? (
                  <div className="flex flex-wrap gap-1.5">
                    {DAY_LABELS.map((label, idx) => {
                      const active = cDays.includes(idx);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => toggleDay(idx)}
                          className="px-2.5 py-1 rounded-[8px] text-sm font-medium border cursor-pointer transition-colors"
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
                    <span className="text-[var(--bt-text-muted)]">Quota times per week:</span>
                    <input
                      type="number"
                      min={1}
                      max={7}
                      value={cQuota}
                      onChange={(e) => setCQuota(e.target.value)}
                      className="bt-input w-20 px-2.5 py-1.5 font-mono"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select value={cUnit} onChange={(e) => setCUnit(e.target.value as MetricUnit)} className="bt-input px-3 py-2 text-base">
                    <option value="minutes">Minutes</option>
                    <option value="words">Words</option>
                    <option value="sessions">Sessions</option>
                    <option value="boolean">Done / Not done</option>
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={1}
                      value={cTarget}
                      onChange={(e) => setCTarget(e.target.value)}
                      placeholder="Target"
                      className="bt-input px-2.5 py-2 text-sm font-mono"
                      title="Target"
                    />
                    <input
                      type="number"
                      min={1}
                      value={cFloor}
                      onChange={(e) => setCFloor(e.target.value)}
                      placeholder="Floor"
                      className="bt-input px-2.5 py-2 text-sm font-mono"
                      title="Minimum Floor"
                    />
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={cGrace}
                      onChange={(e) => setCGrace(e.target.value)}
                      placeholder="Grace"
                      className="bt-input px-2.5 py-2 text-sm font-mono"
                      title="Grace days per week"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={() => setActiveForm(null)} className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm">
                    Cancel
                  </button>
                  <button onClick={() => void handleCreateCommitment()} className="bt-btn bt-btn-primary px-4 py-1.5 text-sm">
                    Add Commitment
                  </button>
                </div>
              </div>
            )}

            {activeForm === 'track' && (
              <div className="space-y-3">
                <input
                  value={trackName}
                  onChange={(e) => setTrackName(e.target.value)}
                  placeholder="Track name"
                  className="bt-input w-full px-3 py-2 text-base"
                  autoFocus
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-2">
                    {COLOR_PRESETS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setTrackColor(c)}
                        className="w-6 h-6 rounded-full cursor-pointer"
                        style={{
                          backgroundColor: c,
                          outline: trackColor === c ? '2px solid var(--bt-text)' : 'none',
                          outlineOffset: 2,
                        }}
                        aria-label={`Color ${c}`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 text-sm text-[var(--bt-text-muted)]">
                    <span>min/wk</span>
                    <input
                      type="number"
                      value={trackWeeklyMins}
                      onChange={(e) => setTrackWeeklyMins(e.target.value)}
                      className="bt-input w-24 px-2 py-1.5 text-sm font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={() => setActiveForm(null)} className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm">
                    Cancel
                  </button>
                  <button onClick={() => void handleCreateTrack()} className="bt-btn bt-btn-primary px-4 py-1.5 text-sm">
                    Create Track
                  </button>
                </div>
              </div>
            )}

            {activeForm === 'goal' && (
              <div className="space-y-3">
                <select value={goalTrackId} onChange={(e) => setGoalTrackId(e.target.value)} className="bt-input w-full px-3 py-2 text-base">
                  {data.tracks.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <input
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Goal milestone..."
                  className="bt-input w-full px-3 py-2 text-base"
                  autoFocus
                />
                <input
                  type="date"
                  value={goalDate}
                  onChange={(e) => setGoalDate(e.target.value)}
                  className="bt-input w-full px-3 py-2 text-base font-mono"
                />
                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={() => setActiveForm(null)} className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm">
                    Cancel
                  </button>
                  <button onClick={() => void handleCreateGoal()} className="bt-btn bt-btn-primary px-4 py-1.5 text-sm">
                    Add Goal
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
