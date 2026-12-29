import { useCallback, useEffect, useMemo, useState } from 'react';
import { computeNextSm2State, type Flashcard, type FlashcardRating } from '@braintrust/shared';
import { Brain, CheckCircle2, RotateCw, X } from 'lucide-react';
import { api } from '../lib/api.js';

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
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (!current) return;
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
  }, [open, current, flipped, onClose, handleRate]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
      <div className="bt-card w-full max-w-xl overflow-hidden bt-page-in" style={{ boxShadow: 'var(--bt-shadow-pop)' }}>
        <div className="px-5 py-3.5 border-b border-[var(--bt-border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-[var(--bt-accent)]" />
            <span className="text-sm font-bold">Spaced-Repetition Review</span>
            <span className="text-[11px] font-mono text-[var(--bt-text-faint)]">
              {reviewedCount} done
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setDueOnly((v) => !v)}
              className="bt-btn bt-btn-ghost px-2.5 py-1 text-[11px]"
            >
              {dueOnly ? 'Due Today' : 'All Cards'}
            </button>
            <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-faint)] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-xs text-[var(--bt-text-faint)]">Loading cards...</div>
          ) : !current ? (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-[var(--bt-success)] mx-auto" />
              <div className="text-sm font-semibold">
                {dueOnly ? 'All caught up for today!' : 'No flashcards extracted yet'}
              </div>
              <p className="text-xs text-[var(--bt-text-muted)] max-w-sm mx-auto leading-relaxed">
                Add flashcards anywhere inside your notes using <code className="font-mono px-1 rounded bg-[var(--bt-surface-2)]">Term :: Definition</code> or adjacent <code className="font-mono px-1 rounded bg-[var(--bt-surface-2)]">Q:</code> / <code className="font-mono px-1 rounded bg-[var(--bt-surface-2)]">A:</code> lines (or type <code className="font-mono">/card</code>).
              </p>
              {dueOnly && (
                <button onClick={() => setDueOnly(false)} className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs">
                  Practice all cards anyway
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-[11px] text-[var(--bt-text-faint)]">
                <span>From: <strong className="text-[var(--bt-text-muted)]">{current.noteTitle}</strong></span>
                <span className="font-mono">{index + 1} / {cards.length}</span>
              </div>

              <button
                onClick={() => setFlipped((f) => !f)}
                className="w-full min-h-[190px] p-6 rounded-2xl border border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex flex-col items-center justify-center text-center gap-3 cursor-pointer hover:border-[var(--bt-accent)] transition-all"
              >
                <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bt-text-faint)]">
                  {flipped ? 'Answer' : 'Prompt (click or press Space)'}
                </span>
                <div className="text-base sm:text-lg font-semibold leading-relaxed">
                  {flipped ? current.back : current.front}
                </div>
                {!flipped && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--bt-accent)] font-medium mt-1">
                    <RotateCw className="w-3 h-3" /> Reveal Answer
                  </span>
                )}
              </button>

              {flipped && previews && (
                <div className="grid grid-cols-4 gap-2">
                  {RATINGS.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => void handleRate(r.id)}
                      className="p-2.5 rounded-xl border text-center cursor-pointer transition-transform active:scale-95"
                      style={{
                        borderColor: r.color,
                        backgroundColor: r.bg,
                        color: r.color,
                      }}
                    >
                      <div className="text-xs font-bold">{r.label}</div>
                      <div className="text-[10px] font-mono opacity-85 mt-0.5">
                        {previews[r.id]}d · [{r.keyHint}]
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
