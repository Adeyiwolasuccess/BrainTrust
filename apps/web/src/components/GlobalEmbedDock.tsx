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
        boxShadow: 'var(--bt-shadow-pop)',
      };

  return (
    <>
      {/* Persistent player container — kept mounted offscreen when minimized so playback never stops */}
      <div
        className="rounded-2xl border border-[var(--bt-border)] bg-[var(--bt-surface)] overflow-hidden"
        style={dockStyle}
        aria-hidden={minimized}
      >
        <div className="px-3 py-2 border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] bt-pulse-dot shrink-0" />
            <span className="font-semibold truncate">{preset.name}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] font-medium shrink-0">
              {MUSIC_PROVIDER_LABELS[preset.provider]}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <a
              href={preset.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="p-1 rounded-md text-[var(--bt-text-faint)] hover:text-[var(--bt-text)] hover:bg-[var(--bt-surface)] transition-colors"
              title="Open in app / browser"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              onClick={() => music.setEmbedMinimized(true)}
              className="p-1 rounded-md text-[var(--bt-text-faint)] hover:text-[var(--bt-text)] hover:bg-[var(--bt-surface)] cursor-pointer transition-colors"
              title="Minimize player (keeps playing)"
              aria-label="Minimize player (keeps playing)"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={music.closeEmbed}
              className="p-1 rounded-md text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] hover:bg-[var(--bt-surface)] cursor-pointer transition-colors"
              title="Stop & close player"
              aria-label="Stop and close player"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {music.isOnline ? (
          <iframe
            key={preset.id}
            title={preset.name}
            src={preset.embedUrl}
            width="100%"
            height={preset.provider === 'youtube' ? 220 : 152}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="border-0 block bg-black/5"
          />
        ) : (
          <div className="p-6 text-center text-xs text-[var(--bt-text-muted)]">
            Offline — reconnect to stream {MUSIC_PROVIDER_LABELS[preset.provider]}, or switch to <strong>Local</strong> / <strong>Soundscapes</strong>.
          </div>
        )}
      </div>

      {/* Compact restore pill shown while the embed stays active offscreen */}
      {minimized && (
        <div
          className="fixed right-4 z-40 flex items-center gap-2.5 px-3.5 py-2 bt-card bt-glass bt-page-in max-w-[min(320px,calc(100vw-2rem))]"
          style={{
            bottom: bottomOffset,
            borderColor: 'var(--bt-accent)',
            boxShadow: 'var(--bt-shadow-pop)',
          }}
        >
          <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] bt-pulse-dot shrink-0" />
          <button
            onClick={() => music.setEmbedMinimized(false)}
            className="min-w-0 text-left flex-1 cursor-pointer hover:opacity-85 transition-opacity"
            title="Expand player"
          >
            <div className="text-xs font-semibold truncate">{preset.name}</div>
            <div className="text-[10px] text-[var(--bt-text-faint)] truncate">
              {MUSIC_PROVIDER_LABELS[preset.provider]} · Playing
            </div>
          </button>
          <button
            onClick={() => music.setEmbedMinimized(false)}
            className="p-1 rounded-md hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer transition-colors"
            title="Show player"
            aria-label="Show player"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={music.closeEmbed}
            className="p-1 rounded-md hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] cursor-pointer transition-colors"
            title="Stop & close player"
            aria-label="Stop and close player"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
