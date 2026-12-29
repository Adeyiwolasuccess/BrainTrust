# BrainTrust v0 — System Architecture

This document explains how BrainTrust's four workspaces fit together, why key engineering choices were made, and how core invariants (local time rollover, nested transactions, FTS5 safety, two-way Markdown vault sync, cross-window Pomodoro persistence, and Electron desktop packaging) work under the hood.

---

## 1. Architectural Principles & Key Choices

| Decision | Choice | Rationale |
| :--- | :--- | :--- |
| **Local Database** | Node 24 built-in **`node:sqlite`** (`DatabaseSync`) + **FTS5** | Zero external DB daemon, zero `node-gyp` native build failures on Windows, single-file backup/portability, millisecond full-text search. |
| **Data Access Seam** | **`BrainTrustRepository`** encapsulating all SQL | Hono routes never write SQL directly, leaving a clean adapter boundary for a future hosted Postgres implementation (Phase 4). |
| **Runtime & Static Types** | **`@braintrust/shared`** Zod schemas | One source of truth for request validation, inferred TypeScript output types, and domain math shared across API, Web, and Desktop. |
| **Local Audio** | Pure **Web Audio API** synthesis (`AmbientSoundEngine`, `sound.ts`) | Zero bundled MP3 bloat; soundscapes (`Brown Noise`, `Soft Rain`, `Warm Drone`) and chimes work 100% offline. |
| **Desktop Strategy** | **Electron `45.8.2`** wrapping the built web app + embedded API | Reuses 100% of the React UI and Hono API over loopback `127.0.0.1:34731` while adding Windows System Tray, global OS hotkeys, native notifications, and a frameless always-on-top Mini Timer. |
| **Markdown Ownership** | Plain-text `.md` + YAML frontmatter + `utimesSync` | Zero proprietary lock-in; notes round-trip cleanly with Obsidian and VS Code. |

---

## 2. System Component Diagram

```mermaid
flowchart TB
  subgraph Shared["@braintrust/shared (packages/shared)"]
    Schemas["Zod Schemas & Types"]
    DateMath["Logical Date & Rollover Math"]
    AccMath["Streaks, Quotas, Balance & Friction"]
    MdUtils["Markdown, Wikilinks & Frontmatter"]
  end

  subgraph Desktop["@braintrust/desktop (Electron 45.8.2)"]
    Main["Main Process (main.ts)"]
    Preload["contextBridge (preload.cjs)"]
    Tray["Windows System Tray & Global Hotkeys"]
    MiniWin["Frameless Always-on-Top Mini Window (368x264)"]
    MainWin["Main Window (1280x840)"]
  end

  subgraph Web["@braintrust/web (React 19 + Vite + Tailwind v4)"]
    UI["7 Views + RichMarkdownEditor + Preview"]
    Pomo["PomodoroContext (localStorage + BroadcastChannel)"]
    Audio["Web Audio Engine (Ambient + Chimes)"]
    MiniHook["useMiniWindow (IPC -> Doc PiP -> Popup)"]
  end

  subgraph API["@braintrust/api (Hono + Node 24)"]
    Routes["REST Routes & Static SPA Host"]
    Repo["BrainTrustRepository (Savepoints + FTS5)"]
    Sync["Two-Way Vault Sync (vaultSync.ts)"]
  end

  SQLite[("braintrust.db (SQLite WAL + FTS5)")]
  Vault[("Local Markdown Vault (*.md)")]

  Shared --> API
  Shared --> Web
  Shared --> Desktop
  Main --> Tray
  Main --> MainWin
  Main --> MiniWin
  Main -->|"embedded loopback 127.0.0.1:34731"| Routes
  Preload -.->|"window.braintrustDesktop IPC"| MainWin
  Preload -.->|"window.braintrustDesktop IPC"| MiniWin
  UI -->|"fetch /api/*"| Routes
  Pomo -->|"storage + BroadcastChannel"| MiniWin
  MiniHook --> Preload
  Routes --> Repo
  Routes --> Sync
  Repo --> SQLite
  Sync --> Repo
  Sync <-->|"YAML frontmatter + mtime"| Vault
```

---

## 3. Deep Dive by Workspace

### 3.1 `packages/shared` (`@braintrust/shared`)

Zero-UI domain core compiled to ESM + `.d.ts` declarations (`packages/shared/dist`):

