import { useCallback, useEffect, useRef, useState } from 'react';
import {
  formatShortDate,
  type PublicShareSummary,
  type SharedSnapshotRecord,
} from '@braintrust/shared';
import { Check, Copy, ExternalLink, Link2, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { ModalDialog } from './ModalDialog.js';

function legacyCopyText(text: string): boolean {
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    prevFocus?.focus({ preventScroll: true });
  }
}

function formatShareText(summary: PublicShareSummary): string {
  const hours = (summary.totalFocusMinutes / 60).toFixed(1);
  const lines = [
    `${summary.displayName}: Weekly Progress (${formatShortDate(summary.weekStart)} to ${formatShortDate(summary.weekEnd)})`,
    `Focus: ${summary.totalFocusMinutes}m (${hours}h) across ${summary.sessionsCompleted} ${summary.sessionsCompleted === 1 ? 'session' : 'sessions'}`,
    `Consistency: ${summary.overallCompletionRate}%`,
  ];
  if (summary.wordsLogged > 0) {
    lines.push(`Words logged: ${summary.wordsLogged.toLocaleString()}`);
  }
  if (summary.activeStreaks.length > 0) {
    lines.push('');
    lines.push('Active Streaks:');
    for (const s of summary.activeStreaks) {
      lines.push(`- ${s.commitmentTitle} (${s.trackName}): ${s.currentStreak}d current (best ${s.longestStreak}d)`);
    }
  }
  return lines.join('\n');
}

function CopyFeedbackButton({
  label,
  copiedAriaLabel,
  getText,
  onAfterCopy,
}: {
  label: string;
  copiedAriaLabel: string;
  getText: () => string;
  onAfterCopy?: (ok: boolean) => void;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [announcement, setAnnouncement] = useState('');
  const timerRef = useRef<number | null>(null);
  const lastMsgRef = useRef('');

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    const text = getText();
    if (!text) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopyText(text);
    }

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    let msg = ok ? 'Copied' : 'Copy failed';
    if (msg === lastMsgRef.current) msg += '\u00A0';
    lastMsgRef.current = msg;

    setState(ok ? 'copied' : 'failed');
    setAnnouncement('');
    window.requestAnimationFrame(() => setAnnouncement(msg));
    onAfterCopy?.(ok);

    timerRef.current = window.setTimeout(() => {
      setState('idle');
      setAnnouncement('');
    }, 2000);
  };

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={copiedAriaLabel}
        data-copied={state === 'copied' ? '' : undefined}
        data-failed={state === 'failed' ? '' : undefined}
        className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm min-w-[2.25rem] min-h-[2.25rem]"
      >
        {state === 'copied' ? (
          <Check className="w-3.5 h-3.5 text-[var(--bt-accent)]" aria-hidden="true" />
        ) : (
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>{state === 'copied' ? 'Copied' : state === 'failed' ? 'Failed' : label}</span>
      </button>
      <span
        role="status"
        className="visually-hidden"
        style={{ opacity: announcement ? 1 : 0 }}
      >
        {announcement}
      </span>
    </span>
  );
}

