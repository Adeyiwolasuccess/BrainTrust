import { useEffect, useMemo, useState } from 'react';
import {
  FOCUS_OUTCOME_LABELS,
  POMODORO_PRESETS,
  type FocusOutcome,
  type PomodoroPreset,
  type TodayResponse,
} from '@braintrust/shared';
import {
  Check,
  CheckCircle2,
  Coffee,
  Inbox,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  Square,
} from 'lucide-react';
import { FocusMusicPanel } from '../components/FocusMusicPanel.js';
import { ModalDialog } from '../components/ModalDialog.js';
import { PageHeader } from '../components/PageHeader.js';
import { SegmentedControl } from '../components/SegmentedControl.js';
import { usePomodoro } from '../context/PomodoroContext.js';
import { api } from '../lib/api.js';
import { playMicroSound } from '../lib/sound.js';

const PRESET_ORDER: PomodoroPreset[] = ['15/3', '25/5', '50/10', 'custom'];
const TICK_ANGLES = Array.from({ length: 60 }, (_, i) => i * 6);

export function FocusPage({
  data,
  zenMode,
  isMiniOpen,
  onToggleZen,
  onToggleMiniWindow,
  onGoToTracks,
  onRefresh,
  onToast,
  onCelebrate,
}: {
  data: TodayResponse;
  zenMode: boolean;
  isMiniOpen: boolean;
  onToggleZen: () => void;
  onToggleMiniWindow: () => void;
  onGoToTracks: () => void;
  onRefresh: () => void;
  onToast: (message: string) => void;
  onCelebrate: (color?: string) => void;
}) {
  const {
    state,
    elapsedSeconds,
    remainingSeconds,
    overtimeSeconds,
    isActive,
    isOvertime,
    draftPreset,
    draftTrackId,
    draftCommitmentId,
    draftIntention,
    draftAdjustMinutes,
    setDraftPreset,
    setDraftTrackId,
    setDraftCommitmentId,
    setDraftIntention,
    adjustPlannedMinutes,
    startFocus,
    pauseOrResume,
    openFinishLog,
    dismissFinishLog,
    completeSession,
    startBreak,
    abandonSession,
    resetIdle,
    formatClock,
  } = usePomodoro();

  const [parkText, setParkText] = useState('');
  const [parking, setParking] = useState(false);
  const [parkedList, setParkedList] = useState<string[]>([]);

  const [outcome, setOutcome] = useState<FocusOutcome>('hit');
  const [reflection, setReflection] = useState('');
  const [wordsLogged, setWordsLogged] = useState('');
  const [submittingLog, setSubmittingLog] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        return;
      }
      if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onToggleMiniWindow();
        return;
      }
      if (e.code !== 'Space' || !isActive || state.showFinishLog) return;
      e.preventDefault();
      pauseOrResume();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isActive, state.showFinishLog, pauseOrResume, onToggleMiniWindow]);

  const activeTrackId = isActive ? state.trackId : draftTrackId;
  const activeTrack = data.tracks.find((t) => t.id === activeTrackId) ?? data.tracks[0];
  const activeCommitment = data.commitments.find(
    (c) => c.commitment.id === (isActive ? state.commitmentId : draftCommitmentId),
  );
  const trackCommitments = useMemo(
    () => data.commitments.filter((c) => c.track.id === draftTrackId),
    [data.commitments, draftTrackId],
  );

  const basePresetMinutes = draftPreset === 'custom'
    ? data.settings.customFocusMinutes
    : POMODORO_PRESETS[draftPreset].focus;
  const previewDurationMinutes = Math.max(5, Math.min(180, basePresetMinutes + draftAdjustMinutes));

  const ringColor = isOvertime && state.mode === 'focus'
    ? 'var(--bt-warn)'
    : 'var(--bt-accent)';

  const progressRatio = isActive
    ? Math.min(1, elapsedSeconds / Math.max(1, state.plannedSeconds))
    : 0;
  const ringRadius = 112;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progressRatio);

  const handleParkThought = async () => {
    const trimmed = parkText.trim();
    if (!trimmed || parking) return;
    setParking(true);
    try {
      await api.quickCapture({
        logicalDate: data.logicalDate,
        text: trimmed,
        trackId: activeTrack?.id ?? null,
        source: 'parking_lot',
        creditWritingWords: false,
      });
      setParkedList((prev) => [trimmed, ...prev].slice(0, 6));
      setParkText('');
      if (data.settings.soundEnabled) playMicroSound('check');
      onRefresh();
      onToast('Thought parked in Notes.');
    } finally {
      setParking(false);
    }
  };

  const handleFinishSubmit = async (takeBreak: boolean) => {
    setSubmittingLog(true);
    try {
      const parsedWords = wordsLogged.trim() ? Number(wordsLogged) : undefined;
      await completeSession({
        outcome,
        reflection: reflection.trim(),
        wordsLogged: parsedWords && Number.isFinite(parsedWords) && parsedWords > 0 ? parsedWords : undefined,
        startBreak: takeBreak,
      });
      onCelebrate(activeTrack?.color);
      setOutcome('hit');
      setReflection('');
      setWordsLogged('');
      setParkedList([]);
    } finally {
      setSubmittingLog(false);
    }
  };

  const completedToday = data.focusSessions.filter((s) => s.status === 'completed');

  return (
    <div className="space-y-4 w-full min-w-0">
      <PageHeader
        title="Focus Timer"
        stats={[
          { value: completedToday.length, label: completedToday.length === 1 ? 'session today' : 'sessions today' },
          { value: `${data.summary.focusMinutes}m`, label: 'logged' },
        ]}
        secondaryActions={(
          <>
            <button
              onClick={onToggleMiniWindow}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
              style={{
                borderColor: isMiniOpen ? 'var(--bt-accent)' : undefined,
                backgroundColor: isMiniOpen ? 'var(--bt-accent-soft)' : undefined,
                color: isMiniOpen ? 'var(--bt-accent)' : undefined,
              }}
              title="Pop out Mini Timer (P)"
            >
              <PictureInPicture2 className="w-4 h-4" />
              {isMiniOpen ? 'Close Mini' : 'Mini Window'}
            </button>
            <button
              onClick={onToggleZen}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
              title={zenMode ? 'Exit Zen Mode (Esc)' : 'Enter Zen Mode'}
            >
              {zenMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              {zenMode ? 'Exit Zen' : 'Zen Mode'}
            </button>
          </>
        )}
      />

      {/* Atmospheric Focus Studio Stage */}
      <div className="bt-card-elevated relative overflow-hidden p-5 sm:p-6 space-y-3.5">
        {/* Soft ambient radial light behind dial */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[26rem] h-[26rem] rounded-full"
          style={{
            background: `radial-gradient(circle, color-mix(in oklab, ${isOvertime && state.mode === 'focus' ? 'var(--bt-warn)' : (activeTrack?.color ?? 'var(--bt-accent)')} 22%, transparent) 0%, transparent 68%)`,
          }}
        />

        {/* Top: Preset Segmented Control or Active Session Badge */}
        <div className="relative z-10">
          {!isActive ? (
            <div className="flex justify-center">
              <SegmentedControl
                ariaLabel="Timer preset"
                size="md"
                value={draftPreset}
                onChange={(preset) => {
                  setDraftPreset(preset);
                  if (data.settings.soundEnabled) playMicroSound('toggle');
                }}
                options={PRESET_ORDER.map((preset) => {
                  const mins = preset === 'custom'
                    ? `${data.settings.customFocusMinutes}/${data.settings.customBreakMinutes}`
                    : `${POMODORO_PRESETS[preset].focus}/${POMODORO_PRESETS[preset].break}`;
                  const label = preset === 'custom' ? 'Custom' : POMODORO_PRESETS[preset].label;
                  return {
                    value: preset,
                    label: `${label} · ${mins}`,
                  };
                })}
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-2 text-base">
              {state.mode === 'break' ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--bt-text)]">
                  <Coffee className="w-4 h-4 text-[var(--bt-text-muted)]" aria-hidden="true" /> Rest Break
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 font-medium text-[var(--bt-text)]">
                  {activeTrack && (
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: activeTrack.color, boxShadow: `0 0 10px ${activeTrack.color}99` }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="bt-display text-[1.2rem]">{activeTrack?.name ?? 'Focus'}</span>
                </span>
              )}
              {state.mode === 'focus' && state.intention && (
                <span className="text-[var(--bt-text-muted)]">· {state.intention}</span>
              )}
              {isOvertime && state.mode === 'focus' && (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--bt-warn-soft)] text-[var(--bt-warn)] text-sm font-semibold">
                  Overtime
                </span>
              )}
            </div>
          )}
        </div>

        {/* Center: Hero Luminous Radial Dial */}
        <div className="relative z-10 flex flex-col items-center justify-center">
          <div className="relative w-52 h-52 sm:w-56 sm:h-56 max-w-full flex items-center justify-center">
            <svg className="w-52 h-52 sm:w-56 sm:h-56 max-w-full -rotate-90" viewBox="0 0 280 280" aria-hidden="true">
              {TICK_ANGLES.map((deg) => {
                const isMajor = deg % 30 === 0;
                return (
                  <line
                    key={deg}
                    x1="140"
                    y1={isMajor ? '10' : '15'}
                    x2="140"
                    y2="21"
                    stroke={isMajor ? 'var(--bt-border-strong)' : 'var(--bt-border)'}
                    strokeWidth={isMajor ? '2' : '1'}
                    strokeLinecap="round"
                    transform={`rotate(${deg} 140 140)`}
                  />
                );
              })}

              <circle
                cx="140"
                cy="140"
                r={ringRadius}
                fill="none"
                stroke="var(--bt-surface-2)"
                strokeWidth="9"
              />
              <circle
                cx="140"
                cy="140"
                r={ringRadius}
                fill="none"
                stroke={ringColor}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={isActive ? strokeDashoffset : circumference * 0.25}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                style={{ filter: 'drop-shadow(0 0 8px var(--bt-accent-glow))' }}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <div
                className="text-[2.85rem] sm:text-[3.25rem] leading-none font-bold tabular-nums tracking-[-0.04em]"
                style={{ color: isOvertime && state.mode === 'focus' ? 'var(--bt-warn)' : 'var(--bt-text)' }}
              >
                {!isActive
                  ? formatClock(previewDurationMinutes * 60)
                  : isOvertime
                    ? `+${formatClock(overtimeSeconds)}`
                    : formatClock(remainingSeconds)}
              </div>
              <div className="text-sm font-medium text-[var(--bt-text-muted)] mt-2">
                {!isActive
                  ? `${draftPreset === 'custom' ? 'Custom' : POMODORO_PRESETS[draftPreset].label} block`
                  : state.paused
                    ? 'Paused'
                    : state.mode === 'break'
                      ? 'Recharging'
                      : isOvertime
                        ? `${Math.floor(elapsedSeconds / 60)}m elapsed`
                        : 'In Focus'}
              </div>

              {(state.mode === 'idle' || state.mode === 'focus') && (
                <div className="flex items-center gap-2 mt-3.5">
                  <button
                    type="button"
                    onClick={() => adjustPlannedMinutes(-5)}
                    className="bt-chip px-2.5 py-1 text-sm tabular-nums rounded-full"
                    title="Subtract 5 minutes"
                    aria-label="Subtract 5 minutes"
                  >
                    <Minus className="w-3 h-3" aria-hidden="true" /> 5m
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustPlannedMinutes(5)}
                    className="bt-chip px-2.5 py-1 text-sm tabular-nums rounded-full"
                    title="Add 5 minutes"
                    aria-label="Add 5 minutes"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" /> 5m
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-3">
            {!isActive ? (
              <button
                onClick={() => void startFocus()}
                className="bt-btn bt-btn-primary px-7 py-2.5 text-base"
              >
                <Play className="w-4 h-4 fill-current" />
                Start {previewDurationMinutes}m Focus
              </button>
            ) : state.mode === 'focus' ? (
              <>
                <button onClick={pauseOrResume} className="bt-btn bt-btn-ghost px-4 py-2 text-base">
                  {state.paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
                  {state.paused ? 'Resume' : 'Pause'}
                </button>
                <button onClick={openFinishLog} className="bt-btn bt-btn-primary px-6 py-2.5 text-base">
                  <CheckCircle2 className="w-4 h-4" />
                  Finish & Log
                </button>
                <button
                  onClick={() => void abandonSession()}
                  className="bt-btn bt-btn-ghost px-3 py-2 text-base text-[var(--bt-text-muted)]"
                  title="Discard session"
                >
                  <Square className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <button onClick={pauseOrResume} className="bt-btn bt-btn-ghost px-4 py-2 text-base">
                  {state.paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
                  {state.paused ? 'Resume Break' : 'Pause Break'}
                </button>
                <button onClick={resetIdle} className="bt-btn bt-btn-primary px-5 py-2.5 text-base">
                  <RotateCcw className="w-4 h-4" />
                  Back to Focus
                </button>
              </>
            )}
          </div>
        </div>

        {/* Sleek Idle Setup Strip BELOW the Hero Dial */}
        {!isActive && (
          <div className="relative z-10 max-w-3xl mx-auto pt-4 border-t border-[var(--bt-border)]">
            {data.tracks.length === 0 ? (
              <div className="py-2.5 px-4 rounded-[12px] bg-[var(--bt-surface-2)] flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--bt-text-muted)]">
                <span>No tracks yet. You can run the timer now or add a track to log history.</span>
                <button type="button" onClick={onGoToTracks} className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm shrink-0">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Create Track
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="focus-track-select" className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">
                    Track
                  </label>
                  <select
                    id="focus-track-select"
                    value={draftTrackId ?? ''}
                    onChange={(e) => {
                      setDraftTrackId(e.target.value || null);
                      setDraftCommitmentId(null);
                    }}
                    className="bt-input w-full px-3 py-2 text-sm"
                  >
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="focus-commitment-select" className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">
                    Commitment
                  </label>
                  <select
                    id="focus-commitment-select"
                    value={draftCommitmentId ?? ''}
                    onChange={(e) => setDraftCommitmentId(e.target.value || null)}
                    className="bt-input w-full px-3 py-2 text-sm"
                  >
                    <option value="">Track only</option>
                    {trackCommitments.map((c) => (
                      <option key={c.commitment.id} value={c.commitment.id}>
                        {c.commitment.title} ({c.commitment.metricUnit})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="focus-intention-input" className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">
                    Session intention
                  </label>
                  <input
                    id="focus-intention-input"
                    value={draftIntention}
                    onChange={(e) => setDraftIntention(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void startFocus();
                    }}
                    placeholder="One concrete goal..."
                    className="bt-input w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Quiet Inline Distraction Parking Lot */}
        <div className="relative z-10 max-w-3xl mx-auto pt-3 border-t border-[var(--bt-border)] space-y-2">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <Inbox className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" aria-hidden="true" />
            <input
              aria-label="Distraction parking lot"
              value={parkText}
              onChange={(e) => setParkText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleParkThought();
              }}
              placeholder="Distraction parking lot: drop a stray thought and press Enter..."
              className="bg-transparent border-0 outline-none focus-visible:outline-2 focus-visible:outline-[var(--bt-accent)] rounded-[8px] flex-1 px-2 py-1.5 text-base text-[var(--bt-text)] placeholder:text-[var(--bt-text-faint)] min-w-0"
            />
            <button
              onClick={() => void handleParkThought()}
              disabled={!parkText.trim() || parking}
              className="bt-btn bt-btn-ghost px-3.5 py-1.5 text-sm shrink-0"
            >
              Park
            </button>
          </div>

          {parkedList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {parkedList.map((item, idx) => (
                <span
                  key={`${item}-${idx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-sm bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] bt-page-in"
                >
                  <Check className="w-3.5 h-3.5" /> {item.slice(0, 48)}{item.length > 48 ? '…' : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Compact Collapsible Focus Music Player Bar */}
      <FocusMusicPanel />

      {/* End-of-Session Micro-Log Modal */}
      <ModalDialog
        open={state.showFinishLog}
        title="Log Session"
        maxWidth="30rem"
        onClose={dismissFinishLog}
        headerExtra={(
          <span className="text-sm text-[var(--bt-text-muted)] tabular-nums">
            {Math.max(1, Math.round(elapsedSeconds / 60))} min
            {overtimeSeconds > 60 ? ` (+${Math.round(overtimeSeconds / 60)}m)` : ''}
          </span>
        )}
        footer={(
          <>
            <button type="button" onClick={dismissFinishLog} className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm">
              Keep Working
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleFinishSubmit(false)}
                disabled={submittingLog}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => void handleFinishSubmit(true)}
                disabled={submittingLog}
                className="bt-btn bt-btn-primary px-3.5 py-1.5 text-sm"
              >
                <Coffee className="w-4 h-4" aria-hidden="true" />
                Save & Break
              </button>
            </div>
          </>
        )}
      >
        <div className="space-y-4">
          <div>
            <span className="block text-sm text-[var(--bt-text-muted)] mb-1.5 font-medium">Outcome</span>
            <SegmentedControl
              ariaLabel="Session outcome"
              fullWidth
              size="md"
              value={outcome}
              onChange={setOutcome}
              options={(['hit', 'partial', 'blocked'] as FocusOutcome[]).map((key) => ({
                value: key,
                label: FOCUS_OUTCOME_LABELS[key],
              }))}
            />
          </div>

          {activeCommitment?.commitment.metricUnit === 'words' && (
            <div>
              <label htmlFor="focus-log-words" className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">
                Words logged ({activeCommitment.commitment.title})
              </label>
              <input
                id="focus-log-words"
                type="number"
                min={0}
                value={wordsLogged}
                onChange={(e) => setWordsLogged(e.target.value)}
                placeholder="0"
                className="bt-input w-full px-3 py-2 text-base tabular-nums"
              />
            </div>
          )}

          <div>
            <label htmlFor="focus-log-reflection" className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">
              Reflection (optional)
            </label>
            <input
              id="focus-log-reflection"
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="Notes on how it went..."
              className="bt-input w-full px-3 py-2 text-base"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Quick Break + Completed Today */}
      {!zenMode && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-4 bt-card p-5 space-y-3">
            <h2 className="bt-display text-[1.25rem] font-medium flex items-center gap-2">
              <Coffee className="w-4 h-4 text-[var(--bt-text-muted)]" /> Quick Break
            </h2>
            <div className="flex gap-2">
              {[3, 5, 10].map((m) => (
                <button
                  key={m}
                  onClick={() => startBreak(m)}
                  disabled={isActive}
                  className="bt-btn bt-btn-ghost flex-1 py-2 text-sm tabular-nums"
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-8 bt-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="bt-display text-[1.25rem] font-medium">Completed Today</h2>
              <span className="text-sm tabular-nums text-[var(--bt-text-muted)]">
                {completedToday.length} session{completedToday.length === 1 ? '' : 's'}
              </span>
            </div>
            {completedToday.length === 0 ? (
              <p className="text-sm text-[var(--bt-text-muted)]">
                No completed sessions yet today.
              </p>
            ) : (
              <div className="divide-y divide-[var(--bt-border)]">
                {completedToday.map((s) => {
                  const t = data.tracks.find((tr) => tr.id === s.trackId);
                  return (
                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t?.color ?? 'var(--bt-accent)' }} />
                          <span className="text-base font-medium truncate">{s.intention || t?.name || 'Focus block'}</span>
                        </div>
                        {s.reflection && (
                          <div className="text-[var(--bt-text-muted)] truncate ml-4 mt-0.5">{s.reflection}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums font-medium">
                        <span>{Math.round(s.actualMinutes)}m</span>
                        {s.overtimeMinutes > 0 && (
                          <span className="text-[var(--bt-warn)]">+{Math.round(s.overtimeMinutes)}m</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
