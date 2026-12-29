import { useState } from 'react';
import {
  DAY_LABELS,
  type GoalStatus,
  type MetricUnit,
  type ScheduleType,
  type TodayResponse,
} from '@braintrust/shared';
import { Archive, CheckCircle2, Minus, PauseCircle, PlayCircle, Plus, Target } from 'lucide-react';
import { TrackIcon } from '../components/TrackIcon.js';
import { api } from '../lib/api.js';
import { playMicroSound, primeAudio } from '../lib/sound.js';

const COLOR_PRESETS = ['#6366F1', '#10B981', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6'];
const GOAL_CYCLE: GoalStatus[] = ['active', 'completed', 'paused'];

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
  // New Track form
  const [trackName, setTrackName] = useState('');
  const [trackColor, setTrackColor] = useState('#06B6D4');
  const [trackWeeklyMins, setTrackWeeklyMins] = useState('180');

  // New Goal form
  const [goalTrackId, setGoalTrackId] = useState(data.tracks[0]?.id ?? '');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDate, setGoalDate] = useState(`${new Date().getFullYear()}-12-31`);

  // New Commitment form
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
      onToast('Goal completed!');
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

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs text-[var(--bt-text-muted)] uppercase tracking-wider font-medium">
          Structure & Planning
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
          Tracks, Goals & Commitments
        </h1>
        <p className="text-sm text-[var(--bt-text-muted)] mt-1">
          Rebalance weekly targets inline with −30m / +30m, and click any Goal pill to mark it completed.
        </p>
      </div>

      {error && (
        <div className="bt-card p-3 border-[var(--bt-danger)] bg-[var(--bt-danger-soft)] text-xs text-[var(--bt-danger)]">
          {error}
        </div>
      )}

      {/* Tracks Overview with inline -30m/+30m target steppers */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {data.tracks.map((track) => {
          const trackCommitments = data.commitments.filter((c) => c.track.id === track.id);
          const trackGoals = data.goals.filter((g) => g.trackId === track.id);
          return (
            <div
              key={track.id}
              className="bt-card bt-card-interactive p-4 space-y-3 relative overflow-hidden"
              style={{ borderTop: `3px solid ${track.color}` }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <TrackIcon name={track.icon} className="w-4 h-4" style={{ color: track.color }} />
                  <span>{track.name}</span>
                </div>
                <span className="w-2.5 h-2.5 rounded-full mt-1 shrink-0" style={{ backgroundColor: track.color }} />
              </div>

              <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                <button
                  onClick={() => void handleAdjustTrackMinutes(track.id, track.weeklyTargetMinutes, -30)}
                  className="bt-chip p-1"
                  title="Decrease weekly target by 30m"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <div className="text-center">
                  <div className="font-mono text-sm font-bold tabular-nums">{track.weeklyTargetMinutes}m</div>
                  <div className="text-[10px] text-[var(--bt-text-faint)]">per week</div>
                </div>
                <button
                  onClick={() => void handleAdjustTrackMinutes(track.id, track.weeklyTargetMinutes, 30)}
                  className="bt-chip p-1"
                  title="Increase weekly target by 30m"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <div className="text-xs text-[var(--bt-text-muted)]">
                {trackCommitments.length} commitment{trackCommitments.length === 1 ? '' : 's'} · {trackGoals.length} goal{trackGoals.length === 1 ? '' : 's'}
              </div>
            </div>
          );
        })}
      </section>

      {/* Existing Commitments Table */}
      <section className="bt-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)]/60 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Active Commitments</h2>
          <span className="text-xs text-[var(--bt-text-faint)] font-mono">{data.commitments.length} total</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[var(--bt-text-faint)] border-b border-[var(--bt-border)]">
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
                <tr key={row.commitment.id} className="hover:bg-[var(--bt-surface-2)]/50 transition-colors">
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: row.track.color }} />
                      {row.track.name}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-semibold">{row.commitment.title}</td>
                  <td className="py-2.5 px-4 text-[var(--bt-text-muted)]">
                    {row.commitment.scheduleType === 'weekly_quota'
                      ? `${row.commitment.weeklyQuotaCount}× / week`
                      : row.commitment.daysOfWeek.length === 7
                        ? 'Daily'
                        : row.commitment.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">
                    {row.commitment.targetValue} {row.commitment.metricUnit}
                    {row.commitment.floorValue ? ` (floor ${row.commitment.floorValue})` : ''}
                  </td>
                  <td className="py-2.5 px-4 font-mono">{row.commitment.graceDaysPerWeek}d/wk</td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      onClick={async () => {
                        await api.archiveCommitment(row.commitment.id);
                        onRefresh();
                        onToast(`Archived "${row.commitment.title}".`);
                      }}
                      className="inline-flex items-center gap-1 text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] cursor-pointer transition-colors"
                      title="Archive commitment"
                    >
                      <Archive className="w-3.5 h-3.5" /> Archive
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Creation Forms Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Add Commitment */}
        <section className="lg:col-span-2 bt-card p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-[var(--bt-accent)]" /> New Commitment
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={cTitle}
              onChange={(e) => setCTitle(e.target.value)}
              placeholder="e.g. Read 1 ML paper, Algorithm drills..."
              className="bt-input px-3 py-2 text-sm sm:col-span-2"
            />
            <select value={cTrackId} onChange={(e) => setCTrackId(e.target.value)} className="bt-input px-3 py-2 text-sm">
              {data.tracks.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <select value={cSchedule} onChange={(e) => setCSchedule(e.target.value as ScheduleType)} className="bt-input px-3 py-2 text-sm">
              <option value="scheduled">Scheduled weekdays</option>
              <option value="weekly_quota">Flexible weekly quota</option>
            </select>

            {cSchedule === 'scheduled' ? (
              <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                {DAY_LABELS.map((label, idx) => {
                  const active = cDays.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleDay(idx)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-all"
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
              <div className="sm:col-span-2 flex items-center gap-2 text-xs">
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

            <select value={cUnit} onChange={(e) => setCUnit(e.target.value as MetricUnit)} className="bt-input px-3 py-2 text-sm">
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
                className="bt-input px-2.5 py-2 text-xs font-mono"
                title="Target"
              />
              <input
                type="number"
                min={1}
                value={cFloor}
                onChange={(e) => setCFloor(e.target.value)}
                placeholder="Floor"
                className="bt-input px-2.5 py-2 text-xs font-mono"
                title="Minimum Floor"
              />
              <input
                type="number"
                min={0}
                max={3}
                value={cGrace}
                onChange={(e) => setCGrace(e.target.value)}
                placeholder="Grace"
                className="bt-input px-2.5 py-2 text-xs font-mono"
                title="Grace days per week"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button onClick={() => void handleCreateCommitment()} className="bt-btn bt-btn-primary px-4 py-1.5 text-xs">
              Add Commitment
            </button>
          </div>
        </section>

        {/* Add Track & Goal stacked */}
        <div className="space-y-4">
          <section className="bt-card p-4 space-y-2.5">
            <h2 className="text-sm font-semibold">New Track</h2>
            <input
              value={trackName}
              onChange={(e) => setTrackName(e.target.value)}
              placeholder="Track name"
              className="bt-input w-full px-3 py-1.5 text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setTrackColor(c)}
                    className="w-5 h-5 rounded-full cursor-pointer transition-transform hover:scale-110"
                    style={{
                      backgroundColor: c,
                      outline: trackColor === c ? '2px solid var(--bt-text)' : 'none',
                      outlineOffset: 2,
                    }}
                  />
                ))}
              </div>
              <input
                type="number"
                value={trackWeeklyMins}
                onChange={(e) => setTrackWeeklyMins(e.target.value)}
                className="bt-input w-20 px-2 py-1 text-xs font-mono"
                title="Weekly target minutes"
              />
            </div>
            <button onClick={() => void handleCreateTrack()} className="bt-btn bt-btn-ghost w-full py-1.5 text-xs">
              Create Track
            </button>
          </section>

          <section className="bt-card p-4 space-y-2.5">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Target className="w-4 h-4 text-[var(--bt-success)]" /> New Goal
            </h2>
            <select value={goalTrackId} onChange={(e) => setGoalTrackId(e.target.value)} className="bt-input w-full px-2.5 py-1.5 text-xs">
              {data.tracks.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <input
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="Goal milestone..."
              className="bt-input w-full px-3 py-1.5 text-xs"
            />
            <input
              type="date"
              value={goalDate}
              onChange={(e) => setGoalDate(e.target.value)}
              className="bt-input w-full px-2.5 py-1.5 text-xs font-mono"
            />
            <button onClick={() => void handleCreateGoal()} className="bt-btn bt-btn-ghost w-full py-1.5 text-xs">
              Add Goal
            </button>
          </section>
        </div>
      </div>

      {/* Interactive Goals List */}
      <section className="bt-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Active Goals</h2>
          <span className="text-[11px] text-[var(--bt-text-faint)]">Click status pill to cycle Active → Completed → Paused</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.goals.map((g) => {
            const track = data.tracks.find((t) => t.id === g.trackId);
            const StatusIcon = g.status === 'completed'
              ? CheckCircle2
              : g.status === 'paused'
                ? PauseCircle
                : PlayCircle;
            const statusColor = g.status === 'completed'
              ? 'var(--bt-success)'
              : g.status === 'paused'
                ? 'var(--bt-warn)'
                : 'var(--bt-accent)';
            return (
              <div key={g.id} className="bt-card-subtle p-3.5 space-y-2 hover:border-[var(--bt-border-strong)]">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold" style={{ color: track?.color ?? 'var(--bt-text-muted)' }}>
                    {track?.name ?? 'Track'}
                  </span>
                  <button
                    onClick={() => void handleCycleGoalStatus(g.id, g.status, track?.color)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold capitalize border cursor-pointer transition-all hover:scale-105"
                    style={{
                      color: statusColor,
                      borderColor: statusColor,
                      backgroundColor: 'var(--bt-surface)',
                    }}
                    title="Click to cycle goal status"
                  >
                    <StatusIcon className="w-3 h-3" /> {g.status}
                  </button>
                </div>
                <div className={`text-sm font-semibold ${g.status === 'completed' ? 'line-through text-[var(--bt-text-faint)]' : ''}`}>
                  {g.title}
                </div>
                {g.description && <div className="text-xs text-[var(--bt-text-faint)]">{g.description}</div>}
                {g.targetDate && <div className="font-mono text-[10px] text-[var(--bt-text-faint)]">Target: {g.targetDate}</div>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
