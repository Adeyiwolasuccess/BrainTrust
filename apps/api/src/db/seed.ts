import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { countWords, extractWikilinks, slugify } from '@braintrust/shared';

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
  const trackCsId = randomUUID();
  const trackDsId = randomUUID();
  const trackWriteId = randomUUID();
  const trackPersonalId = randomUUID();

  db.exec('BEGIN;');
  try {
    const insertTrack = db.prepare(`
      INSERT INTO tracks (id, name, slug, color, icon, weekly_target_minutes, sort_order, archived, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);
    insertTrack.run(trackCsId, 'CS Degree (Y2)', 'cs-degree-y2', '#6366F1', 'cpu', 480, 0, now);
    insertTrack.run(trackDsId, 'Data Science', 'data-science', '#10B981', 'bar-chart-3', 300, 1, now);
    insertTrack.run(trackWriteId, 'Writing', 'writing', '#F59E0B', 'pen-tool', 240, 2, now);
    insertTrack.run(trackPersonalId, 'Personal / Other', 'personal-other', '#EC4899', 'compass', 180, 3, now);

    const goalCsId = randomUUID();
    const goalDsId = randomUUID();
    const goalWriteId = randomUUID();

    const insertGoal = db.prepare(`
      INSERT INTO goals (id, track_id, title, description, target_date, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?)
    `);
    insertGoal.run(
      goalCsId,
      trackCsId,
      'Stay ahead on 2nd-year CS coursework',
      'Keep problem sets, systems concepts, and exam prep steady every week.',
      '2027-06-30',
      now,
    );
    insertGoal.run(
      goalDsId,
      trackDsId,
      'Complete an intermediate Data Science portfolio project',
      'Move beyond tutorials into clean EDA, modeling, evaluation, and write-ups.',
      '2027-05-31',
      now,
    );
    insertGoal.run(
      goalWriteId,
      trackWriteId,
      'Publish consistent essays in 2027',
      'Build a serious writing habit grounded in real word counts.',
      '2027-12-31',
      now,
    );

    const insertCommitment = db.prepare(`
      INSERT INTO commitments (
        id, track_id, goal_id, title, schedule_type, days_of_week, weekly_quota_count,
        metric_unit, target_value, floor_value, grace_days_per_week, archived, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);
    insertCommitment.run(
      randomUUID(),
      trackCsId,
      goalCsId,
      'CS Coursework & Problem Sets',
      'weekly_quota',
      JSON.stringify([1, 2, 3, 4, 5]),
      4,
      'minutes',
      60,
      20,
      1,
      now,
    );
    insertCommitment.run(
      randomUUID(),
      trackDsId,
      goalDsId,
      'Data Science Practice & Modeling',
      'scheduled',
      JSON.stringify([1, 2, 3, 4, 5]),
      null,
      'minutes',
      50,
      15,
      1,
      now,
    );
    insertCommitment.run(
      randomUUID(),
      trackWriteId,
      goalWriteId,
      'Daily Writing Draft',
      'scheduled',
      JSON.stringify([0, 1, 2, 3, 4, 5, 6]),
      null,
      'words',
      500,
      100,
      1,
      now,
    );
    insertCommitment.run(
      randomUUID(),
      trackPersonalId,
      null,
      'Movement / Walk & Reset',
      'weekly_quota',
      JSON.stringify([0, 1, 2, 3, 4, 5, 6]),
      4,
      'minutes',
      30,
      10,
      1,
      now,
    );

    const welcomeTitle = 'Welcome to BrainTrust (2027)';
    const welcomeBody = [
      '# Welcome to BrainTrust',
      '',
      'Your personal **Accountability + Digital Brain + Focus** workspace for 2027.',
      '',
      '## Quick Tips',
      '- Press **Ctrl+K** (or Cmd+K) anywhere for instant **Quick Capture** — you can credit captured words straight to your **Writing** track.',
      '- Launch a **Pomodoro** from any Top 3 intention or Commitment; completed minutes automatically credit your check-in and log to Today\'s Daily Note.',
      '- Use **Floor vs. Target** on busy CS weeks: hitting the minimum floor keeps momentum alive without guilt.',
      '- Connect thoughts with Obsidian-style links like [[2027 Writing Ideas]] or [[Data Science Roadmap]]. Clicking any unresolved link creates the note in one click.',
      '- Check **Weekly Review** every Sunday to spot Track imbalances and friction patterns (and export CSVs to analyze your own habits in Pandas!).',
      '',
      'Everything here is starter data you can edit or archive anytime in **Tracks & Commitments**.',
    ].join('\n');

    const welcomeId = randomUUID();
    const tags = ['guide', '2027'];
    db.prepare(`
      INSERT INTO notes (id, title, slug, type, logical_date, track_id, goal_id, body, tags, word_count, created_at, updated_at)
      VALUES (?, ?, ?, 'study_note', NULL, NULL, NULL, ?, ?, ?, ?, ?)
    `).run(
      welcomeId,
      welcomeTitle,
      slugify(welcomeTitle),
      welcomeBody,
      JSON.stringify(tags),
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

    // Starter Writing Studio essay draft so Writing Studio feels alive immediately
    const draftTitle = 'Why Systems Thinking Improves Both CS and Writing';
    const draftBody = [
      '# Why Systems Thinking Improves Both CS and Writing',
      '',
      '> [!TIP] Starter Draft',
      '> Write right here in **Writing Studio** — every new word you add automatically credits your daily Writing commitment!',
      '',
      '## Outline',
      '- [ ] Hook: Debugging code and revising prose use the same mental loop',
      '- [ ] Section 1: Decomposing complexity into clear interfaces',
      '- [ ] Section 2: Feedback loops from [[Welcome to BrainTrust (2027)]]',
      '- [ ] Conclusion: Why writing makes you a stronger engineer and data scientist',
      '',
      '## Rough Opening',
      'When you spend enough hours wrestling with algorithms and data pipelines, you start noticing that bad code and muddy essays fail for the exact same reason: tangled responsibilities.',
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
      trackWriteId,
      goalWriteId,
      draftBody,
      JSON.stringify(['essay', '2027']),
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
