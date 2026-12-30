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
  const accentColor = isOvertime && state.mode === 'focus'
    ? 'var(--bt-warn)'
    : 'var(--bt-accent)';
  const timeText = isOvertime ? `+${formatClock(overtimeSeconds)}` : formatClock(remainingSeconds);

  return (
    <div
      className="fixed bottom-4 right-4 z-40 flex items-center gap-3 px-4 py-2.5 bt-card bt-page-in"
      style={{
        borderColor: 'var(--bt-border-strong)',
      }}
    >
      <button
        type="button"
        onClick={onOpenFocus}
        className="flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity duration-150 cursor-pointer"
        title="Open Focus Timer"
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${state.paused ? '' : 'bt-pulse-dot'}`}
          style={{ backgroundColor: accentColor }}
          aria-hidden="true"
        />
        <Timer className="w-4 h-4 text-[var(--bt-text-muted)]" aria-hidden="true" />
        <span
          className="text-base font-bold tabular-nums tracking-[-0.01em]"
          style={{ color: isOvertime && state.mode === 'focus' ? 'var(--bt-warn)' : 'var(--bt-text)' }}
        >
          {timeText}
        </span>
        <span className="hidden sm:inline text-sm text-[var(--bt-text-muted)] max-w-[10rem] truncate">
          {state.mode === 'break' ? 'Break' : (state.intention || track?.name || 'Focus')}
        </span>
      </button>

      <div className="flex items-center gap-1 pl-2.5 border-l border-[var(--bt-border)]">
        <button
          type="button"
          onClick={pauseOrResume}
          className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface-2)] text-[var(--bt-text)] cursor-pointer transition-colors duration-150"
          title={state.paused ? 'Resume timer' : 'Pause timer'}
          aria-label={state.paused ? 'Resume timer' : 'Pause timer'}
        >
          {state.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleMiniWindow}
          className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface-2)] cursor-pointer transition-colors duration-150"
          style={{ color: isMiniOpen ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
          title={isMiniOpen ? 'Close Mini Window' : 'Pop out Mini Timer'}
          aria-label={isMiniOpen ? 'Close Mini Timer window' : 'Pop out Mini Timer window'}
        >
          <PictureInPicture2 className="w-4 h-4" />
        </button>

        {state.mode === 'focus' ? (
          <button
            type="button"
            onClick={() => {
              openFinishLog();
              onOpenFocus();
            }}
            className="p-1.5 rounded-[6px] hover:bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] cursor-pointer transition-colors duration-150"
            title="Finish and log session"
            aria-label="Finish and log session"
          >
            <CheckCircle2 className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={resetIdle}
            className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer transition-colors duration-150"
            title="End break"
            aria-label="End break"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
