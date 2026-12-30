import { useEffect, useMemo, useRef, useState } from 'react';
import { countWords, type Track } from '@braintrust/shared';
import { CornerDownLeft } from 'lucide-react';
import { api } from '../lib/api.js';
import { ModalDialog } from './ModalDialog.js';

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
      window.setTimeout(() => textareaRef.current?.focus(), 20);
    }
  }, [open]);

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
          ? `Captured and logged ${res.creditedWords} words.`
          : 'Captured to Notes and Daily Note.',
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture note');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Quick Capture"
      maxWidth="36rem"
      onClose={onClose}
      footer={(
        <>
          <div className="flex items-center gap-1.5 text-sm text-[var(--bt-text-muted)]">
            <kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Enter</kbd>
            <span>to save</span>
          </div>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!text.trim() || saving}
            className="bt-btn bt-btn-primary px-3.5 py-1.5 text-sm"
          >
            <CornerDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
            {saving ? 'Saving...' : 'Save Capture'}
          </button>
        </>
      )}
    >
      <div className="space-y-3">
        <label htmlFor="quick-capture-body" className="visually-hidden">
          Capture text
        </label>
        <textarea
          id="quick-capture-body"
          ref={textareaRef}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          rows={5}
          placeholder="Capture a note, idea, or task..."
          className="w-full bt-input px-3 py-2.5 text-base resize-none leading-relaxed"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {tracks.length > 0 && (
              <select
                aria-label="Track"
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
              <label className="flex items-center gap-2 text-sm text-[var(--bt-text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={creditWords}
                  onChange={(e) => setCreditWords(e.target.checked)}
                />
                <span>Log {wordCount}w to {wordCommitmentTitle}</span>
              </label>
            )}
          </div>

          <span className="text-sm text-[var(--bt-text-muted)] tabular-nums">
            {wordCount} words
          </span>
        </div>

        {error && (
          <p role="alert" className="text-sm text-[var(--bt-danger)]">
            {error}
          </p>
        )}
      </div>
    </ModalDialog>
  );
}
