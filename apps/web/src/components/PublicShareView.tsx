import { useEffect, useState } from 'react';
import {
  formatShortDate,
  type PublicSharedSnapshotResponse,
  type Theme,
} from '@braintrust/shared';
import { Moon, ShieldCheck, Sun } from 'lucide-react';
import { api } from '../lib/api.js';

export function PublicShareView({
  slug,
  theme,
  onToggleTheme,
}: {
  slug: string;
  theme: Theme;
  onToggleTheme: (next?: Theme) => void;
}) {
  const [data, setData] = useState<PublicSharedSnapshotResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.getPublicShareSnapshot(slug)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'This share link is unavailable or revoked.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return (
    <div className="min-h-screen flex flex-col justify-between p-5 sm:p-8 bt-app-bg text-[var(--bt-text)]">
      <header className="w-full max-w-3xl mx-auto flex items-center justify-between gap-3">
        <a href="/" className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-[10px] bg-[var(--bt-surface)] border border-[var(--bt-border)] shrink-0">
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-[5px]" />
          </div>
          <span className="bt-display text-[1.35rem] font-medium tracking-[-0.02em] leading-none">
            BrainTrust
          </span>
        </a>
        <button
          type="button"
          onClick={() => onToggleTheme()}
          className="bt-btn bt-btn-ghost p-2 rounded-full"
          aria-label="Toggle Light or Dark Mode"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
        </button>
      </header>

      <main className="w-full max-w-2xl mx-auto my-8 bt-page-in">
        {loading ? (
          <div className="bt-card-elevated p-10 text-center text-base text-[var(--bt-text-muted)]">
            Loading shared progress...
          </div>
        ) : error || !data ? (
          <div className="bt-card-elevated p-10 text-center space-y-3">
            <h1 className="bt-display text-[1.75rem] font-medium">Share link unavailable</h1>
            <p className="text-base text-[var(--bt-text-muted)]">{error ?? 'This snapshot may have been revoked.'}</p>
            <a href="/" className="bt-btn bt-btn-primary px-5 py-2 text-sm inline-flex">
              Open BrainTrust
            </a>
          </div>
        ) : (
          <article className="bt-card-elevated p-6 sm:p-8 space-y-6">
            <header className="pb-5 border-b border-[var(--bt-border)] space-y-2">
              <h1 className="bt-display text-[clamp(1.85rem,1.45rem+1.2vw,2.45rem)] leading-[1.1] font-medium tracking-[-0.025em]">
                {data.summary.displayName}
              </h1>
              <p className="text-sm text-[var(--bt-text-muted)] tabular-nums">
                {data.title} · {formatShortDate(data.summary.weekStart)} to {formatShortDate(data.summary.weekEnd)}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--bt-text-muted)] pt-1">
                <span>
                  <strong className="text-[var(--bt-text)] font-semibold tabular-nums">{data.summary.overallCompletionRate}%</strong> consistency
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-[var(--bt-text)] font-semibold tabular-nums">{data.summary.totalFocusMinutes}m</strong> focus
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-[var(--bt-text)] font-semibold tabular-nums">{data.summary.sessionsCompleted}</strong> {data.summary.sessionsCompleted === 1 ? 'session' : 'sessions'}
                </span>
                {data.summary.wordsLogged > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-[var(--bt-text)] font-semibold tabular-nums">{data.summary.wordsLogged.toLocaleString()}</strong> words
                    </span>
                  </>
                )}
              </div>
            </header>

            {data.summary.trackBalance.length > 0 && (
              <section className="space-y-3">
                <h2 className="bt-display text-[1.25rem] font-medium">Track Balance</h2>
                <div className="divide-y divide-[var(--bt-border)]">
                  {data.summary.trackBalance.map((t) => {
                    const pct = t.plannedMinutes > 0
                      ? Math.min(100, Math.round((t.actualFocusMinutes / t.plannedMinutes) * 100))
                      : 0;
                    return (
                      <div key={t.trackName} className="py-3 space-y-1.5">
                        <div className="flex items-center justify-between text-sm gap-2">
                          <span className="inline-flex items-center gap-2 text-base font-medium min-w-0 truncate">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t.color }} aria-hidden="true" />
                            <span className="truncate">{t.trackName}</span>
                          </span>
                          <span className="tabular-nums text-[var(--bt-text-muted)] shrink-0">
                            <strong className="text-[var(--bt-text)]">{t.actualFocusMinutes}m</strong> / {t.plannedMinutes}m ({t.completionRate}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: t.color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {data.summary.activeStreaks.length > 0 && (
              <section className="space-y-3 pt-2 border-t border-[var(--bt-border)]">
                <h2 className="bt-display text-[1.25rem] font-medium">Active Streaks</h2>
                <div className="divide-y divide-[var(--bt-border)]">
                  {data.summary.activeStreaks.map((s) => (
                    <div key={`${s.trackName}-${s.commitmentTitle}`} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} aria-hidden="true" />
                        <span className="text-base font-medium truncate">{s.commitmentTitle}</span>
                        <span className="text-[var(--bt-text-muted)] hidden sm:inline truncate">{s.trackName}</span>
                      </div>
                      <span className="tabular-nums text-[var(--bt-text-muted)] shrink-0">
                        <strong className="text-[var(--bt-text)]">{s.currentStreak}d</strong> · best {s.longestStreak}d
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </article>
        )}
      </main>

      <footer className="w-full max-w-3xl mx-auto text-center text-sm text-[var(--bt-text-muted)] flex items-center justify-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[var(--bt-accent)] shrink-0" aria-hidden="true" />
        <span>Privacy-safe summary. Personal notes, daily logs, and reflections are excluded.</span>
      </footer>
    </div>
  );
}
