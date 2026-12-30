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
import { SegmentedControl } from '../components/SegmentedControl.js';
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
  const [trackDraft, setTrackDraft] = useState('');
  const [stageDraft, setStageDraft] = useState<WritingStage>('idea');
  const [targetDraft, setTargetDraft] = useState('1000');
  const [bodyDraft, setBodyDraft] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [recentDelta, setRecentDelta] = useState<number>(0);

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
    setTrackDraft(note.trackId ?? '');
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
        title: titleDraft.trim() || 'Untitled Draft',
        trackId: trackDraft || null,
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
  }, [editingId, titleDraft, trackDraft, stageDraft, targetDraft, bodyDraft, loadDrafts, onRefresh, onToast]);

  useEffect(() => {
    if (!dirty || !editingId) return;
    setSaveState('dirty');
    const t = window.setTimeout(() => {
      void persistPiece(undefined, true);
    }, 1000);
    return () => window.clearTimeout(t);
  }, [dirty, editingId, titleDraft, trackDraft, stageDraft, targetDraft, bodyDraft, persistPiece]);

  const handleCreatePiece = async (initialStage: WritingStage = 'idea') => {
    primeAudio();
    const created = await api.createNote({
      title: 'Untitled Draft',
      type: 'writing_draft',
      logicalDate: data.logicalDate,
      trackId: null,
      goalId: null,
      body: '# Untitled Draft\n\n',
      tags: [],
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
      const linkedTrack = data.tracks.find((t) => t.id === note.trackId);
      onCelebrate(linkedTrack?.color);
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
    const linkedTrack = data.tracks.find((t) => t.id === trackDraft) ?? null;
    const matchingWordCommitment = (trackDraft
      ? data.commitments.find((c) => c.track.id === trackDraft && c.commitment.metricUnit === 'words')
      : undefined)
      ?? data.commitments.find((c) => c.commitment.metricUnit === 'words')
      ?? null;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => {
              if (dirty) void persistPiece(undefined, true);
              setEditingId(null);
            }}
            className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {recentDelta > 0 && (
              <span className="px-2.5 py-1 rounded-[8px] text-sm font-medium bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
                +{recentDelta}w logged
              </span>
            )}
            <span className="text-sm font-mono text-[var(--bt-text-muted)]">
              {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Edited' : 'Saved'}
            </span>
            <button
              onClick={async () => {
                await startFocus({
                  trackId: trackDraft || data.tracks[0]?.id || null,
                  commitmentId: matchingWordCommitment?.commitment.id ?? null,
                  intention: titleDraft.trim() || 'Writing session',
                  preset: '25/5',
                  logicalDate: data.logicalDate,
                  autoStart: false,
                });
                onGoToFocus();
              }}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Focus 25m
            </button>
            <button
              onClick={() => void persistPiece()}
              disabled={!dirty || saveState === 'saving'}
              className="bt-btn bt-btn-primary px-3.5 py-1.5 text-sm"
            >
              <Save className="w-4 h-4" /> Save
            </button>
            <button
              onClick={() => void handleDeletePiece(editingId)}
              className="bt-btn bt-btn-ghost p-2 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)]"
              title="Delete draft"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className={`bt-card-elevated p-6 sm:p-7 space-y-4 ${editorMode === 'split' ? '' : 'max-w-3xl mx-auto w-full'}`}>
          <input
            value={titleDraft}
            onChange={(e) => {
              setTitleDraft(e.target.value);
              setDirty(true);
            }}
            placeholder="Title..."
            className="bt-display w-full bg-transparent border-0 text-[2rem] sm:text-[2.35rem] leading-[1.1] font-medium tracking-[-0.025em] outline-none text-[var(--bt-text)] min-w-0"
          />

          <div className="space-y-4">
            <SegmentedControl
              ariaLabel="Draft stage"
              value={stageDraft}
              onChange={(st) => {
                setStageDraft(st);
                setDirty(true);
                if (st === 'published') {
                  if (data.settings.soundEnabled) playMicroSound('done');
                  onCelebrate(linkedTrack?.color);
                }
              }}
              options={WRITING_STAGE_ORDER.map((st) => ({
                value: st,
                label: WRITING_STAGE_LABELS[st],
              }))}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {data.tracks.length > 0 && (
                  <select
                    value={trackDraft}
                    onChange={(e) => {
                      setTrackDraft(e.target.value);
                      setDirty(true);
                    }}
                    className="bt-input px-2.5 py-1 text-sm"
                    aria-label="Track"
                  >
                    <option value="">No track</option>
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                )}

                <label htmlFor="writing-target-input" className="text-[var(--bt-text-muted)]">Target</label>
                {TARGET_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setTargetDraft(String(p));
                      setDirty(true);
                    }}
                    className="bt-chip px-2 py-0.5 text-sm tabular-nums"
                  >
                    {p}
                  </button>
                ))}
                <input
                  id="writing-target-input"
                  type="number"
                  min={50}
                  value={targetDraft}
                  onChange={(e) => {
                    setTargetDraft(e.target.value);
                    setDirty(true);
                  }}
                  className="bt-input w-20 px-2 py-0.5 text-sm tabular-nums text-right"
                />
              </div>
              <span className="tabular-nums text-[var(--bt-text-muted)]">
                {liveWords} / {targetNum} words ({pct}%) · ~{readMins} min read
              </span>
            </div>
          </div>

          <div className="h-[2px] rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-300 bg-[var(--bt-accent)]"
              style={{ width: `${pct}%`, boxShadow: pct > 0 ? '0 0 8px var(--bt-accent-glow)' : undefined }}
            />
          </div>
        </div>

        <div className={`flex justify-end ${editorMode === 'split' ? '' : 'max-w-3xl mx-auto w-full'}`}>
          <SegmentedControl
            ariaLabel="Editor view mode"
            mode="tablist"
            value={editorMode}
            onChange={setEditorMode}
            options={[
              { value: 'write', label: 'Write', icon: <PenLine className="w-3.5 h-3.5" aria-hidden="true" /> },
              { value: 'split', label: 'Split', icon: <Columns2 className="w-3.5 h-3.5" aria-hidden="true" /> },
              { value: 'preview', label: 'Preview', icon: <Eye className="w-3.5 h-3.5" aria-hidden="true" /> },
            ]}
          />
        </div>

        <div className={`grid gap-5 min-h-[28rem] ${editorMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 max-w-3xl mx-auto w-full'}`}>
          {(editorMode === 'write' || editorMode === 'split') && (
            <div className="bt-card p-6 sm:p-7">
              <RichMarkdownEditor
                value={bodyDraft}
                borderless
                onChange={(next) => {
                  setBodyDraft(next);
                  setDirty(true);
                }}
                notesIndex={allNotes}
                logicalDate={data.logicalDate}
                rows={20}
                onSaveShortcut={() => void persistPiece()}
                placeholder="Write freely... Type / for blocks or [[ to link notes."
              />
            </div>
          )}
          {(editorMode === 'preview' || editorMode === 'split') && (
            <div className="bt-card p-6 sm:p-7 overflow-y-auto max-h-[42rem]">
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
        secondaryActions={drafts.length > 0 ? (
          <SegmentedControl
            ariaLabel="Writing view layout"
            mode="tablist"
            value={listMode}
            onChange={setListMode}
            options={[
              { value: 'board', label: 'Board', icon: <LayoutGrid className="w-4 h-4" aria-hidden="true" /> },
              { value: 'table', label: 'Table', icon: <List className="w-4 h-4" aria-hidden="true" /> },
            ]}
          />
        ) : undefined}
        primaryAction={(
          <button
            onClick={() => void handleCreatePiece('idea')}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-base"
          >
            <Plus className="w-4 h-4" /> New Piece
          </button>
        )}
      />

      {loading ? (
        <div className="bt-card p-8 text-center text-base text-[var(--bt-text-muted)]">Loading...</div>
      ) : drafts.length === 0 ? (
        <div className="bt-card p-10 text-center space-y-3">
          <p className="text-base text-[var(--bt-text-muted)]">
            No writing drafts yet. Create one to start tracking stages and word count.
          </p>
          <button
            onClick={() => void handleCreatePiece('idea')}
            className="bt-btn bt-btn-ghost px-4 py-2 text-sm mx-auto"
          >
            <Plus className="w-4 h-4" /> Create First Piece
          </button>
        </div>
      ) : listMode === 'board' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
          {WRITING_STAGE_ORDER.map((stage) => {
            const stageDrafts = drafts.filter((d) => (d.writingStage ?? 'idea') === stage);
            const isPublished = stage === 'published';
            return (
              <div
                key={stage}
                className="bg-[var(--bt-surface-2)] border border-[var(--bt-border)] rounded-[16px] p-2.5 space-y-2 min-w-0"
                style={isPublished ? { borderTopWidth: '2px', borderTopColor: 'var(--bt-accent)' } : undefined}
              >
                <div className="flex items-center justify-between px-1 pt-0.5 gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: isPublished ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
                        boxShadow: isPublished ? '0 0 8px var(--bt-accent-glow)' : undefined,
                      }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{WRITING_STAGE_LABELS[stage]}</span>
                  </div>
                  <span className="text-sm tabular-nums text-[var(--bt-text-muted)] shrink-0">{stageDrafts.length}</span>
                </div>

                <div className="space-y-2">
                  {stageDrafts.map((d) => {
                    const target = d.wordTarget ?? 1000;
                    const pct = Math.min(100, Math.round((d.wordCount / target) * 100));
                    const linkedTrack = data.tracks.find((t) => t.id === d.trackId);
                    return (
                      <div
                        key={d.id}
                        className="bt-card bt-card-interactive p-3 space-y-2 cursor-pointer min-w-0"
                        onClick={() => openPiece(d)}
                      >
                        <div className="bt-display text-[1.08rem] font-medium leading-snug line-clamp-2 break-words">{d.title}</div>
                        {linkedTrack && (
                          <div className="inline-flex items-center gap-1.5 text-sm text-[var(--bt-text-muted)] max-w-full">
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: linkedTrack.color, boxShadow: `0 0 6px ${linkedTrack.color}80` }} aria-hidden="true" />
                            <span className="truncate">{linkedTrack.name}</span>
                          </div>
                        )}
                        <div className="h-[2px] rounded-full bg-[var(--bt-surface-2)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--bt-accent)]" style={{ width: `${pct}%`, boxShadow: pct > 0 ? '0 0 6px var(--bt-accent-glow)' : undefined }} />
                        </div>
                        <div className="flex items-center justify-between gap-1 text-sm tabular-nums text-[var(--bt-text-muted)] whitespace-nowrap">
                          <span>{d.wordCount}/{target}w</span>
                          {stage !== 'published' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleAdvanceStage(d, 1);
                              }}
                              className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-[6px] hover:bg-[var(--bt-accent-soft)] hover:text-[var(--bt-accent)] cursor-pointer transition-colors duration-150 shrink-0"
                              title={`Move ${d.title} to next stage`}
                            >
                              Next <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => void handleCreatePiece(stage)}
                    className="w-full py-1.5 rounded-[8px] border border-dashed border-[var(--bt-border-strong)]/70 text-sm text-[var(--bt-text-muted)] hover:border-[var(--bt-border-strong)] hover:text-[var(--bt-text)] transition-[border-color,color] duration-150 cursor-pointer"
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
            <table className="w-full text-sm text-left">
              <caption className="visually-hidden">Writing drafts pipeline</caption>
              <thead className="text-[var(--bt-text-muted)] border-b border-[var(--bt-border)] bg-[var(--bt-surface-2)]">
                <tr>
                  <th scope="col" className="py-2.5 px-4 font-medium">Title</th>
                  <th scope="col" className="py-2.5 px-4 font-medium">Track</th>
                  <th scope="col" className="py-2.5 px-4 font-medium">Stage</th>
                  <th scope="col" className="py-2.5 px-4 font-medium">Words</th>
                  <th scope="col" className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bt-border)]">
                {drafts.map((d) => {
                  const stage = d.writingStage ?? 'idea';
                  const linkedTrack = data.tracks.find((t) => t.id === d.trackId);
                  return (
                    <tr
                      key={d.id}
                      onClick={() => openPiece(d)}
                      className="hover:bg-[var(--bt-surface-2)]/60 cursor-pointer transition-colors duration-150"
                    >
                      <td className="py-3 px-4 text-base font-medium">{d.title}</td>
                      <td className="py-3 px-4 text-[var(--bt-text-muted)] whitespace-nowrap">
                        {linkedTrack ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: linkedTrack.color }} aria-hidden="true" />
                            {linkedTrack.name}
                          </span>
                        ) : 'None'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[var(--bt-text-muted)]">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: stage === 'published' ? 'var(--bt-accent)' : 'var(--bt-border-strong)' }}
                            aria-hidden="true"
                          />
                          {WRITING_STAGE_LABELS[stage]}
                        </span>
                      </td>
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap">{d.wordCount} / {d.wordTarget ?? 1000}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeletePiece(d.id);
                          }}
                          className="text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer transition-colors duration-150"
                          aria-label={`Delete ${d.title}`}
                        >
                          <Trash2 className="w-4 h-4 inline" aria-hidden="true" />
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
