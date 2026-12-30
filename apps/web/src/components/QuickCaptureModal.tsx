import { useEffect, useMemo, useRef, useState } from 'react';
import { countWords, type Track } from '@braintrust/shared';
import { CornerDownLeft, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api.js';

export function QuickCaptureModal({
  open,
  onClose,
  tracks,
  wordCommitmentTitle,
  logicalDate,
  onCaptured,
}: {
  open: boolean;
  onClose: () => void;
  tracks: Track[];
  wordCommitmentTitle?: string | null;
  logicalDate: string;
  onCaptured: (message: string) => void;
}) {
  const [text, setText] = useState('');
  const [trackId, setTrackId] = useState<string>('');
  const [creditWords, setCreditWords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const wordCount = useMemo(() => countWords(text), [text]);

  useEffect(() => {
    if (open) {
      setError(null);
      setTimeout(() => textareaRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async () => {
    if (!text.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.quickCapture({
        logicalDate,
        text: text.trim(),
        trackId: trackId || null,
        source: 'quick_capture',
        creditWritingWords: Boolean(wordCommitmentTitle && creditWords),
      });
      setText('');
      setCreditWords(false);
      onCaptured(
        res.creditedWords > 0
          ? `Captured & logged ${res.creditedWords} words.`
          : 'Captured to Notes & Daily Note.',
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture note');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bt-card overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--bt-border)]">
          <div className="flex items-center gap-2 text-base font-semibold">
            <Sparkles className="w-4 h-4 text-[var(--bt-accent)]" />
            <span>Quick Capture</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-[8px] text-[var(--bt-text-muted)] hover:bg-[var(--bt-surface-2)] cursor-pointer"
            aria-label="Close capture modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSubmit();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            rows={5}
            placeholder="Capture a note, idea, or task..."
            className="w-full bt-input px-3 py-2.5 text-base resize-none leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {tracks.length > 0 && (
                <select
                  value={trackId}
                  onChange={(e) => setTrackId(e.target.value)}
                  className="bt-input px-2.5 py-1.5 text-sm"
                >
                  <option value="">No track</option>
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              )}

              {wordCommitmentTitle && (
                <label className="flex items-center gap-1.5 text-sm text-[var(--bt-text-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={creditWords}
                    onChange={(e) => setCreditWords(e.target.checked)}
                    className="accent-[var(--bt-accent)]"
                  />
                  <span>Log {wordCount}w to {wordCommitmentTitle}</span>
                </label>
              )}
            </div>

            <span className="text-sm font-mono text-[var(--bt-text-muted)] tabular-nums">
              {wordCount} words
            </span>
          </div>

          {error && <p className="text-sm text-[var(--bt-danger)]">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[var(--bt-surface-2)] border-t border-[var(--bt-border)]">
          <div className="flex items-center gap-1.5 text-sm text-[var(--bt-text-muted)]">
            <kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Enter</kbd>
            <span>to save</span>
          </div>
          <button
            onClick={() => void handleSubmit()}
            disabled={!text.trim() || saving}
            className="bt-btn bt-btn-primary px-3 py-1.5 text-sm"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Capture'}
          </button>
        </div>
      </div>
    </div>
  );
}