export function ShareProgressModal({
  open,
  weekStart,
  cloudSyncUrl,
  onClose,
  onToast,
}: {
  open: boolean;
  weekStart?: string;
  cloudSyncUrl?: string;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const [summary, setSummary] = useState<PublicShareSummary | null>(null);
  const [snapshots, setSnapshots] = useState<SharedSnapshotRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [preview, list] = await Promise.all([
        api.getSharePreview(weekStart),
        api.listShareSnapshots(),
      ]);
      setSummary(preview);
      setSnapshots(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load share preview.');
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [open, load]);

  const baseOrigin = (cloudSyncUrl?.trim() || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');

  const handleCreateSnapshot = async () => {
    setCreating(true);
    setError(null);
    try {
      const created = await api.createShareSnapshot({
        weekStart: summary?.weekStart ?? weekStart,
      });
      setSnapshots((prev) => [created, ...prev]);
      onToast('Created privacy-safe share link.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create share link.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await api.revokeShareSnapshot(id);
      setSnapshots((prev) => prev.filter((item) => item.id !== id));
      onToast('Revoked share link.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke share link.');
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Share Weekly Progress"
      maxWidth="36rem"
      onClose={onClose}
      footer={summary ? (
        <>
          <CopyFeedbackButton
            label="Copy Summary"
            copiedAriaLabel="Copy weekly progress summary"
            getText={() => formatShareText(summary)}
            onAfterCopy={(ok) => onToast(ok ? 'Copied weekly summary.' : 'Could not copy summary.')}
          />
          <button
            type="button"
            onClick={() => void handleCreateSnapshot()}
            disabled={creating}
            className="bt-btn bt-btn-primary px-4 py-2 text-sm"
          >
            <Link2 className="w-4 h-4" aria-hidden="true" />
            {creating ? 'Creating...' : 'Create Share Link'}
          </button>
        </>
      ) : undefined}
    >
      <div className="space-y-5">
        {loading ? (
          <p className="text-sm text-[var(--bt-text-muted)] py-6 text-center">Loading weekly summary...</p>
        ) : error ? (
          <p role="alert" className="text-sm text-[var(--bt-danger)] bg-[var(--bt-danger-soft)] px-3 py-2 rounded-[10px]">
            {error}
          </p>
        ) : summary ? (
          <>
            {/* Live Preview Card */}
            <div className="bt-card-subtle p-4 space-y-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="bt-display text-[1.25rem] font-medium leading-tight">{summary.displayName}</h2>
                  <div className="text-sm text-[var(--bt-text-muted)] tabular-nums">
                    {formatShortDate(summary.weekStart)} to {formatShortDate(summary.weekEnd)}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-lg font-bold text-[var(--bt-accent)]">{summary.overallCompletionRate}%</div>
                  <div className="text-sm text-[var(--bt-text-muted)]">{summary.totalFocusMinutes}m focus</div>
                </div>
              </div>

              {summary.trackBalance.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--bt-border)]">
                  {summary.trackBalance.map((t) => {
                    const pct = t.plannedMinutes > 0
                      ? Math.min(100, Math.round((t.actualFocusMinutes / t.plannedMinutes) * 100))
                      : 0;
                    return (
                      <div key={t.trackName} className="space-y-1">
                        <div className="flex items-center justify-between text-sm gap-2">
                          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t.color }} aria-hidden="true" />
                            <span className="truncate">{t.trackName}</span>
                          </span>
                          <span className="tabular-nums text-[var(--bt-text-muted)] shrink-0">
                            {t.actualFocusMinutes}m / {t.plannedMinutes}m
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--bt-border)] overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: t.color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-[var(--bt-border)] flex items-start gap-2 text-sm text-[var(--bt-text-muted)]">
                <ShieldCheck className="w-4 h-4 text-[var(--bt-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Private notes, daily logs, captures, and reflections are never included.</span>
              </div>
            </div>

            {/* Active Share Links */}
            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-[var(--bt-text-muted)]">
                Active Share Links ({snapshots.length})
              </div>
              {snapshots.length === 0 ? (
                <p className="text-sm text-[var(--bt-text-muted)]">
                  No active links yet. Create one to share a read-only snapshot of this week.
                </p>
              ) : (
                <div className="divide-y divide-[var(--bt-border)] border border-[var(--bt-border)] rounded-[12px] overflow-hidden">
                  {snapshots.map((snap) => {
                    const shareUrl = `${baseOrigin}${snap.sharePath}`;
                    return (
                      <div key={snap.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[var(--bt-surface-2)]">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate">{snap.title}</div>
                          <div className="text-sm font-mono text-[var(--bt-text-muted)] truncate">{snap.sharePath}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <CopyFeedbackButton
                            label="Copy"
                            copiedAriaLabel={`Copy link for ${snap.title}`}
                            getText={() => shareUrl}
                          />
                          <a
                            href={snap.sharePath}
                            target="_blank"
                            rel="noreferrer"
                            className="bt-btn bt-btn-ghost p-2"
                            aria-label={`Open ${snap.title}`}
                            title="Preview shared card"
                          >
                            <ExternalLink className="w-4 h-4" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleRevoke(snap.id)}
                            className="bt-btn bt-btn-ghost p-2 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)]"
                            aria-label={`Revoke ${snap.title}`}
                            title="Revoke link"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </ModalDialog>
  );
}
