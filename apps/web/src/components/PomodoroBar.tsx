import { CheckCircle2, Pause, PictureInPicture2, Play, Timer, X } from 'lucide-react';
import type { Track } from '@braintrust/shared';
import { usePomodoro } from '../context/PomodoroContext.js';

export function PomodoroBar({
  tracks,
  isMiniOpen,
  onToggleMiniWindow,
  onOpenFocus,
}: {
  tracks: Track[];
  isMiniOpen: boolean;
  onToggleMiniWindow: () => void;
  onOpenFocus: () => void;
}) {
  const {
    state,
    isActive,
    isOvertime,
    remainingSeconds,
    overtimeSeconds,
    pauseOrResume,
    openFinishLog,
    resetIdle,
    formatClock,
  } = usePomodoro();

  if (!isActive) return null;

  const track = tracks.find((t) => t.id === state.trackId);
  const accentColor = state.mode === 'break'
    ? 'var(--bt-success)'
    : isOvertime
      ? 'var(--bt-warn)'
      : (track?.color ?? 'var(--bt-accent)');
  const timeText = isOvertime ? `+${formatClock(overtimeSeconds)}` : formatClock(remainingSeconds);

  return (
    <div
      className="fixed bottom-4 right-4 z-40 flex items-center gap-3 px-4 py-2.5 bt-card bt-glass bt-page-in"
      style={{
        borderColor: accentColor,
        boxShadow: `0 12px 32px -10px ${accentColor}55, var(--bt-shadow-pop)`,
      }}
    >
      <button
        onClick={onOpenFocus}
        className="flex items-center gap-2.5 text-left hover:opacity-90 transition-opacity cursor-pointer"
        title="Open Focus Studio"
      >
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${state.paused ? '' : 'bt-pulse-dot'}`}
          style={{ backgroundColor: accentColor }}
        />
        <Timer className="w-4 h-4 text-[var(--bt-text-muted)]" />
        <span
          className="font-mono text-sm font-bold tabular-nums"
          style={{ color: isOvertime ? 'var(--bt-warn)' : 'var(--bt-text)' }}
        >
          {timeText}
        </span>
        <span className="hidden sm:inline text-xs text-[var(--bt-text-muted)] max-w-[160px] truncate">
          {state.mode === 'break' ? 'Break' : (state.intention || track?.name || 'Focus')}
        </span>
      </button>

      <div className="flex items-center gap-1 pl-2 border-l border-[var(--bt-border)]">
        <button
          onClick={pauseOrResume}
          className="p-1.5 rounded-lg hover:bg-[var(--bt-surface-2)] text-[var(--bt-text)] cursor-pointer transition-colors"
          title={state.paused ? 'Resume' : 'Pause'}
        >
          {state.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
        </button>

        <button
          onClick={onToggleMiniWindow}
          className="p-1.5 rounded-lg hover:bg-[var(--bt-surface-2)] cursor-pointer transition-colors"
          style={{ color: isMiniOpen ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
          title={isMiniOpen ? 'Close Mini Window' : 'Pop out always-on-top Mini Timer'}
          aria-label="Toggle Mini Timer window"
        >
          <PictureInPicture2 className="w-3.5 h-3.5" />
        </button>

        {state.mode === 'focus' ? (
          <button
            onClick={() => {
              openFinishLog();
              onOpenFocus();
            }}
            className="p-1.5 rounded-lg hover:bg-[var(--bt-success-soft)] text-[var(--bt-success)] cursor-pointer transition-colors"
            title="Finish & Log"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            onClick={resetIdle}
            className="p-1.5 rounded-lg hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer transition-colors"
            title="End Break"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
