# BrainTrust v0 — API & Desktop IPC Reference

BrainTrust exposes a local **Hono REST API** shared identically by the web server and the embedded Electron desktop app, plus a minimal, context-isolated **Electron IPC bridge** (`window.braintrustDesktop`).

---

## 1. Conventions

- **Base URLs**:
  - Development / standalone Web: `http://127.0.0.1:3001` *(configurable via `PORT` and `HOST`)*
  - Windows Desktop (embedded): `http://127.0.0.1:34731` *(falls back to an ephemeral loopback port if `34731` is already bound)*
- **CORS**: Enabled on `/api/*` for `origin: '*'` (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `Content-Type` header).
- **Content Type**: Request and response bodies use `application/json` (except CSV/Markdown/JSON file export downloads).
- **Logical Dates**: Strict `YYYY-MM-DD` strings (`LogicalDateSchema`), evaluated in local wall time with `settings.dayRolloverHour` (`0..6`).
- **Error Responses**:
  - `400 Bad Request` (Zod validation failure or `floorValue > targetValue` business rule):
    ```json
    {
      "error": "Validation error",
      "details": [{ "path": "floorValue", "message": "Minimum floor cannot exceed target value" }]
    }
    ```
  - `404 Not Found`:
    ```json
    { "error": "Note not found: <id>" }
    ```
  - `500 Internal Server Error`:
    ```json
    { "error": "Internal server error" }
    ```

---

## 2. System & Settings

### `GET /api/health`
Returns server liveness and current logical date info.
- **Response `200`**:
  ```json
  { "ok": true, "service": "braintrust-api", "version": "0.1.0", "logicalDate": "2026-01-12", "inRolloverWindow": false }
  ```

### `GET /api/settings`
Returns the singleton `Settings` object (`id = 1`).
- **Response `200`**:
  ```json
  {
    "dayRolloverHour": 3,
    "theme": "dark",
    "displayName": "",
    "accentColor": "indigo",
    "uiDensity": "comfortable",
    "defaultPomodoroPreset": "25/5",
    "customFocusMinutes": 45,
    "customBreakMinutes": 10,
    "soundEnabled": true,
    "vaultSyncDir": "",
    "autoVaultSync": false,
    "onboardingCompleted": false,
    "musicDir": ""
  }
  ```

### `PATCH /api/settings`
Partially updates settings (`UpdateSettingsSchema`).
- **Body fields (all optional)**:
  - `dayRolloverHour`: integer `0..6`
  - `theme`: `'dark' | 'light'`
  - `displayName`: string
  - `accentColor`: `'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'graphite'`
  - `uiDensity`: `'comfortable' | 'compact'`
  - `defaultPomodoroPreset`: `'15/3' | '25/5' | '50/10' | 'custom'`
  - `customFocusMinutes`: integer `1..180`
  - `customBreakMinutes`: integer `1..60`
  - `soundEnabled`: boolean
  - `vaultSyncDir`: string
  - `autoVaultSync`: boolean (reconfigures live `VaultSyncController` watcher immediately)
  - `onboardingCompleted`: boolean
  - `musicDir`: string (local offline audio library folder)
- **Response `200`**: Updated `Settings` object.

### `POST /api/onboarding/apply`
Applies first-run setup wizard choices (`ApplyOnboardingSchema`) inside a transaction: updates settings (`onboardingCompleted = true`), and if `replaceStarterData` is `true` and **no** `check_ins` or `focus_sessions` exist yet, replaces starter tracks/goals/commitments with either `customTracks` or the selected template (`balanced_life`, `builder_student`, `creator_writer`, `engineer_maker`, `blank`). Never deletes existing user history.
- **Response `200` (`ApplyOnboardingResponse`)**: `{ settings, tracks, goals, commitments }`.

---

## 3. Tracks, Goals & Commitments

### Tracks
- **`GET /api/tracks?includeArchived=true|false`** — Lists tracks ordered by `sort_order` (excludes archived unless `includeArchived=true`).
- **`POST /api/tracks`** (`201`) — Creates a track (`CreateTrackSchema`):
  - `name`: string (`1..60`, required)
  - `color`: hex `#RRGGBB` (default `'#6366F1'`)
  - `icon`: string (`1..40`, default `'compass'`)
  - `weeklyTargetMinutes`: integer `0..10080` (default `180`)
