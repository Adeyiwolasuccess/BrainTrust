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
  LayoutGrid,
  List,
  PenLine,
  Play,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { PageHeader } from '../components/PageHeader.js';
import { RichMarkdownEditor } from '../components/RichMarkdownEditor.js';
import { usePomodoro } from '../context/PomodoroContext.js';
import { api } from '../lib/api.js';
import { playMicroSound, primeAudio } from '../lib/sound.js';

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
  const [editorMode, setEditorMode] = useState<'write' | 'split' | 'preview'>('write');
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
    setEditorMode('write');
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
      onCelebrate(writingTrack?.color);
      onToast(`Published "${note.title}".`);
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => {
              if (dirty) void persistPiece(undefined, true);
              setEditingId(null);
            }}
            className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Board
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {recentDelta > 0 && (
              <span className="px-2.5 py-1 rounded-[8px] text-[12px] font-medium bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
                +{recentDelta}w credited today
              </span>
            )}
            <span className="text-[12px] font-mono text-[var(--bt-text-muted)]">
              {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Edited' : 'Saved'}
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
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px]"
            >
              <Play className="w-3 h-3 fill-current" /> Focus 25m
            </button>
            <button
              onClick={() => void persistPiece()}
              disabled={!dirty || saveState === 'saving'}
              className="bt-btn bt-btn-primary px-3.5 py-1.5 text-[12px]"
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

        <div className="bt-card p-5 space-y-4">
          <input
            value={titleDraft}
            onChange={(e) => {
              setTitleDraft(e.target.value);
              setDirty(true);
            }}
            placeholder="Title..."
            className="w-full bg-transparent border-0 text-[28px] font-bold tracking-tight outline-none text-[var(--bt-text)]"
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
                        onCelebrate(writingTrack?.color);
                      }
                    }}
                    className="px-2.5 py-1 rounded-[8px] text-[12px] font-semibold border transition-colors cursor-pointer"
                    style={{
                      borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                      backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                      color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                    }}
                  >
                    {WRITING_STAGE_LABELS[st]}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-[var(--bt-text-muted)]">Target</span>
              {TARGET_PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    setTargetDraft(String(p));
                    setDirty(true);
                  }}
                  className="bt-chip px-2 py-0.5 text-[12px] font-mono"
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
                className="bt-input w-20 px-2 py-0.5 text-[12px] font-mono text-right"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="h-1.5 rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300 bg-[var(--bt-accent)]"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex justify-between text-[12px] font-mono text-[var(--bt-text-muted)]">
              <span>{liveWords} / {targetNum} words ({pct}%)</span>
              <span>~{readMins} min read</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <div className="inline-flex p-0.5 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
            {([
              { id: 'write', label: 'Write', Icon: PenLine },
              { id: 'split', label: 'Split', Icon: Columns2 },
              { id: 'preview', label: 'Preview', Icon: Eye },
            ] as const).map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setEditorMode(id)}
                className="bt-btn px-2.5 py-1 text-[12px] rounded-[8px]"
                style={{
                  backgroundColor: editorMode === id ? 'var(--bt-surface)' : 'transparent',
                  color: editorMode === id ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                }}
              >
                <Icon className="w-3 h-3" /> {label}
              </button>
            ))}
          </div>
        </div>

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
              placeholder="Write freely... Type / for blocks or [[ to link notes."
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
      <PageHeader
        title="Writing"
        stats={drafts.length > 0 ? [
          { value: activeCount, label: 'active' },
          { value: totalWords.toLocaleString(), label: 'words' },
          { value: publishedCount, label: 'published' },
          { value: `${data.summary.wordsLogged}w`, label: 'today' },
        ] : undefined}
        secondaryActions={(
          <div className="inline-flex p-0.5 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
            <button
              onClick={() => setListMode('board')}
              className="bt-btn px-2.5 py-1.5 text-[12px] rounded-[8px]"
              style={{
                backgroundColor: listMode === 'board' ? 'var(--bt-surface)' : 'transparent',
                color: listMode === 'board' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
              }}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Board
            </button>
            <button
              onClick={() => setListMode('table')}
              className="bt-btn px-2.5 py-1.5 text-[12px] rounded-[8px]"
              style={{
                backgroundColor: listMode === 'table' ? 'var(--bt-surface)' : 'transparent',
                color: listMode === 'table' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
              }}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
          </div>
        )}
        primaryAction={(
          <button
            onClick={() => void handleCreatePiece('idea')}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-[14px]"
          >
            <Plus className="w-4 h-4" /> New Piece
          </button>
        )}
      />

      {loading ? (
        <div className="bt-card p-8 text-center text-[14px] text-[var(--bt-text-muted)]">Loading Writing...</div>
      ) : listMode === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3 items-start">
          {WRITING_STAGE_ORDER.map((stage) => {
            const stageDrafts = drafts.filter((d) => (d.writingStage ?? 'idea') === stage);
            return (
              <div key={stage} className="bt-card p-3 space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-[12px] font-semibold">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: stage === 'published' ? 'var(--bt-accent)' : 'var(--bt-border-strong)' }}
                    />
                    <span>{WRITING_STAGE_LABELS[stage]}</span>
                  </div>
                  <span className="text-[12px] font-mono text-[var(--bt-text-muted)]">{stageDrafts.length}</span>
                </div>

                <div className="space-y-2">
                  {stageDrafts.map((d) => {
                    const target = d.wordTarget ?? 1000;
                    const pct = Math.min(100, Math.round((d.wordCount / target) * 100));
                    return (
                      <div
                        key={d.id}
                        className="bt-card-subtle p-3 space-y-2 hover:border-[var(--bt-border-strong)] transition-colors cursor-pointer"
                        onClick={() => openPiece(d)}
                      >
                        <div className="text-[14px] font-medium leading-snug line-clamp-2">{d.title}</div>
                        <div className="h-1 rounded-full bg-[var(--bt-bg)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--bt-accent)]" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-[12px] font-mono text-[var(--bt-text-muted)]">
                          <span>{d.wordCount}/{target}w</span>
                          {stage !== 'published' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleAdvanceStage(d, 1);
                              }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[8px] bg-[var(--bt-surface)] border border-[var(--bt-border)] hover:border-[var(--bt-accent)] hover:text-[var(--bt-accent)] cursor-pointer"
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
                    className="w-full py-1.5 rounded-[8px] border border-dashed border-[var(--bt-border)] text-[12px] text-[var(--bt-text-muted)] hover:border-[var(--bt-border-strong)] hover:text-[var(--bt-text)] transition-colors cursor-pointer"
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
          {drafts.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-[var(--bt-text-muted)]">
              No pieces yet. Click New Piece to start drafting.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] text-left">
                <thead className="text-[var(--bt-text-muted)] border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)]">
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
                        className="hover:bg-[var(--bt-surface-2)]/60 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 text-[14px] font-medium">{d.title}</td>
                        <td className="py-2.5 px-4">
                          <span className="px-2 py-0.5 rounded-[8px] text-[12px] font-medium bg-[var(--bt-surface-2)] border border-[var(--bt-border)] text-[var(--bt-text-muted)]">
                            {WRITING_STAGE_LABELS[stage]}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums">{d.wordCount} / {d.wordTarget ?? 1000}</td>
                        <td className="py-2.5 px-4 font-mono text-[var(--bt-text-muted)]">
                          {Math.max(1, Math.round(d.wordCount / 220))} min
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeletePiece(d.id);
                            }}
                            className="text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer"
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
          )}
        </section>
      )}
    </div>
  );
}