- **`schemas.ts`**:
  - Defines Zod schemas and exported TypeScript types for Settings, Tracks, Goals, Commitments, Check-Ins, Focus Sessions, Daily Intentions, Notes, Saved Searches, Vault Sync, and composite API responses (`TodayResponse`, `WeeklyReviewResponse`, `NoteWithBacklinks`, `QuickCaptureResponse`, `CompleteFocusSessionResponse`).
  - Cross-field validation on `CreateCommitmentSchema` via `superRefine` (`floorValue <= targetValue`, non-empty `daysOfWeek` for `scheduled`, `weeklyQuotaCount` `1..7` for `weekly_quota`).
  - Hono's `parseJson` helper in `apps/api/src/app.ts` uses `<S extends ZodTypeAny>(c, schema: S): Promise<z.output<S>>` so Zod `.default()` fields preserve their resolved output types cleanly.
- **`date.ts`**:
  - Local dates are **never** derived via `toISOString().slice(0, 10)` (which breaks near midnight outside UTC).
  - `getLogicalDate(now, rolloverHour)` evaluates local wall time and subtracts 1 calendar day when `now.getHours() < rolloverHour`.
  - Arithmetic (`addDays`, `getDayOfWeek`, `getWeekStart`, `getWeekDates`) parses `YYYY-MM-DD` at UTC midnight (`parseLogicalDateUTC`) so calculations are completely immune to Daylight Saving Time shifts.
  - Weeks are anchored to **Monday** (`dow === 0 ? -6 : 1 - dow`).
- **`accountability.ts`**:
  - `evaluateMetricStatus(metricValue, targetValue, floorValue)` maps numeric progress to `'done'`, `'partial'`, or `null`.
  - `calculateScheduledStreak(commitment, checkIns, upToDate)`:
    - Scans up to a 365-day window forward to `upToDate`.
    - For `scheduled` commitments: `'done'` and `'partial'` increment `runningStreak`; `'rest'` is neutral; missed/skipped scheduled days consume `graceDaysPerWeek` per Monday–Sunday week before resetting to `0`. Today (`upToDate`) with no check-in yet never breaks the streak.
    - For `weekly_quota` commitments: evaluates consecutive **weeks** hitting `done + partial >= weeklyQuotaCount`.
  - `computeWeeklyTrackBalance`: computes planned vs. actual focus minutes (from `completed` sessions only), `scheduledTotal` minus `rest` days, effective completion rate `Math.min(100, Math.round((done + 0.5 * partial) / scheduledTotal * 100))`, and logged word totals.
  - `summarizeFrictionTags`: ranks `frictionTag` counts across `skipped` and `partial` check-ins with percentages.
- **`markdown.ts`**:
  - `countWords`: strips YAML frontmatter, fence markers (preserving words inside code blocks), and Markdown punctuation, counting tokens containing at least one alphanumeric character.
  - `extractWikilinks`: parses `[[Target]]` and `[[Target|Alias]]`, deduplicating case-insensitively while preserving original casing.
  - `extractBacklinkSnippet`: finds the first line linking to `targetTitle`, strips heading/list/blockquote prefixes, and trims cleanly to `180` characters.
  - `parseMarkdownWithFrontmatter` / `serializeNoteToMarkdown`: zero-dependency YAML frontmatter serializer and parser supporting quoted strings, arrays (`tags: [...]`), dates, `writing_stage`, `word_target`, `pinned`, and `braintrust_id`.

---

### 3.2 `apps/api` (`@braintrust/api`)

- **Database Connection (`src/db/connection.ts`)**:
  - Creates parent directories automatically (unless `:memory:`).
  - Sets `PRAGMA foreign_keys = ON;`.
  - On file-backed databases, enables `PRAGMA journal_mode = WAL;` and `PRAGMA busy_timeout = 5000;` so concurrent readers/writers never fail spuriously.
- **Migrations & Seed (`src/db/migrations.ts`, `src/db/seed.ts`)**:
  - Tracks applied versions in `schema_migrations` (`001_initial_schema`, `002_phase2_digital_brain`), wrapping each migration in `BEGIN ... COMMIT` / `ROLLBACK`.
  - `seedIfEmpty()` always ensures singleton `settings` (`id = 1`) exists and populates 4 starter tracks, 3 goals, 4 commitments, welcome note, and starter Writing Studio draft only when `tracks` is empty.
