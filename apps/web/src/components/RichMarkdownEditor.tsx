import { useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { NOTE_TYPE_LABELS, type Note } from '@braintrust/shared';
import {
  Calendar,
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Info,
  Link2,
  Minus,
  Quote,
  Table2,
} from 'lucide-react';

interface SlashItem {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  Icon: typeof Heading1;
  snippet: (logicalDate?: string) => { text: string; caretOffset?: number };
}

const SLASH_COMMANDS: SlashItem[] = [
  { id: 'h1', label: 'Heading 1', hint: 'Large section title', keywords: 'h1 title big', Icon: Heading1, snippet: () => ({ text: '# ' }) },
  { id: 'h2', label: 'Heading 2', hint: 'Section heading', keywords: 'h2 heading section', Icon: Heading2, snippet: () => ({ text: '## ' }) },
  { id: 'h3', label: 'Heading 3', hint: 'Sub-heading', keywords: 'h3 sub', Icon: Heading3, snippet: () => ({ text: '### ' }) },
  { id: 'todo', label: 'Checklist', hint: 'Interactive task item', keywords: 'todo task check checkbox', Icon: CheckSquare, snippet: () => ({ text: '- [ ] ' }) },
  { id: 'code', label: 'Code Block', hint: 'Fenced code snippet', keywords: 'code snippet python js', Icon: Code2, snippet: () => ({ text: '```\n\n```', caretOffset: -4 }) },
  { id: 'callout', label: 'Callout (Note)', hint: 'Highlighted note box', keywords: 'callout note tip warning info', Icon: Info, snippet: () => ({ text: '> [!NOTE] Key Idea\n> ' }) },
  { id: 'quote', label: 'Blockquote', hint: 'Highlighted excerpt', keywords: 'quote blockquote', Icon: Quote, snippet: () => ({ text: '> ' }) },
  { id: 'table', label: 'Table', hint: '2-column Markdown table', keywords: 'table grid columns', Icon: Table2, snippet: () => ({ text: '| Column A | Column B |\n| --- | --- |\n|  |  |' }) },
  { id: 'divider', label: 'Divider', hint: 'Horizontal rule', keywords: 'hr divider line rule', Icon: Minus, snippet: () => ({ text: '\n---\n' }) },
  { id: 'card', label: 'Flashcard', hint: 'Term :: Definition', keywords: 'card flashcard recall study', Icon: Link2, snippet: () => ({ text: 'Term :: Definition' }) },
  { id: 'date', label: "Today's Date", hint: 'Insert logical YYYY-MM-DD', keywords: 'date today day', Icon: Calendar, snippet: (d) => ({ text: d ?? new Date().toISOString().slice(0, 10) }) },
];

type TriggerState =
  | { kind: 'slash'; start: number; query: string }
  | { kind: 'wikilink'; start: number; query: string }
  | null;

function detectTrigger(text: string, caret: number): TriggerState {
  const before = text.slice(0, caret);

  // Check [[wikilink trigger first (most specific)
  const wikiMatch = /\[\[([^\]\n]*)$/.exec(before);
  if (wikiMatch) {
    return {
      kind: 'wikilink',
      start: caret - wikiMatch[0].length,
      query: wikiMatch[1] ?? '',
    };
  }

  // Check /slash command at line start or after whitespace
  const slashMatch = /(?:^|\s)(\/[a-zA-Z0-9]*)$/.exec(before);
  if (slashMatch) {
    const token = slashMatch[1] ?? '/';
    return {
      kind: 'slash',
      start: caret - token.length,
      query: token.slice(1),
    };
  }

  return null;
}

export function RichMarkdownEditor({
  value,
  onChange,
  notesIndex = [],
  logicalDate,
  placeholder,
  rows = 14,
  className = '',
  borderless = false,
  onSaveShortcut,
  textareaRef: externalRef,
}: {
  value: string;
  onChange: (next: string) => void;
  notesIndex?: Note[];
  logicalDate?: string;
  placeholder?: string;
  rows?: number;
  className?: string;
  borderless?: boolean;
  onSaveShortcut?: () => void;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const ref = externalRef ?? internalRef;

  const [trigger, setTrigger] = useState<TriggerState>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const slashMatches = useMemo(() => {
    if (trigger?.kind !== 'slash') return [];
    const q = trigger.query.toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) => cmd.label.toLowerCase().includes(q) || cmd.keywords.includes(q) || cmd.id.includes(q),
    );
  }, [trigger]);

  const wikiMatches = useMemo(() => {
    if (trigger?.kind !== 'wikilink') return [];
    const q = trigger.query.trim().toLowerCase();
    const matched = q
      ? notesIndex.filter((n) => n.title.toLowerCase().includes(q))
      : notesIndex;
    return matched.slice(0, 8);
  }, [trigger, notesIndex]);

  const exactWikiExists = trigger?.kind === 'wikilink'
    && trigger.query.trim().length > 0
    && notesIndex.some((n) => n.title.toLowerCase() === trigger.query.trim().toLowerCase());

  const menuItemCount = trigger?.kind === 'slash'
    ? slashMatches.length
    : trigger?.kind === 'wikilink'
      ? wikiMatches.length + (trigger.query.trim() && !exactWikiExists ? 1 : 0)
      : 0;

  const applyReplacement = (insertText: string, caretOffset = 0) => {
    const el = ref.current;
    if (!el || !trigger) return;
    const caret = el.selectionStart;
    const next = `${value.slice(0, trigger.start)}${insertText}${value.slice(caret)}`;
    onChange(next);
    setTrigger(null);
    setSelectedIndex(0);

    const nextCaret = trigger.start + insertText.length + caretOffset;
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  };

  const chooseSlashItem = (item: SlashItem) => {
    const { text, caretOffset } = item.snippet(logicalDate);
    applyReplacement(text, caretOffset ?? 0);
  };

  const chooseWikilink = (title: string) => {
    applyReplacement(`[[${title}]]`);
  };

  const updateTriggerFromEl = (text: string, el: HTMLTextAreaElement) => {
    const found = detectTrigger(text, el.selectionStart);
    setTrigger(found);
    setSelectedIndex(0);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (onSaveShortcut) {
        e.preventDefault();
        onSaveShortcut();
      }
      return;
    }

    if (trigger && menuItemCount > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % menuItemCount);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + menuItemCount) % menuItemCount);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setTrigger(null);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        if (trigger.kind === 'slash') {
          const item = slashMatches[selectedIndex];
          if (item) chooseSlashItem(item);
        } else {
          if (selectedIndex < wikiMatches.length) {
            const note = wikiMatches[selectedIndex];
            if (note) chooseWikilink(note.title);
          } else if (trigger.query.trim()) {
            chooseWikilink(trigger.query.trim());
          }
        }
        return;
      }
    } else if (e.key === 'Escape' && trigger) {
      setTrigger(null);
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col">
      <textarea
        ref={ref}
        value={value}
        rows={rows}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next);
          updateTriggerFromEl(next, e.target);
        }}
        onKeyDown={handleKeyDown}
        onClick={(e) => updateTriggerFromEl(value, e.currentTarget)}
        onBlur={() => {
          window.setTimeout(() => setTrigger(null), 160);
        }}
        placeholder={placeholder ?? 'Write Markdown... Type / for blocks or [[ to link notes.'}
        className={borderless
          ? `w-full h-full bg-transparent border-0 outline-none focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--bt-accent)] focus-visible:outline-offset-[-2px] rounded-[8px] text-[var(--bt-text)] placeholder:text-[var(--bt-text-faint)] p-1 text-base leading-[1.7] resize-y ${className}`
          : `w-full h-full bt-input p-3.5 text-sm font-mono leading-relaxed resize-y ${className}`}
      />

      {/* Slash Command Palette */}
      {trigger?.kind === 'slash' && slashMatches.length > 0 && (
        <div
          className="absolute left-3 bottom-3 sm:bottom-auto sm:top-12 z-40 w-72 max-h-72 overflow-y-auto bt-card-elevated p-1.5 bt-page-in"
        >
          <div className="px-2 py-1 text-sm font-semibold text-[var(--bt-text-faint)]">
            Insert block (↑↓ Enter)
          </div>
          {slashMatches.map((item, idx) => {
            const active = idx === selectedIndex;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  chooseSlashItem(item);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-left text-sm cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                  color: active ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold truncate">{item.label}</div>
                  <div className="text-sm text-[var(--bt-text-faint)] truncate">{item.hint}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Wikilink Autocomplete Popup */}
      {trigger?.kind === 'wikilink' && menuItemCount > 0 && (
        <div
          className="absolute left-3 bottom-3 sm:bottom-auto sm:top-12 z-40 w-80 max-h-72 overflow-y-auto bt-card-elevated p-1.5 bt-page-in"
        >
          <div className="px-2 py-1 text-sm font-semibold text-[var(--bt-text-faint)] flex items-center gap-1">
            <Link2 className="w-3.5 h-3.5" /> Link note (↑↓ Enter)
          </div>
          {wikiMatches.map((note, idx) => {
            const active = idx === selectedIndex;
            return (
              <button
                key={note.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  chooseWikilink(note.title);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-sm cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                  color: active ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <span className="font-medium truncate">{note.title}</span>
                <span className="text-sm text-[var(--bt-text-faint)] shrink-0">
                  {NOTE_TYPE_LABELS[note.type]}
                </span>
              </button>
            );
          })}
          {trigger.query.trim() && !exactWikiExists && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                chooseWikilink(trigger.query.trim());
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-sm cursor-pointer transition-colors"
              style={{
                backgroundColor: selectedIndex === wikiMatches.length ? 'var(--bt-warn-soft)' : 'transparent',
                color: 'var(--bt-warn)',
              }}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium truncate">Create link [[{trigger.query.trim()}]]</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