- **`PATCH /api/tracks/:id`** (`200`) — Partial update (`UpdateTrackSchema`), also supports `sortOrder` (int) and `archived` (boolean).
- **`DELETE /api/tracks/:id`** (`200`) — **Soft-archives** the track (`archived = 1`) and returns the updated `Track`.

### Goals
- **`GET /api/goals?trackId=<id>`** — Lists goals (optionally filtered by `trackId`).
- **`POST /api/goals`** (`201`) — Creates a goal (`CreateGoalSchema`):
  - `trackId`: string (required)
  - `title`: string (`1..140`, required)
  - `description`: string (max `1000`, default `''`)
  - `targetDate`: `YYYY-MM-DD | null` (default `null`)
  - `status`: `'active' | 'completed' | 'paused'` (default `'active'`)
- **`PATCH /api/goals/:id`** (`200`) — Partial update (`UpdateGoalSchema`).
- **`DELETE /api/goals/:id`** (`200`) — Hard-deletes the goal (dependent commitments/notes use `ON DELETE SET NULL`). Returns `{ "ok": true }`.

### Commitments
- **`GET /api/commitments?includeArchived=true|false`** — Lists commitments.
- **`POST /api/commitments`** (`201`) — Creates a commitment (`CreateCommitmentSchema`):
  - `trackId`: string (required)
  - `goalId`: `string | null` (default `null`)
  - `title`: string (`1..140`, required)
  - `scheduleType`: `'scheduled' | 'weekly_quota'` (default `'scheduled'`)
  - `daysOfWeek`: array of integers `0..6` (default `[1,2,3,4,5]`)
  - `weeklyQuotaCount`: integer `1..7 | null` (default `null`)
  - `metricUnit`: `'boolean' | 'minutes' | 'words' | 'sessions'` (default `'minutes'`)
  - `targetValue`: positive number `<= 100000` (required)
  - `floorValue`: positive number `<= 100000 | null` (default `null`)
  - `graceDaysPerWeek`: integer `0..3` (default `1`)
  - **Cross-field invariants (`superRefine`)**:
    - If `floorValue !== null`, `floorValue` must be `<= targetValue`.
    - If `scheduleType === 'scheduled'`, `daysOfWeek` must contain at least 1 weekday.
    - If `scheduleType === 'weekly_quota'`, `weeklyQuotaCount` must be `1..7`.
- **`PATCH /api/commitments/:id`** (`200`) — Partial update (`UpdateCommitmentSchema`), also accepts `archived` (boolean). Repository enforces `floorValue <= targetValue` against merged existing values.
- **`DELETE /api/commitments/:id`** (`200`) — **Soft-archives** the commitment (`archived = 1`) to preserve historical check-ins.

---

## 4. Today, Check-Ins & Daily Intentions

### `GET /api/today?date=YYYY-MM-DD`
Aggregates everything needed to render the Today Command Center in one call. Defaults to the current logical date (honoring `dayRolloverHour`).
- **Response `200` (`TodayResponse`)**:
  - `logicalDate`, `tomorrowDate`, `inRolloverWindow`
  - `settings`, `tracks`, `goals`
  - `commitments`: `CommitmentWithProgress[]` (`commitment`, `track`, `scheduledToday`, `checkIn`, `streak`, `weeklyQuota`)
  - `todayIntentions`, `tomorrowIntentions`: `DailyIntention[]`
  - `focusSessions`: `FocusSession[]`
  - `dailyNote`: `Note` (auto-created from template if missing)
  - `summary`: `{ focusMinutes, sessionsCompleted, wordsLogged, completedCommitments, partialCommitments, scheduledCount }`

### Check-Ins
- **`GET /api/checkins?from=YYYY-MM-DD&to=YYYY-MM-DD`** — Lists check-ins, optionally bounded by `from` and/or `to`.
- **`PUT /api/checkins`** (`200`) — Idempotent upsert keyed on `(commitment_id, logical_date)` (`UpsertCheckInSchema`):
  - `commitmentId`: string (required)
  - `logicalDate`: `YYYY-MM-DD` (required)
  - `status`: `'done' | 'partial' | 'skipped' | 'rest'` (required)
  - `metricValue`: number `0..100000` (default `0`)
  - `frictionTag`: `'cs_crunch' | 'too_tired' | 'unclear_next_step' | 'distracted' | 'overplanned' | 'other' | null` (default `null`; legacy key `cs_crunch` displays as `Heavy workload`)
  - `note`: string (max `1000`, default `''`)

