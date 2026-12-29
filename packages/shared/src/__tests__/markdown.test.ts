import { describe, expect, it } from 'vitest';
import {
  countWords,
  extractBacklinkSnippet,
  extractWikilinks,
  parseMarkdownWithFrontmatter,
  serializeNoteToMarkdown,
  slugify,
} from '../markdown.js';
import type { Note } from '../schemas.js';

describe('markdown utilities', () => {
  it('counts words cleanly across blank and markdown text', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   \n  ')).toBe(0);
    expect(countWords('# Heading\nSome **bold** words and [[Link Name]] here.')).toBe(8);
  });

  it('extracts unique wikilinks including aliases', () => {
    const md = 'Review [[Linear Algebra]] and [[pandas notes|Pandas]] plus [[linear algebra]].';
    expect(extractWikilinks(md)).toEqual(['Linear Algebra', 'pandas notes']);
  });

  it('slugifies titles safely', () => {
    expect(slugify('CS Degree (Y2): Algorithms!')).toBe('cs-degree-y2-algorithms');
    expect(slugify('   ')).toBe('note');
  });

  it('serializes and round-trips Obsidian-compatible YAML frontmatter', () => {
    const note: Note = {
      id: 'n1',
      title: 'Essay Draft: 2027 Plans',
      slug: 'essay-draft-2027-plans',
      type: 'writing_draft',
      logicalDate: '2027-01-04',
      trackId: 't3',
      goalId: null,
      body: 'Starting strong with [[Daily Note]].',
      tags: ['writing', '2027'],
      wordCount: 5,
      writingStage: 'draft',
      wordTarget: 1200,
      pinned: true,
      vaultPath: 'writing/essay-draft-2027-plans.md',
      createdAt: '2027-01-04T12:00:00.000Z',
      updatedAt: '2027-01-04T12:30:00.000Z',
    };
    const serialized = serializeNoteToMarkdown(note, 'Writing');
    expect(serialized).toContain('braintrust_id: n1');
    expect(serialized).toContain('title: "Essay Draft: 2027 Plans"');
    expect(serialized).toContain('writing_stage: draft');
    expect(serialized).toContain('word_target: 1200');
    expect(serialized).toContain('pinned: true');

    const parsed = parseMarkdownWithFrontmatter(serialized, 'fallback');
    expect(parsed.braintrustId).toBe('n1');
    expect(parsed.title).toBe('Essay Draft: 2027 Plans');
    expect(parsed.type).toBe('writing_draft');
    expect(parsed.logicalDate).toBe('2027-01-04');
    expect(parsed.trackName).toBe('Writing');
    expect(parsed.tags).toEqual(['writing', '2027']);
    expect(parsed.writingStage).toBe('draft');
    expect(parsed.wordTarget).toBe(1200);
    expect(parsed.pinned).toBe(true);
    expect(parsed.body.trim()).toBe('Starting strong with [[Daily Note]].');
  });

  it('parses plain external Obsidian markdown without frontmatter', () => {
    const parsed = parseMarkdownWithFrontmatter('# Graph Theory Recap\nBFS runs in O(V + E).', 'graph-theory');
    expect(parsed.braintrustId).toBeNull();
    expect(parsed.title).toBe('Graph Theory Recap');
    expect(parsed.type).toBeNull();
    expect(parsed.body).toContain('BFS runs in O(V + E).');
  });

  it('extracts backlink snippet around a wikilink', () => {
    const md = '# Plan\n\n- Remember to compare baselines against [[Gradient Boosting Notes|XGBoost]] before tuning.\n\nDone.';
    expect(extractBacklinkSnippet(md, 'Gradient Boosting Notes')).toBe(
      'Remember to compare baselines against [[Gradient Boosting Notes|XGBoost]] before tuning.',
    );
  });
});
