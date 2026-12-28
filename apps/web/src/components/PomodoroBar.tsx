import { CheckCircle2, Pause, Play, Timer, X } from 'lucide-react';
import type { Track } from '@braintrust/shared';
import { usePomodoro } from '../context/PomodoroContext.js';

export function PomodoroBar({
  tracks,
  onOpenFocus,
}: {
  tracks: Track[];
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
  const timeText = isOvertime ? `+${formatClock(overtimeSeconds)}` : formatClock(remainingSeconds);

  return (
    <div
      className="fixed bottom-4 right-4 z-40 flex items-center gap-3 px-4 py-2.5 bt-card shadow-2xl"
      style={{
        borderColor: isOvertime ? 'var(--bt-warn)' : (track?.color ?? 'var(--bt-accent)'),
      }}
    >
      <button
        onClick={onOpenFocus}
        className="flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity cursor-pointer"
        title="Open Focus Studio"
      >
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{
            backgroundColor: state.mode === 'break'
              ? 'var(--bt-success)'
              : isOvertime
                ? 'var(--bt-warn)'
                : (track?.color ?? 'var(--bt-accent)'),
          }}
        />
        <Timer className="w-4 h-4 text-[var(--bt-text-muted)]" />
        <span className="font-mono text-sm font-semibold tabular-nums" style={{ color: isOvertime ? 'var(--bt-warn)' : 'var(--bt-text)' }}>
          {timeText}
        </span>
        <span className="hidden sm:inline text-xs text-[var(--bt-text-muted)] max-w-[160px] truncate">
          {state.mode === 'break' ? 'Break' : (state.intention || track?.name || 'Focus')}
        </span>
      </button>

      <div className="flex items-center gap-1 pl-1 border-l border-[var(--bt-border)]">
        <button
          onClick={pauseOrResume}
          className="p-1.5 rounded-md hover:bg-[var(--bt-surface-2)] text-[var(--bt-text)] cursor-pointer"
          title={state.paused ? 'Resume' : 'Pause'}
        >
          {state.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
        </button>

        {state.mode === 'focus' ? (
          <button
            onClick={() => {
              openFinishLog();
              onOpenFocus();
            }}
            className="p-1.5 rounded-md hover:bg-[var(--bt-success-soft)] text-[var(--bt-success)] cursor-pointer"
            title="Finish & Log"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            onClick={resetIdle}
            className="p-1.5 rounded-md hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer"
            title="End Break"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
