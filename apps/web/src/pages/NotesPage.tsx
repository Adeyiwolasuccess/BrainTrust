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
import { RichMarkdownEditor } from '../components/RichMarkdownEditor.js';
import { api } from '../lib/api.js';

const TYPE_OPTIONS: Array<{ value: '' | NoteType; label: string }> = [
  { value: '', label: 'All' },
  { value: 'daily_note', label: 'Daily' },
  { value: 'capture', label: 'Captures' },
  { value: 'study_note', label: 'Study' },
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
  const [allNotesIndex, setAllNotesIndex] = useState<Note[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [pageView, setPageView] = useState<'editor' | 'graph'>('editor');
  const [graphData, setGraphData] = useState<NoteGraphResponse | null>(null);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);
  const [dueCardCount, setDueCardCount] = useState(0);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | NoteType>('');
  const [trackFilter, setTrackFilter] = useState('');
  const [viewMode, setViewMode] = useState<EditorViewMode>('split');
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

  // Debounced auto-save (900ms)
  useEffect(() => {
    if (!dirty || !selectedId) return;
    setSaveState('dirty');
    const timer = window.setTimeout(() => {
      void persistNote(undefined, true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [dirty, selectedId, draftTitle, draftType, draftTrackId, draftTags, draftBody, draftPinned, persistNote]);

  const insertSnippet = (snippet: string) => {
    if (viewMode === 'preview') setViewMode('split');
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
    onToast(next ? 'Pinned note to top.' : 'Unpinned note.');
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
      onToast(`Vault synced: +${res.imported} imported, ${res.pulled} pulled, ${res.pushed + res.exported} pushed.`);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs text-[var(--bt-text-muted)] uppercase tracking-wider font-medium">
            Digital Brain (Obsidian × Notion)
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            Notes & Wikilinks
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
            <button
              onClick={() => setPageView('editor')}
              className="bt-btn px-2.5 py-1.5 text-xs rounded-md"
              style={{
                backgroundColor: pageView === 'editor' ? 'var(--bt-surface)' : 'transparent',
                color: pageView === 'editor' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
              }}
            >
              <FileText className="w-3.5 h-3.5" /> Notes
            </button>
            <button
              onClick={() => setPageView('graph')}
              className="bt-btn px-2.5 py-1.5 text-xs rounded-md"
              style={{
                backgroundColor: pageView === 'graph' ? 'var(--bt-surface)' : 'transparent',
                color: pageView === 'graph' ? 'var(--bt-text)' : 'var(--bt-text-faint)',
              }}
            >
              <Network className="w-3.5 h-3.5" /> Graph
            </button>
          </div>
          <button
            onClick={() => setFlashcardsOpen(true)}
            className="bt-btn bt-btn-ghost px-3 py-2 text-xs"
          >
            <Brain className="w-3.5 h-3.5 text-[var(--bt-accent)]" />
            Flashcards
            {dueCardCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] font-mono text-[10px]">
                {dueCardCount}
              </span>
            )}
          </button>
          {vaultSyncDir && (
            <button
              onClick={() => void handleQuickVaultSync()}
              disabled={syncing}
              className="bt-btn bt-btn-ghost px-3 py-2 text-xs"
              title={`Two-way sync with ${vaultSyncDir}`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Vault'}
            </button>
          )}
          <button
            onClick={() => void handleCreateNote()}
            className="bt-btn bt-btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="w-4 h-4" /> New Note
          </button>
        </div>
      </div>

      {/* Search + Filters + Saved Searches */}
      <div className="bt-card p-3 space-y-2.5">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--bt-text-faint)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes via SQLite FTS5 (supports symbols, dates, tags)..."
              className="bt-input w-full pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {TYPE_OPTIONS.map((opt) => {
              const active = typeFilter === opt.value;
              return (
                <button
                  key={opt.label}
                  onClick={() => setTypeFilter(opt.value)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-all"
                  style={{
                    borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                    color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
            <select
              value={trackFilter}
              onChange={(e) => setTrackFilter(e.target.value)}
              className="bt-input px-2.5 py-1.5 text-xs"
            >
              <option value="">All tracks</option>
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            {(query.trim() || typeFilter || trackFilter) && (
              <button
                onClick={() => void handleSaveCurrentSearch()}
                className="bt-btn bt-btn-ghost px-2.5 py-1.5 text-xs"
                title="Save current filter as a quick chip"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-[var(--bt-accent)]" />
                Save
              </button>
            )}
          </div>
        </div>

        {savedSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--bt-border)]/60">
            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--bt-text-faint)] mr-1">
              <Bookmark className="w-3 h-3" /> Saved
            </span>
            {savedSearches.map((s) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full text-[11px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]"
              >
                <button
                  onClick={() => {
                    setQuery(s.query);
                    setTypeFilter(s.noteType ?? '');
                    setTrackFilter(s.trackId ?? '');
                  }}
                  className="font-medium hover:text-[var(--bt-accent)] cursor-pointer"
                >
                  {s.name}
                </button>
                <button
                  onClick={async () => {
                    await api.deleteSavedSearch(s.id);
                    await loadList();
                  }}
                  className="text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] px-1 cursor-pointer"
                  title="Remove saved search"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Knowledge Graph View or Split Pane Editor */}
      {pageView === 'graph' ? (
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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
        {/* Left List */}
        <aside className="lg:col-span-3 bt-card overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-[var(--bt-border)] text-[11px] text-[var(--bt-text-faint)] font-mono flex justify-between">
            <span>{notes.length} note{notes.length === 1 ? '' : 's'}</span>
            <span>FTS5</span>
          </div>
          <div className="overflow-y-auto divide-y divide-[var(--bt-border)] flex-1 max-h-[640px]">
            {notes.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--bt-text-faint)]">
                No matching notes yet.
              </div>
            ) : (
              notes.map((n) => {
                const active = n.id === selectedId;
                const track = tracks.find((t) => t.id === n.trackId);
                return (
                  <button
                    key={n.id}
                    onClick={() => setSelectedId(n.id)}
                    className="w-full text-left p-3 transition-colors cursor-pointer relative"
                    style={{
                      backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                    }}
                  >
                    {active && (
                      <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[var(--bt-accent)]" />
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium truncate flex items-center gap-1">
                        {n.pinned && <Pin className="w-3 h-3 text-[var(--bt-warn)] shrink-0" />}
                        <span className="truncate">{n.title}</span>
                      </span>
                      <span className="text-[10px] font-mono text-[var(--bt-text-faint)] shrink-0">
                        {n.wordCount}w
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-[var(--bt-text-faint)]">
                      <span>{NOTE_TYPE_LABELS[n.type]}</span>
                      {track && <span style={{ color: track.color }}>• {track.name}</span>}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Editor / Split / Live Preview */}
        <section className="lg:col-span-9 bt-card p-4 flex flex-col gap-3">
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center text-[var(--bt-text-faint)] gap-2 py-16">
              <FileText className="w-8 h-8 opacity-40" />
              <p className="text-sm">Select a note or create a new one.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    setDirty(true);
                  }}
                  className="bt-input flex-1 px-3 py-2 text-base font-bold"
                  placeholder="Note title"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-mono text-[var(--bt-text-faint)] hidden sm:inline mr-1">
                    {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Edited' : 'Saved ✓'}
                  </span>
                  <button
                    onClick={() => void handleTogglePin()}
                    className="bt-btn bt-btn-ghost p-2"
                    style={{
                      color: draftPinned ? 'var(--bt-warn)' : 'var(--bt-text-muted)',
                      borderColor: draftPinned ? 'var(--bt-warn)' : undefined,
                    }}
                    title={draftPinned ? 'Unpin note' : 'Pin note to top'}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => void persistNote()}
                    disabled={!dirty || saveState === 'saving'}
                    className="bt-btn bt-btn-primary px-3.5 py-2 text-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saveState === 'saving' ? 'Saving...' : dirty ? 'Save' : 'Saved'}
                  </button>
                  <button
                    onClick={() => void handleDelete()}
                    className="bt-btn bt-btn-ghost p-2 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)]"
                    title="Delete note"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={draftType}
                  onChange={(e) => {
                    setDraftType(e.target.value as NoteType);
                    setDirty(true);
                  }}
                  className="bt-input px-2.5 py-1.5 text-xs"
                >
                  {Object.entries(NOTE_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
                <select
                  value={draftTrackId}
                  onChange={(e) => {
                    setDraftTrackId(e.target.value);
                    setDirty(true);
                  }}
                  className="bt-input px-2.5 py-1.5 text-xs"
                >
                  <option value="">No track</option>
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <input
                  value={draftTags}
                  onChange={(e) => {
                    setDraftTags(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="tags, comma, separated"
                  className="bt-input px-2.5 py-1.5 text-xs"
                />
              </div>

              {/* View Mode Switcher + Format Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-0.5 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)]">
                  {([
                    { id: 'write', label: 'Write', Icon: PenLine },
                    { id: 'split', label: 'Split', Icon: Columns2 },
                    { id: 'preview', label: 'Preview', Icon: Eye },
                  ] as const).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      onClick={() => setViewMode(id)}
                      className="bt-btn px-2.5 py-1 text-xs rounded-md"
                      style={{
                        backgroundColor: viewMode === id ? 'var(--bt-surface)' : 'transparent',
                        color: viewMode === id ? 'var(--bt-text)' : 'var(--bt-text-faint)',
                      }}
                    >
                      <Icon className="w-3 h-3" /> {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-[var(--bt-text-faint)] mr-1 hidden sm:inline">
                    Type <kbd className="bt-kbd">/</kbd> or <kbd className="bt-kbd">[[</kbd>
                  </span>
                  <button onClick={() => insertSnippet('## ')} className="bt-chip px-2 py-1 text-[11px]" title="Heading">
                    <Heading2 className="w-3 h-3" />
                  </button>
                  <button onClick={() => insertSnippet('**bold text**')} className="bt-chip px-2 py-1 text-[11px]" title="Bold">
                    <Bold className="w-3 h-3" />
                  </button>
                  <button onClick={() => insertSnippet('- [ ] ')} className="bt-chip px-2 py-1 text-[11px]" title="Checklist">
                    <CheckSquare className="w-3 h-3" />
                  </button>
                  <button onClick={() => insertSnippet('```\n\n```\n')} className="bt-chip px-2 py-1 text-[11px]" title="Code block">
                    <Code2 className="w-3 h-3" />
                  </button>
                  <button onClick={() => insertSnippet('[[Linked Note]]')} className="bt-chip px-2 py-1 text-[11px]" title="Wikilink">
                    <Link2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Editor Body with Slash Commands & [[ Wikilink Autocomplete */}
              <div className={`flex-1 grid gap-3 min-h-[380px] ${viewMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                {(viewMode === 'write' || viewMode === 'split') && (
                  <RichMarkdownEditor
                    textareaRef={textareaRef}
                    value={draftBody}
                    onChange={(next) => {
                      setDraftBody(next);
                      setDirty(true);
                    }}
                    notesIndex={allNotesIndex}
                    logicalDate={logicalDate}
                    rows={16}
                    onSaveShortcut={() => void persistNote()}
                    placeholder="Write Markdown… Type / for blocks (heading, callout, code, table) or [[ to link notes."
                  />
                )}
                {(viewMode === 'preview' || viewMode === 'split') && (
                  <div className="h-full overflow-y-auto p-4 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-bg)]">
                    <MarkdownPreview
                      content={draftBody}
                      onToggleCheckbox={(idx) => void handleToggleCheckbox(idx)}
                      onWikilinkClick={(title) => void handleWikilinkClick(title)}
                    />
                  </div>
                )}
              </div>

              {/* Footer: word count + outgoing wikilinks + Rich Backlink Context Cards */}
              <div className="pt-2 border-t border-[var(--bt-border)] space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--bt-text-faint)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Wikilinks:</span>
                    {outgoingLinks.length === 0 ? (
                      <span>None (try [[Topic]])</span>
                    ) : (
                      outgoingLinks.map((target) => {
                        const exists = allNotesIndex.some((n) => n.title.toLowerCase() === target.toLowerCase());
                        return (
                          <button
                            key={target}
                            onClick={() => void handleWikilinkClick(target)}
                            className="px-2 py-0.5 rounded-md bg-[var(--bt-surface-2)] border border-[var(--bt-border)] hover:border-[var(--bt-accent)] cursor-pointer transition-colors"
                            style={{ color: exists ? 'var(--bt-accent)' : 'var(--bt-warn)' }}
                            title={exists ? 'Open note' : 'Create note'}
                          >
                            [[{target}]]{exists ? '' : ' +'}
                          </button>
                        );
                      })
                    )}
                  </div>
                  <span className="font-mono tabular-nums">{liveWordCount} words</span>
                </div>

                {backlinks.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--bt-text-faint)]">
                      Linked Mentions ({backlinks.length})
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {backlinks.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => setSelectedId(b.id)}
                          className="text-left p-2.5 rounded-xl bg-[var(--bt-surface-2)] border border-[var(--bt-border)] hover:border-[var(--bt-accent)] transition-all cursor-pointer space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--bt-accent)] truncate">{b.title}</span>
                            <span className="text-[10px] text-[var(--bt-text-faint)] shrink-0">
                              {NOTE_TYPE_LABELS[b.type]}
                            </span>
                          </div>
                          {b.snippet && (
                            <p className="text-[11px] text-[var(--bt-text-muted)] line-clamp-2 leading-relaxed">
                              “{b.snippet}”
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
