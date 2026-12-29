import {
  NoteTypeSchema,
  WritingStageSchema,
  type FlashcardRating,
  type FrictionSummaryItem,
  type Note,
  type NoteType,
  type TrackBalanceItem,
  type WritingStage,
} from './schemas.js';
import { addDays } from './date.js';

export function countWords(text: string): number {
  const stripped = text
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z0-9_-]*/g, ' '))
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/[#>*_~`|\[\]()]/g, ' ')
    .trim();

  if (!stripped) return 0;
  return stripped.split(/\s+/).filter((token) => /[a-zA-Z0-9]/.test(token)).length;
}

export function extractWikilinks(markdown: string): string[] {
  const regex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
  const seen = new Set<string>();
  const results: string[] = [];

  let match: RegExpExecArray | null = regex.exec(markdown);
  while (match !== null) {
    const raw = (match[1] ?? '').trim();
    const key = raw.toLowerCase();
    if (raw.length > 0 && !seen.has(key)) {
      seen.add(key);
      results.push(raw);
    }
    match = regex.exec(markdown);
  }
  return results;
}

export function extractBacklinkSnippet(markdown: string, targetTitle: string, maxLen = 180): string {
  const targetLower = targetTitle.trim().toLowerCase();
  if (!targetLower) return '';

  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes(`[[${targetLower}]]`) || lower.includes(`[[${targetLower}|`)) {
      const cleaned = line
        .replace(/^#+\s+/, '')
        .replace(/^[-*]\s+(\[[ xX]\]\s+)?/, '')
        .replace(/^>\s+/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length <= maxLen) return cleaned;
      return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
    }
  }
  return '';
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || 'note';
}

function escapeYamlString(value: string): string {
  if (/[:#\[\]{}&*!|>'"%@`\n]/.test(value) || value.trim() !== value) {
    return JSON.stringify(value);
  }
  return value;
}

function unquoteYamlString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseYamlArray(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    return trimmed ? [unquoteYamlString(trimmed)] : [];
  }
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return [];
  const items: string[] = [];
  let current = '';
  let inQuotes: '"' | "'" | null = null;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]!;
    if ((ch === '"' || ch === "'") && inner[i - 1] !== '\\') {
      if (inQuotes === ch) inQuotes = null;
      else if (!inQuotes) inQuotes = ch;
      current += ch;
    } else if (ch === ',' && !inQuotes) {
      const cleaned = unquoteYamlString(current);
      if (cleaned) items.push(cleaned);
      current = '';
    } else {
      current += ch;
    }
  }
  const last = unquoteYamlString(current);
  if (last) items.push(last);
  return items;
}

export interface ParsedMarkdownNote {
  braintrustId: string | null;
  title: string;
  type: NoteType | null;
  logicalDate: string | null;
  trackName: string | null;
  tags: string[];
  writingStage: WritingStage | null;
  wordTarget: number | null;
  pinned: boolean;
  updatedAt: string | null;
  body: string;
}

