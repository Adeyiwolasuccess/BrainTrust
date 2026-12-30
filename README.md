# BrainTrust (v0)

> Personal, local-first **Accountability + Pomodoro Focus Studio + Digital Brain + Writing Studio + Windows Desktop App**.

BrainTrust brings **Notion-style structured accountability** and **Obsidian-style plain-text Markdown ownership** (`[[wikilinks]]`, callouts, YAML frontmatter, live two-way folder sync) into one calm, fast, local-first workspace tailored to **your own goals, tracks, and rhythm**:

- Start from a **4-step First-Run Setup Wizard** (Name, optional **Student / Professional / Creator / Blank** templates & 1–4 tracks, optional weekly targets, optional theme/accent/text size). Every step after Name can be skipped.
- Personalize appearance live with **Light Mode** (`#FAFAF9`), **Dark Mode** (`#0B0D10`), **6 accent palettes** (`Emerald`, `Indigo`, `Amber`, `Rose`, `Sky`, `Graphite`), **Comfortable / Compact** density, and **Small / Default / Large** text size.

Zero cloud lock-in. Zero accounts or subscriptions. Zero noisy gamification (no XP, badges, or leaderboards). Your data stays in a single local **SQLite** database (with **FTS5** full-text search) and exports cleanly to **JSON**, **analytics-ready CSV**, and **Obsidian-compatible Markdown**.

---

## What Ships in v0

| Area | Highlights |
| :--- | :--- |
| **Today Command Center** | Configurable **3:00 AM logical day rollover**, **Daily Momentum Ring**, **Top 3 Launchpad** with 1-click Focus launch, **Floor vs. Target ("Minimum Viable Day")** quick-log chips, embedded **Daily Note** (`YYYY-MM-DD`) with interactive checklists & auto-logging, and **60-Second "Plan Tomorrow"**. |
| **Pomodoro Focus Studio** | `15/3`, `25/5`, `50/10`, and `custom` presets, wall-clock persistent timer synced across tabs/windows, **Zen Mode** (`Esc` to exit), **Hybrid Focus Music Studio** (**8 offline soundscapes** + **100% offline local audio folder player** with HTTP `206` scrubbing + **10 ad-free study radio stations** + **Spotify / Apple Music / YouTube / SoundCloud** saved embeds + persistent sidebar Now-Playing bar), **Flow Overtime** (`+MM:SS`), **In-Timer Distraction Parking Lot**, and **10-Second End-of-Session Micro-Log**. |
| **Always-on-Top Mini Window** | Pop-out compact timer with 3-tier support: native frameless Electron window (`368×264`) on Windows Desktop, Chromium **Document Picture-in-Picture** (`364×256`), and synchronized `/?mini=1` popup fallback. |
| **Tracks, Goals & Commitments** | Create/edit/archive Tracks (color, icon, weekly minute target), Goal milestones (`active` / `completed` / `paused`), **scheduled habits** (specific weekdays) and **flexible weekly quotas** (`1–7×/week`), `graceDaysPerWeek` (`0–3`), and `rest` days. |
| **Honest Weekly Review** | Mon–Sun week switcher, **7-Day Interactive Habit Matrix**, **Track Balance Mirror** (planned vs. actual focus minutes + completion rate), ranked friction tags, commitment scoreboard, Trends tab (8-week chart + 56-day heatmap), and Markdown weekly reflection. |
| **Digital Brain (Notes)** | Global **Quick Capture** (`Ctrl+K` in-app, `Ctrl+Shift+Space` system-wide on Windows), punctuation-safe full-text search, **Pinned Notes**, **Saved Searches**, **11 `/` slash commands**, **`[[` wikilink autocomplete**, callouts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), GFM tables, live preview, and **Rich Backlink Excerpt Cards**. |
| **Writing** | Track-agnostic 5-stage pipeline (`Idea → Outline → Draft → Editing → Published`) usable with any track or none, per-piece `wordTarget` progress bars, and **positive word-delta auto-crediting**. |
| **Data Ownership & Vault Sync** | Full JSON backup (`braintrust-backup.json`), **1-click JSON Backup Restore** with automatic pre-restore safety backup, **Reset Workspace**, analytics-ready CSVs (`braintrust-checkins.csv`, `braintrust-focus-sessions.csv`), Markdown bundle export, and **live background two-way local Markdown folder sync**. |
| **Themes, Palettes & Zoom** | Flat **Light Mode** (`#FAFAF9`) and **Dark Mode** (`#0B0D10`) (`Alt+T`), **6 live accent palettes** (Emerald default), **Comfortable / Compact** density, **Small / Default / Large** text size (`16px` `rem` base), Desktop zoom (`Ctrl+`, `Ctrl=`, `Ctrl-`, `Ctrl0` + numpad) with persistence, and **4-step Setup Wizard**. |
| **Windows Desktop App (`v0.4.0`)** | Electron `45.8.2` shell (`apps/desktop`) with embedded loopback API (`127.0.0.1:34731`), close-to-tray **System Tray**, global hotkeys (`Ctrl+Shift+Space`, `Ctrl+Shift+P`), **Launch with Windows** toggle, native notifications, single-instance lock, **GitHub Releases auto-updater** (`electron-updater`), and **Windows NSIS Installer** (`BrainTrust-Setup-0.4.0.exe`). |
| **1080p60 Launch Film Studio** | Reproducible HTML/SVG + Python + Electron/ffmpeg motion design pipeline (`video/`) producing both the narrated (`BrainTrust-v0-Launch.mp4`) and instrumental (`BrainTrust-v0-Launch-NoVO.mp4`) `1920×1080 @ 60fps` videos. |