### Daily Intentions (Top 3 Launchpad & Plan Tomorrow)
- **`GET /api/intentions?date=YYYY-MM-DD`** — Lists intentions for `date` (defaults to current logical date).
- **`PUT /api/intentions`** (`200`) — Replaces up to 3 positioned items for `logicalDate` (`SaveIntentionsSchema`):
  - `logicalDate`: `YYYY-MM-DD` (required)
  - `items`: array (max `3`) of `{ position: 1 | 2 | 3, title, trackId?, commitmentId?, completed? }`
- **`PATCH /api/intentions/:id`** (`200`) — Toggles completion (`{ "completed": true | false }`).

---

## 5. Focus Sessions (Pomodoro)

- **`GET /api/focus-sessions?date=...&from=...&to=...`** — Lists focus sessions filtered by exact `date` or `[from, to]` range.
- **`POST /api/focus-sessions`** (`201`) — Starts a new `in_progress` session (`StartFocusSessionSchema`):
  - `trackId`: string (required)
  - `commitmentId`: `string | null` (default `null`)
  - `goalId`: `string | null` (default `null`)
  - `logicalDate`: `YYYY-MM-DD` (optional; defaults to current logical date)
  - `intention`: string (max `240`, default `''`)
  - `preset`: `'15/3' | '25/5' | '50/10' | 'custom'` (default `'25/5'`)
  - `plannedMinutes`: integer `1..180` (required)
- **`PATCH /api/focus-sessions/:id/complete`** (`200`) — Atomically completes a session inside a SQLite transaction (`CompleteFocusSessionSchema`):
  - Body:
    - `actualMinutes`: number `0..600` (required)
    - `overtimeMinutes`: number `0..600` (default `0`)
    - `outcome`: `'hit' | 'partial' | 'blocked'` (required)
    - `reflection`: string (max `1000`, default `''`)
    - `wordsLogged`: number `0..50000` (optional; used for word-based commitments)
  - **Transactional side effects**:
    1. Marks session `status = 'completed'`, sets `ended_at`.
    2. If linked to a `commitmentId`, credits the day's `check_ins` row (`actualMinutes` for `minutes`, `wordsLogged` for `words`, `1` for `sessions`/`boolean`) and evaluates `done` vs `partial`.
    3. Appends a concise timestamped line under `## Focus Log` in that logical date's `daily_note`.
  - **Response `200` (`CompleteFocusSessionResponse`)**: `{ session, dailyNote, creditedCheckIn }`.
- **`PATCH /api/focus-sessions/:id/abandon`** (`200`) — Marks session `status = 'abandoned'` and sets `ended_at` without crediting check-ins.

---

## 6. Notes, Digital Brain, Quick Capture & Saved Searches

### Notes
- **`GET /api/notes?type=...&writingStage=...&trackId=...&q=...`** — Lists notes ordered by `pinned DESC` (plus FTS5 `rank` when `q` is provided) and `updated_at DESC`.
  - `type`: `'daily_note' | 'capture' | 'study_note' | 'writing_draft' | 'weekly_review'`
  - `writingStage`: `'idea' | 'outline' | 'draft' | 'editing' | 'published'`
  - `trackId`: string
  - `q`: full-text query (safely quoted for FTS5; falls back to `LIKE` for pure punctuation)
- **`GET /api/notes/daily/:date`** (`200`) — Idempotently ensures and returns the `daily_note` for `YYYY-MM-DD`.
- **`POST /api/notes/capture`** (`201`) — Global Quick Capture / Distraction Parking Lot (`QuickCaptureSchema`):
  - Body:
    - `logicalDate`: `YYYY-MM-DD` (optional; defaults to current logical date)
    - `text`: string (`1..20000`, required)
    - `title`: string (max `200`, optional)
    - `trackId`: `string | null` (default `null`)
    - `source`: `'quick_capture' | 'parking_lot'` (default `'quick_capture'`)
    - `creditWritingWords`: boolean (default `false`)
  - **Transactional side effects**:
    1. Creates a `capture` Note.
    2. Appends a line under `## Captures & Parked Thoughts` in Today's Daily Note.
    3. If `creditWritingWords` is `true`, credits the note's word count to the active `words` commitment.
  - **Response `201` (`QuickCaptureResponse`)**: `{ note, dailyNote, creditedWords, creditedCommitmentId }`.
