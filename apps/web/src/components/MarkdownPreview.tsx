import type { ReactNode } from 'react';
import { AlertTriangle, Check, Info, Lightbulb, Sparkles } from 'lucide-react';

const CALLOUT_STYLES: Record<string, { label: string; color: string; bg: string; Icon: typeof Info }> = {
  note: { label: 'Note', color: 'var(--bt-accent)', bg: 'var(--bt-accent-soft)', Icon: Info },
  tip: { label: 'Tip', color: 'var(--bt-success)', bg: 'var(--bt-success-soft)', Icon: Lightbulb },
  important: { label: 'Important', color: 'var(--bt-accent)', bg: 'var(--bt-accent-soft)', Icon: Sparkles },
  warning: { label: 'Warning', color: 'var(--bt-warn)', bg: 'var(--bt-warn-soft)', Icon: AlertTriangle },
  caution: { label: 'Caution', color: 'var(--bt-danger)', bg: 'var(--bt-danger-soft)', Icon: AlertTriangle },
};

/**
 * Pure, XSS-safe React Markdown renderer (no dangerouslySetInnerHTML)
 * with interactive task checkboxes, Obsidian callouts, Markdown tables, and clickable [[wikilinks]].
 */
export function MarkdownPreview({
  content,
  onToggleCheckbox,
  onWikilinkClick,
  compact = false,
}: {
  content: string;
  onToggleCheckbox?: (lineIndex: number) => void;
  onWikilinkClick?: (targetTitle: string) => void;
  compact?: boolean;
}) {
  const renderInline = (text: string, keyPrefix: string): ReactNode[] => {
    const tokenRe = /(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
    const parts = text.split(tokenRe);
    return parts.map((part, idx) => {
      const key = `${keyPrefix}-${idx}`;
      if (part.startsWith('[[') && part.endsWith(']]')) {
        const inner = part.slice(2, -2);
        const [rawTarget, rawAlias] = inner.split('|');
        const target = (rawTarget ?? '').trim();
        const label = (rawAlias ?? target).trim();
        if (onWikilinkClick) {
          return (
            <button
              key={key}
              type="button"
              onClick={() => onWikilinkClick(target)}
              className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md text-[0.95em] font-medium bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] hover:underline cursor-pointer"
            >
              {label}
            </button>
          );
        }
        return (
          <span
            key={key}
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md text-[0.95em] font-medium bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]"
          >
            {label}
          </span>
        );
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={key} className="font-semibold text-[var(--bt-text)]">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return <em key={key} className="italic">{part.slice(1, -1)}</em>;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={key}
            className="font-mono text-[0.95em] px-1.5 py-0.5 rounded bg-[var(--bt-surface-2)] border border-[var(--bt-border)] text-[var(--bt-text)]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={key}>{part}</span>;
    });
  };

  const splitTableRow = (rowLine: string): string[] => {
    return rowLine
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  };

  const lines = content.split('\n');
  const elements: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    // Fenced code blocks
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      const start = i;
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      elements.push(
        <pre
          key={`code-${start}`}
          className="font-mono text-sm p-3 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)] overflow-x-auto leading-relaxed"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      i += 1;
      continue;
    }

    // Markdown tables
    const nextLine = lines[i + 1]?.trim() ?? '';
    if (trimmed.startsWith('|') && /^\|?[\s:-]+\|[\s|:-]*$/.test(nextLine)) {
      const start = i;
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        rows.push(splitTableRow(lines[i]!));
        i += 1;
      }
      elements.push(
        <div key={`tbl-${start}`} className="overflow-x-auto rounded-lg border border-[var(--bt-border)] my-1.5">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[var(--bt-surface-2)] border-b border-[var(--bt-border)]">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3 py-2 font-semibold text-[var(--bt-text)]">
                    {renderInline(h, `th-${start}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bt-border)]">
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-2 text-[var(--bt-text-muted)]">
                      {renderInline(r[ci] ?? '', `td-${start}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (trimmed === '') {
      i += 1;
      continue;
    }

    if (trimmed === '---' || trimmed === '***') {
      elements.push(<hr key={`hr-${i}`} className="border-[var(--bt-border)] my-2" />);
      i += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      elements.push(
        <h3 key={`h3-${i}`} className={`bt-display font-medium tracking-[-0.015em] pt-2 text-[var(--bt-text)] ${compact ? 'text-[1.05rem]' : 'text-[1.2rem]'}`}>
          {renderInline(line.slice(4), `h3-${i}`)}
        </h3>,
      );
      i += 1;
      continue;
    }

    if (line.startsWith('## ')) {
      elements.push(
        <h2
          key={`h2-${i}`}
          className={`bt-display font-medium tracking-[-0.02em] pt-3 pb-1 border-b border-[var(--bt-border)] text-[var(--bt-text)] ${compact ? 'text-[1.2rem]' : 'text-[1.4rem]'}`}
        >
          {renderInline(line.slice(3), `h2-${i}`)}
        </h2>,
      );
      i += 1;
      continue;
    }

    if (line.startsWith('# ')) {
      elements.push(
        <h1 key={`h1-${i}`} className={`bt-display font-medium tracking-[-0.025em] text-[var(--bt-text)] ${compact ? 'text-[1.45rem]' : 'text-[1.85rem] leading-tight'}`}>
          {renderInline(line.slice(2), `h1-${i}`)}
        </h1>,
      );
      i += 1;
      continue;
    }

    // Obsidian Callouts: > [!NOTE] Optional title
    const calloutMatch = /^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(trimmed);
    if (calloutMatch) {
      const start = i;
      const kindKey = (calloutMatch[1] ?? 'note').toLowerCase();
      const style = CALLOUT_STYLES[kindKey] ?? CALLOUT_STYLES.note!;
      const title = (calloutMatch[2] ?? '').trim() || style.label;
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        bodyLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const CalloutIcon = style.Icon;
      elements.push(
        <div
          key={`co-${start}`}
          className="rounded-lg p-3 border-l-4 space-y-1 my-1"
          style={{
            backgroundColor: style.bg,
            borderLeftColor: style.color,
          }}
        >
          <div className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: style.color }}>
            <CalloutIcon className="w-3.5 h-3.5" />
            <span>{title}</span>
          </div>
          {bodyLines.map((bLine, bi) => (
            <p key={bi} className="text-[var(--bt-text)]/90 leading-relaxed text-[0.95em]">
              {renderInline(bLine, `co-${start}-${bi}`)}
            </p>
          ))}
        </div>,
      );
      continue;
    }

    if (trimmed.startsWith('> ')) {
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="pl-3 py-1 border-l-2 border-[var(--bt-accent)] text-[var(--bt-text-muted)] italic"
        >
          {renderInline(trimmed.slice(2), `bq-${i}`)}
        </blockquote>,
      );
      i += 1;
      continue;
    }

    // Interactive task checkboxes: - [ ] or - [x]
    const taskMatch = /^(\s*)[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (taskMatch) {
      const lineIndex = i;
      const checked = (taskMatch[2] ?? '').toLowerCase() === 'x';
      const taskText = taskMatch[3] ?? '';
      elements.push(
        <div key={`task-${i}`} className="flex items-start gap-2.5 py-0.5">
          <button
            type="button"
            onClick={() => onToggleCheckbox?.(lineIndex)}
            disabled={!onToggleCheckbox}
            className="mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-[background-color,border-color,color] duration-150 cursor-pointer disabled:cursor-default"
            style={{
              borderColor: checked ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
              backgroundColor: checked ? 'var(--bt-accent)' : 'var(--bt-bg)',
              color: checked ? 'var(--bt-on-accent)' : 'transparent',
            }}
            aria-label={checked ? 'Mark incomplete' : 'Mark complete'}
          >
            {checked && <Check className="w-3 h-3 stroke-[3]" />}
          </button>
          <span className={checked ? 'line-through text-[var(--bt-text-faint)]' : 'text-[var(--bt-text)]'}>
            {renderInline(taskText, `task-${i}`)}
          </span>
        </div>,
      );
      i += 1;
      continue;
    }

    // Bullet item
    if (/^[-*]\s+/.test(trimmed)) {
      elements.push(
        <div key={`li-${i}`} className="flex items-start gap-2 pl-1">
          <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--bt-accent)] shrink-0 opacity-75" />
          <span className="flex-1 text-[var(--bt-text-muted)]">{renderInline(trimmed.slice(2), `li-${i}`)}</span>
        </div>,
      );
      i += 1;
      continue;
    }

    elements.push(
      <p key={`p-${i}`} className="text-[var(--bt-text-muted)] leading-relaxed [text-wrap:pretty]">
        {renderInline(line, `p-${i}`)}
      </p>,
    );
    i += 1;
  }

  return (
    <div className={`space-y-2.5 ${compact ? 'text-sm' : 'text-base'}`}>
      {elements.length > 0 ? elements : (
        <p className="text-[var(--bt-text-faint)] italic">Nothing here yet. Start typing in Write mode.</p>
      )}
    </div>
  );
}

/** Toggles `- [ ]` <-> `- [x]` on a specific 0-based line index. */
export function toggleMarkdownCheckboxLine(markdown: string, lineIndex: number): string {
  const lines = markdown.split('\n');
  const line = lines[lineIndex];
  if (line === undefined) return markdown;
  if (/^(\s*[-*]\s+\[) (\]\s+.*)$/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*]\s+\[) (\]\s+.*)$/, '$1x$2');
  } else if (/^(\s*[-*]\s+\[)[xX](\]\s+.*)$/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*]\s+\[)[xX](\]\s+.*)$/, '$1 $2');
  }
  return lines.join('\n');
}
