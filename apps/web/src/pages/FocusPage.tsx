import { useEffect, useMemo, useRef, useState } from 'react';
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
  Headphones,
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
  Timer,
  Volume2,
} from 'lucide-react';
import { TrackIcon } from '../components/TrackIcon.js';
import { usePomodoro } from '../context/PomodoroContext.js';
import { AMBIENT_LABELS, AmbientSoundEngine, type AmbientMode } from '../lib/ambient.js';
import { api } from '../lib/api.js';
import { playMicroSound } from '../lib/sound.js';

const PRESET_ORDER: PomodoroPreset[] = ['15/3', '25/5', '50/10', 'custom'];
const AMBIENT_MODES: AmbientMode[] = ['off', 'brown', 'rain', 'drone'];
const TICK_ANGLES = Array.from({ length: 60 }, (_, i) => i * 6);

export function FocusPage({
  data,
  zenMode,
  isMiniOpen,
  onToggleZen,
  onToggleMiniWindow,
  onRefresh,
  onToast,
  onCelebrate,
}: {
  data: TodayResponse;
  zenMode: boolean;
  isMiniOpen: boolean;
  onToggleZen: () => void;
  onToggleMiniWindow: () => void;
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

  // Offline Web Audio Ambient Soundscape
  const ambientRef = useRef<AmbientSoundEngine | null>(null);
  const [ambientMode, setAmbientMode] = useState<AmbientMode>('off');
  const [ambientVolume, setAmbientVolume] = useState(0.45);

  useEffect(() => {
    const engine = new AmbientSoundEngine();
    ambientRef.current = engine;
    return () => {
      engine.dispose();
      ambientRef.current = null;
    };
  }, []);

  const handleAmbientMode = (mode: AmbientMode) => {
    setAmbientMode(mode);
    ambientRef.current?.setVolume(ambientVolume);
    ambientRef.current?.setMode(mode);
    if (data.settings.soundEnabled) playMicroSound('toggle');
  };

  const handleAmbientVolume = (vol: number) => {
    setAmbientVolume(vol);
    ambientRef.current?.setVolume(vol);
  };

  // Space hotkey to Pause / Resume while timer is active; P to pop out Mini Window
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

  const ringColor = state.mode === 'break'
    ? 'var(--bt-success)'
    : isOvertime
      ? 'var(--bt-warn)'
      : (activeTrack?.color ?? 'var(--bt-accent)');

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
      onToast('Thought parked in Notes & Daily Note — stay in flow.');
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
    <div className="max-w-4xl mx-auto space-y-6 w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs text-[var(--bt-text-muted)] uppercase tracking-wider font-medium">
            Pomodoro Focus Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            Deep Focus, Zero Double-Logging
          </h1>
          <p className="text-sm text-[var(--bt-text-muted)] mt-1">
            Press <kbd className="bt-kbd">Space</kbd> to pause/resume or <kbd className="bt-kbd">P</kbd> for Mini Window. Completed minutes auto-credit your check-in.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onToggleMiniWindow}
            className="bt-btn bt-btn-ghost px-3.5 py-2 text-xs"
            style={{
              borderColor: isMiniOpen ? 'var(--bt-accent)' : undefined,
              backgroundColor: isMiniOpen ? 'var(--bt-accent-soft)' : undefined,
              color: isMiniOpen ? 'var(--bt-accent)' : undefined,
            }}
            title="Pop out floating always-on-top Mini Timer (P)"
          >
            <PictureInPicture2 className="w-4 h-4" />
            {isMiniOpen ? 'Close Mini' : 'Mini Window'}
          </button>

          <button
            onClick={onToggleZen}
            className="bt-btn bt-btn-ghost px-3.5 py-2 text-xs"
            title={zenMode ? 'Exit Zen Mode (Esc)' : 'Enter distraction-free Zen Mode'}
          >
            {zenMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            {zenMode ? 'Exit Zen' : 'Zen Mode'}
          </button>
        </div>
      </div>

      {/* Timer Hero Card */}
      <div className="bt-card p-6 sm:p-8 space-y-6 relative overflow-hidden">
        {/* Soft ambient aura behind timer */}
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] h-[420px] rounded-full blur-3xl transition-opacity duration-700 ${isActive && !state.paused ? 'bt-breathe' : 'opacity-25'}`}
          style={{
            background: `radial-gradient(circle, ${ringColor}42 0%, transparent 68%)`,
          }}
        />

        {/* Preset Selector (when idle) */}
        {!isActive && (
          <div className="relative space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PRESET_ORDER.map((preset) => {
                const selected = draftPreset === preset;
                const label = preset === 'custom' ? 'Custom' : POMODORO_PRESETS[preset].label;
                const mins = preset === 'custom'
                  ? `${data.settings.customFocusMinutes} / ${data.settings.customBreakMinutes}`
                  : `${POMODORO_PRESETS[preset].focus} / ${POMODORO_PRESETS[preset].break}`;
                return (
                  <button
                    key={preset}
                    onClick={() => {
                      setDraftPreset(preset);
                      if (data.settings.soundEnabled) playMicroSound('toggle');
                    }}
                    className="p-3 rounded-xl border text-left transition-all cursor-pointer hover:-translate-y-0.5"
                    style={{
                      borderColor: selected ? 'var(--bt-accent)' : 'var(--bt-border)',
                      backgroundColor: selected ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                      boxShadow: selected ? '0 0 0 1px var(--bt-accent-soft)' : 'none',
                    }}
                  >
                    <div className="text-sm font-bold font-mono tabular-nums">{mins}</div>
                    <div className="text-xs text-[var(--bt-text-muted)] mt-0.5">{label}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--bt-text-muted)] mb-1 font-medium">Track</label>
                <select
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
                <label className="block text-xs text-[var(--bt-text-muted)] mb-1 font-medium">Link Commitment (auto-credit)</label>
                <select
                  value={draftCommitmentId ?? ''}
                  onChange={(e) => setDraftCommitmentId(e.target.value || null)}
                  className="bt-input w-full px-3 py-2 text-sm"
                >
                  <option value="">Track only (no commitment)</option>
                  {trackCommitments.map((c) => (
                    <option key={c.commitment.id} value={c.commitment.id}>
                      {c.commitment.title} ({c.commitment.metricUnit})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--bt-text-muted)] mb-1 font-medium">1-Line Session Intention</label>
              <input
                value={draftIntention}
                onChange={(e) => setDraftIntention(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void startFocus();
                }}
                placeholder="e.g. Draft intro section, work through chapter exercises, debug module..."
                className="bt-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
        )}

        {/* Active session badge */}
        {isActive && (
          <div className="relative flex flex-wrap items-center justify-center gap-2 text-xs">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold"
              style={{
                backgroundColor: state.mode === 'break' ? 'var(--bt-success-soft)' : 'var(--bt-surface-2)',
                color: state.mode === 'break' ? 'var(--bt-success)' : (activeTrack?.color ?? 'var(--bt-text)'),
              }}
            >
              {state.mode === 'break' ? (
                <><Coffee className="w-3.5 h-3.5" /> Rest Break</>
              ) : (
                <>
                  {activeTrack && <TrackIcon name={activeTrack.icon} className="w-3.5 h-3.5" />}
                  {activeTrack?.name ?? 'Focus'}
                </>
              )}
            </span>
            {state.mode === 'focus' && state.intention && (
              <span className="text-[var(--bt-text-muted)] font-medium">“{state.intention}”</span>
            )}
            {isOvertime && state.mode === 'focus' && (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--bt-warn-soft)] text-[var(--bt-warn)] font-semibold">
                Flow Overtime — extra minutes count!
              </span>
            )}
          </div>
        )}

        {/* Upgraded Radial Tick Timer Dial */}
        <div className="relative flex flex-col items-center justify-center py-2">
          <div className="relative w-72 h-72 flex items-center justify-center">
            <svg className="w-72 h-72 -rotate-90" viewBox="0 0 280 280">
              {/* 60 subtle watch tick marks */}
              {TICK_ANGLES.map((deg) => {
                const isMajor = deg % 30 === 0;
                return (
                  <line
                    key={deg}
                    x1="140"
                    y1={isMajor ? '11' : '15'}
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
                strokeWidth="10"
              />
              <circle
                cx="140"
                cy="140"
                r={ringRadius}
                fill="none"
                stroke={ringColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={isActive ? strokeDashoffset : circumference * 0.25}
                className="transition-all duration-300"
                style={{ filter: `drop-shadow(0 0 8px ${ringColor}66)` }}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <div
                className="font-mono text-5xl font-bold tabular-nums tracking-tight"
                style={{ color: isOvertime ? 'var(--bt-warn)' : 'var(--bt-text)' }}
              >
                {!isActive
                  ? formatClock(previewDurationMinutes * 60)
                  : isOvertime
                    ? `+${formatClock(overtimeSeconds)}`
                    : formatClock(remainingSeconds)}
              </div>
              <div className="text-[11px] font-semibold text-[var(--bt-text-faint)] mt-2 uppercase tracking-widest">
                {!isActive
                  ? `${draftPreset === 'custom' ? 'Custom' : POMODORO_PRESETS[draftPreset].label} block`
                  : state.paused
                    ? 'Paused'
                    : state.mode === 'break'
                      ? 'Recharging'
                      : isOvertime
                        ? `Total ${Math.floor(elapsedSeconds / 60)}m elapsed`
                        : 'In Focus'}
              </div>

              {/* Quick -5m / +5m adjust pills */}
              {(state.mode === 'idle' || state.mode === 'focus') && (
                <div className="flex items-center gap-2 mt-3">
                  <button
                    onClick={() => adjustPlannedMinutes(-5)}
                    className="bt-chip px-2 py-0.5 text-[11px] font-mono"
                    title="Subtract 5 minutes"
                  >
                    <Minus className="w-3 h-3" /> 5m
                  </button>
                  <button
                    onClick={() => adjustPlannedMinutes(5)}
                    className="bt-chip px-2 py-0.5 text-[11px] font-mono"
                    title="Add 5 minutes"
                  >
                    <Plus className="w-3 h-3" /> 5m
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Primary Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-4">
            {!isActive ? (
              <button
                onClick={() => void startFocus()}
                className="bt-btn bt-btn-primary px-7 py-3 text-sm"
              >
                <Play className="w-4 h-4 fill-current" />
                Start {previewDurationMinutes}m Focus
              </button>
            ) : state.mode === 'focus' ? (
              <>
                <button onClick={pauseOrResume} className="bt-btn bt-btn-ghost px-4 py-2.5 text-sm">
                  {state.paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
                  {state.paused ? 'Resume' : 'Pause'}
                </button>
                <button onClick={openFinishLog} className="bt-btn bt-btn-primary px-5 py-2.5 text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  Finish & Log
                </button>
                <button
                  onClick={() => void abandonSession()}
                  className="bt-btn bt-btn-ghost px-3 py-2.5 text-sm text-[var(--bt-text-muted)]"
                  title="Discard session"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <button onClick={pauseOrResume} className="bt-btn bt-btn-ghost px-4 py-2.5 text-sm">
                  {state.paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
                  {state.paused ? 'Resume Break' : 'Pause Break'}
                </button>
                <button onClick={resetIdle} className="bt-btn bt-btn-primary px-4 py-2.5 text-sm">
                  <RotateCcw className="w-4 h-4" />
                  Back to Focus
                </button>
              </>
            )}
          </div>
        </div>

        {/* Offline Ambient Soundscape Bar */}
        <div className="relative pt-4 border-t border-[var(--bt-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--bt-text-muted)] mr-1">
              <Headphones className="w-3.5 h-3.5 text-[var(--bt-accent)]" />
              Soundscape
            </span>
            {AMBIENT_MODES.map((mode) => {
              const active = ambientMode === mode;
              return (
                <button
                  key={mode}
                  onClick={() => handleAmbientMode(mode)}
                  className="px-2.5 py-1 rounded-full text-xs font-medium border transition-all cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                    color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                  }}
                >
                  {AMBIENT_LABELS[mode]}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--bt-text-faint)]">
            <Volume2 className="w-3.5 h-3.5" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={ambientVolume}
              onChange={(e) => handleAmbientVolume(Number(e.target.value))}
              className="w-24 accent-[var(--bt-accent)] cursor-pointer"
              aria-label="Ambient volume"
            />
          </div>
        </div>

        {/* Distraction Parking Lot */}
        <div className="relative pt-4 border-t border-[var(--bt-border)] space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--bt-text-muted)]">
            <Inbox className="w-3.5 h-3.5 text-[var(--bt-accent)]" />
            <span>Distraction Parking Lot</span>
            <span className="text-[var(--bt-text-faint)] font-normal">— press Enter to stash a stray thought & keep going</span>
          </div>
          <div className="flex gap-2">
            <input
              value={parkText}
              onChange={(e) => setParkText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleParkThought();
              }}
              placeholder="e.g. Follow up on email, idea for next article, quick reminder..."
              className="bt-input flex-1 px-3 py-2 text-sm"
            />
            <button
              onClick={() => void handleParkThought()}
              disabled={!parkText.trim() || parking}
              className="bt-btn bt-btn-ghost px-3.5 py-2 text-xs"
            >
              Park
            </button>
          </div>

          {parkedList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {parkedList.map((item, idx) => (
                <span
                  key={`${item}-${idx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] bg-[var(--bt-success-soft)] text-[var(--bt-success)] bt-page-in"
                >
                  <Check className="w-3 h-3" /> {item.slice(0, 48)}{item.length > 48 ? '…' : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 10-Second End-of-Session Micro-Log Modal */}
      {state.showFinishLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[3px]">
          <div className="w-full max-w-md bt-card p-5 space-y-4 bt-page-in" style={{ boxShadow: 'var(--bt-shadow-pop)' }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <Timer className="w-4 h-4 text-[var(--bt-success)]" />
                <span>10-Second Session Check</span>
              </div>
              <span className="font-mono text-xs text-[var(--bt-text-muted)] tabular-nums">
                {Math.max(1, Math.round(elapsedSeconds / 60))} min
                {overtimeSeconds > 60 ? ` (+${Math.round(overtimeSeconds / 60)}m flow)` : ''}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['hit', 'partial', 'blocked'] as FocusOutcome[]).map((key) => {
                const selected = outcome === key;
                return (
                  <button
                    key={key}
                    onClick={() => setOutcome(key)}
                    className="py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-all"
                    style={{
                      borderColor: selected ? 'var(--bt-accent)' : 'var(--bt-border)',
                      backgroundColor: selected ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                    }}
                  >
                    {FOCUS_OUTCOME_LABELS[key]}
                  </button>
                );
              })}
            </div>

            {activeCommitment?.commitment.metricUnit === 'words' && (
              <div>
                <label className="block text-xs text-[var(--bt-text-muted)] mb-1">
                  Words written (credits {activeCommitment.commitment.title})
                </label>
                <input
                  type="number"
                  min={0}
                  value={wordsLogged}
                  onChange={(e) => setWordsLogged(e.target.value)}
                  placeholder="e.g. 320"
                  className="bt-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-[var(--bt-text-muted)] mb-1">1-line reflection (optional)</label>
              <input
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="What clicked or what blocked you?"
                className="bt-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button onClick={dismissFinishLog} className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs">
                Keep Working
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => void handleFinishSubmit(false)}
                  disabled={submittingLog}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
                >
                  Save & Done
                </button>
                <button
                  onClick={() => void handleFinishSubmit(true)}
                  disabled={submittingLog}
                  className="bt-btn bt-btn-primary px-3 py-1.5 text-xs"
                >
                  <Coffee className="w-3.5 h-3.5" />
                  Save & Take Break
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Break + Completed Today Log */}
      {!zenMode && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4 bt-card p-4 space-y-2.5">
            <div className="text-sm font-semibold flex items-center gap-2">
              <Coffee className="w-4 h-4 text-[var(--bt-success)]" /> Quick Break
            </div>
            <p className="text-xs text-[var(--bt-text-faint)]">Step away from the screen cleanly.</p>
            <div className="flex gap-2">
              {[3, 5, 10].map((m) => (
                <button
                  key={m}
                  onClick={() => startBreak(m)}
                  disabled={isActive}
                  className="bt-btn bt-btn-ghost flex-1 py-1.5 text-xs font-mono"
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-8 bt-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Completed Today</h2>
              <span className="text-xs font-mono text-[var(--bt-text-muted)]">
                {completedToday.length} session{completedToday.length === 1 ? '' : 's'}
              </span>
            </div>
            {completedToday.length === 0 ? (
              <p className="text-xs text-[var(--bt-text-faint)]">
                No completed sessions yet today. Start a 15m Starter sprint to break inertia!
              </p>
            ) : (
              <div className="divide-y divide-[var(--bt-border)]">
                {completedToday.map((s) => {
                  const t = data.tracks.find((tr) => tr.id === s.trackId);
                  return (
                    <div key={s.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t?.color ?? 'var(--bt-accent)' }} />
                          <span className="font-medium truncate">{s.intention || t?.name || 'Focus block'}</span>
                        </div>
                        {s.reflection && (
                          <div className="text-[var(--bt-text-faint)] truncate ml-4 mt-0.5">{s.reflection}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono">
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