- **Nested Savepoint Transactions (`src/db/repository.ts`)**:
  - `BrainTrustRepository.runInTransaction` tracks `txDepth`:
    - At `depth === 0`: issues `BEGIN;` / `COMMIT;` / `ROLLBACK;`.
    - At `depth > 0`: issues `SAVEPOINT bt_sp_<depth>;` / `RELEASE SAVEPOINT bt_sp_<depth>;` / `ROLLBACK TO SAVEPOINT bt_sp_<depth>; RELEASE SAVEPOINT bt_sp_<depth>;`.
  - Allows composite mutations (`completeFocusSession`, `quickCapture`, `updateNote` with `creditWordDelta: true`) to call nested helpers like `ensureDailyNote` and `creditCommitmentMetric` atomically without hitting SQLite's `cannot start a transaction within a transaction` error.
- **FTS5 Search Safety (`buildSafeFtsQuery`)**:
  - Splits user input on whitespace, strips double quotes, keeps tokens with Unicode letters/numbers, double-quotes every token (appending prefix wildcard `*` only to pure `[\p{L}\p{N}_]+` tokens), and joins with `AND`.
  - Punctuation-heavy queries like `C++` never trigger FTS5 syntax errors; pure punctuation falls back cleanly to SQL `LIKE`.
- **Two-Way Local Markdown Vault Sync (`src/db/vaultSync.ts`)**:
  - Ignores dotfiles and system directories (`.obsidian`, `.git`, `.trash`, `node_modules`).
  - Uses a `MTIME_TOLERANCE_MS = 2000` window to prevent ping-pong loops on filesystem timestamp rounding.

```mermaid
flowchart TD
  Start["Scan all *.md files in vaultDir"] --> Match["Match existing DB note:\n1. braintrust_id frontmatter\n2. normalized vault_path\n3. case-insensitive title"]
  Match -->|"No match"| Import["Create DB note + set vault_path\nRewrite frontmatter with braintrust_id\n(imported += 1)"]
  Match -->|"Matched"| Diff{"Title, body, pinned,\nstage, or target differs?"}
  Diff -->|"No"| Keep["Ensure vault_path saved\n(unchanged += 1)"]
  Diff -->|"Yes"| Cmp{"Compare mtime vs updatedAt\n(2000ms tolerance)"}
  Cmp -->|"diskMs > dbMs + 2000"| Pull["Pull disk -> DB\nRewrite normalized frontmatter & utimesSync\n(pulled += 1)"]
  Cmp -->|"dbMs > diskMs + 2000"| Push["Push DB -> disk\nAlign mtime via utimesSync\n(pushed += 1)"]
  Cmp -->|"Within tolerance"| Skip["Leave untouched\n(unchanged += 1)"]
  Import --> ExportPass["Export DB-only notes to\ndaily/ reviews/ captures/ writing/ notes/\n(deduped filename + utimesSync)"]
  Keep --> ExportPass
  Pull --> ExportPass
  Push --> ExportPass
  Skip --> ExportPass
  ExportPass --> Done["Return VaultSyncResult counts"]
```

- **Static + SPA Host (`src/server.ts`)**:
  - Shared entrypoint `startBrainTrustServer(options)` runs migrations, seeds if empty, binds Hono, and optionally serves `apps/web/dist`.
  - Guards static file resolution against directory traversal (`candidatePath === resolvedRoot || candidatePath.startsWith(resolvedRoot + sep)`).
  - Falls back non-`/api/*` routes to `index.html` (supporting `/?mini=1`).
  - Supports `fallbackToRandomPort: true` on `EADDRINUSE` so Desktop startup never crashes if port `34731` is occupied.

---

### 3.3 `apps/web` (`@braintrust/web`)

- **Dual Theme System (`App.tsx`, `index.css`)**:
  - Toggles `.dark` on `document.documentElement`, writes `localStorage.braintrust_theme`, updates `<meta name="theme-color">` (`#090b11` dark / `#f7f9fc` light), and persists to SQLite via `PATCH /api/settings`.
  - Uses CSS custom properties (`--bt-bg`, `--bt-surface`, `--bt-surface-2`, `--bt-border`, `--bt-text`, `--bt-text-muted`, `--bt-accent`, `--bt-success`, `--bt-warn`, `--bt-danger`).
- **Wall-Clock Pomodoro Engine (`src/context/PomodoroContext.tsx`)**:
  - Persists `PersistedTimerState` (`mode`, `paused`, `phaseStartedAtMs`, `accumulatedMs`, `plannedSeconds`, `breakSeconds`, `preset`, `trackId`, `commitmentId`, `goalId`, `intention`, `sessionId`, `logicalDate`, `chimePlayed`, `showFinishLog`) under `localStorage` key `braintrust_pomodoro_v1`.
  - Computes elapsed time from `Date.now() - phaseStartedAtMs + accumulatedMs` so background tab throttling never causes clock drift.
  - Broadcasts state & data-refresh events across windows via `BroadcastChannel('braintrust_pomodoro_sync')`, keeping the main window, Document PiP, and standalone `/?mini=1` window synchronized instantaneously.
