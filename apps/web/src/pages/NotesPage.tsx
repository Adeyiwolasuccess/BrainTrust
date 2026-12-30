import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  countWords,
  extractWikilinks,
  NOTE_TYPE_LABELS,
  type Note,
  type NoteBacklink,
  type NoteGraphResponse,
  type NoteType,
  type SavedSearch,
  type Track,
} from '@braintrust/shared';
import {
  Bold,
  Bookmark,
  BookmarkPlus,
  Brain,
  CheckSquare,
  Code2,
  Columns2,
  Eye,
  FileText,
  Heading2,
  Link2,
  Network,
  PenLine,
  Pin,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { FlashcardStudyModal } from '../components/FlashcardStudyModal.js';
import { KnowledgeGraphView } from '../components/KnowledgeGraphView.js';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
import { PageHeader } from '../components/PageHeader.js';
import { RichMarkdownEditor } from '../components/RichMarkdownEditor.js';
import { SegmentedControl } from '../components/SegmentedControl.js';
import { api } from '../lib/api.js';

const TYPE_OPTIONS: Array<{ value: '' | NoteType; label: string }> = [
  { value: '', label: 'All' },
  { value: 'daily_note', label: 'Daily' },
  { value: 'capture', label: 'Captures' },
  { value: 'study_note', label: 'Notes' },
  { value: 'writing_draft', label: 'Writing' },
  { value: 'weekly_review', label: 'Reviews' },
];

type EditorViewMode = 'write' | 'split' | 'preview';

export function NotesPage({
  tracks,
  logicalDate,
  vaultSyncDir,
  onToast,
}: {
  tracks: Track[];
  logicalDate: string;
  vaultSyncDir: string;
  onToast: (message: string) => void;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [allNotesIndex, setAllNotesIndex] = useState<Note[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [pageView, setPageView] = useState<'editor' | 'graph'>('editor');
  const [graphData, setGraphData] = useState<NoteGraphResponse | null>(null);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);
  const [dueCardCount, setDueCardCount] = useState(0);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | NoteType>('');
  const [trackFilter, setTrackFilter] = useState('');
  const [viewMode, setViewMode] = useState<EditorViewMode>('write');
  const [syncing, setSyncing] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backlinks, setBacklinks] = useState<NoteBacklink[]>([]);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftType, setDraftType] = useState<NoteType>('study_note');
  const [draftTrackId, setDraftTrackId] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftPinned, setDraftPinned] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const loadList = useCallback(async () => {
    try {
      const [filtered, full, searches, graph, dueCards] = await Promise.all([
        api.listNotes({
          type: typeFilter || undefined,
          trackId: trackFilter || undefined,
          q: query.trim() || undefined,
        }),
        api.listNotes(),
        api.listSavedSearches(),
        api.getNoteGraph(),
        api.listFlashcards({ dueOnly: true }),
      ]);
      setNotes(filtered);
      setAllNotesIndex(full);
      setSavedSearches(searches);
      setGraphData(graph);
      setDueCardCount(dueCards.length);
      setSelectedId((prev) => {
        if (prev && filtered.some((n) => n.id === prev)) return prev;
        return filtered[0]?.id ?? null;
      });
    } finally {
      setLoadingList(false);
    }
  }, [typeFilter, trackFilter, query]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void loadList();
    }, 120);
    return () => window.clearTimeout(handle);
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setBacklinks([]);
      return;
    }
    let cancelled = false;
    api.getNote(selectedId).then((res) => {
      if (cancelled) return;
      setDraftTitle(res.note.title);
      setDraftType(res.note.type);
      setDraftTrackId(res.note.trackId ?? '');
      setDraftTags(res.note.tags.join(', '));
      setDraftBody(res.note.body);
      setDraftPinned(res.note.pinned);
      setBacklinks(res.backlinks);
      setDirty(false);
      setSaveState('saved');
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const liveWordCount = useMemo(() => countWords(draftBody), [draftBody]);
  const outgoingLinks = useMemo(() => extractWikilinks(draftBody), [draftBody]);

  const persistNote = useCallback(async (overrideBody?: string, silent = false) => {
    if (!selectedId) return;
    setSaveState('saving');
    try {
      const tags = draftTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await api.updateNote(selectedId, {
        title: draftTitle.trim() || 'Untitled',
        type: draftType,
        trackId: draftTrackId || null,
        tags,
        body: overrideBody ?? draftBody,
        pinned: draftPinned,
      });
      setDirty(false);
      setSaveState('saved');
      await loadList();
      const updated = await api.getNote(selectedId);
      setBacklinks(updated.backlinks);
      if (!silent) onToast('Note saved.');
    } catch {
      setSaveState('dirty');
    }
  }, [selectedId, draftTags, draftTitle, draftType, draftTrackId, draftBody, draftPinned, loadList, onToast]);

  useEffect(() => {
    if (!dirty || !selectedId) return;
    setSaveState('dirty');
    const timer = window.setTimeout(() => {
      void persistNote(undefined, true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [dirty, selectedId, draftTitle, draftType, draftTrackId, draftTags, draftBody, draftPinned, persistNote]);

  const insertSnippet = (snippet: string) => {
    if (viewMode === 'preview') setViewMode('write');
    setDraftBody((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${snippet}`);
    setDirty(true);
    window.setTimeout(() => textareaRef.current?.focus(), 20);
  };

  const handleToggleCheckbox = async (lineIndex: number) => {
    const nextBody = toggleMarkdownCheckboxLine(draftBody, lineIndex);
    setDraftBody(nextBody);
    await persistNote(nextBody, true);
  };

  const handleTogglePin = async () => {
    if (!selectedId) return;
    const next = !draftPinned;
    setDraftPinned(next);
    await api.updateNote(selectedId, { pinned: next });
    await loadList();
    onToast(next ? 'Pinned note.' : 'Unpinned note.');
  };

  const handleSaveCurrentSearch = async () => {
    const name = (query.trim() || (typeFilter ? NOTE_TYPE_LABELS[typeFilter] : '') || 'Saved Filter').slice(0, 40);
    await api.createSavedSearch({
      name,
      query: query.trim(),
      noteType: typeFilter || null,
      trackId: trackFilter || null,
    });
    await loadList();
    onToast(`Saved search "${name}".`);
  };

  const handleQuickVaultSync = async () => {
    setSyncing(true);
    try {
      const res = await api.syncVault();
      await loadList();
      onToast(`Synced: +${res.imported} imported, ${res.pulled} pulled, ${res.pushed + res.exported} pushed.`);
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateNote = async (title = 'Untitled Note') => {
    const created = await api.createNote({
      title,
      type: typeFilter || 'study_note',
      logicalDate: null,
      trackId: trackFilter || null,
      goalId: null,
      body: `# ${title}\n\n`,
      tags: [],
      writingStage: typeFilter === 'writing_draft' ? 'idea' : null,
      wordTarget: typeFilter === 'writing_draft' ? 1000 : null,
      pinned: false,
    });
    setQuery('');
    setTypeFilter('');
    await loadList();
    setSelectedId(created.id);
    onToast(`Created "${title}".`);
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    await api.deleteNote(selectedId);
    setSelectedId(null);
    await loadList();
    onToast('Note deleted.');
  };

  const handleWikilinkClick = async (targetTitle: string) => {
    const match = allNotesIndex.find((n) => n.title.toLowerCase() === targetTitle.toLowerCase());
    if (match) {
      setSelectedId(match.id);
      return;
    }
    await handleCreateNote(targetTitle);
  };

  const hasFilters = Boolean(query.trim() || typeFilter || trackFilter);
  const showEmptyWorkspace = notes.length === 0 && !hasFilters;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notes"
        stats={notes.length > 0 ? [
          { value: notes.length, label: notes.length === 1 ? 'note' : 'notes' },
          ...(dueCardCount > 0 ? [{ value: dueCardCount, label: 'flashcards due' }] : []),
        ] : undefined}
        secondaryActions={(
          <>
            <SegmentedControl
              ariaLabel="Notes view mode"
              mode="tablist"
              value={pageView}
              onChange={setPageView}
              options={[
                { value: 'editor', label: 'Notes', icon: <FileText className="w-4 h-4" aria-hidden="true" /> },
                { value: 'graph', label: 'Graph', icon: <Network className="w-4 h-4" aria-hidden="true" /> },
              ]}
            />
            <button
              type="button"
              onClick={() => setFlashcardsOpen(true)}
              className="bt-btn bt-btn-ghost px-3 py-2 text-sm"
            >
              <Brain className="w-4 h-4" aria-hidden="true" />
              Flashcards
            </button>
            {vaultSyncDir && (
              <button
                type="button"
                onClick={() => void handleQuickVaultSync()}
                disabled={syncing}
                className="bt-btn bt-btn-ghost px-3 py-2 text-sm"
                title={`Sync folder: ${vaultSyncDir}`}
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                {syncing ? 'Syncing...' : 'Sync'}
              </button>
            )}
          </>
        )}
        primaryAction={(
          <button
            type="button"
            onClick={() => void handleCreateNote()}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-base"
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> New Note
          </button>
        )}
      />

      {loadingList && pageView === 'editor' ? (
        <section className="bt-card p-10 text-center text-base text-[var(--bt-text-muted)]">
          Loading notes...
        </section>
      ) : showEmptyWorkspace && pageView === 'editor' ? (
        <section className="bt-card p-10 text-center space-y-3">
          <p className="text-base text-[var(--bt-text-muted)]">
            No notes yet. Create one to start writing and linking ideas.
          </p>
          <button type="button" onClick={() => void handleCreateNote()} className="bt-btn bt-btn-ghost px-4 py-2 text-sm mx-auto">
            <Plus className="w-4 h-4" aria-hidden="true" /> Create First Note
          </button>
        </section>
      ) : pageView === 'graph' ? (
        <KnowledgeGraphView
          graph={graphData ?? { nodes: [], edges: [] }}
          tracks={tracks}
          onSelectNote={(noteId) => {
            setSelectedId(noteId);
            setPageView('editor');
          }}
          onCreateNote={(title) => {
            void handleCreateNote(title).then(() => setPageView('editor'));
          }}
        />
      ) : (
        <div className="bt-card-elevated overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[42rem]">
          {/* Unified Left Pane: Search + Filters + Note List */}
          <aside className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[var(--bt-border)] flex flex-col min-w-0 bg-[var(--bt-surface-2)]">
            <div className="p-3 space-y-2 border-b border-[var(--bt-border)]">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--bt-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  aria-label="Search notes"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search notes..."
                  className="bt-input w-full pl-8 pr-3 py-1.5 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Filter by note type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as '' | NoteType)}
                  className="bt-input flex-1 min-w-[6.5rem] px-2 py-1 text-sm"
                >
                  {TYPE_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {tracks.length > 0 && (
                  <select
                    aria-label="Filter by track"
                    value={trackFilter}
                    onChange={(e) => setTrackFilter(e.target.value)}
                    className="bt-input flex-1 min-w-[6.5rem] px-2 py-1 text-sm"
                  >
                    <option value="">All tracks</option>
                    {tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                )}
                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => void handleSaveCurrentSearch()}
                    className="bt-btn bt-btn-ghost p-1.5 shrink-0"
                    title="Save current filter"
                    aria-label="Save current search filter"
                  >
                    <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {savedSearches.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  <Bookmark className="w-3.5 h-3.5 text-[var(--bt-text-muted)] mr-0.5" aria-hidden="true" />
                  {savedSearches.map((s) => (
                    <span
                      key={s.id}
                      className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-[6px] text-sm bg-[var(--bt-surface)] border border-[var(--bt-border)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setQuery(s.query);
                          setTypeFilter(s.noteType ?? '');
                          setTrackFilter(s.trackId ?? '');
                        }}
                        className="font-medium hover:text-[var(--bt-accent)] cursor-pointer transition-colors duration-150"
                      >
                        {s.name}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteSavedSearch(s.id);
                          await loadList();
                        }}
                        className="text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] px-1 cursor-pointer"
                        title="Remove saved search"
                        aria-label={`Remove saved search ${s.name}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="px-3 py-1.5 border-b border-[var(--bt-border)] text-sm text-[var(--bt-text-muted)] tabular-nums">
              {notes.length} note{notes.length === 1 ? '' : 's'}
            </div>

            <div className="overflow-y-auto divide-y divide-[var(--bt-border)] flex-1 max-h-[36rem]">
              {notes.length === 0 ? (
                <div className="p-6 text-center text-sm text-[var(--bt-text-muted)]">
                  No matching notes.
                </div>
              ) : (
                notes.map((n) => {
                  const active = n.id === selectedId;
                  const track = tracks.find((t) => t.id === n.trackId);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setSelectedId(n.id)}
                      className="w-full text-left px-3.5 py-3 transition-colors duration-150 cursor-pointer relative hover:bg-[var(--bt-surface-2)]"
                      style={{
                        backgroundColor: active ? 'var(--bt-accent-soft)' : undefined,
                      }}
                    >
                      {active && (
                        <span className="absolute left-0 top-2 bottom-2 w-0.5 bg-[var(--bt-accent)]" aria-hidden="true" />
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-base font-medium truncate flex items-center gap-1.5 min-w-0">
                          {n.pinned && <Pin className="w-3.5 h-3.5 text-[var(--bt-text)] shrink-0" aria-hidden="true" />}
                          <span className="truncate">{n.title}</span>
                        </span>
                        <span className="text-sm tabular-nums text-[var(--bt-text-muted)] shrink-0">
                          {n.wordCount}w
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-sm text-[var(--bt-text-muted)]">
                        <span>{NOTE_TYPE_LABELS[n.type]}</span>
                        {track && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: track.color }} aria-hidden="true" />
                            {track.name}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Unified Right Pane: Editorial Document Surface */}
          <section className="lg:col-span-8 xl:col-span-9 p-5 sm:p-6 flex flex-col gap-4 min-w-0">
            {!selectedId ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-[var(--bt-text-muted)] gap-2 py-16">
                <FileText className="w-8 h-8 opacity-40" aria-hidden="true" />
                <p className="text-base">Select a note or create a new one.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[var(--bt-border)]">
                  <input
                    aria-label="Note title"
                    value={draftTitle}
                    onChange={(e) => {
                      setDraftTitle(e.target.value);
                      setDirty(true);
                    }}
                    className="bt-display flex-1 min-w-[12rem] bg-transparent border-0 text-[1.75rem] sm:text-[2rem] leading-tight font-medium tracking-[-0.02em] outline-none text-[var(--bt-text)]"
                    placeholder="Note title"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-sm text-[var(--bt-text-muted)] hidden sm:inline mr-1">
                      {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Edited' : 'Saved'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleTogglePin()}
                      className="bt-btn bt-btn-ghost p-2"
                      aria-pressed={draftPinned}
                      style={{
                        color: draftPinned ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                        borderColor: draftPinned ? 'var(--bt-border-strong)' : undefined,
                        backgroundColor: draftPinned ? 'var(--bt-surface-2)' : undefined,
                      }}
                      title={draftPinned ? 'Unpin note' : 'Pin note'}
                      aria-label={draftPinned ? 'Unpin note' : 'Pin note'}
                    >
                      <Pin className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void persistNote()}
                      disabled={!dirty || saveState === 'saving'}
                      className="bt-btn bt-btn-ghost px-3 py-2 text-sm"
                    >
                      <Save className="w-4 h-4" aria-hidden="true" />
                      {saveState === 'saving' ? 'Saving...' : dirty ? 'Save' : 'Saved'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      className="bt-btn bt-btn-ghost p-2 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)]"
                      title="Delete note"
                      aria-label="Delete note"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    aria-label="Note type"
                    value={draftType}
                    onChange={(e) => {
                      setDraftType(e.target.value as NoteType);
                      setDirty(true);
                    }}
                    className="bt-input px-2.5 py-1.5 text-sm"
                  >
                    {Object.entries(NOTE_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Note track"
                    value={draftTrackId}
                    onChange={(e) => {
                      setDraftTrackId(e.target.value);
                      setDirty(true);
                    }}
                    className="bt-input px-2.5 py-1.5 text-sm"
                  >
                    <option value="">No track</option>
                    {tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <input
                    aria-label="Note tags"
                    value={draftTags}
                    onChange={(e) => {
                      setDraftTags(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="tags, comma, separated"
                    className="bt-input px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl
                    ariaLabel="Note editor view mode"
                    mode="tablist"
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: 'write', label: 'Write', icon: <PenLine className="w-3.5 h-3.5" aria-hidden="true" /> },
                      { value: 'split', label: 'Split', icon: <Columns2 className="w-3.5 h-3.5" aria-hidden="true" /> },
                      { value: 'preview', label: 'Preview', icon: <Eye className="w-3.5 h-3.5" aria-hidden="true" /> },
                    ]}
                  />

                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => insertSnippet('## ')} className="bt-chip p-1.5" title="Heading" aria-label="Insert heading">
                      <Heading2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => insertSnippet('**bold text**')} className="bt-chip p-1.5" title="Bold" aria-label="Insert bold text">
                      <Bold className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => insertSnippet('- [ ] ')} className="bt-chip p-1.5" title="Checklist" aria-label="Insert checklist">
                      <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => insertSnippet('```\n\n```\n')} className="bt-chip p-1.5" title="Code block" aria-label="Insert code block">
                      <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => insertSnippet('[[Linked Note]]')} className="bt-chip p-1.5" title="Link note" aria-label="Insert wikilink">
                      <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className={`flex-1 grid gap-4 min-h-[24rem] pt-3 border-t border-[var(--bt-border)] ${viewMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                  {(viewMode === 'write' || viewMode === 'split') && (
                    <RichMarkdownEditor
                      textareaRef={textareaRef}
                      value={draftBody}
                      borderless
                      onChange={(next) => {
                        setDraftBody(next);
                        setDirty(true);
                      }}
                      notesIndex={allNotesIndex}
                      logicalDate={logicalDate}
                      rows={16}
                      onSaveShortcut={() => void persistNote()}
                      placeholder="Write Markdown... Type / for blocks or [[ to link notes."
                    />
                  )}
                  {(viewMode === 'preview' || viewMode === 'split') && (
                    <div className={`h-full overflow-y-auto ${viewMode === 'split' ? 'md:pl-4 md:border-l border-[var(--bt-border)]' : ''}`}>
                      <div className={viewMode === 'preview' ? 'max-w-[65ch]' : ''}>
                        <MarkdownPreview
                          content={draftBody}
                          onToggleCheckbox={(idx) => void handleToggleCheckbox(idx)}
                          onWikilinkClick={(title) => void handleWikilinkClick(title)}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--bt-border)] space-y-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--bt-text-muted)]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link2 className="w-4 h-4" aria-hidden="true" />
                      <span>Links:</span>
                      {outgoingLinks.length === 0 ? (
                        <span>None</span>
                      ) : (
                        outgoingLinks.map((target) => {
                          const exists = allNotesIndex.some((n) => n.title.toLowerCase() === target.toLowerCase());
                          return (
                            <button
                              key={target}
                              type="button"
                              onClick={() => void handleWikilinkClick(target)}
                              className={`px-2 py-0.5 rounded-[6px] bg-[var(--bt-surface-2)] border cursor-pointer transition-colors duration-150 ${exists ? 'border-[var(--bt-border)] text-[var(--bt-accent)]' : 'border-dashed border-[var(--bt-border-strong)] text-[var(--bt-text-muted)]'}`}
                              title={exists ? 'Open note' : 'Create note'}
                            >
                              [[{target}]]{exists ? '' : ' +'}
                            </button>
                          );
                        })
                      )}
                    </div>
                    <span className="tabular-nums">{liveWordCount} words</span>
                  </div>

                  {backlinks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-sm font-semibold text-[var(--bt-text-muted)]">
                        Linked Mentions ({backlinks.length})
                      </div>
                      <div className="divide-y divide-[var(--bt-border)] border-t border-[var(--bt-border)]">
                        {backlinks.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setSelectedId(b.id)}
                            className="w-full text-left py-2.5 hover:bg-[var(--bt-surface-2)]/50 px-2 -mx-2 rounded-[6px] transition-colors duration-150 cursor-pointer space-y-0.5 min-w-0"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--bt-accent)] truncate">{b.title}</span>
                              <span className="text-sm text-[var(--bt-text-muted)] shrink-0">
                                {NOTE_TYPE_LABELS[b.type]}
                              </span>
                            </div>
                            {b.snippet && (
                              <p className="text-sm text-[var(--bt-text-muted)] line-clamp-2 leading-relaxed">
                                {b.snippet}
                              </p>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      <FlashcardStudyModal
        open={flashcardsOpen}
        logicalDate={logicalDate}
        onClose={() => setFlashcardsOpen(false)}
        onReviewed={() => void loadList()}
      />
    </div>
  );
}