export function parseMarkdownWithFrontmatter(raw: string, fallbackTitle: string): ParsedMarkdownNote {
  const normalized = raw.replace(/\r\n/g, '\n');
  let body = normalized;
  const meta = new Map<string, string>();

  const fmMatch = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);
  if (fmMatch) {
    const header = fmMatch[1] ?? '';
    body = (fmMatch[2] ?? '').replace(/^\n/, '');
    for (const line of header.split('\n')) {
      const sepIdx = line.indexOf(':');
      if (sepIdx <= 0) continue;
      const key = line.slice(0, sepIdx).trim().toLowerCase();
      const val = line.slice(sepIdx + 1).trim();
      meta.set(key, val);
    }
  }

  let title = meta.has('title') ? unquoteYamlString(meta.get('title')!) : '';
  if (!title) {
    const headingMatch = /^#\s+(.+)$/m.exec(body);
    title = headingMatch?.[1]?.trim() || fallbackTitle;
  }

  const parsedType = meta.has('type') ? NoteTypeSchema.safeParse(unquoteYamlString(meta.get('type')!)) : null;
  const parsedStage = meta.has('writing_stage')
    ? WritingStageSchema.safeParse(unquoteYamlString(meta.get('writing_stage')!))
    : null;
  const rawDate = meta.has('date') ? unquoteYamlString(meta.get('date')!) : null;
  const logicalDate = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;
  const rawTarget = meta.has('word_target') ? Number(meta.get('word_target')) : NaN;
  const wordTarget = Number.isInteger(rawTarget) && rawTarget > 0 ? rawTarget : null;
  const rawPinned = meta.get('pinned')?.toLowerCase();

  return {
    braintrustId: meta.has('braintrust_id') ? (unquoteYamlString(meta.get('braintrust_id')!) || null) : null,
    title: title.slice(0, 200),
    type: parsedType?.success ? parsedType.data : null,
    logicalDate,
    trackName: meta.has('track') ? (unquoteYamlString(meta.get('track')!) || null) : null,
    tags: meta.has('tags') ? parseYamlArray(meta.get('tags')!) : [],
    writingStage: parsedStage?.success ? parsedStage.data : null,
    wordTarget,
    pinned: rawPinned === 'true' || rawPinned === '1',
    updatedAt: meta.has('updated_at') ? (unquoteYamlString(meta.get('updated_at')!) || null) : null,
    body,
  };
}

export function serializeNoteToMarkdown(note: Note, trackName?: string): string {
  const lines: string[] = [
    '---',
    `braintrust_id: ${note.id}`,
    `title: ${escapeYamlString(note.title)}`,
    `type: ${note.type}`,
  ];
  if (note.logicalDate) {
    lines.push(`date: ${note.logicalDate}`);
  }
  if (trackName) {
    lines.push(`track: ${escapeYamlString(trackName)}`);
  }
  if (note.writingStage) {
    lines.push(`writing_stage: ${note.writingStage}`);
  }
  if (note.wordTarget !== null) {
    lines.push(`word_target: ${note.wordTarget}`);
  }
  if (note.pinned) {
    lines.push('pinned: true');
  }
  if (note.tags.length > 0) {
    lines.push(`tags: [${note.tags.map((t) => escapeYamlString(t)).join(', ')}]`);
  } else {
    lines.push('tags: []');
  }
  lines.push(`word_count: ${note.wordCount}`);
  lines.push(`updated_at: ${note.updatedAt}`);
  lines.push('---', '');

  const body = note.body.trimEnd();
  return `${lines.join('\n')}${body}\n`;
}

export function buildDailyNoteTemplate(logicalDate: string): string {
  return [
    `# Daily Note — ${logicalDate}`,
    '',
    '## Notes & Scratchpad',
    '',
    '',
    '## Captures & Parked Thoughts',
    '',
    '## Focus Log',
    '',
  ].join('\n');
}

export function buildWeeklyReviewTemplate(
  weekStart: string,
  weekEnd: string,
  trackBalance: TrackBalanceItem[],
  frictionSummary: FrictionSummaryItem[],
  totalFocusMinutes: number,
  wordsLogged: number,
): string {
  const balanceLines = trackBalance.map(
    (t) => `- **${t.trackName}**: ${t.actualFocusMinutes}/${t.plannedMinutes} min focus (${t.completionRate}% check-in rate)`,
  );
  const topFriction = frictionSummary.length > 0
    ? frictionSummary.slice(0, 3).map((f) => `${f.label} (${f.count})`).join(', ')
    : 'None logged this week';

  return [
    `# Weekly Review (${weekStart} → ${weekEnd})`,
    '',
    `- **Total Focus:** ${totalFocusMinutes} min`,
    `- **Words Logged:** ${wordsLogged}`,
    `- **Top Friction:** ${topFriction}`,
    '',
    '## Track Balance Check',
    ...balanceLines,
    '',
    '## What Worked This Week?',
    '- ',
    '',
    '## What Crowded Out What?',
    '- ',
    '',
    '## One Concrete Adjustment for Next Week',
    '- ',
    '',
  ].join('\n');
}

