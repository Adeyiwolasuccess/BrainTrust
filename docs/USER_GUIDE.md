# BrainTrust v0 — User Guide

This guide covers every screen, workflow, shortcut, accountability rule, and export recipe in BrainTrust v0 (Web/PWA and Windows Desktop).

---

## 1. Core Mental Model & Daily Loop

BrainTrust is designed to keep four demanding 2027 tracks moving forward **without burnout or all-or-nothing guilt**:

1. **Start on Today (`1`)** — Check your logical date (3:00 AM rollover), lock in your **Top 3 Launchpad** intentions, and review scheduled habits and weekly quotas.
2. **Execute in Focus Timer (`2`) or Mini Window (`Ctrl+Shift+P`)** — Launch a Pomodoro directly from any Top 3 item or commitment, pick an offline soundscape (`Brown Noise`, `Soft Rain`, `Warm Drone`), ride **Flow Overtime** when deep work clicks, and park stray distractions straight into Today's Daily Note.
3. **Think & Write in Notes (`6`) and Writing Studio (`5`)** — Capture quick ideas (`Ctrl+K` or global `Ctrl+Shift+Space`), connect notes with `[[wikilinks]]`, use `/` slash commands and callouts, and draft essays where new words auto-credit your Writing track.
4. **Wrap up with 60-Second "Plan Tomorrow"** — Before shutting down, write tomorrow's Top 3 intentions so the next morning starts with zero friction.
5. **Audit on Sunday in Weekly Review (`4`)** — Review the **7-Day Habit Matrix**, check your **Track Balance Mirror** (planned vs. actual focus minutes), inspect **"Why Did I Miss?"** friction tags, save a Markdown weekly reflection, and sync your vault / export CSVs.

---

## 2. The 3:00 AM Logical Day Rollover

Late-night study sessions shouldn't split awkwardly across midnight. By default, BrainTrust sets **`dayRolloverHour = 3`** (`0..6`, configurable in **Settings & Export**):

- At **Tuesday 1:45 AM**, BrainTrust considers the logical date to be **Monday** (`inRolloverWindow = true`).
- Check-ins, completed Pomodoros, parked thoughts, Quick Captures, and Writing word deltas all log under **Monday's** logical date and append to Monday's `Daily Note`.
- At **Tuesday 3:00 AM**, the workspace cleanly rolls over to **Tuesday**.
- Setting `dayRolloverHour` to `0` uses standard midnight rollover.

---

## 3. Accountability Rules That Survive Real Semesters

### Floor vs. Target ("Minimum Viable Day")

Every numeric commitment (`minutes`, `words`, or `sessions`) has a **Target** (`targetValue`) and an optional **Minimum Floor** (`floorValue`, which must be `<= targetValue`).

- **Metric `>= targetValue`** → **`done`** (Target Met)
- **Metric `>= floorValue`** (or any positive value **`> 0`** below target) → **`partial`** (Floor Kept)
- Both **`done`** and **`partial`** preserve your scheduled streak — during CS crunch weeks, doing a 15-minute Data Science floor keeps momentum intact instead of breaking your chain.

### Scheduled Habits vs. Flexible Weekly Quotas

- **`scheduled`**: Expected on specific weekdays (`daysOfWeek`, `0` = Sun through `6` = Sat, e.g., `[1, 2, 3, 4, 5]` for Mon–Fri). Streaks count consecutive days hitting `done` or `partial`.
- **`weekly_quota`**: Expected `weeklyQuotaCount` times (`1..7`) per **Monday–Sunday** week on whichever days fit your schedule (e.g., `CS Coursework & Problem Sets` at `4×/week`). Appears available every day until you hit your weekly quota, and streaks count consecutive **weeks** meeting quota.

### Grace Days & Rest Days

