import { useEffect, useMemo, useRef, useState } from 'react';
import { countWords, type Track } from '@braintrust/shared';
import { CornerDownLeft, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api.js';

export function QuickCaptureModal({
  open,
  onClose,
  tracks,
  logicalDate,
  onCaptured,
}: {
  open: boolean;
  onClose: () => void;
  tracks: Track[];
  logicalDate: string;
  onCaptured: (message: string) => void;
}) {
  const [text, setText] = useState('');
  const [trackId, setTrackId] = useState<string>('');
  const [creditWriting, setCreditWriting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const wordCount = useMemo(() => countWords(text), [text]);
  const writingTrack = useMemo(
    () => tracks.find((t) => t.slug.includes('writing') || t.name.toLowerCase().includes('writing')),
    [tracks],
  );

  useEffect(() => {
    if (open) {
      setError(null);
      setTimeout(() => textareaRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const handleTrackChange = (nextId: string) => {
    setTrackId(nextId);
    if (writingTrack && nextId === writingTrack.id) {
      setCreditWriting(true);
    }
  };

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
        creditWritingWords: creditWriting,
      });
      setText('');
      setCreditWriting(false);
      onCaptured(
        res.creditedWords > 0
          ? `Captured & credited ${res.creditedWords} words to Writing!`
          : "Captured to Notes & Today's Daily Note.",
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
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bt-card shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--bt-border)]">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Sparkles className="w-4 h-4 text-[var(--bt-accent)]" />
            <span>Quick Capture</span>
            <span className="text-xs text-[var(--bt-text-faint)]">→ Notes & Daily Note</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-[var(--bt-text-muted)] hover:bg-[var(--bt-surface-2)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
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
            placeholder="Capture a CS idea, Data Science insight, writing paragraph, or task... Supports [[wikilinks]]."
            className="w-full bt-input px-3 py-2.5 text-sm resize-none leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={trackId}
                onChange={(e) => handleTrackChange(e.target.value)}
                className="bt-input px-2.5 py-1.5 text-xs"
              >
                <option value="">No track tag</option>
                {tracks.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>

              <label className="flex items-center gap-1.5 text-xs text-[var(--bt-text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={creditWriting}
                  onChange={(e) => setCreditWriting(e.target.checked)}
                  className="accent-[var(--bt-warn)]"
                />
                <span>Credit {wordCount}w to Writing</span>
              </label>
            </div>

            <span className="text-xs font-mono text-[var(--bt-text-faint)] tabular-nums">
              {wordCount} words
            </span>
          </div>

          {error && <p className="text-xs text-[var(--bt-danger)]">{error}</p>}
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--bt-surface-2)] border-t border-[var(--bt-border)]">
          <div className="flex items-center gap-2 text-xs text-[var(--bt-text-faint)]">
            <kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Enter</kbd>
            <span>to save</span>
            <kbd className="bt-kbd ml-2">Esc</kbd>
            <span>to close</span>
          </div>
          <button
            onClick={() => void handleSubmit()}
            disabled={!text.trim() || saving}
            className="bt-btn bt-btn-primary px-3 py-1.5 text-xs"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Capture'}
          </button>
        </div>
      </div>
    </div>
  );
}
