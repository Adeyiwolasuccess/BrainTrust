import {
  NoteTypeSchema,
  WritingStageSchema,
  type FrictionSummaryItem,
  type Note,
  type NoteType,
  type TrackBalanceItem,
  type WritingStage,
} from './schemas.js';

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