- **Grace Days (`graceDaysPerWeek`, `0..3`, default `1`)**: Each Mon–Sun week allows up to `graceDaysPerWeek` missed or skipped scheduled days without resetting your streak. Once grace days for that week are spent, another missed scheduled day resets `currentStreak` to `0`.
- **Rest Days (`rest`)**: Explicitly marking a day as `Rest` never breaks a streak, never increments it, and removes that day from `scheduledTotal` in the Weekly Review completion rate calculation.
- **Today doesn't prematurely break streaks**: If today is scheduled and you haven't checked in yet, your streak remains intact until the day rolls over.

---

## 4. Screen-by-Screen Guide

### Screen `1` — Today Command Center

Your daily launchpad organized for fast, low-friction check-ins:

- **Header & Rollover Indicator**: Displays the current logical date (`YYYY-MM-DD`), rollover window indicator (when active between `00:00` and `dayRolloverHour`), and **Daily Momentum Ring** tracking today's completion progress.
- **Top 3 Launchpad**: Three prioritized daily intentions (`position` `1`, `2`, `3`) linked optionally to a Track and Commitment, with checkboxes and 1-click **Start Focus** launch.
- **Commitments Grouped by Track**:
  - Scheduled habits due today + weekly quota commitments with live progress (`completed + partial / quota`).
  - Quick-log metric chips (`+` increments for minutes/words/sessions) and 1-click status toggles (`Done`, `Partial`, `Skip`, `Rest`).
  - **Floor vs. Target progress bar** showing where your floor sits relative to your full target.
  - **Friction Tags**: On `Skipped` or `Partial` check-ins, record *why* using one of 6 tags:
    - `CS crunch` (`cs_crunch`)
    - `Too tired` (`too_tired`)
    - `Unclear next step` (`unclear_next_step`)
    - `Distracted` (`distracted`)
    - `Overplanned` (`overplanned`)
    - `Other` (`other`)
- **Embedded Daily Note (`YYYY-MM-DD`)**:
  - Automatically created from a clean template with three sections:
    - `## Notes & Scratchpad`
    - `## Captures & Parked Thoughts` (auto-populated by Quick Capture and the Focus Distraction Parking Lot)
    - `## Focus Log` (auto-populated when Focus Sessions complete)
  - Live word count, interactive task checkboxes (`- [ ]` / `- [x]`), and optional 1-click word crediting to the Writing track.
- **60-Second "Plan Tomorrow"**: Card at the bottom of Today for drafting tomorrow's Top 3 intentions (`tomorrowDate`) before signing off.

---

### Screen `2` — Focus Timer (Pomodoro Focus Studio)

Built for sustained CS debugging, Data Science modeling, and writing blocks:

- **Presets**:
  - **`15/3` (Starter)** — Anti-procrastination sprint to break inertia.
  - **`25/5` (Classic)** — Balanced Pomodoro block.
  - **`50/10` (Deep Work)** — Long sessions for algorithms, EDA, and essay drafting.
  - **`custom`** — Configurable `1–180` focus minutes and `1–60` break minutes (plus quick minute adjustment controls).
- **Session Context**: Attach a Track, optional Commitment, Goal, and concise 1-line **Intention** before starting.
- **Wall-Clock Persistence**: The timer stores start timestamps in `localStorage` and syncs across browser tabs and popup windows via `BroadcastChannel` (`braintrust_pomodoro_sync`), so it never drifts in background tabs and survives refreshes. The live countdown also shows in the sidebar and page title.
- **Zen Mode**: Hides the sidebar and surrounding chrome for a pure timer view. Press **`Esc`** to exit.
- **Hybrid Focus Music Studio** (persistent across all screens via the sidebar **Now Playing** pill, with optional **Auto-pause during Pomodoro breaks**):
  - **Radio (10 Curated Ad-Free Study Stations):** Verified MP3 live streams across 7 genres (*Lo-Fi & Beats*, *Synthwave & Chill*, *Deep Ambient*, *Focus Electronic*, *Classical & Piano*, *Jazz & Groove*, *Indie & Eclectic*). Requires internet.
  - **Local Folder (100% Offline):** Point to any folder of `.mp3`, `.wav`, `.flac`, `.m4a`, `.ogg`, `.aac`, `.opus`, or `.webm` files on your PC — recursive scan, search, shuffle, repeat (`off / all / one`), and smooth seeking (`HTTP 206 Range`).
  - **Apps & Playlists (Spotify, Apple Music, YouTube / YouTube Music, SoundCloud, Direct Streams):** Paste any playlist, album, track, video, or stream URL to save it permanently and play inside the **persistent floating/minimizable player** — playback continues uninterrupted when you switch tabs inside Focus Studio or navigate to any other screen (use the floating pill or sidebar **Now Playing** controls to Show, Minimize, or Stop). Falls back gracefully when offline.
  - **Soundscapes (8 Offline Web Audio Layers):** Zero-download synthesized textures you can play solo or layer underneath any song/radio stream: `Silence`, `Brown Noise`, `Pink Noise`, `Soft Rain`, `Ocean Waves`, `Lo-Fi Vinyl`, `Warm Drone`, and `Alpha Focus (10 Hz)` binaural beat (headphones recommended).