---

## Monorepo Layout

```text
BrainTrust/
├── packages/
│   └── shared/              # @braintrust/shared — Zod schemas, date/rollover math,
│                            #   streak/quota/balance/friction algorithms, Markdown &
│                            #   YAML frontmatter helpers, Vitest unit tests
├── apps/
│   ├── api/                 # @braintrust/api — Hono REST API, Node 24 node:sqlite (WAL),
│   │                        #   FTS5 search, migrations, seed, two-way vault sync,
│   │                        #   CSV/JSON/Markdown exports, static SPA host, integration tests
│   ├── web/                 # @braintrust/web — React 19 + Vite + Tailwind CSS v4,
│   │                        #   wall-clock Pomodoro engine, offline Web Audio soundscapes,
│   │                        #   RichMarkdownEditor, MarkdownPreview, PWA manifest
│   └── desktop/             # @braintrust/desktop — Electron 45.8.2 Windows shell,
│                            #   embedded server, frameless Mini Timer, Tray, global hotkeys
├── scripts/
│   ├── dev.mjs              # Runs shared build + API (:3001) + Vite web (:5173)
│   └── dev-desktop.mjs      # Builds shared/api/desktop, runs dev servers + Electron shell
├── video/                   # Reproducible 60s 1080p60 launch video studio (scene.html,
│                            #   generate-voiceover.py, generate-audio.py, render.mjs)
└── docs/                    # Complete v0 documentation suite
```

---

## Prerequisites

- **Node.js `>= 24.0.0`** (required for built-in `node:sqlite` + FTS5 — no `node-gyp` or C++ compiler needed)
- **npm `>= 11`**
- *(Optional, for `video/` only)*: **Python 3.13+** with `numpy`, `imageio-ffmpeg`, and `edge-tts` (for voiceover synthesis)

---

## Quickstart

### 1. Install dependencies

```powershell
npm install
```

### 2. Run in development (Web + API)

```powershell
npm run dev
```

This builds `@braintrust/shared` and launches:
- API server: `http://127.0.0.1:3001`
- Web UI (Vite): `http://localhost:5173` (proxies `/api/*` to `http://127.0.0.1:3001`)

### 3. Run in development (Desktop Electron shell + hot reload)

```powershell
npm run dev:desktop
```

Builds `@braintrust/shared`, `@braintrust/api`, and `@braintrust/desktop`, starts API + Vite, waits for `http://127.0.0.1:5173`, and opens the Electron shell wired to the live dev server (`BRAINTRUST_DEV_URL`).

### 4. Run production Web + API

```powershell
npm run start
```

Builds all workspaces and starts the standalone API server via `node apps/api/dist/index.js` on `http://127.0.0.1:3001` (override with `PORT` and `HOST`).

### 5. Run or package the Windows Desktop app

```powershell
# Build all packages and launch Electron with embedded local SQLite API (port 34731)
npm run desktop

# Build and package Windows unpacked directory via electron-builder
npm run dist:desktop
```

