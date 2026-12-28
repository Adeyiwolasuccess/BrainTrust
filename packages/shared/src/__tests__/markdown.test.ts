import { describe, expect, it } from 'vitest';
import { countWords, extractWikilinks, serializeNoteToMarkdown, slugify } from '../markdown.js';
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

  it('serializes Obsidian-compatible YAML frontmatter', () => {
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
      createdAt: '2027-01-04T12:00:00.000Z',
      updatedAt: '2027-01-04T12:30:00.000Z',
    };
    const serialized = serializeNoteToMarkdown(note, 'Writing');
    expect(serialized).toContain('title: "Essay Draft: 2027 Plans"');
    expect(serialized).toContain('type: writing_draft');
    expect(serialized).toContain('date: 2027-01-04');
    expect(serialized).toContain('track: Writing');
    expect(serialized).toContain('tags: [writing, 2027]');
    expect(serialized).toContain('word_count: 5');
    expect(serialized).toContain('Starting strong with [[Daily Note]].');
  });
});
