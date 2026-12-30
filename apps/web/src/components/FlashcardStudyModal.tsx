import { useCallback, useEffect, useMemo, useState } from 'react';
import { computeNextSm2State, type Flashcard, type FlashcardRating } from '@braintrust/shared';
import { CheckCircle2, RotateCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { ModalDialog } from './ModalDialog.js';

const RATINGS: Array<{ id: FlashcardRating; label: string; keyHint: string; color: string; bg: string }> = [
  { id: 'again', label: 'Again', keyHint: '1', color: 'var(--bt-danger)', bg: 'var(--bt-danger-soft)' },
  { id: 'hard', label: 'Hard', keyHint: '2', color: 'var(--bt-warn)', bg: 'var(--bt-warn-soft)' },
  { id: 'good', label: 'Good', keyHint: '3', color: 'var(--bt-accent)', bg: 'var(--bt-accent-soft)' },
  { id: 'easy', label: 'Easy', keyHint: '4', color: 'var(--bt-success)', bg: 'var(--bt-success-soft)' },
];

export function FlashcardStudyModal({
  open,
  logicalDate,
  onClose,
  onReviewed,
}: {
  open: boolean;
  logicalDate: string;
  onClose: () => void;
  onReviewed: () => void;
}) {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [dueOnly, setDueOnly] = useState(true);
  const [loading, setLoading] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [index, setIndex] = useState(0);
  const [reviewedCount, setReviewedCount] = useState(0);

  const load = useCallback(async (onlyDue: boolean) => {
    setLoading(true);
    try {
      const list = await api.listFlashcards({ dueOnly: onlyDue });
      setCards(list);
      setIndex(0);
      setFlipped(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setReviewedCount(0);
    void load(dueOnly);
  }, [open, dueOnly, load]);

  const current = cards[index] ?? null;

  const previews = useMemo(() => {
    if (!current) return null;
    const base = {
      easeFactor: current.easeFactor,
      intervalDays: current.intervalDays,
      repetitions: current.repetitions,
    };
    return {
      again: computeNextSm2State(base, 'again', logicalDate).intervalDays,
      hard: computeNextSm2State(base, 'hard', logicalDate).intervalDays,
      good: computeNextSm2State(base, 'good', logicalDate).intervalDays,
      easy: computeNextSm2State(base, 'easy', logicalDate).intervalDays,
    };
  }, [current, logicalDate]);

  const handleRate = useCallback(async (rating: FlashcardRating) => {
    if (!current) return;
    await api.reviewFlashcard(current.id, { rating, logicalDate });
    setReviewedCount((c) => c + 1);
    setFlipped(false);
    setIndex((i) => i + 1);
    onReviewed();
  }, [current, logicalDate, onReviewed]);

  useEffect(() => {
    if (!open || !current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !flipped) {
        e.preventDefault();
        setFlipped(true);
        return;
      }
      if (flipped) {
        if (e.key === '1') void handleRate('again');
        else if (e.key === '2') void handleRate('hard');
        else if (e.key === '3') void handleRate('good');
        else if (e.key === '4') void handleRate('easy');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, current, flipped, handleRate]);

  return (
    <ModalDialog
      open={open}
      title="Flashcard Review"
      maxWidth="36rem"
      onClose={onClose}
      headerExtra={(
        <div className="flex items-center gap-2">
          <span className="text-sm text-[var(--bt-text-muted)] tabular-nums">{reviewedCount} done</span>
          <button
            type="button"
            onClick={() => setDueOnly((v) => !v)}
            className="bt-btn bt-btn-ghost px-2.5 py-1 text-sm"
          >
            {dueOnly ? 'Due Today' : 'All Cards'}
          </button>
        </div>
      )}
    >
      <div className="space-y-4">
        {loading ? (
          <div className="py-12 text-center text-sm text-[var(--bt-text-muted)]">Loading cards...</div>
        ) : !current ? (
          <div className="py-8 text-center space-y-3">
            <CheckCircle2 className="w-8 h-8 text-[var(--bt-accent)] mx-auto" aria-hidden="true" />
            <div className="text-base font-semibold">
              {dueOnly ? 'All caught up for today' : 'No flashcards yet'}
            </div>
            <p className="text-sm text-[var(--bt-text-muted)] max-w-sm mx-auto leading-relaxed">
              Add flashcards in any note using <code className="font-mono px-1 rounded bg-[var(--bt-surface-2)]">Term :: Definition</code> or adjacent <code className="font-mono px-1 rounded bg-[var(--bt-surface-2)]">Q:</code> / <code className="font-mono px-1 rounded bg-[var(--bt-surface-2)]">A:</code> lines, or type <code className="font-mono">/card</code>.
            </p>
            {dueOnly && (
              <button
                type="button"
                onClick={() => setDueOnly(false)}
                className="bt-btn bt-btn-ghost px-3.5 py-1.5 text-sm mx-auto"
              >
                Practice all cards
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-sm text-[var(--bt-text-muted)]">
              <span className="truncate">
                From <strong className="text-[var(--bt-text)] font-medium">{current.noteTitle}</strong>
              </span>
              <span className="tabular-nums shrink-0">{index + 1} / {cards.length}</span>
            </div>

            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="w-full min-h-[13rem] p-7 rounded-[16px] border border-[var(--bt-border-strong)] bg-[var(--bt-surface-2)] flex flex-col items-center justify-center text-center gap-3 cursor-pointer hover:border-[var(--bt-accent)] transition-[border-color,background-color] duration-150"
            >
              <span className="text-sm font-medium text-[var(--bt-text-muted)]">
                {flipped ? 'Answer' : 'Prompt (click or press Space)'}
              </span>
              <div className="bt-display text-[1.45rem] font-medium leading-snug">
                {flipped ? current.back : current.front}
              </div>
              {!flipped && (
                <span className="inline-flex items-center gap-1.5 text-sm text-[var(--bt-accent)] font-medium mt-1">
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" /> Reveal answer
                </span>
              )}
            </button>

            {flipped && previews && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {RATINGS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleRate(r.id)}
                    className="p-2.5 rounded-[8px] border text-center cursor-pointer transition-transform duration-100 active:scale-[0.98]"
                    style={{
                      borderColor: r.color,
                      backgroundColor: r.bg,
                      color: r.color,
                    }}
                  >
                    <div className="text-sm font-bold">{r.label}</div>
                    <div className="text-sm tabular-nums opacity-90 mt-0.5">
                      {previews[r.id]}d · {r.keyHint}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </ModalDialog>
  );
}
