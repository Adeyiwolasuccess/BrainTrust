# Data Model & Invariants

BrainTrust v0 persists all state locally in **SQLite (via Node 24 built-in `node:sqlite`)** with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, and `PRAGMA busy_timeout = 5000` (file-backed DBs). Every query flows through `BrainTrustRepository` (`apps/api/src/db/repository.ts`), preserving a clean seam for a future hosted Postgres adapter in Phase 4.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
  settings {
    INTEGER id PK "CHECK (id = 1)"
    INTEGER day_rollover_hour "0..6, default 3"
    TEXT theme "'dark' | 'light'"
    TEXT display_name "default ''"
    TEXT accent_color "6 palettes, default 'indigo'"
    TEXT ui_density "'comfortable' | 'compact'"
    TEXT default_pomodoro_preset "'15/3' | '25/5' | '50/10' | 'custom'"
    INTEGER custom_focus_minutes "default 45"
    INTEGER custom_break_minutes "default 10"
    INTEGER sound_enabled "0 | 1, default 1"
    TEXT vault_sync_dir "default ''"
    INTEGER auto_vault_sync "0 | 1, default 0"
    INTEGER onboarding_completed "0 | 1, default 0"
    TEXT music_dir "default ''"
  }

  music_presets {
    TEXT id PK
    TEXT name
    TEXT category
    TEXT provider "'spotify' | 'apple_music' | 'youtube' | 'soundcloud' | 'direct_stream'"
    TEXT source_url
    TEXT embed_url
    TEXT created_at
  }

  tracks ||--o{ goals : "has"
  tracks ||--o{ commitments : "has"
  tracks ||--o{ focus_sessions : "tracks"
  tracks ||--o{ daily_intentions : "tags"
  tracks ||--o{ notes : "tags"
  tracks ||--o{ saved_searches : "filters"

  goals ||--o{ commitments : "groups"
  goals ||--o{ focus_sessions : "links"
  goals ||--o{ notes : "links"

  commitments ||--o{ check_ins : "logs"
  commitments ||--o{ focus_sessions : "credits"
  commitments ||--o{ daily_intentions : "links"

  notes ||--o{ note_links : "contains"

  tracks {
    TEXT id PK
    TEXT name
    TEXT slug UK
    TEXT color
    TEXT icon
    INTEGER weekly_target_minutes
    INTEGER sort_order
    INTEGER archived
    TEXT created_at
  }

  goals {
    TEXT id PK
    TEXT track_id FK
    TEXT title
    TEXT description
    TEXT target_date
    TEXT status
    TEXT created_at
  }

  commitments {
    TEXT id PK
    TEXT track_id FK
    TEXT goal_id FK
    TEXT title
    TEXT schedule_type
    TEXT days_of_week
    INTEGER weekly_quota_count
    TEXT metric_unit
    REAL target_value
    REAL floor_value
    INTEGER grace_days_per_week
    INTEGER archived
    TEXT created_at
  }

  check_ins {
    TEXT id PK
    TEXT commitment_id FK
    TEXT logical_date
    TEXT status
    REAL metric_value
    TEXT friction_tag
    TEXT note
    TEXT updated_at
  }

  focus_sessions {
    TEXT id PK
    TEXT track_id FK
    TEXT commitment_id FK
    TEXT goal_id FK
    TEXT logical_date
    TEXT intention
    TEXT preset
    INTEGER planned_minutes
    REAL actual_minutes
    REAL overtime_minutes
    TEXT status
    TEXT outcome
    TEXT reflection
    TEXT started_at
    TEXT ended_at
  }

  daily_intentions {
    TEXT id PK
    TEXT logical_date
    INTEGER position "1..3"
    TEXT title
    TEXT track_id FK
    TEXT commitment_id FK
    INTEGER completed
    TEXT created_at
  }

  notes {
    TEXT id PK
    TEXT title
    TEXT slug
    TEXT type
    TEXT logical_date
    TEXT track_id FK
    TEXT goal_id FK
    TEXT body
    TEXT tags
    INTEGER word_count
    TEXT writing_stage
    INTEGER word_target
    INTEGER pinned
    TEXT vault_path
    TEXT created_at
    TEXT updated_at
  }

  note_links {
    TEXT id PK
    TEXT source_note_id FK
    TEXT target_title
    TEXT target_title_lower
  }

  saved_searches {
    TEXT id PK
    TEXT name
    TEXT query
    TEXT note_type
    TEXT track_id FK
    TEXT created_at
  }
```

---

## 2. Exact Schema Reference (Migrations `001` & `002`)

### Migration Tracking: `schema_migrations`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `version` | `INTEGER` | `PRIMARY KEY` | `1` (`001_initial_schema`), `2` (`002_phase2_digital_brain`) |
| `name` | `TEXT` | `NOT NULL` | Descriptive migration identifier |
| `applied_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

### 1. `settings` (singleton)
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY CHECK (id = 1)` | Enforces single row |
| `day_rollover_hour` | `INTEGER` | `NOT NULL DEFAULT 3` | Validated `0..6` via Zod |
| `theme` | `TEXT` | `NOT NULL DEFAULT 'dark'` | `'dark' \| 'light'` |
| `default_pomodoro_preset` | `TEXT` | `NOT NULL DEFAULT '25/5'` | `'15/3' \| '25/5' \| '50/10' \| 'custom'` |
| `custom_focus_minutes` | `INTEGER` | `NOT NULL DEFAULT 45` | Validated `1..180` |
| `custom_break_minutes` | `INTEGER` | `NOT NULL DEFAULT 10` | Validated `1..60` |
| `sound_enabled` | `INTEGER` | `NOT NULL DEFAULT 1` | Boolean (`0 \| 1`) |
| `vault_sync_dir` | `TEXT` | `NOT NULL DEFAULT ''` | *(Migration `002`)* Local vault path |
| `display_name` | `TEXT` | `NOT NULL DEFAULT ''` | *(Migration `003`)* Optional greeting/workspace name |
| `accent_color` | `TEXT` | `NOT NULL DEFAULT 'indigo'` | *(Migration `003`)* `'indigo' \| 'emerald' \| 'amber' \| 'rose' \| 'sky' \| 'graphite'` |
| `ui_density` | `TEXT` | `NOT NULL DEFAULT 'comfortable'` | *(Migration `003`)* `'comfortable' \| 'compact'` |
| `auto_vault_sync` | `INTEGER` | `NOT NULL DEFAULT 0` | *(Migration `003`)* Live background watcher flag (`0 \| 1`) |
| `onboarding_completed` | `INTEGER` | `NOT NULL DEFAULT 0` | *(Migration `003`)* First-run wizard completion flag (`0 \| 1`) |
| `music_dir` | `TEXT` | `NOT NULL DEFAULT ''` | *(Migration `006`)* Local offline audio library folder path |

### 2. `tracks`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `name` | `TEXT` | `NOT NULL` | e.g., `Deep Work`, `Skill Growth` |
| `slug` | `TEXT` | `NOT NULL UNIQUE` | URL-safe slug |
| `color` | `TEXT` | `NOT NULL` | Hex `#RRGGBB` |
| `icon` | `TEXT` | `NOT NULL` | Lucide icon name |
| `weekly_target_minutes` | `INTEGER` | `NOT NULL DEFAULT 180` | Planned weekly focus minutes |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | Display ordering |
| `archived` | `INTEGER` | `NOT NULL DEFAULT 0` | Soft-archive flag (`0 \| 1`) |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

### 3. `goals`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `track_id` | `TEXT` | `NOT NULL REFERENCES tracks(id) ON DELETE CASCADE` | Parent track |
| `title` | `TEXT` | `NOT NULL` | Milestone title |
| `description` | `TEXT` | `NOT NULL DEFAULT ''` | Supporting details |
| `target_date` | `TEXT` | nullable | Optional `YYYY-MM-DD` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'active'` | `'active' \| 'completed' \| 'paused'` |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

### 4. `commitments`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `track_id` | `TEXT` | `NOT NULL REFERENCES tracks(id) ON DELETE CASCADE` | Parent track |
| `goal_id` | `TEXT` | `REFERENCES goals(id) ON DELETE SET NULL` | Optional goal link |
| `title` | `TEXT` | `NOT NULL` | Commitment label |
| `schedule_type` | `TEXT` | `NOT NULL` | `'scheduled' \| 'weekly_quota'` |
| `days_of_week` | `TEXT` | `NOT NULL DEFAULT '[1,2,3,4,5]'` | JSON array of `0..6` (`0` = Sun) |
| `weekly_quota_count` | `INTEGER` | nullable | `1..7` for `weekly_quota` |
| `metric_unit` | `TEXT` | `NOT NULL DEFAULT 'minutes'` | `'boolean' \| 'minutes' \| 'words' \| 'sessions'` |
| `target_value` | `REAL` | `NOT NULL` | Must be `> 0` |
| `floor_value` | `REAL` | nullable | Optional Minimum Viable Day (`> 0`, `<= target_value`) |
| `grace_days_per_week` | `INTEGER` | `NOT NULL DEFAULT 1` | Validated `0..3` |
| `archived` | `INTEGER` | `NOT NULL DEFAULT 0` | Soft-archive flag |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

### 5. `check_ins`
- **Unique Constraint**: `UNIQUE(commitment_id, logical_date)`
- **Index**: `idx_check_ins_date ON check_ins(logical_date)`

| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `commitment_id` | `TEXT` | `NOT NULL REFERENCES commitments(id) ON DELETE CASCADE` | Target commitment |
| `logical_date` | `TEXT` | `NOT NULL` | `YYYY-MM-DD` logical date |
| `status` | `TEXT` | `NOT NULL` | `'done' \| 'partial' \| 'skipped' \| 'rest'` |
| `metric_value` | `REAL` | `NOT NULL DEFAULT 0` | Cumulative value for the day |
| `friction_tag` | `TEXT` | nullable | `'cs_crunch' \| 'too_tired' \| 'unclear_next_step' \| 'distracted' \| 'overplanned' \| 'other'` (`cs_crunch` displays as `Heavy workload`) |
| `note` | `TEXT` | `NOT NULL DEFAULT ''` | Optional context note |
| `updated_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

### 6. `focus_sessions`
- **Index**: `idx_focus_sessions_date ON focus_sessions(logical_date)`

| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `track_id` | `TEXT` | `NOT NULL REFERENCES tracks(id) ON DELETE CASCADE` | Track |
| `commitment_id` | `TEXT` | `REFERENCES commitments(id) ON DELETE SET NULL` | Auto-credit target |
| `goal_id` | `TEXT` | `REFERENCES goals(id) ON DELETE SET NULL` | Optional goal link |
| `logical_date` | `TEXT` | `NOT NULL` | `YYYY-MM-DD` |
| `intention` | `TEXT` | `NOT NULL DEFAULT ''` | 1-line focus intention |
| `preset` | `TEXT` | `NOT NULL DEFAULT '25/5'` | `'15/3' \| '25/5' \| '50/10' \| 'custom'` |
| `planned_minutes` | `INTEGER` | `NOT NULL` | `1..180` |
| `actual_minutes` | `REAL` | `NOT NULL DEFAULT 0` | Actual duration incl. overtime |
| `overtime_minutes` | `REAL` | `NOT NULL DEFAULT 0` | Flow Overtime past `00:00` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'in_progress'` | `'in_progress' \| 'completed' \| 'abandoned'` |
| `outcome` | `TEXT` | nullable | `'hit' \| 'partial' \| 'blocked'` |
| `reflection` | `TEXT` | `NOT NULL DEFAULT ''` | 10-second micro-log note |
| `started_at` | `TEXT` | `NOT NULL` | ISO-8601 start |
| `ended_at` | `TEXT` | nullable | ISO-8601 end |

### 7. `daily_intentions`
- **Unique Constraint**: `UNIQUE(logical_date, position)`
- **Check Constraint**: `position IN (1, 2, 3)`

| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `logical_date` | `TEXT` | `NOT NULL` | `YYYY-MM-DD` |
| `position` | `INTEGER` | `NOT NULL CHECK (position IN (1, 2, 3))` | Top 3 rank |
| `title` | `TEXT` | `NOT NULL` | Intention text |
| `track_id` | `TEXT` | `REFERENCES tracks(id) ON DELETE SET NULL` | Optional track |
| `commitment_id` | `TEXT` | `REFERENCES commitments(id) ON DELETE SET NULL` | Optional commitment |
| `completed` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean (`0 \| 1`) |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

### 8. `notes`
- **Index**: `idx_notes_type_date ON notes(type, logical_date)`

| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID (also written as `braintrust_id` in YAML) |
| `title` | `TEXT` | `NOT NULL` | Note title (`1..200`) |
| `slug` | `TEXT` | `NOT NULL` | Slugified filename base |
| `type` | `TEXT` | `NOT NULL DEFAULT 'study_note'` | `'daily_note' \| 'capture' \| 'study_note' \| 'writing_draft' \| 'weekly_review'` |
| `logical_date` | `TEXT` | nullable | Set on daily notes & weekly reviews |
| `track_id` | `TEXT` | `REFERENCES tracks(id) ON DELETE SET NULL` | Optional track |
| `goal_id` | `TEXT` | `REFERENCES goals(id) ON DELETE SET NULL` | Optional goal |
| `body` | `TEXT` | `NOT NULL DEFAULT ''` | Markdown body |
| `tags` | `TEXT` | `NOT NULL DEFAULT '[]'` | JSON string array |
| `word_count` | `INTEGER` | `NOT NULL DEFAULT 0` | Recomputed via `countWords(body)` |
| `writing_stage` | `TEXT` | nullable | *(Migration `002`)* `'idea' \| 'outline' \| 'draft' \| 'editing' \| 'published'` |
| `word_target` | `INTEGER` | nullable | *(Migration `002`)* Per-piece word target |
| `pinned` | `INTEGER` | `NOT NULL DEFAULT 0` | *(Migration `002`)* Pin flag (`0 \| 1`) |
| `vault_path` | `TEXT` | nullable | *(Migration `002`)* Normalized relative `.md` path |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

### 9. `note_links`
- **Unique Constraint**: `UNIQUE(source_note_id, target_title_lower)`
- **Index**: `idx_note_links_target ON note_links(target_title_lower)`

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `source_note_id` | `TEXT` | `NOT NULL REFERENCES notes(id) ON DELETE CASCADE` | Source note |
| `target_title` | `TEXT` | `NOT NULL` | Preserved link casing |
| `target_title_lower` | `TEXT` | `NOT NULL` | Lowercase lookup key for backlinks |

### 10. `notes_fts` (Virtual FTS5 Table)
External-content FTS5 virtual table indexing `notes(title, body, tags)` (`content='notes'`, `content_rowid='rowid'`), kept automatically synchronized by three triggers:
- `notes_ai` (`AFTER INSERT ON notes`)
- `notes_ad` (`AFTER DELETE ON notes`)
- `notes_au` (`AFTER UPDATE ON notes`)

### 11. `saved_searches` *(Migration `002_phase2_digital_brain`)*
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `name` | `TEXT` | `NOT NULL` | Preset label (`1..60`) |
| `query` | `TEXT` | `NOT NULL DEFAULT ''` | Search query string |
| `note_type` | `TEXT` | nullable | Optional `NoteType` filter |
| `track_id` | `TEXT` | `REFERENCES tracks(id) ON DELETE SET NULL` | Optional track filter |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

---

### 12. `music_presets` *(Migration `006_focus_music`)*
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID |
| `name` | `TEXT` | `NOT NULL` | Display label (`1..80`) |
| `category` | `TEXT` | `NOT NULL DEFAULT 'Custom'` | Genre / mood tag (`1..40`) |
| `provider` | `TEXT` | `NOT NULL` | `'spotify' \| 'apple_music' \| 'youtube' \| 'soundcloud' \| 'direct_stream'` |
| `source_url` | `TEXT` | `NOT NULL` | Original pasted URL |
| `embed_url` | `TEXT` | `NOT NULL` | Sanitized embed/stream URL |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 timestamp |

---

## 3. Core Invariants & Formulas

1. **Logical Date (`YYYY-MM-DD`)**:
   - Computed in local wall time: if `now.getHours() < dayRolloverHour`, subtract 1 calendar day.
   - Never use `toISOString().slice(0, 10)` for local dates.
   - Date arithmetic uses UTC midnight on `(y, m - 1, d)` to remain DST-proof.
2. **Floor vs. Target Evaluation (`evaluateMetricStatus`)**:
   - `metricValue >= targetValue` → `'done'`
   - `floorValue !== null && metricValue >= floorValue` → `'partial'`
   - `metricValue > 0` → `'partial'`
   - Otherwise → `null`
3. **Streaks & Grace Days (`calculateScheduledStreak`)**:
   - Evaluates up to a 365-day window ending at `upToDate`.
   - `done` and `partial` preserve momentum; `rest` is neutral; missed/skipped scheduled days consume `graceDaysPerWeek` per Monday–Sunday week before resetting `runningStreak` to `0`.
   - Today (`upToDate`) with no check-in yet never breaks a streak.
   - `weekly_quota` commitments track consecutive Monday–Sunday **weeks** where `done + partial >= weeklyQuotaCount`.
4. **Weekly Track Balance (`computeWeeklyTrackBalance`)**:
   - `effectiveCompleted = completedCount + (partialCount * 0.5)`
   - `rest` days decrement `scheduledTotal` by `1` (clamped `>= 0`).
   - `completionRate = scheduledTotal > 0 ? Math.min(100, Math.round((effectiveCompleted / scheduledTotal) * 100)) : 0`
   - `actualFocusMinutes` sums `actualMinutes` strictly across `status === 'completed'` focus sessions in that week.
5. **Writing Positive Word-Delta Auto-Crediting**:
   - When `PATCH /api/notes/:id` is called with `creditWordDelta: true`:
     `creditedWordsDelta = Math.max(0, newWordCount - previousWordCount)`
   - Cutting words during editing yields `0`, never a negative deduction.
6. **Single Source of Truth Across Timer, Check-Ins & Daily Note**:
   - Completing a `FocusSession` linked to a `Commitment` runs inside one savepoint-safe SQLite transaction: completes the session, credits the day's `check_ins` row, and appends a timestamped line under `## Focus Log` in `daily_note`.
   - Quick Capture / Parking Lot runs inside one transaction: inserts a `capture` note, appends under `## Captures & Parked Thoughts` in `daily_note`, and optionally credits the word count to the active `words` commitment.
7. **Zero Data Loss & Soft-Archiving**:
   - Deleting a Track or Commitment sets `archived = 1` so historical check-ins, focus sessions, and Weekly Reviews remain intact.
8. **FTS5 Query Safety**:
   - User search terms are tokenized, quote-stripped, and double-quoted before `MATCH` (prefix wildcard `*` only on pure word tokens); pure punctuation queries fall back to `LIKE`.

---

## 4. Export Schemas

### `braintrust-checkins.csv` (12 columns)
```text
logical_date,track,commitment,schedule_type,status,metric_unit,metric_value,target_value,floor_value,friction_tag,note,updated_at
```

### `braintrust-focus-sessions.csv` (13 columns)
```text
logical_date,track,commitment,preset,planned_minutes,actual_minutes,overtime_minutes,status,outcome,intention,reflection,started_at,ended_at
```

### Obsidian-Compatible YAML Frontmatter (`.md` export & vault sync)
```yaml
---
braintrust_id: 6d9b1c2e-...
title: "Why Systems Thinking Improves Both CS and Writing"
type: writing_draft
date: 2026-01-12
track: Writing
writing_stage: outline
word_target: 1000
pinned: true
tags: [writing, notes]
word_count: 142
updated_at: 2026-01-12T20:15:00.000Z
---
```
*(Optional fields `date`, `track`, `writing_stage`, `word_target`, and `pinned` are emitted only when present/true; `tags` always emits a YAML array.)*