export interface ExtractedFlashcard {
  front: string;
  back: string;
}

/**
 * Extracts universal Markdown flashcards outside YAML frontmatter and fenced code blocks.
 * Supports:
 *   1) Inline `Term :: Definition`
 *   2) Adjacent `Q: Question` followed by `A: Answer`
 */
export function extractFlashcardsFromMarkdown(markdown: string): ExtractedFlashcard[] {
  const normalized = markdown
    .replace(/\r\n/g, '\n')
    .replace(/^---\n[\s\S]*?\n---\n?/, '');

  const lines = normalized.split('\n');
  const results: ExtractedFlashcard[] = [];
  const seen = new Set<string>();
  let inCode = false;

  const pushCard = (rawFront: string, rawBack: string) => {
    const front = rawFront.trim().slice(0, 300);
    const back = rawBack.trim().slice(0, 1000);
    if (!front || !back) return;
    const key = front.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ front, back });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i] ?? '';
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !trimmed) continue;

    // Syntax 2: Q: ... followed by A: ...
    const qMatch = /^Q:\s*(.+)$/i.exec(trimmed);
    if (qMatch && i + 1 < lines.length) {
      const nextTrim = (lines[i + 1] ?? '').trim();
      const aMatch = /^A:\s*(.+)$/i.exec(nextTrim);
      if (aMatch) {
        pushCard(qMatch[1] ?? '', aMatch[1] ?? '');
        i += 1;
        continue;
      }
    }

    // Syntax 1: Inline `Term :: Definition` (also allow leading bullet `- `)
    const cleaned = trimmed.replace(/^[-*]\s+/, '');
    const sepIdx = cleaned.indexOf('::');
    if (sepIdx > 0 && sepIdx < cleaned.length - 2) {
      const front = cleaned.slice(0, sepIdx);
      const back = cleaned.slice(sepIdx + 2);
      if (front.trim().length > 0 && back.trim().length > 0) {
        pushCard(front, back);
      }
    }
  }

  return results;
}

export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}

export interface Sm2Result extends Sm2State {
  dueDate: string;
}

/**
 * Deterministic SM-2 spaced-repetition scheduler.
 */
export function computeNextSm2State(
  prev: Sm2State,
  rating: FlashcardRating,
  todayDate: string,
): Sm2Result {
  const ease = Number.isFinite(prev.easeFactor) ? Math.max(1.3, prev.easeFactor) : 2.5;
  const interval = Math.max(0, Math.round(prev.intervalDays));
  const reps = Math.max(0, Math.round(prev.repetitions));

  if (rating === 'again') {
    const nextEase = Math.max(1.3, Math.round((ease - 0.2) * 100) / 100);
    return {
      easeFactor: nextEase,
      intervalDays: 1,
      repetitions: 0,
      dueDate: addDays(todayDate, 1),
    };
  }

  if (rating === 'hard') {
    const nextInterval = reps === 0 ? 1 : Math.max(interval + 1, Math.round(interval * 1.2));
    const nextEase = Math.max(1.3, Math.round((ease - 0.15) * 100) / 100);
    return {
      easeFactor: nextEase,
      intervalDays: nextInterval,
      repetitions: reps + 1,
      dueDate: addDays(todayDate, nextInterval),
    };
  }

  if (rating === 'easy') {
    const base = reps === 0 ? 4 : reps === 1 ? 7 : Math.round(interval * ease * 1.3);
    const nextInterval = Math.max(interval + 1, base);
    const nextEase = Math.round((ease + 0.15) * 100) / 100;
    return {
      easeFactor: nextEase,
      intervalDays: nextInterval,
      repetitions: reps + 1,
      dueDate: addDays(todayDate, nextInterval),
    };
  }

  // 'good'
  const nextInterval = reps === 0 ? 1 : reps === 1 ? 6 : Math.max(interval + 1, Math.round(interval * ease));
  return {
    easeFactor: Math.round(ease * 100) / 100,
    intervalDays: nextInterval,
    repetitions: reps + 1,
    dueDate: addDays(todayDate, nextInterval),
  };
}
