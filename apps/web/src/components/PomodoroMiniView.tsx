import { useState } from 'react';
import {
  FOCUS_OUTCOME_LABELS,
  type FocusOutcome,
  type PomodoroPreset,
  type Theme,
  type Track,
} from '@braintrust/shared';
import {
  Check,
  CheckCircle2,
  Coffee,
  ExternalLink,
  Inbox,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import { usePomodoro } from '../context/PomodoroContext.js';
import { api } from '../lib/api.js';
import { getDesktopBridge } from '../lib/desktop.js';
import { playMicroSound } from '../lib/sound.js';

const QUICK_STARTS: Array<{ preset: Exclude<PomodoroPreset, 'custom'>; label: string }> = [
  { preset: '15/3', label: '15m' },
  { preset: '25/5', label: '25m' },
  { preset: '50/10', label: '50m' },
];

export function PomodoroMiniView({
  tracks,
  theme,
  logicalDate,
  soundEnabled,
  onToggleTheme,
  onFocusMainApp,
  onClose,
  onRefresh,
  onCelebrate,
}: {
  tracks: Track[];
  theme: Theme;
  logicalDate: string;
  soundEnabled: boolean;
  onToggleTheme: () => void;
  onFocusMainApp?: () => void;
  onClose?: () => void;
  onRefresh: () => void;
  onCelebrate?: (color?: string) => void;
}) {
  const {
    state,
    elapsedSeconds,
    remainingSeconds,
    overtimeSeconds,
    isActive,
    isOvertime,
    draftTrackId,
    draftIntention,
    startFocus,
    pauseOrResume,
    adjustPlannedMinutes,
    completeSession,
    resetIdle,
    notifyDataRefresh,
    formatClock,
  } = usePomodoro();

  const [parkText, setParkText] = useState('');
  const [parking, setParking] = useState(false);
  const [parkedBadge, setParkedBadge] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [savingFinish, setSavingFinish] = useState(false);

  const activeTrackId = isActive ? state.trackId : draftTrackId;
  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? tracks[0];
  const accentColor = state.mode === 'break'
    ? 'var(--bt-success)'
    : isOvertime
      ? 'var(--bt-warn)'
      : (activeTrack?.color ?? 'var(--bt-accent)');

  const progressRatio = isActive
    ? Math.min(1, elapsedSeconds / Math.max(1, state.plannedSeconds))
    : 0;
  const r = 24;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - progressRatio);

  const timeText = !isActive
    ? formatClock(state.plannedSeconds || 25 * 60)
    : isOvertime
      ? `+${formatClock(overtimeSeconds)}`
      : formatClock(remainingSeconds);

  const statusLabel = !isActive
    ? 'Ready to Focus'
    : state.mode === 'break'
      ? (state.paused ? 'Break Paused' : 'Rest Break')
      : isOvertime
        ? 'Flow Overtime'
        : state.paused
          ? 'Paused'
          : (activeTrack?.name ?? 'Focusing');

  const handlePark = async () => {
    const trimmed = parkText.trim();
    if (!trimmed || parking) return;
    setParking(true);
    try {
      await api.quickCapture({
        logicalDate,
        text: trimmed,
        trackId: activeTrack?.id ?? null,
        source: 'parking_lot',
        creditWritingWords: false,
      });
      setParkText('');
      setParkedBadge(true);
      if (soundEnabled) playMicroSound('check');
      onRefresh();
      notifyDataRefresh();
      window.setTimeout(() => setParkedBadge(false), 1800);
    } finally {
      setParking(false);
    }
  };

  const handleQuickFinish = async (outcome: FocusOutcome) => {
    setSavingFinish(true);
    try {
      await completeSession({
        outcome,
        reflection: '',
        startBreak: outcome !== 'blocked',
      });
      setFinishing(false);
      onCelebrate?.(activeTrack?.color);
    } finally {
      setSavingFinish(false);
    }
  };

  const handleOpenMain = () => {
    const desktop = getDesktopBridge();
    if (desktop) {
      void desktop.focusMainWindow();
    } else if (onFocusMainApp) {
      onFocusMainApp();
    } else if (window.opener && !window.opener.closed) {
      (window.opener as Window).focus();
    } else {
      window.open('/', 'braintrust_main')?.focus();
    }
  };

  const desktop = getDesktopBridge();
  const handleClose = onClose ?? (desktop ? () => { void desktop.closeMiniWindow(); } : undefined);

  return (
    <div className="min-h-screen h-full w-full flex flex-col justify-between gap-2.5 p-3.5 bt-app-bg text-[var(--bt-text)] select-none overflow-hidden">
      {/* Top Bar (draggable region for frameless Electron Mini Window) */}
      <div
        className="flex items-center justify-between gap-2"
        style={desktop ? ({ WebkitAppRegion: 'drag' } as React.CSSProperties) : undefined}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${isActive && !state.paused ? 'bt-pulse-dot' : ''}`}
            style={{ backgroundColor: accentColor }}
          />
          <span className="text-xs font-semibold truncate">{statusLabel}</span>
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          style={desktop ? ({ WebkitAppRegion: 'no-drag' } as React.CSSProperties) : undefined}
        >
          <button
            onClick={onToggleTheme}
            className="p-1.5 rounded-lg hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer transition-colors"
            title={theme === 'dark' ? 'Switch to White Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-600" />}
          </button>
          <button
            onClick={handleOpenMain}
            className="p-1.5 rounded-lg hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer transition-colors"
            title="Return to BrainTrust"
            aria-label="Return to BrainTrust"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          {handleClose && (
            <button
              onClick={handleClose}
              className="p-1.5 rounded-lg hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer transition-colors"
              title="Close mini window"
              aria-label="Close mini window"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Center Clock + Dial */}
      <div className="bt-card p-3 flex items-center gap-3.5 relative overflow-hidden">
        <div
          className={`pointer-events-none absolute -left-8 -top-8 w-28 h-28 rounded-full blur-2xl ${isActive && !state.paused ? 'bt-breathe' : 'opacity-25'}`}
          style={{ backgroundColor: `${accentColor}40` }}
        />

        <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
          <svg className="w-14 h-14 -rotate-90" viewBox="0 0 58 58">
            <circle cx="29" cy="29" r={r} fill="none" stroke="var(--bt-surface-2)" strokeWidth="5" />
            <circle
              cx="29"
              cy="29"
              r={r}
              fill="none"
              stroke={accentColor}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={isActive ? dashOffset : c * 0.25}
              className="transition-all duration-300"
            />
          </svg>
          {state.mode === 'break' ? (
            <Coffee className="w-4 h-4 absolute text-[var(--bt-success)]" />
          ) : (
            <span className="font-mono text-[10px] font-bold absolute" style={{ color: accentColor }}>
              {isActive ? `${Math.round(progressRatio * 100)}%` : 'GO'}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 relative">
          <div
            className="font-mono text-3xl font-bold tabular-nums leading-none tracking-tight"
            style={{ color: isOvertime ? 'var(--bt-warn)' : 'var(--bt-text)' }}
          >
            {timeText}
          </div>
          <div className="text-[11px] text-[var(--bt-text-muted)] truncate mt-1">
            {isActive
              ? (state.mode === 'break' ? 'Step away and recharge' : (state.intention || activeTrack?.name || 'Deep focus'))
              : (draftIntention || activeTrack?.name || 'Pick a sprint to start')}
          </div>
        </div>
      </div>

      {/* Controls Row */}
      {finishing ? (
        <div className="space-y-1.5 bt-page-in">
          <div className="flex items-center justify-between text-[11px] text-[var(--bt-text-muted)] px-0.5">
            <span>How did the block go?</span>
            <button
              onClick={() => setFinishing(false)}
              className="text-[var(--bt-text-faint)] hover:text-[var(--bt-text)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['hit', 'partial', 'blocked'] as FocusOutcome[]).map((outcome) => (
              <button
                key={outcome}
                disabled={savingFinish}
                onClick={() => void handleQuickFinish(outcome)}
                className="bt-btn bt-btn-ghost py-1.5 text-[11px] font-semibold"
              >
                {outcome === 'hit' ? 'Hit' : outcome === 'partial' ? 'Partial' : 'Stuck'}
              </button>
            ))}
          </div>
          <div className="text-[10px] text-[var(--bt-text-faint)] text-center">
            {Object.values(FOCUS_OUTCOME_LABELS).join(' · ')}
          </div>
        </div>
      ) : !isActive ? (
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_STARTS.map(({ preset, label }) => (
            <button
              key={preset}
              onClick={() => {
                if (!activeTrack) return;
                void startFocus({ trackId: activeTrack.id, preset, logicalDate });
              }}
              className="bt-btn bt-btn-primary py-2 text-xs font-mono"
            >
              <Play className="w-3 h-3 fill-current" />
              {label}
            </button>
          ))}
        </div>
      ) : state.mode === 'focus' ? (
        <div className="flex items-center gap-1.5">
          <button onClick={pauseOrResume} className="bt-btn bt-btn-ghost flex-1 py-1.5 text-xs">
            {state.paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            {state.paused ? 'Resume' : 'Pause'}
          </button>
          <button
            onClick={() => adjustPlannedMinutes(5)}
            className="bt-btn bt-btn-ghost px-2.5 py-1.5 text-xs font-mono"
            title="Add 5 minutes"
          >
            <Plus className="w-3 h-3" />5m
          </button>
          <button
            onClick={() => setFinishing(true)}
            className="bt-btn bt-btn-primary flex-1 py-1.5 text-xs"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Finish
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <button onClick={pauseOrResume} className="bt-btn bt-btn-ghost flex-1 py-1.5 text-xs">
            {state.paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            {state.paused ? 'Resume' : 'Pause'}
          </button>
          <button onClick={resetIdle} className="bt-btn bt-btn-primary flex-1 py-1.5 text-xs">
            <RotateCcw className="w-3.5 h-3.5" />
            Focus Again
          </button>
        </div>
      )}

      {/* Mini Distraction Parking Lot */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Inbox className="w-3 h-3 text-[var(--bt-text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={parkText}
            onChange={(e) => setParkText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handlePark();
            }}
            placeholder="Park a thought & Enter..."
            className="bt-input w-full pl-7 pr-2 py-1.5 text-[11px]"
          />
        </div>
        {parkedBadge ? (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--bt-success-soft)] text-[var(--bt-success)] text-[10px] font-semibold shrink-0">
            <Check className="w-3 h-3" /> Parked
          </span>
        ) : (
          <button
            onClick={() => void handlePark()}
            disabled={!parkText.trim() || parking}
            className="bt-btn bt-btn-ghost px-2.5 py-1.5 text-[11px] shrink-0"
          >
            Park
          </button>
        )}
      </div>
    </div>
  );
}
