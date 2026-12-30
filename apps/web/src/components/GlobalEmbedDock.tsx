import { MUSIC_PROVIDER_LABELS } from '@braintrust/shared';
import { ChevronDown, ChevronUp, ExternalLink, X } from 'lucide-react';
import { useMusic } from '../context/MusicContext.js';

export function GlobalEmbedDock({ hasPomodoroBar }: { hasPomodoroBar: boolean }) {
  const music = useMusic();
  const preset = music.activeEmbedPreset;

  if (!preset) return null;

  const bottomOffset = hasPomodoroBar ? '76px' : '16px';
  const minimized = music.embedMinimized;

  const dockStyle: React.CSSProperties = minimized
    ? {
        position: 'fixed',
        left: '-9999px',
        top: '0px',
        width: '360px',
        opacity: 0.01,
        pointerEvents: 'none',
        zIndex: -1,
      }
    : {
        position: 'fixed',
        right: '16px',
        bottom: bottomOffset,
        width: 'min(380px, calc(100vw - 2rem))',
        zIndex: 40,
      };

  const providerLabel = MUSIC_PROVIDER_LABELS[preset.provider];

  return (
    <>
      {/* Persistent player container kept mounted offscreen when minimized so playback never stops */}
      <div
        className="rounded-[12px] border border-[var(--bt-border-strong)] bg-[var(--bt-surface)] overflow-hidden"
        style={dockStyle}
        aria-hidden={minimized}
      >
        <div className="px-3.5 py-2.5 border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex items-center justify-between gap-2 text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] bt-pulse-dot shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate">{preset.name}</span>
            <span className="text-[var(--bt-text-muted)] shrink-0">· {providerLabel}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <a
              href={preset.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-[6px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] hover:bg-[var(--bt-surface)] transition-[background-color,color] duration-150"
              title="Open in app or browser"
              aria-label={`Open ${preset.name} in browser`}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => music.setEmbedMinimized(true)}
              className="p-1.5 rounded-[6px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] hover:bg-[var(--bt-surface)] cursor-pointer transition-[background-color,color] duration-150"
              title="Minimize player (keeps playing)"
              aria-label="Minimize player (keeps playing)"
            >
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={music.closeEmbed}
              className="p-1.5 rounded-[6px] text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] hover:bg-[var(--bt-surface)] cursor-pointer transition-[background-color,color] duration-150"
              title="Stop and close player"
              aria-label="Stop and close player"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {music.isOnline ? (
          <>
            <iframe
              key={preset.id}
              title={`${preset.name} (${providerLabel})`}
              src={preset.embedUrl}
              width="100%"
              height={preset.provider === 'youtube' ? 220 : 152}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="border-0 block bg-black/5"
            />
            {preset.provider === 'youtube' && (
              <div className="px-3.5 py-2 border-t border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex items-center justify-between gap-2 text-sm text-[var(--bt-text-muted)]">
                <span>Video blocked by owner?</span>
                <a
                  href={preset.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[var(--bt-accent)] hover:underline whitespace-nowrap"
                >
                  Open in browser
                </a>
              </div>
            )}
          </>
        ) : (
          <div className="p-6 text-center text-sm text-[var(--bt-text-muted)]">
            Offline right now. Reconnect to stream {providerLabel}, or switch to Local files or Soundscapes.
          </div>
        )}
      </div>

      {/* Compact restore pill shown while the embed stays active offscreen */}
      {minimized && (
        <div
          className="fixed right-4 z-40 flex items-center gap-2.5 px-3.5 py-2 bt-card bt-page-in max-w-[min(320px,calc(100vw-2rem))]"
          style={{
            bottom: bottomOffset,
            borderColor: 'var(--bt-border-strong)',
          }}
        >
          <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] bt-pulse-dot shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={() => music.setEmbedMinimized(false)}
            className="min-w-0 text-left flex-1 cursor-pointer hover:opacity-85 transition-opacity duration-150"
            title="Expand player"
          >
            <div className="text-sm font-semibold truncate">{preset.name}</div>
            <div className="text-sm text-[var(--bt-text-muted)] truncate">
              {providerLabel} · Playing
            </div>
          </button>
          <button
            type="button"
            onClick={() => music.setEmbedMinimized(false)}
            className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer transition-colors duration-150"
            title="Show player"
            aria-label="Show player"
          >
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={music.closeEmbed}
            className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer transition-colors duration-150"
            title="Stop and close player"
            aria-label="Stop and close player"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