- **`GET /api/notes/:id`** (`200`) — Returns `NoteWithBacklinks`: `{ note, backlinks: [{ id, title, type, logicalDate, updatedAt, snippet }] }`.
- **`POST /api/notes`** (`201`) — Creates a note (`CreateNoteSchema`): `title`, `type`, `logicalDate`, `trackId`, `goalId`, `body`, `tags`, `writingStage`, `wordTarget`, `pinned`. Automatically recomputes `wordCount` and syncs `note_links` + `notes_fts`. If `type === 'writing_draft'` and `writingStage` is omitted, defaults to `'idea'`.
- **`PATCH /api/notes/:id`** (`200`) — Updates note fields (`UpdateNoteSchema`).
  - When **`creditWordDelta: true`** is supplied, calculates `delta = Math.max(0, newWordCount - oldWordCount)`, credits `delta` to the matching `words` commitment for the current logical date (never negative!), and returns `creditedWordsDelta` on the response payload (`UpdateNoteResponse`).
- **`DELETE /api/notes/:id`** (`200`) — Hard-deletes the note (`note_links` cascade, `notes_fts` updated by trigger). Returns `{ "ok": true }`.

### Saved Searches
- **`GET /api/saved-searches`** (`200`) — Lists saved searches newest-first.
- **`POST /api/saved-searches`** (`201`) — Creates a saved search (`CreateSavedSearchSchema`: `name`, `query`, `noteType`, `trackId`).
- **`DELETE /api/saved-searches/:id`** (`200`) — Deletes a saved search. Returns `{ "ok": true }`.

---

## 7. Two-Way Vault Sync, Weekly Review & Exports

### Focus Music Studio & Local Audio Streaming
- **`GET /api/music/presets`** (`200`) — Lists saved Spotify / Apple Music / YouTube / SoundCloud / direct stream presets.
- **`POST /api/music/presets`** (`201`) — Validates `CreateMusicPresetSchema` + `parseMusicSourceUrl` (`http`/`https` only) and saves a new playlist preset.
- **`DELETE /api/music/presets/:id`** (`200`) — Removes a saved preset.
- **`GET /api/music/local?dir=...`** (`200`) — Recursively scans `dir` (or `settings.musicDir`, max 500 tracks) for `.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`, `.aac`, `.opus`, `.webm`.
- **`GET /api/music/file?path=<relPath>`** (`200` / `206` / `404` / `416`) — Streams a local audio file inside `settings.musicDir` with full **HTTP `Range` (`206 Partial Content`)** scrubbing support and strict path-traversal rejection.

### Two-Way Markdown Vault Sync
- **`GET /api/vault/status`** (`200`) — Returns live background watcher status (`VaultWatcherStatus`):
  ```json
  {
    "enabled": true,
    "watching": true,
    "vaultDir": "C:\\Users\\you\\Documents\\BrainTrustVault",
    "lastSyncAt": "2026-01-12T20:15:00.000Z",
    "lastResult": { "vaultDir": "...", "imported": 0, "pulled": 0, "pushed": 0, "exported": 0, "unchanged": 4, "syncedAt": "..." },
    "lastError": null
  }
  ```
- **`POST /api/vault/sync`** (`200`) — Runs `syncVaultFolder(repo, targetDir)` (via `VaultSyncController` when active).
  - **Body (optional)**: `{ "vaultDir": "C:\\path\\to\\Vault" }` (may also be empty `{}` or blank body). Uses `input.vaultDir` (persisting it to `settings.vaultSyncDir`), falling back to `settings.vaultSyncDir`, then default `vaultExportDir`.
  - **Response `200` (`VaultSyncResult`)**:
    ```json
    {
      "vaultDir": "C:\\Users\\you\\Documents\\BrainTrustVault",
      "imported": 1,
      "pulled": 0,
      "pushed": 2,
      "exported": 3,
      "unchanged": 4,
      "syncedAt": "2026-01-12T20:15:00.000Z"
    }
    ```

