import type { DatabaseSync } from 'node:sqlite';

/**
 * Ensures the singleton settings row exists without inserting any personal
 * or sample tracks, goals, commitments, or notes for new users.
 */
export function seedIfEmpty(db: DatabaseSync): void {
  db.prepare(`
    INSERT OR IGNORE INTO settings (
      id, day_rollover_hour, theme, default_pomodoro_preset,
      custom_focus_minutes, custom_break_minutes, sound_enabled
    ) VALUES (1, 3, 'dark', '25/5', 45, 10, 1)
  `).run();
}
