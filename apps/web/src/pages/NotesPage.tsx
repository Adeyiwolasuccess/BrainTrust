import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  countWords,
  extractWikilinks,
  NOTE_TYPE_LABELS,
  type Note,
  type NoteBacklink,
  type NoteType,
  type Track,
} from '@braintrust/shared';
import {
  Bold,
  CheckSquare,
  Code2,
  Columns2,
  Eye,
  FileText,
  Heading2,
  Link2,
  PenLine,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../components/MarkdownPreview.js';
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
  onToast,
}: {
  tracks: Track[];
  onToast: (message: string) => void;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [allNotesIndex, setAllNotesIndex] = useState<Note[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | NoteType>('');
  const [trackFilter, setTrackFilter] = useState('');
  const [viewMode, setViewMode] = useState<EditorViewMode>('split');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backlinks, setBacklinks] = useState<NoteBacklink[]>([]);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftType, setDraftType] = useState<NoteType>('study_note');
  const [draftTrackId, setDraftTrackId] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const loadList = useCallback(async () => {
    const [filtered, full] = await Promise.all([
      api.listNotes({
        type: typeFilter || undefined,
        trackId: trackFilter || undefined,
        q: query.trim() || undefined,
      }),
      api.listNotes(),
    ]);
    setNotes(filtered);
    setAllNotesIndex(full);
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
  }, [selectedId, draftTags, draftTitle, draftType, draftTrackId, draftBody, loadList, onToast]);

  // Debounced auto-save (900ms)
  useEffect(() => {
    if (!dirty || !selectedId) return;
    setSaveState('dirty');
    const timer = window.setTimeout(() => {
      void persistNote(undefined, true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [dirty, selectedId, draftTitle, draftType, draftTrackId, draftTags, draftBody, persistNote]);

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

  const handleCreateNote = async (title = 'Untitled Note') => {
    const created = await api.createNote({
      title,
      type: typeFilter || 'study_note',
      logicalDate: null,
      trackId: trackFilter || null,
      goalId: null,
      body: `# ${title}\n\n`,
      tags: [],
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
        <button
          onClick={() => void handleCreateNote()}
          className="bt-btn bt-btn-primary px-3.5 py-2 text-xs"
        >
          <Plus className="w-4 h-4" /> New Note
        </button>
      </div>

      {/* Search + Filters */}
      <div className="bt-card p-3 flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--bt-text-faint)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes via SQLite FTS5 (supports C++, 2027-01, tags)..."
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
        </div>
      </div>

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
        {/* Left List */}
        <aside className="lg:col-span-3 bt-card overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-[var(--bt-border)] text-[11px] text-[var(--bt-text-faint)] font-mono flex justify-between">
            <span>{notes.length} note{notes.length === 1 ? '' : 's'}</span>
            <span>FTS5</span>
          </div>
          <div className="overflow-y-auto divide-y divide-[var(--bt-border)] flex-1 max-h-[620px]">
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
                      <span className="text-sm font-medium truncate">{n.title}</span>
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
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono text-[var(--bt-text-faint)] hidden sm:inline">
                    {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Edited' : 'Saved ✓'}
                  </span>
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

              {/* Editor Body */}
              <div className={`flex-1 grid gap-3 min-h-[380px] ${viewMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                {(viewMode === 'write' || viewMode === 'split') && (
                  <textarea
                    ref={textareaRef}
                    value={draftBody}
                    onChange={(e) => {
                      setDraftBody(e.target.value);
                      setDirty(true);
                    }}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                        e.preventDefault();
                        void persistNote();
                      }
                    }}
                    rows={16}
                    className="w-full h-full bt-input p-3.5 text-sm font-mono leading-relaxed resize-y"
                    placeholder="Write Markdown... Link ideas with [[Another Note]] or add checklists with - [ ]."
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

              {/* Footer: word count + outgoing wikilinks + backlinks */}
              <div className="pt-2 border-t border-[var(--bt-border)] space-y-2 text-xs">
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
                  <div className="flex flex-wrap items-center gap-1.5 text-[var(--bt-text-muted)]">
                    <span>Backlinks:</span>
                    {backlinks.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => setSelectedId(b.id)}
                        className="px-2 py-0.5 rounded-md bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] hover:underline cursor-pointer"
                      >
                        {b.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
