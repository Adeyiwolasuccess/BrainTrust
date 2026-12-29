import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { countWords, extractWikilinks, slugify, WORKSPACE_TEMPLATES } from '@braintrust/shared';

export function seedIfEmpty(db: DatabaseSync): void {
  // Always ensure settings row exists
  db.prepare(`
    INSERT OR IGNORE INTO settings (
      id, day_rollover_hour, theme, default_pomodoro_preset,
      custom_focus_minutes, custom_break_minutes, sound_enabled
    ) VALUES (1, 3, 'dark', '25/5', 45, 10, 1)
  `).run();

  const existing = db.prepare('SELECT COUNT(*) AS count FROM tracks').get() as { count: number };
  if (existing.count > 0) return;

  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const template = WORKSPACE_TEMPLATES.balanced_life;

  db.exec('BEGIN;');
  try {
    const insertTrack = db.prepare(`
      INSERT INTO tracks (id, name, slug, color, icon, weekly_target_minutes, sort_order, archived, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);
    const insertGoal = db.prepare(`
      INSERT INTO goals (id, track_id, title, description, target_date, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?)
    `);
    const insertCommitment = db.prepare(`
      INSERT INTO commitments (
        id, track_id, goal_id, title, schedule_type, days_of_week, weekly_quota_count,
        metric_unit, target_value, floor_value, grace_days_per_week, archived, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);

    let writingTrackId: string | null = null;
    let writingGoalId: string | null = null;

    template.tracks.forEach((t, idx) => {
      const trackId = randomUUID();
      insertTrack.run(trackId, t.name, slugify(t.name), t.color, t.icon, t.weeklyTargetMinutes, idx, now);

      let goalId: string | null = null;
      if (t.goalTitle) {
        goalId = randomUUID();
        insertGoal.run(goalId, trackId, t.goalTitle, t.goalDescription ?? '', `${year}-12-31`, now);
      }

      if (t.name === 'Writing & Ideas') {
        writingTrackId = trackId;
        writingGoalId = goalId;
      }

      for (const c of t.commitments) {
        insertCommitment.run(
          randomUUID(),
          trackId,
          goalId,
          c.title,
          c.scheduleType,
          JSON.stringify(c.daysOfWeek),
          c.weeklyQuotaCount,
          c.metricUnit,
          c.targetValue,
          c.floorValue,
          1,
          now,
        );
      }
    });

    const welcomeTitle = 'Welcome to BrainTrust';
    const welcomeBody = [
      '# Welcome to BrainTrust',
      '',
      'Your personal, local-first **Accountability + Focus + Digital Brain** workspace — completely customizable to your own goals and rhythm.',
      '',
      '## Quick Tips',
      '- Open **Settings → Run Setup Wizard** anytime to pick a starter template, customize your tracks, accent color, and density.',
      '- Press **Ctrl+K** (or **Cmd+K**) anywhere for instant **Quick Capture** — optionally credit captured words straight to your Writing commitment.',
      '- Launch a **Pomodoro** from any Top 3 intention or commitment; completed minutes automatically credit your check-in and log to Today\'s Daily Note.',
      '- Use **Floor vs. Target** on busy weeks: hitting your minimum floor keeps momentum alive without guilt.',
      '- Connect notes with Obsidian-style links like [[Project Roadmap]] or [[Reading List]]. Clicking any unresolved link creates the note in one click.',
      '- Open **Weekly Review** every Sunday to inspect track balance, friction tags, and export clean CSVs or sync two-way with your Markdown vault.',
      '',
      'Everything here is starter content you can edit, rename, or archive anytime in **Tracks & Goals**.',
    ].join('\n');

    const welcomeId = randomUUID();
    db.prepare(`
      INSERT INTO notes (id, title, slug, type, logical_date, track_id, goal_id, body, tags, word_count, created_at, updated_at)
      VALUES (?, ?, ?, 'study_note', NULL, NULL, NULL, ?, ?, ?, ?, ?)
    `).run(
      welcomeId,
      welcomeTitle,
      slugify(welcomeTitle),
      welcomeBody,
      JSON.stringify(['guide', 'starter']),
      countWords(welcomeBody),
      now,
      now,
    );

    const insertLink = db.prepare(`
      INSERT OR IGNORE INTO note_links (id, source_note_id, target_title, target_title_lower)
      VALUES (?, ?, ?, ?)
    `);
    for (const target of extractWikilinks(welcomeBody)) {
      insertLink.run(randomUUID(), welcomeId, target, target.toLowerCase());
    }

    const draftTitle = 'How Daily Systems Beat Bursts of Motivation';
    const draftBody = [
      '# How Daily Systems Beat Bursts of Motivation',
      '',
      '> [!TIP] Starter Draft',
      '> Draft right here in **Writing Studio** — every new word you add automatically credits your daily Writing commitment!',
      '',
      '## Outline',
      '- [ ] Hook: Why relying on willpower stalls out after week two',
      '- [ ] Section 1: Designing a realistic Minimum Viable Floor',
      '- [ ] Section 2: Linking notes and ideas from [[Welcome to BrainTrust]]',
      '- [ ] Conclusion: Small consistent blocks compound quietly over time',
      '',
      '## Rough Opening',
      'Ambition rarely fails from a lack of excitement on day one. It usually fades when a busy week forces an all-or-nothing choice between perfection and quitting.',
      '',
    ].join('\n');

    const draftId = randomUUID();
    db.prepare(`
      INSERT INTO notes (
        id, title, slug, type, logical_date, track_id, goal_id, body, tags, word_count,
        writing_stage, word_target, pinned, vault_path, created_at, updated_at
      ) VALUES (?, ?, ?, 'writing_draft', NULL, ?, ?, ?, ?, ?, 'outline', 1000, 0, NULL, ?, ?)
    `).run(
      draftId,
      draftTitle,
      slugify(draftTitle),
      writingTrackId,
      writingGoalId,
      draftBody,
      JSON.stringify(['essay', 'systems']),
      countWords(draftBody),
      now,
      now,
    );
    for (const target of extractWikilinks(draftBody)) {
      insertLink.run(randomUUID(), draftId, target, target.toLowerCase());
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