- **Flow Overtime**: When the focus countdown hits `00:00`:
  - Plays a gentle 4-note ascending Web Audio chime (`C5–E5–G5–C6`) if `soundEnabled` is on.
  - Fires a native Windows notification when running inside the Desktop app.
  - Automatically counts upward (`+MM:SS`) in overtime so you never lose focus or unlogged minutes.
- **In-Timer Distraction Parking Lot**: Jot down stray thoughts ("Check ML paper citations", "Email TA") without leaving the timer. Each parked thought saves as a `capture` Note (`source: 'parking_lot'`) and appends under `## Captures & Parked Thoughts` in Today's Daily Note.
- **10-Second End-of-Session Micro-Log**: When stopping a focus block, select an outcome:
  - `Hit intention` (`hit`)
  - `Partial progress` (`partial`)
  - `Got stuck` (`blocked`)
  - Add an optional 1-line reflection and optional `wordsLogged` (for word-based Writing commitments).
  - Inside a single SQLite transaction, BrainTrust automatically:
    1. Marks the `focus_session` as `completed` with exact `actualMinutes` and `overtimeMinutes`.
    2. Credits the linked Commitment's `check_ins` row for that logical date (minutes, sessions, or words) and recalculates `done` / `partial`.
    3. Appends a timestamped summary line under `## Focus Log` in Today's Daily Note.
  - Optionally launch your break timer right away (`startBreak`).
- **Floating Mini-Bar & Always-on-Top Mini Window**:
  - Navigating away from Focus Timer while a session runs displays a compact floating control bar inside the app.
  - To float the timer **outside** BrainTrust (e.g., over VS Code or a PDF textbook), click the **Pop out Mini Timer** icon on the Focus nav item / bar, use the System Tray, or press **`Ctrl+Shift+P`** (global hotkey on Windows Desktop):
    - **Windows Desktop (`BrainTrust.exe`)**: Opens a native frameless, always-on-top `368×264` Electron window anchored near the bottom-right corner of your primary screen.
    - **Chrome / Edge Web**: Opens a Chromium **Document Picture-in-Picture** window (`364×256`) with full live theme sync.
    - **Other browsers (Firefox / Safari)**: Falls back to a synchronized `/?mini=1` popup window (`372×276`).

---

### Screen `3` — Tracks & Goals

Manage the structure of your 2027 system:

- **Tracks**: Create, edit, reorder, or archive tracks. Each track defines a display name, hex color (`#RRGGBB`), icon, and **`weeklyTargetMinutes`** (used by the Weekly Review Track Balance Mirror).
- **Goals**: Concrete 2027 milestones tied to a track, with description, optional target date (`YYYY-MM-DD`), and status (`active`, `completed`, `paused`).
- **Commitments**: Create, edit, or archive habits linked to a track (and optional goal). Configure:
  - Schedule type (`scheduled` with weekday picker or `weekly_quota` with `1–7×/week`)
  - Metric unit (`boolean`, `minutes`, `words`, `sessions`)
  - Target value & optional Minimum Floor (`floorValue <= targetValue`)
  - Grace days per week (`0–3`)
