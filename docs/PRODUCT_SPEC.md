# BrainTrust Product Spec

## Vision

BrainTrust is a calm, **universal**, local-first **Accountability + Pomodoro Focus Studio + Digital Brain + Writing Studio** tailored to each user's own goals, schedule, aesthetic, and rhythm — whether studying, engineering, writing, building a business, or balancing life pillars.

It combines **Notion-style structured accountability views** with **Obsidian-style plain-text Markdown ownership, `[[wikilinks]]`, callouts, and live two-way vault sync** — with zero cloud lock-in and zero gamification noise.

---

## Shipped v0 Scope (Phases 1–3 Complete)

### 1. Accountability Core (Today Command Center)
- Logical day aware of configurable **day-rollover hour** (`0..6`, default **3:00 AM**) so late-night study sessions count for "today."
- **Daily Momentum Ring** summarizing daily completion progress at a glance.
- **Top 3 Launchpad** (Today's intentions) with 1-click **Start Focus** launch.
- Commitments grouped by Track supporting **scheduled habits** (specific weekdays) and **flexible weekly quotas** (`1–7×/week`).
- **Floor vs. Target ("Minimum Viable Day")**: hitting the floor logs `partial` and keeps scheduled momentum alive during exam weeks.
- 1-click check-ins (`Done`, `Partial`, `Skip`, `Rest`) + numeric metric logging (minutes/words/sessions) and quick-increment chips.
- **Friction tags** on `Skipped` / `Partial` check-ins (`Heavy workload`, `Too tired`, `Unclear next step`, `Distracted`, `Overplanned`, `Other`).
- Embedded **Daily Note** (`YYYY-MM-DD`) with live word count, interactive checklists, auto-appended Focus Log & parked thoughts, and 1-click word crediting to the Writing track.
- **60-Second "Plan Tomorrow"** card for tomorrow's Top 3 intentions.

### 2. Pomodoro Focus Studio & Always-on-Top Mini Window
- Presets: `15 / 3` (Starter), `25 / 5` (Classic), `50 / 10` (Deep Work), and `custom` (`1–180` / `1–60` min).
- Wall-clock persistent timer surviving tab switches and refreshes via `localStorage` + `BroadcastChannel`, plus sidebar/page-title live countdown and subtle Web Audio chimes.
- **Zen Mode** (`Esc` to exit) removing surrounding chrome for distraction-free sessions.
- **Offline Ambient Soundscapes** synthesized locally via Web Audio API (`Silence`, `Brown Noise`, `Soft Rain`, `Warm Drone`) with volume control.
- **Flow Overtime** (`+MM:SS` count-up after `00:00`) so you never lose extra minutes when deep in flow.
- **In-Timer Distraction Parking Lot** saving stray thoughts straight to Captures + Today's Daily Note.
- **10-Second End-of-Session Micro-Log** (`Hit intention`, `Partial progress`, `Got stuck`) auto-crediting minutes (or words) to the linked Commitment and appending to Today's Daily Note inside a single SQLite transaction.
- **Always-on-Top Mini Timer Window**: 3-tier pop-out supporting native frameless Electron window (`368×264`), Chromium Document Picture-in-Picture (`364×256`), and synchronized `/?mini=1` popup fallback.

### 3. Tracks, Goals & Commitments Manager
- Create, edit, and soft-archive Tracks (color, icon, weekly minute targets) and Commitments.
- Track Goal milestones (`active`, `completed`, `paused`) with target dates.

### 4. Honest Weekly Review
- Monday–Sunday week navigation.
- **7-Day Interactive Habit Matrix** — click any cell to log or update status across the week.
- **Track Balance Mirror** — Planned Weekly Minutes vs. Actual Focus Minutes per track + check-in completion rate.
- Ranked **Friction Tag** insights & commitment scoreboard (streaks, longest streaks, weekly grace usage, quotas).
- Weekly Markdown reflection editor saved as a `weekly_review` Note.

### 5. Digital Brain (Notes & Quick Capture)
- Global **Quick Capture** (`Ctrl+K` in-app, `Ctrl+Shift+Space` system-wide on Windows) with live word count, Track tag, and optional *"Credit X words to Writing track"* toggle.
- Punctuation-safe full-text search (handles `C++`, `2026-01`, etc.) with `LIKE` fallback for symbol-only queries.
- **Pin Notes** (pinned items float first across lists & searches) and **Saved Searches** (`name`, `query`, `noteType`, `trackId`).
- **Rich Markdown Editor** with **10 `/` slash commands** (`/h1`, `/h2`, `/h3`, `/todo`, `/code`, `/callout`, `/quote`, `/table`, `/divider`, `/date`) and **`[[` wikilink autocomplete** (plus aliased links `[[Title|Alias]]` and 1-click creation of unresolved targets).
- **XSS-safe Live Markdown Preview** rendering Obsidian-style callouts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), GFM tables, fenced code blocks, interactive checklists, and clickable `[[wikilinks]]`.
- **Rich Backlink Excerpt Cards** displaying the cleaned quoting line for each linking note.