### Weekly Review
- **`GET /api/review/weekly?weekStart=YYYY-MM-DD`** (`200`) — Normalizes `weekStart` to Monday of that week and returns `WeeklyReviewResponse`:
  - `weekStart`, `weekEnd`, `weekDates` (7 dates)
  - `totalFocusMinutes`, `sessionsCompleted`, `wordsLogged`, `overallCompletionRate`
  - `trackBalance`: `TrackBalanceItem[]`
  - `frictionSummary`: `FrictionSummaryItem[]`
  - `weekCheckIns`: `CheckIn[]`
  - `commitments`: `CommitmentWithProgress[]`
  - `reflectionNote`: `Note | null`
  - `reflectionTemplate`: pre-filled Markdown string
- **`PUT /api/review/weekly/reflection`** (`200`) — Creates or updates the `weekly_review` note for that week (`SaveWeeklyReflectionSchema`: `{ weekStart, body, tags? }`).

### Exports
- **`GET /api/export/json`** — Downloads `braintrust-backup.json` (`application/json`).
- **`GET /api/export/csv/checkins`** — Downloads `braintrust-checkins.csv` (`text/csv`, 12 columns).
- **`GET /api/export/csv/focus-sessions`** — Downloads `braintrust-focus-sessions.csv` (`text/csv`, 13 columns).
- **`GET /api/export/markdown`** — Returns JSON `{ "files": [{ "filename", "content" }] }`.
- **`GET /api/export/markdown?format=bundle`** — Downloads `braintrust-vault-bundle.md` (`text/markdown`) with all notes separated by `<!-- FILE: ... -->`.
- **`POST /api/export/vault`** — One-way write of all Markdown notes into `vaultExportDir`. Returns `{ "ok": true, "vaultDir": "...", "fileCount": N }`.

---

## 8. Electron Desktop IPC Reference (`window.braintrustDesktop`)

Exposed securely via `contextBridge` in `apps/desktop/src/preload.cjs` (`contextIsolation: true`, `nodeIntegration: false`). Undefined when running in a standard browser.

| JS Method / Property | IPC Channel | Direction | Description |
| :--- | :--- | :--- | :--- |
| `isDesktop` | — | Constant | Always `true` inside Electron. |
| `platform` | — | Constant | `process.platform` (e.g., `'win32'`). |
| `openMiniWindow()` | `braintrust:mini:open` | Renderer → Main | Creates or focuses the frameless `368×264` always-on-top Mini Timer (`/?mini=1`). Returns `Promise<true>`. |
| `closeMiniWindow()` | `braintrust:mini:close` | Renderer → Main | Closes the Mini Timer window. Returns `Promise<false>`. |
| `toggleMiniWindow()` | `braintrust:mini:toggle` | Renderer → Main | Toggles the Mini Timer window. Returns `Promise<boolean>` (new open state). |
| `isMiniWindowOpen()` | `braintrust:mini:is-open` | Renderer → Main | Returns `Promise<boolean>`. |
| `focusMainWindow()` | `braintrust:main:focus` | Renderer → Main | Restores (if minimized/hidden) and focuses the main window. Returns `Promise<true>`. |
| `openDataFolder()` | `braintrust:data:open` | Renderer → Main | Opens the folder containing `braintrust.db` in the OS file explorer. Returns `Promise<boolean>`. |
| `pickDirectory()` | `braintrust:dialog:pick-dir` | Renderer → Main | Opens native OS directory picker (`openDirectory`, `createDirectory`). Returns `Promise<string \| null>`. |
| `getAutoLaunch()` | `braintrust:autolaunch:get` | Renderer → Main | Queries Windows login item status (`{ supported, enabled }`, supported on packaged Windows builds). |
| `setAutoLaunch(enabled)` | `braintrust:autolaunch:set` | Renderer → Main | Enables or disables launching BrainTrust at Windows login (`{ supported, enabled }`). |
| `notify(title, body)` | `braintrust:notify` | Renderer → Main | Displays a native OS notification (`com.braintrust.desktop`); clicking it focuses the main window. |
| `onMiniWindowChanged(cb)` | `braintrust:mini-changed` | Main → Renderer | Subscribes to Mini Timer open/close state changes; returns an unsubscribe cleanup function. |
| `onOpenQuickCapture(cb)` | `braintrust:open-quick-capture` | Main → Renderer | Fired when global `Ctrl+Shift+Space` or tray *Quick Capture* is triggered; returns an unsubscribe function. |