- Deleting a Track or Commitment **soft-archives** it (`archived = 1`) so historical check-ins, focus sessions, and Weekly Reviews are never lost.

---

### Screen `4` — Weekly Review

An honest Monday–Sunday retrospective:

- **Week Switcher**: Jump between previous/next weeks or return to the current week (`Mon → Sun`).
- **7-Day Interactive Habit Matrix**: Displays every commitment across `Mon`–`Sun`; click cells directly to log or toggle statuses (`done`, `partial`, `skipped`, `rest`) without leaving Weekly Review.
- **Track Balance Mirror**: Compares `plannedMinutes` (from each Track's `weeklyTargetMinutes`) against actual completed focus minutes, alongside check-in completion rate (`(done + 0.5 × partial) / scheduledTotal`, adjusted for `rest` days) and logged words.
- **Ranked Friction Insights**: Aggregates `frictionTag` counts and percentages across all `skipped` and `partial` check-ins in that week so patterns like `CS crunch` or `Too tired` stand out immediately.
- **Commitment Scoreboard**: Shows active streaks, longest streaks, weekly grace usage, and weekly quota status.
- **Weekly Reflection Editor**: Pre-filled from a live Markdown template summarizing total focus minutes, words logged, top friction, and track balance, with prompts for *What Worked?*, *What Crowded Out What?*, and *One Concrete Adjustment for Next Week*. Saved as a `weekly_review` Note searchable in Notes and exported to your Markdown vault.

---

### Screen `5` — Writing Studio

Dedicated pipeline for serious essays, technical posts, and long-form drafts (`type = 'writing_draft'`):

- **5-Stage Pipeline**:
  1. `Idea` (`idea`)
  2. `Outline` (`outline`)
  3. `Draft` (`draft`)
  4. `Editing` (`editing`)
  5. `Published` (`published`)
- **Per-Piece Word Target**: Set an optional `wordTarget` (e.g., `1000` or `2500` words) to track completion with a live progress bar.
- **Positive Word-Delta Auto-Crediting**:
  - When saving edits with word-delta crediting enabled (`creditWordDelta: true`), BrainTrust computes:
    `delta = Math.max(0, newWordCount - previousWordCount)`
  - Writing **+185 new words** automatically adds `+185` to Today's Writing commitment (for the piece's track or the active `words` commitment).
  - Trimming **60 words** during `Editing` computes `delta = 0` — **editing and tightening prose never subtracts from your accountability credit.**
- Full support for `RichMarkdownEditor` (`/` slash commands, `[[` wikilinks), live `MarkdownPreview`, pinning, and two-way vault sync (`writing/*.md`).

---

### Screen `6` — Notes (Digital Brain)

Your connected, Obsidian-compatible local knowledge base:

- **Quick Capture (`Ctrl+K` or global `Ctrl+Shift+Space`)**:
  - Opens a fast capture modal from anywhere.
  - Shows live word count, optional title, Track selector, and an optional **"Credit X words to Writing track"** checkbox.
  - Saves as a `capture` Note and appends a bullet under `## Captures & Parked Thoughts` in Today's Daily Note.
- **Instant SQLite FTS5 Search**:
  - Full-text search across `title`, `body`, and `tags` maintained automatically by SQLite triggers.
  - Punctuation-safe query builder — searching for symbols like `C++`, `2027-01`, or `#cs-y2` never crashes FTS5 (and pure punctuation falls back to `LIKE`).
- **Filters, Pinning & Saved Searches**:
  - Filter by Note Type (`daily_note`, `capture`, `study_note`, `writing_draft`, `weekly_review`) and Track.
  - **Pin** important reference notes (e.g., roadmaps, canons) so they always float to the top of note lists and search results.
  - Save frequently used `(query, noteType, trackId)` combinations as **Saved Searches** for 1-click recall.
