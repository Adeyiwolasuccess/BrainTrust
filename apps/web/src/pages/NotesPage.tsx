import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  countWords,
  extractWikilinks,
  NOTE_TYPE_LABELS,
  type Note,
  type NoteBacklink,
  type NoteType,
  type Track,
} from '@braintrust/shared';
import { FileText, Link2, Plus, Save, Search, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';

const TYPE_OPTIONS: Array<{ value: '' | NoteType; label: string }> = [
  { value: '', label: 'All' },
  { value: 'daily_note', label: 'Daily' },
  { value: 'capture', label: 'Captures' },
  { value: 'study_note', label: 'Study' },
  { value: 'writing_draft', label: 'Writing' },
  { value: 'weekly_review', label: 'Reviews' },
];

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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backlinks, setBacklinks] = useState<NoteBacklink[]>([]);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftType, setDraftType] = useState<NoteType>('study_note');
  const [draftTrackId, setDraftTrackId] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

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
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const liveWordCount = useMemo(() => countWords(draftBody), [draftBody]);
  const outgoingLinks = useMemo(() => extractWikilinks(draftBody), [draftBody]);

  const handleSave = async () => {
    if (!selectedId) return;
    setSaving(true);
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
        body: draftBody,
      });
      setDirty(false);
      await loadList();
      const updated = await api.getNote(selectedId);
      setBacklinks(updated.backlinks);
      onToast('Note saved.');
    } finally {
      setSaving(false);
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
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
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
                className="px-2.5 py-1.5 rounded-md text-xs border cursor-pointer"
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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[540px]">
        {/* Left List */}
        <aside className="lg:col-span-4 bt-card overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-[var(--bt-border)] text-[11px] text-[var(--bt-text-faint)] font-mono flex justify-between">
            <span>{notes.length} note{notes.length === 1 ? '' : 's'}</span>
            <span>FTS5 indexed</span>
          </div>
          <div className="overflow-y-auto divide-y divide-[var(--bt-border)] flex-1 max-h-[600px]">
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
                    className="w-full text-left p-3 transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                    }}
                  >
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

        {/* Right Editor */}
        <section className="lg:col-span-8 bt-card p-4 flex flex-col gap-3">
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
                  className="bt-input flex-1 px-3 py-2 text-base font-semibold"
                  placeholder="Note title"
                />
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleSave()}
                    disabled={!dirty || saving}
                    className="bt-btn bt-btn-primary px-3.5 py-2 text-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : dirty ? 'Save' : 'Saved'}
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

              <textarea
                value={draftBody}
                onChange={(e) => {
                  setDraftBody(e.target.value);
                  setDirty(true);
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                    e.preventDefault();
                    void handleSave();
                  }
                }}
                rows={16}
                className="w-full flex-1 bt-input p-3.5 text-sm font-mono leading-relaxed resize-y"
                placeholder="Write Markdown... Link ideas with [[Another Note]]."
              />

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
                            className="px-2 py-0.5 rounded bg-[var(--bt-surface-2)] border border-[var(--bt-border)] hover:border-[var(--bt-accent)] cursor-pointer"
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
                        className="px-2 py-0.5 rounded bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] hover:underline cursor-pointer"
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
