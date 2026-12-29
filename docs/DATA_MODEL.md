# Data Model & Invariants

BrainTrust v0 persists data locally in **SQLite (via Node 24 built-in `node:sqlite`)** with `PRAGMA foreign_keys = ON` and `WAL` journal mode. All access passes through `BrainTrustRepository`, preserving a clean seam for a future Postgres adapter in Phase 4.

## Tables

1. **`settings`** (singleton `id = 1`)
   - `day_rollover_hour` (`0..6`, default `3`)
   - `theme` (`'dark' | 'light'`, default `'dark'`)
   - `default_pomodoro_preset` (`'15/3' | '25/5' | '50/10' | 'custom'`, default `'25/5'`)
   - `custom_focus_minutes`, `custom_break_minutes`, `sound_enabled`
2. **`tracks`** — 2027 pillars (`CS Degree (Y2)`, `Data Science`, `Writing`, `Personal / Other`), color, icon, `weekly_target_minutes`, `sort_order`, `archived`.
3. **`goals`** — concrete milestones attached to a `track_id`, optional `target_date`, `status` (`active | completed | paused`).
4. **`commitments`** — accountability engine supporting:
   - `schedule_type`: `'scheduled'` (uses `days_of_week` JSON array `0..6`) or `'weekly_quota'` (uses `weekly_quota_count`).
   - `metric_unit`: `'boolean' | 'minutes' | 'words' | 'sessions'`.
   - `target_value` (> 0) and optional `floor_value` (> 0, `<= target_value`).
   - `grace_days_per_week` (default `1`).
5. **`check_ins`** — unique per `(commitment_id, logical_date)`.
   - `status`: `'done' | 'partial' | 'skipped' | 'rest'`.
   - `metric_value`, optional `friction_tag`, `note`, `updated_at`.
6. **`focus_sessions`** — Pomodoro & deep-work session log.
   - `track_id`, optional `commitment_id` / `goal_id`, `logical_date`, `intention`, `preset`, `planned_minutes`, `actual_minutes`, `overtime_minutes`, `status` (`in_progress | completed | abandoned`), `outcome` (`hit | partial | blocked | null`), `reflection`, `started_at`, `ended_at`.
7. **`daily_intentions`** — Top 3 Launchpad items, unique per `(logical_date, position)` where `position` is `1..3`.
8. **`notes`** — Markdown documents (`daily_note | capture | study_note | writing_draft | weekly_review`), optional `logical_date`, `track_id`, `goal_id`, JSON `tags`, computed `word_count`, timestamps.
9. **`note_links`** — parsed `[[wikilinks]]` extracted from `notes.body`, unique per `(source_note_id, target_title_lower)`.
10. **`notes_fts`** — SQLite FTS5 virtual table indexing `title`, `body`, `tags`, kept in sync automatically via `AFTER INSERT / UPDATE / DELETE` triggers.
11. **`saved_searches`** *(Migration `002_phase2_digital_brain`)* — reusable filter presets (`name`, `query`, `note_type`, `track_id`, `created_at`).

## Migration `002_phase2_digital_brain` Additions
- `settings.vault_sync_dir` — configured local Markdown vault folder for two-way Obsidian/VS Code sync.
- `notes.writing_stage` — `'idea' | 'outline' | 'draft' | 'editing' | 'published'` for Writing Studio pieces.
- `notes.word_target` — per-piece word goal.
- `notes.pinned` — pins key notes to the top of note lists & search results.
- `notes.vault_path` — normalized relative `.md` path for non-destructive two-way vault sync.

## Core Invariants

1. **Local Logical Date (`YYYY-MM-DD`)**: Never derive local dates via `toISOString().slice(0, 10)`. Always compute logical date in local time using `day_rollover_hour` (hours `< rolloverHour` belong to the previous calendar day). Date arithmetic uses UTC midnight on `(y, m-1, d)` to stay DST-proof.
2. **Floor vs. Target ("Minimum Viable Day")**:
   - `metricValue >= targetValue` → `'done'`
   - `floorValue !== null && metricValue >= floorValue` (or `metricValue > 0`) → `'partial'`
   - Both `'done'` and `'partial'` preserve scheduled momentum.
   - `'rest'` days are neutral (never break a streak).
   - Missed scheduled days consume `grace_days_per_week` before resetting a streak.
3. **Single Source of Truth Across Timer, Check-Ins, and Daily Note**:
   - Completing a `FocusSession` linked to a `Commitment` automatically credits `actualMinutes` (or `wordsLogged` for word-based commitments) into that day's `check_ins` row inside a transaction, and appends a concise timestamped line to that day's `daily_note`.
   - Parking a thought / Quick Capture creates a `capture` note, appends a line to the day's `daily_note`, and can optionally credit the written word count to the active Writing `words` commitment.
4. **Zero Data Loss & Exportability**:
   - Tracks, goals, and commitments use soft-archiving on delete when historical logs depend on them (or cascade only where explicitly safe on standalone records).
   - Every note serializes cleanly to Obsidian-compatible Markdown with YAML frontmatter.
   - Check-ins and focus sessions export cleanly to flat CSV files for external Python/Pandas analysis.
5. **FTS5 Safety**: User search queries are tokenized and safely double-quoted before `MATCH` so punctuation like `C++` or `2027-01` never crashes SQLite.