- **Rich Markdown Editor (`/` Slash Commands)**:
  Type `/` at the start of a line or after whitespace (navigate with Arrow keys, accept with `Enter`/`Tab`, close with `Esc`):

  | Command | Label | Inserted Markdown |
  | :--- | :--- | :--- |
  | `/h1` | Heading 1 | `# ` |
  | `/h2` | Heading 2 | `## ` |
  | `/h3` | Heading 3 | `### ` |
  | `/todo` | Checklist | `- [ ] ` |
  | `/code` | Code Block | Fenced ```` ``` ```` block with cursor inside |
  | `/callout` | Callout (Note) | `> [!NOTE] Key Idea\n> ` |
  | `/quote` | Blockquote | `> ` |
  | `/table` | Table | 2-column GFM Markdown table |
  | `/divider` | Divider | `\n---\n` |
  | `/date` | Today's Date | Current logical date `YYYY-MM-DD` |

- **`[[` Wikilink Autocomplete & Aliases**:
  - Type `[[` to search up to 8 matching note titles in real time (or create a brand-new note directly from the link).
  - Supports standard links (`[[RAII Pattern]]`) and aliased links (`[[Welcome to BrainTrust (2027)|Welcome Guide]]`).
  - Clicking an unresolved link creates the referenced note in one click.
- **XSS-Safe Live Markdown Preview**:
  - Renders headings, bold/italic/inline code, fenced code blocks, interactive `- [ ]` / `- [x]` checkboxes, GFM tables, clickable `[[wikilinks]]`, and **5 Obsidian-style callouts**:
    - `> [!NOTE]`
    - `> [!TIP]`
    - `> [!IMPORTANT]`
    - `> [!WARNING]`
    - `> [!CAUTION]`
- **Rich Backlink Excerpt Cards**:
  - Shows every note linking to the current note via `[[This Title]]` or `[[This Title|Alias]]`, including note type, date, and the **exact cleaned excerpt line** (up to 180 chars) where the link appears.

---

### Screen `7` — Settings & Export

- **Theme Switch (Obsidian Dark / Studio White)**: Segmented toggle in the sidebar or press **`Alt+T`** anywhere. Persists both in SQLite (`settings.theme`) and `localStorage` (`braintrust_theme`), and stays synced with the Mini Pomodoro Window.
- **Rollover & Pomodoro Defaults**: Customize `dayRolloverHour` (`0..6`), default preset (`15/3`, `25/5`, `50/10`, `custom`), custom durations, and completion chime toggle (`soundEnabled`).
- **Two-Way Local Markdown Vault Sync** (Obsidian / VS Code interoperable):
  - Choose any local folder (`Pick Folder` opens the native OS folder dialog in the Electron desktop app; web users can enter a local path).
  - Notes are organized into clean subfolders:
    - `daily/` (`daily_note`)
    - `writing/` (`writing_draft`)
    - `captures/` (`capture`)
    - `reviews/` (`weekly_review`)
    - `notes/` (`study_note`)
  - Edits made externally in **Obsidian** or **VS Code** are pulled into SQLite, and edits made in **BrainTrust** are pushed to disk with matching timestamps (`utimesSync`). Hidden/system folders (`.obsidian`, `.git`, `.trash`, `node_modules`) and dotfiles are safely ignored.
  - Every synced file includes YAML frontmatter (`braintrust_id`, `title`, `type`, `date`, `track`, `writing_stage`, `word_target`, `pinned`, `tags`, `word_count`, `updated_at`) for reliable round-trip matching.
- **One-Click Exports**:
  - **`braintrust-backup.json`** — Complete backup (settings, tracks, goals, commitments, check-ins, focus sessions, and notes).
  - **`braintrust-checkins.csv`** — Flat 12-column CSV ready for Pandas/Excel.
  - **`braintrust-focus-sessions.csv`** — Flat 13-column CSV with planned, actual, overtime, outcome, and reflection fields.
  - **`braintrust-vault-bundle.md`** — All notes concatenated into a single Markdown bundle, or write individual `.md` files directly to `exports/vault/` (`POST /api/export/vault`).

#### Python / Pandas Analysis Recipe

Drop your exported CSVs next to a notebook and analyze your own 2027 habits:

```python
import pandas as pd

checkins = pd.read_csv("braintrust-checkins.csv")
sessions = pd.read_csv("braintrust-focus-sessions.csv")

# Total focus hours & overtime by track
focus_done = sessions[sessions["status"] == "completed"]
by_track = (
    focus_done.groupby("track")[["actual_minutes", "overtime_minutes"]]
    .sum()
    .assign(hours=lambda df: (df["actual_minutes"] / 60).round(2))
    .sort_values("hours", ascending=False)
)
print(by_track)

# Top friction tags causing skipped or partial days
friction = (
    checkins[checkins["status"].isin(["skipped", "partial"]) & checkins["friction_tag"].notna()]
    .groupby(["track", "friction_tag"])
    .size()
    .sort_values(ascending=False)
)
print("\nTop friction tags:")
print(friction.head(10))

# Weekly completion rate per track
checkins["logical_date"] = pd.to_datetime(checkins["logical_date"])
checkins["week"] = checkins["logical_date"].dt.to_period("W-SUN")
print("\nCheck-in status breakdown:")
print(pd.crosstab(checkins["track"], checkins["status"], normalize="index").round(2))
```

---

## 5. Complete Keyboard Shortcuts Cheat Sheet

### In-App Navigation & Actions
| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` *(or `Cmd+K`)* | Toggle **Quick Capture** modal |
| `Alt+T` | Toggle **Obsidian Dark Mode** / **Studio White Mode** |
| `1` | Go to **Today** *(when not typing in an input)* |
| `2` | Go to **Focus Timer** |
| `3` | Go to **Tracks & Goals** |
| `4` | Go to **Weekly Review** |
| `5` | Go to **Writing Studio** |
| `6` | Go to **Notes** |
| `7` | Go to **Settings & Export** |
| `Esc` | Exit **Zen Mode** (when Focus Timer is active) or dismiss menus |

### Rich Markdown Editor
| Trigger / Shortcut | Action |
| :--- | :--- |
| `/` *(line start or after space)* | Open **Slash Command** palette (10 commands) |
| `[[` | Open **Wikilink Autocomplete** menu (creates missing note if unmatched) |
| `Arrow Up` / `Arrow Down` | Navigate open Slash / Wikilink popover |
| `Enter` / `Tab` | Insert highlighted Slash Command or Wikilink |
| `Esc` | Dismiss open Slash / Wikilink popover |

### Global Windows Desktop Hotkeys (`BrainTrust.exe`)
| Shortcut | Action |
| :--- | :--- |
| `Ctrl+Shift+Space` | Bring BrainTrust to front and open **Quick Capture** from any app |
| `Ctrl+Shift+P` | Toggle the frameless always-on-top **Mini Pomodoro Window** from any app |

---

## 6. Windows Desktop App & Mobile PWA Tips

### Windows Desktop (`BrainTrust.exe`)
- **Close-to-Tray**: Clicking the `×` button hides BrainTrust to the **Windows System Tray** so your Pomodoro timer and global hotkeys stay active. Right-click the tray icon and click **Quit BrainTrust** to exit completely.
- **Tray Menu Actions**:
  - *Open BrainTrust*
  - *Toggle Mini Pomodoro (Ctrl+Shift+P)*
  - *Quick Capture (Ctrl+Shift+Space)*
  - *Open Data Folder* (opens the directory containing `braintrust.db` directly in Windows Explorer)
  - *Quit BrainTrust*
- **Single-Instance Lock**: Launching `BrainTrust.exe` a second time automatically focuses the already-running window instead of spawning a duplicate SQLite connection.

### Mobile PWA (iPhone Safari / Android Chrome)
- BrainTrust includes a responsive mobile navigation menu and web app manifest.
- To test from your phone on the same local Wi-Fi, run the production server bound to your LAN interface (`$env:HOST = "0.0.0.0"; npm run start`), open `http://<your-pc-ip>:3001` in Safari, and choose **Share → Add to Home Screen**.
- Note: The embedded local desktop app binds strictly to loopback (`127.0.0.1:34731`) for local-only security.
