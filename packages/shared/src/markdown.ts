import type { Note, TrackBalanceItem, FrictionSummaryItem } from './schemas.js';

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

export function serializeNoteToMarkdown(note: Note, trackName?: string): string {
  const lines: string[] = [
    '---',
    `title: ${escapeYamlString(note.title)}`,
    `type: ${note.type}`,
  ];
  if (note.logicalDate) {
    lines.push(`date: ${note.logicalDate}`);
  }
  if (trackName) {
    lines.push(`track: ${escapeYamlString(trackName)}`);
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
