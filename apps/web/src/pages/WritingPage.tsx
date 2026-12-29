import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  countWords,
  WRITING_STAGE_LABELS,
  WRITING_STAGE_ORDER,
  type Note,
  type TodayResponse,
  type WritingStage,
} from '@braintrust/shared';
import {
  ArrowLeft,
  ArrowRight,
  Columns2,
  Eye,
  Feather,
  LayoutGrid,
  List,
  PenLine,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { RichMarkdownEditor } from '../components/RichMarkdownEditor.js';
import { usePomodoro } from '../context/PomodoroContext.js';
import { api } from '../lib/api.js';
import { playMicroSound, primeAudio } from '../lib/sound.js';

const STAGE_COLORS: Record<WritingStage, string> = {
  idea: '#94a3b8',
  outline: '#6366f1',
  draft: '#f59e0b',
  editing: '#ec4899',
  published: '#10b981',
};

const TARGET_PRESETS = [500, 1000, 1500, 2500];

export function WritingPage({
  data,
  onRefresh,
  onGoToFocus,
  onToast,
  onCelebrate,
}: {
  data: TodayResponse;
  onRefresh: () => void;
  onGoToFocus: () => void;
  onToast: (message: string) => void;
  onCelebrate: (color?: string) => void;
}) {
  const { startFocus } = usePomodoro();
  const [drafts, setDrafts] = useState<Note[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [listMode, setListMode] = useState<'board' | 'table'>('board');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'write' | 'split' | 'preview'>('split');
  const [titleDraft, setTitleDraft] = useState('');
  const [stageDraft, setStageDraft] = useState<WritingStage>('idea');
  const [targetDraft, setTargetDraft] = useState('1000');
  const [bodyDraft, setBodyDraft] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [recentDelta, setRecentDelta] = useState<number>(0);

  const writingTrack = useMemo(
    () => data.tracks.find((t) => t.slug.includes('writing') || t.name.toLowerCase().includes('writing')) ?? data.tracks[0],
    [data.tracks],
  );
  const writingCommitment = useMemo(
    () => data.commitments.find((c) => c.commitment.metricUnit === 'words'),
    [data.commitments],
  );

  const loadDrafts = useCallback(async () => {
    const [w, all] = await Promise.all([
      api.listNotes({ type: 'writing_draft' }),
      api.listNotes(),
    ]);
    setDrafts(w);
    setAllNotes(all);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  const openPiece = (note: Note) => {
    setEditingId(note.id);
    setTitleDraft(note.title);
    setStageDraft(note.writingStage ?? 'idea');
    setTargetDraft(String(note.wordTarget ?? 1000));
    setBodyDraft(note.body);
    setDirty(false);
    setSaveState('saved');
    setRecentDelta(0);
  };

  const persistPiece = useCallback(async (overrideBody?: string, silent = false) => {
    if (!editingId) return;
    setSaveState('saving');
    try {
      const targetNum = Number(targetDraft);
      const updated = await api.updateNote(editingId, {
        title: titleDraft.trim() || 'Untitled Essay',
        writingStage: stageDraft,
        wordTarget: Number.isFinite(targetNum) && targetNum > 0 ? Math.round(targetNum) : 1000,
        body: overrideBody ?? bodyDraft,
        creditWordDelta: true,
      });
      setDirty(false);
      setSaveState('saved');
      if (updated.creditedWordsDelta && updated.creditedWordsDelta > 0) {
        setRecentDelta((prev) => prev + updated.creditedWordsDelta!);
        onRefresh();
      }
      await loadDrafts();
      if (!silent) onToast('Draft saved.');
    } catch {
      setSaveState('dirty');
    }
  }, [editingId, titleDraft, stageDraft, targetDraft, bodyDraft, loadDrafts, onRefresh, onToast]);

  // Debounced auto-save (1000ms) with automatic positive word-delta crediting
  useEffect(() => {
    if (!dirty || !editingId) return;
    setSaveState('dirty');
    const t = window.setTimeout(() => {
      void persistPiece(undefined, true);
    }, 1000);
    return () => window.clearTimeout(t);
  }, [dirty, editingId, titleDraft, stageDraft, targetDraft, bodyDraft, persistPiece]);

  const handleCreatePiece = async (initialStage: WritingStage = 'idea') => {
    primeAudio();
    const created = await api.createNote({
      title: 'Untitled Essay',
      type: 'writing_draft',
      logicalDate: data.logicalDate,
      trackId: writingTrack?.id ?? null,
      goalId: null,
      body: '# Untitled Essay\n\n## Core Thesis\n\n\n## Draft\n',
      tags: ['essay'],
      writingStage: initialStage,
      wordTarget: 1000,
      pinned: false,
    });
    if (data.settings.soundEnabled) playMicroSound('check');
    await loadDrafts();
    openPiece(created);
  };

  const handleAdvanceStage = async (note: Note, direction: 1 | -1 = 1) => {
    primeAudio();
    const currentIdx = WRITING_STAGE_ORDER.indexOf(note.writingStage ?? 'idea');
    const nextIdx = Math.max(0, Math.min(WRITING_STAGE_ORDER.length - 1, currentIdx + direction));
    const nextStage = WRITING_STAGE_ORDER[nextIdx]!;
    if (nextStage === note.writingStage) return;
    await api.updateNote(note.id, { writingStage: nextStage });
    if (nextStage === 'published') {
      if (data.settings.soundEnabled) playMicroSound('done');
      onCelebrate(writingTrack?.color ?? '#10b981');
      onToast(`Published "${note.title}"!`);
    } else if (data.settings.soundEnabled) {
      playMicroSound('bump');
    }
    await loadDrafts();
  };

  const handleDeletePiece = async (id: string) => {
    await api.deleteNote(id);
    if (editingId === id) setEditingId(null);
    await loadDrafts();
    onToast('Deleted draft.');
  };

  const totalWords = useMemo(() => drafts.reduce((acc, d) => acc + d.wordCount, 0), [drafts]);
  const publishedCount = useMemo(() => drafts.filter((d) => d.writingStage === 'published').length, [drafts]);
  const activeCount = drafts.length - publishedCount;

  // ---- Writing Room View ----
  if (editingId) {
    const liveWords = countWords(bodyDraft);
    const targetNum = Math.max(100, Number(targetDraft) || 1000);
    const pct = Math.min(100, Math.round((liveWords / targetNum) * 100));
    const readMins = Math.max(1, Math.round(liveWords / 220));

    return (
      <div className="space-y-4">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => {
              if (dirty) void persistPiece(undefined, true);
              setEditingId(null);
            }}
            className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Pipeline
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {recentDelta > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--bt-success-soft)] text-[var(--bt-success)] bt-page-in">
                <Sparkles className="w-3 h-3" /> +{recentDelta}w credited today
              </span>
            )}
            <span className="text-xs font-mono text-[var(--bt-text-faint)]">
              {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Edited' : 'Saved ✓'}
            </span>
            <button
              onClick={async () => {
                if (!writingTrack) return;
                await startFocus({
                  trackId: writingTrack.id,
                  commitmentId: writingCommitment?.commitment.id ?? null,
                  intention: `Write: ${titleDraft || 'Essay draft'}`,
                  preset: '25/5',
                  logicalDate: data.logicalDate,
                  autoStart: false,
                });
                onGoToFocus();
              }}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
            >
              <Play className="w-3 h-3 fill-current" /> Focus 25m
            </button>
            <button
              onClick={() => void persistPiece()}
              disabled={!dirty || saveState === 'saving'}
              className="bt-btn bt-btn-primary px-3.5 py-1.5 text-xs"
            >
              <Save className="w-3.5 h-3.5" /> Save
            </button>
            <button
              onClick={() => void handleDeletePiece(editingId)}
              className="bt-btn bt-btn-ghost p-2 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)]"
              title="Delete draft"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Title, Stage Pills & Word Goal Bar */}
        <div className="bt-card p-5 space-y-4">
          <input
            value={titleDraft}
            onChange={(e) => {
              setTitleDraft(e.target.value);
              setDirty(true);
            }}
            placeholder="Essay or article title..."
            className="w-full bg-transparent border-0 text-2xl sm:text-3xl font-bold tracking-tight outline-none text-[var(--bt-text)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {WRITING_STAGE_ORDER.map((st) => {
                const active = stageDraft === st;
                return (
                  <button
                    key={st}
                    onClick={() => {
                      setStageDraft(st);
                      setDirty(true);
                      if (st === 'published') {
                        if (data.settings.soundEnabled) playMicroSound('done');
                        onCelebrate(STAGE_COLORS.published);
                      }
                    }}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer"
                    style={{
                      borderColor: active ? STAGE_COLORS[st] : 'var(--bt-border)',
                      backgroundColor: active ? `${STAGE_COLORS[st]}22` : 'transparent',
                      color: active ? STAGE_COLORS[st] : 'var(--bt-text-muted)',
                    }}
                  >
                    {WRITING_STAGE_LABELS[st]}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--bt-text-faint)]">Target:</span>
              {TARGET_PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    setTargetDraft(String(p));
                    setDirty(true);
                  }}
                  className="bt-chip px-2 py-0.5 text-[11px] font-mono"
                >
                  {p}
                </button>
              ))}
              <input
                type="number"
                min={50}
                value={targetDraft}
                onChange={(e) => {
                  setTargetDraft(e.target.value);
                  setDirty(true);
                }}
                className="bt-input w-20 px-2 py-0.5 text-xs font-mono text-right"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  backgroundColor: pct >= 100 ? 'var(--bt-success)' : STAGE_COLORS[stageDraft],
                }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-[var(--bt-text-faint)]">
              <span>{liveWords} / {targetNum} words ({pct}%)</span>
              <span>~{readMins} min read · Type / for blocks · [[ for links</span>
            </div>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex justify-end">
          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
            {([
              { id: 'write', label: 'Write', Icon: PenLine },
              { id: 'split', label: 'Split', Icon: Columns2 },
              { id: 'preview', label: 'Preview', Icon: Eye },
            ] as const).map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setEditorMode(id)}
                className="bt-btn px-2.5 py-1 text-xs rounded-md"
                style={{
                  backgroundColor: editorMode === id ? 'var(--bt-surface)' : 'transparent',
                  color: editorMode === id ? 'var(--bt-text)' : 'var(--bt-text-faint)',
                }}
              >
                <Icon className="w-3 h-3" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* Editor / Preview */}
        <div className={`grid gap-4 min-h-[520px] ${editorMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
          {(editorMode === 'write' || editorMode === 'split') && (
            <RichMarkdownEditor
              value={bodyDraft}
              onChange={(next) => {
                setBodyDraft(next);
                setDirty(true);
              }}
              notesIndex={allNotes}
              logicalDate={data.logicalDate}
              rows={22}
              onSaveShortcut={() => void persistPiece()}
              placeholder="Draft freely… Type / for headings, checklists, callouts, code blocks, or [[ to link notes."
            />
          )}
          {(editorMode === 'preview' || editorMode === 'split') && (
            <div className="bt-card p-6 overflow-y-auto max-h-[680px]">
              <MarkdownPreview
                content={bodyDraft}
                onToggleCheckbox={(idx) => {
                  const updated = toggleMarkdownCheckboxLine(bodyDraft, idx);
                  setBodyDraft(updated);
                  setDirty(true);
                }}
                onWikilinkClick={(title) => {
                  const match = allNotes.find((n) => n.title.toLowerCase() === title.toLowerCase());
                  if (match && match.type === 'writing_draft') openPiece(match);
                  else onToast(`Linked note: ${title}`);
                }}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---- Pipeline Overview (Board | Table) ----
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs text-[var(--bt-text-muted)] uppercase tracking-wider font-medium flex items-center gap-1.5">
            <Feather className="w-3.5 h-3.5 text-[var(--bt-warn)]" />
            Serious Writing Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            Essay Pipeline & Writing Room
          </h1>
          <p className="text-sm text-[var(--bt-text-muted)] mt-1">
            Every new word you draft automatically credits your daily Writing accountability commitment.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
            <button
              onClick={() => setListMode('board')}
              className="bt-btn px-2.5 py-1.5 text-xs rounded-md"
              style={{
                backgroundColor: listMode === 'board' ? 'var(--bt-surface)' : 'transparent',
                color: listMode === 'board' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
              }}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Board
            </button>
            <button
              onClick={() => setListMode('table')}
              className="bt-btn px-2.5 py-1.5 text-xs rounded-md"
              style={{
                backgroundColor: listMode === 'table' ? 'var(--bt-surface)' : 'transparent',
                color: listMode === 'table' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
              }}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
          </div>
          <button
            onClick={() => void handleCreatePiece('idea')}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="w-4 h-4" /> New Piece
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 to-orange-400" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">In Progress</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{activeCount}</div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Active pieces</div>
        </div>
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 to-violet-500" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">Total Draft Words</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{totalWords.toLocaleString()}</div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Across {drafts.length} pieces</div>
        </div>
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">Published</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{publishedCount}</div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">Published pieces</div>
        </div>
        <div className="bt-card bt-card-interactive p-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-pink-500 to-rose-400" />
          <div className="text-xs text-[var(--bt-text-muted)] font-medium">Logged Today</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {data.summary.wordsLogged}<span className="text-sm font-normal text-[var(--bt-text-muted)] ml-1">w</span>
          </div>
          <div className="text-xs text-[var(--bt-text-faint)] mt-0.5">
            {writingCommitment ? `Goal: ${writingCommitment.commitment.targetValue}w` : 'Auto-synced'}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bt-card p-8 text-center text-sm text-[var(--bt-text-muted)]">Loading Writing Studio...</div>
      ) : listMode === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3.5 items-start">
          {WRITING_STAGE_ORDER.map((stage) => {
            const stageDrafts = drafts.filter((d) => (d.writingStage ?? 'idea') === stage);
            const color = STAGE_COLORS[stage];
            return (
              <div key={stage} className="bt-card p-3 space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                    <span>{WRITING_STAGE_LABELS[stage]}</span>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--bt-text-faint)]">{stageDrafts.length}</span>
                </div>

                <div className="space-y-2">
                  {stageDrafts.map((d) => {
                    const target = d.wordTarget ?? 1000;
                    const pct = Math.min(100, Math.round((d.wordCount / target) * 100));
                    return (
                      <div
                        key={d.id}
                        className="bt-card-subtle p-3 space-y-2 hover:border-[var(--bt-border-strong)] transition-all cursor-pointer"
                        onClick={() => openPiece(d)}
                      >
                        <div className="text-xs font-semibold leading-snug line-clamp-2">{d.title}</div>
                        <div className="h-1.5 rounded-full bg-[var(--bt-bg)] overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--bt-text-faint)]">
                          <span>{d.wordCount}/{target}w</span>
                          {stage !== 'published' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleAdvanceStage(d, 1);
                              }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--bt-surface)] border border-[var(--bt-border)] hover:border-[var(--bt-accent)] hover:text-[var(--bt-accent)] cursor-pointer"
                              title="Advance to next stage"
                            >
                              Next <ArrowRight className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <button
                    onClick={() => void handleCreatePiece(stage)}
                    className="w-full py-1.5 rounded-lg border border-dashed border-[var(--bt-border)] text-[11px] text-[var(--bt-text-faint)] hover:border-[var(--bt-accent)] hover:text-[var(--bt-accent)] transition-colors cursor-pointer"
                  >
                    + Add {WRITING_STAGE_LABELS[stage]}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <section className="bt-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[var(--bt-text-faint)] border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)]/60">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Title</th>
                  <th className="py-2.5 px-4 font-medium">Stage</th>
                  <th className="py-2.5 px-4 font-medium">Words</th>
                  <th className="py-2.5 px-4 font-medium">Read Time</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bt-border)]">
                {drafts.map((d) => {
                  const stage = d.writingStage ?? 'idea';
                  return (
                    <tr
                      key={d.id}
                      onClick={() => openPiece(d)}
                      className="hover:bg-[var(--bt-surface-2)]/50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-semibold">{d.title}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                          style={{ backgroundColor: `${STAGE_COLORS[stage]}20`, color: STAGE_COLORS[stage] }}
                        >
                          {WRITING_STAGE_LABELS[stage]}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{d.wordCount} / {d.wordTarget ?? 1000}</td>
                      <td className="py-2.5 px-4 font-mono text-[var(--bt-text-faint)]">
                        {Math.max(1, Math.round(d.wordCount / 220))} min
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeletePiece(d.id);
                          }}
                          className="text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