The packaged Windows installer (`BrainTrust-Setup-0.4.0.exe`), `latest.yml`, and unpacked executable (`win-unpacked/BrainTrust.exe`) are written to `apps/desktop/release-v1/` (configured in `apps/desktop/electron-builder.json`).

### 6. Run quality gates

```powershell
npm run typecheck   # Builds shared/api and typechecks shared, api, web, desktop
npm test            # Builds shared and runs Vitest unit + API integration suites
npm run build       # Builds all four workspaces (shared, api, web, desktop)
npm run smoke:desktop # Timeout-bounded Electron smoke check (unsets ELECTRON_RUN_AS_NODE)
```

Every push and PR to `main` runs these checks automatically on `windows-latest` via [`.github/workflows/ci.yml`](./.github/workflows/ci.yml), and pushing a version tag (`v*`) also packages and publishes a GitHub Release (`BrainTrust-Setup-<version>.exe`, `.blockmap`, and `latest.yml`) for the in-app desktop updater.

> **Windows PowerShell 5.1 note:** Chain commands with `;` and check `$LASTEXITCODE` instead of `&&` / `||`.

---

## Where Your Data Lives

| Mode | SQLite Database Path | Default Vault Export / Sync Directory |
| :--- | :--- | :--- |
| **Dev & Standalone Web (`npm run dev` / `npm run start`)** | `apps/api/data/braintrust.db` | `exports/vault/` (repo root) |
| **Packaged Windows Desktop (`BrainTrust.exe`)** | `<userData>/braintrust.db` (typically `%APPDATA%\@braintrust\desktop\braintrust.db` or app's Electron `userData` folder) | `%USERPROFILE%\Documents\BrainTrustVault` |
| **Custom Override (env vars)** | `BRAINTRUST_DB_PATH` | `VAULT_EXPORT_DIR` (or per-user `vaultSyncDir` saved in Settings) |

All runtime data, exports (`exports/`), desktop releases (`apps/desktop/release*/`), rendered videos (`*.mp4`), and `video/temp/` are gitignored so your personal notes and logs stay out of Git history.

On first run against an empty database, `seedIfEmpty()` creates only the singleton `settings` row (`onboarding_completed = 0`) with zero pre-seeded tracks, goals, commitments, or notes. When the UI opens, the **4-step Setup Wizard** lets any user enter their name, optionally choose a starter template (**Student**, **Professional**, **Creator**, or **Blank**) and customize 1–4 tracks, adjust weekly targets, and pick Light/Dark mode, accent color, and text size. Every step after Name can be skipped.

---

## Documentation Index

- **[User Guide](./docs/USER_GUIDE.md)** — Daily loop, 3:00 AM rollover, accountability rules, screen-by-screen guide (all 7 views), slash commands, wikilinks, two-way vault sync, Pandas recipes, keyboard shortcuts, Desktop & PWA tips.
- **[Product Spec](./docs/PRODUCT_SPEC.md)** — Vision, shipped v0 capabilities across Phases 1–3, design principles, and explicit Phase 4+ non-goals.
- **[Architecture](./docs/ARCHITECTURE.md)** — System diagrams, workspace deep dives, SQLite WAL + nested savepoints, FTS5 safety, vault sync algorithm, Pomodoro cross-window sync, Web Audio synthesis, Electron shell, video pipeline, and environment variables.
- **[Data Model & Invariants](./docs/DATA_MODEL.md)** — Complete ER diagram, SQLite table schemas (Migrations `001` & `002`), accountability formulas, CSV export columns, and YAML frontmatter format.
- **[API & IPC Reference](./docs/API_REFERENCE.md)** — Every Hono REST endpoint (query params, Zod schemas, validation constraints, side effects, responses) and Electron `window.braintrustDesktop` IPC methods.
- **[Milestones](./docs/MILESTONES.md)** — Completed Phases 0–3, v0.2 design overhaul, mini timer, launch motion videos, docs suite, and Phase 4 roadmap.
- **[Delegation & Workflow](./docs/DELEGATION_AND_WORKFLOW.md)** — Reviewer-first human/AI ownership model, automated quality gates, and Review Pack format.

---

## Contributing & License

Contributions are welcome! See **[CONTRIBUTING.md](./CONTRIBUTING.md)** for setup, principles, and quality gates.

Licensed under the **[MIT License](./LICENSE)**.