### 6. Serious Writing Studio
- 5-stage essay pipeline: **`Idea → Outline → Draft → Editing → Published`**.
- Per-piece `wordTarget` progress bars.
- **Positive Word-Delta Auto-Crediting**: adding words automatically credits Today's Writing commitment; editing cuts never subtract credit.

### 7. Data Ownership, Exports & Two-Way Vault Sync
- Full JSON backup download (`braintrust-backup.json`).
- Pandas-ready CSV downloads (`braintrust-checkins.csv`, `braintrust-focus-sessions.csv`).
- Obsidian-compatible Markdown export (bundle download + `exports/vault/` writer).
- **Two-Way Local Markdown Vault Sync** (`daily/`, `writing/`, `captures/`, `reviews/`, `notes/`) with YAML frontmatter, `2000ms` mtime conflict tolerance, `utimesSync` alignment, and native Electron folder picker.

### 8. Universal Personalization, Design, Desktop Installer & Zoom
- **4-Step First-Run Setup Wizard**: Name, optional 1–4 tracks & starter templates (**Student**, **Professional**, **Creator**, **Blank**), optional weekly targets, and optional theme/accent/text size. Every step after Name can be skipped. Fresh databases start with zero personal or pre-seeded data.
- **Flat Emerald Light (`#FAFAF9`) & Dark (`#0B0D10`) System**: Toggle anywhere via **`Alt+T`**, **6 live accent palettes** (`Emerald` default), **Comfortable / Compact** density, and **`rem`-based Text Size** (`Small` / `Default` 16px / `Large`).
- **Desktop Zoom Persistence**: `Ctrl+` / `Ctrl=` (zoom in), `Ctrl-` (zoom out), `Ctrl0` (reset) plus numpad equivalents, persisted in `window-prefs.json` across restarts.
- **Live Background Two-Way Folder Sync**: Debounced `fs.watch` + outbound auto-sync on note mutations with re-entrancy guards and self-write suppression.
- **Native Windows Desktop App (`v0.3.0`, `apps/desktop`, Electron `45.8.2`)**: Embedded local SQLite API (`127.0.0.1:34731`), close-to-tray System Tray, global hotkeys (`Ctrl+Shift+Space`, `Ctrl+Shift+P`), **Launch with Windows** toggle, native OS notifications, single-instance lock, and **Windows NSIS Installer** (`BrainTrust Setup 0.3.0.exe`).
- **Mobile-ready PWA shell**: responsive layout + web app manifest for mobile home-screen pinning.

---

## Explicit Non-Goals (Deferred to Phase 4+)

- **Gamification** (XP, badges, streaks-for-vanity, leaderboards) — intentionally excluded because noise weakens honest accountability.
- **Visual knowledge-graph canvas** — deferred beyond v0.
- **Multi-user authentication, hosted cloud Postgres database, or public sharing** — Phase 4.
- **Native iOS App Store binary** (Capacitor / React Native) — deferred pending real-world PWA evaluation.