- **3-Tier Mini Window Hook (`src/hooks/useMiniWindow.ts`)**:
  1. **Electron Desktop**: Calls `window.braintrustDesktop.openMiniWindow()` / `closeMiniWindow()` / `toggleMiniWindow()` and subscribes to `onMiniWindowChanged`.
  2. **Chromium Document PiP**: Calls `window.documentPictureInPicture.requestWindow({ width: 364, height: 256 })` synchronously inside the click gesture, clones `<link rel="stylesheet">` tags and accessible `cssRules`, portals `<PomodoroMiniView />` inside, and keeps `.dark` class synced live.
  3. **Popup Fallback**: Opens `window.open('/?mini=1', 'braintrust_mini_timer', 'popup=yes,width=372,height=276,resizable=yes')` and monitors `.closed` on a 600ms interval.
- **Web Audio Synthesis (`src/lib/ambient.ts`, `src/lib/sound.ts`)**:
  - `AmbientSoundEngine`: lazy-initializes `AudioContext`, manages smooth gain ramps (`0.35s` fade-in / `0.25s` fade-out), and builds loopable DSP graphs:
    - `brown`: 4s brown-noise buffer → 320 Hz `lowpass` BiquadFilter
    - `rain`: 4s white-noise buffer → 1100 Hz `bandpass` (`Q=0.55`) → gain modulated by 0.16 Hz sine LFO
    - `drone`: oscillators at `[130.81, 196.0, 261.63]` Hz (slight detune `±2–3` cents) → 420 Hz `lowpass` filter
  - `sound.ts`: synthesizes the 4-note Focus completion chime (`[523.25, 659.25, 783.99, 1046.5]` Hz), break chime (`[587.33, 440]` Hz), and subtle UI micro-sounds (`check`, `done`, `bump`, `toggle`).
- **XSS-Safe Markdown Pipeline (`RichMarkdownEditor.tsx`, `MarkdownPreview.tsx`)**:
  - Pure React element rendering with **zero `dangerouslySetInnerHTML`**.
  - Detects `[[` wikilink triggers before `/` slash triggers so links containing slashes never hijack the slash palette.

---

### 3.4 `apps/desktop` (`@braintrust/desktop`)

- **Process Lifecycle (`src/main.ts`)**:
  - Sets Windows `AppUserModelId` to `'com.braintrust.desktop'` for crisp native toast notifications.
  - Enforces single-instance execution via `app.requestSingleInstanceLock()` (secondary launches focus the existing main window).
  - In production mode, boots `startBrainTrustServer` directly inside Electron's Node 24 runtime (`port: 34731`, `host: '127.0.0.1'`, `fallbackToRandomPort: true`) serving the bundled web UI from `dist/web`.
  - In dev mode (`BRAINTRUST_DEV_URL`), skips starting an embedded server and loads the live Vite URL directly.
  - Closing the main window hides it to the **System Tray** with a one-time notification; quitting via the tray menu sets `isQuitting = true`, unregisters global shortcuts, and closes the HTTP server + SQLite connection cleanly on `will-quit`.
- **Security Isolation (`src/preload.cjs`)**:
  - Both `mainWindow` and `miniWindow` run with `contextIsolation: true` and `nodeIntegration: false`, exposing only the typed `window.braintrustDesktop` bridge.
  - External `http(s)` links route to the default OS browser via `setWindowOpenHandler` + `shell.openExternal`, while same-origin export downloads remain allowed.
- **Build & Packaging (`scripts/build.mjs`, `electron-builder.json`)**:
  - `esbuild` bundles `src/main.ts` → `dist/main.mjs` (`format: 'esm'`, `target: 'node24'`, `external: ['electron', 'node:sqlite']`).
  - Copies `src/preload.cjs` and `apps/web/dist` → `dist/web`.
  - Generates app & tray icons via `scripts/generate-icons.mjs`.
  - `electron-builder` targets `win` `dir` with pinned `electronVersion: "45.8.2"` and `signAndEditExecutable: false`.
- **Headless CI Smoke Test**:
  - Setting `BRAINTRUST_DESKTOP_SMOKE_MS=2500` launches silently (`show: false`, no tray/hotkeys, ephemeral port `0`), prints `DESKTOP_SMOKE_OK <url>` after verifying load, and exits `0` cleanly (or prints `DESKTOP_SMOKE_FAIL` and exits `1` on `did-fail-load`).

---

### 3.5 `video/` Launch Motion Film Studio

A deterministic, code-driven `1920×1080 @ 60fps` video generator (`32 bars @ 128 BPM` = `60.0s`):

1. **`video/generate-voiceover.py`** *(optional, narrated cut only)* — Synthesizes 10 chapter-aligned clips with `edge-tts` (`en-US-AndrewMultilingualNeural`), decodes to 48kHz mono WAVs, trims silence, fits clip durations inside bar margins, and writes `video/temp/vo_manifest.json`.
2. **`video/generate-audio.py`** — Synthesizes a 128 BPM stereo launch soundtrack (kick, clap/snare, 16th hi-hats, saw bass, FM stabs/arpeggios, snare rolls, risers, crash cymbals, and kinetic transition SFX) using `numpy`:
   - Default (with VO): mixes `vo_manifest.json` with zero-phase FFT EQ + soft compression + smooth sidechain ducking → `video/temp/soundtrack.wav`.
   - `--no-vo` (instrumental cut): adds a stereo-delayed saw lead hook, removes ducking, and drives a louder master limiter → `video/temp/soundtrack-novo.wav`.
3. **`video/scene.html`** — Deterministic 10-chapter HTML/SVG/CSS composition driven solely by `window.renderAt(t)` with razor-fast `120–150ms` transitions (whip-pans, zoom-punch, iris snap-spin, shrink-whip, 14° daylight blade wipe, vertical whip, mechanical dark shutter split, card-deck push, smash cut), word-staggered kinetic lower-thirds, slow camera push-ins, bar downbeat edge pulses, and chapter HUD.
4. **`video/render.mjs`** — Drives Electron offscreen (`force-device-scale-factor=1`), waits for `document.fonts.ready`, captures 3,600 frames (`capturePage().toBitmap()`), and pipes raw BGRA frames into `ffmpeg` (`libx264`, `-crf 18`, `yuv420p`, AAC `192k`, `+faststart`).

```powershell
# Instrumental cut (no voiceover)
python video/generate-audio.py --no-vo
$env:FFMPEG_PATH = (python -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())")
$env:VIDEO_AUDIO = 'video/temp/soundtrack-novo.wav'
$env:VIDEO_OUTPUT = 'BrainTrust-v0-Launch-NoVO.mp4'
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
& .\node_modules\.bin\electron.cmd video/render.mjs
```

---

## 4. Environment Variables Reference

| Variable | Component | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | `@braintrust/api` | `3001` | Listening port for standalone API server (`34731` inside Electron). |
| `HOST` | `@braintrust/api` | `127.0.0.1` | Bind host (`0.0.0.0` to test PWA on local Wi-Fi). |
| `BRAINTRUST_DB_PATH` | API & Desktop | `apps/api/data/braintrust.db` (dev) / `<userData>/braintrust.db` (packaged) | Override SQLite database file path (also supports `:memory:`). |
| `VAULT_EXPORT_DIR` | API & Desktop | `exports/vault` (dev) / `Documents/BrainTrustVault` (packaged) | Default target directory for one-way Markdown export & fallback vault sync. |
| `BRAINTRUST_DEV_URL` | `@braintrust/desktop` | *(unset)* | When set (e.g., `http://127.0.0.1:5173`), loads remote dev server instead of starting embedded API. |
| `BRAINTRUST_DESKTOP_SMOKE_MS` | `@braintrust/desktop` | `0` | When `> 0`, runs headless startup smoke check for N ms, prints `DESKTOP_SMOKE_OK`, and exits. |
| `FFMPEG_PATH` | `video/render.mjs` | *(required)* | Absolute path to `ffmpeg` executable. |
| `VIDEO_AUDIO` | `video/render.mjs` | `video/temp/soundtrack.wav` | Audio track path (relative to repo root). |
| `VIDEO_OUTPUT` | `video/render.mjs` | `BrainTrust-v0-Launch.mp4` | Output MP4 path (relative to repo root). |
| `VIDEO_FPS` | `video/render.mjs` | `60` | Frame rate for offscreen capture. |
| `VIDEO_DURATION` | `video/render.mjs` | `vo_manifest.duration` or `60.0` | Total video duration in seconds. |
