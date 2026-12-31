# BrainTrust Milestones

## Phase 0 — Foundation & Repo Memory
- [x] Verify local toolchain (`Node v24.18.1` with built-in `node:sqlite` + FTS5, `npm 11.16.0`, `git 2.53.0`)
- [x] Initialize Git repository and `.gitignore`
- [x] Create monorepo structure (`packages/shared`, `apps/api`, `apps/web`)
- [x] Write living specs (`docs/DELEGATION_AND_WORKFLOW.md`, `docs/PRODUCT_SPEC.md`, `docs/DATA_MODEL.md`, `docs/MILESTONES.md`)
- [x] Install dependencies & verify toolchain scripts

## Phase 1 — v0 Accountability Core & Pomodoro Focus Studio
- [x] `packages/shared`: Zod schemas, DST-proof logical date/rollover math, streak/grace/quota/balance/friction algorithms, Markdown/wikilink utils, unit tests
- [x] `apps/api`: SQLite (WAL) + FTS5 migrations, idempotent settings initialization, `BrainTrustRepository` with nested savepoints, Hono REST routes, CSV/JSON/Markdown exports, integration tests
- [x] `apps/web`: Design tokens, persistent wall-clock Pomodoro engine (`localStorage` + `BroadcastChannel`) + floating bar + Web Audio chime, `Ctrl+K` Quick Capture, PWA manifest
- [x] Views: Today, Focus Timer, Tracks & Goals, Weekly Review, Notes (with `[[wikilinks]]` + backlinks), Settings & Export
- [x] Interactive design overhaul (`v0.2`): Studio White Mode (`Alt+T`), offline ambient soundscapes (`Brown Noise`, `Soft Rain`, `Warm Drone`), Celebration Bursts, interactive 7-Day Habit Matrix, rich Markdown preview
- [x] Always-on-top Mini Pomodoro Window (Document Picture-in-Picture + synchronized `/?mini=1` popup fallback)

## Phase 3 — Windows Desktop App (Electron)
- [x] Electron `45.8.2` shell wrapping web UI + embedded loopback SQLite server (`apps/desktop`, port `34731`)
- [x] Windows System Tray (close-to-tray), global hotkeys (`Ctrl+Shift+Space` Quick Capture, `Ctrl+Shift+P` Mini Timer), native OS notifications, single-instance lock
- [x] Native always-on-top frameless Mini Pomodoro Window (`368×264`)
- [x] Packaged Windows unpacked executable (`BrainTrust.exe` via `electron-builder`) + headless smoke test (`BRAINTRUST_DESKTOP_SMOKE_MS`)

## Phase 2 — Digital Brain & Serious Writing Studio
- [x] Additive SQLite migration `002_phase2_digital_brain` (`vault_sync_dir`, `writing_stage`, `word_target`, `pinned`, `vault_path`, `saved_searches`)
- [x] Slash-command (`/`) Markdown editor (10 commands) + `[[` wikilink autocomplete + Obsidian callouts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`) & GFM tables + XSS-safe live preview
- [x] 5-stage Writing Studio pipeline (`Idea → Outline → Draft → Editing → Published`) with automatic positive word-delta crediting
- [x] Two-way sync with a local Markdown vault folder (Obsidian/VS Code interoperable, `2000ms` mtime tolerance, `utimesSync` alignment + native Electron folder picker)
- [x] Rich backlink excerpt cards, note pinning & saved searches
- [x] Rebuilt Phase 2 desktop package (`BrainTrust.exe`)

## v0 Polish — Launch Videos & Full Documentation Suite
- [x] Reproducible `1920×1080 @ 60fps` motion design video studio (`video/scene.html`, `video/generate-voiceover.py`, `video/generate-audio.py`, `video/render.mjs`)
- [x] Narrated launch cut (`BrainTrust-v0-Launch.mp4` — 128 BPM soundtrack, sidechain-ducked neural voiceover, 10 kinetic chapters)
- [x] Instrumental launch cut (`BrainTrust-v0-Launch-NoVO.mp4` — saw lead hook, crashes, louder master, word-staggered kinetic captions, camera push-ins, chapter HUD)
- [x] Comprehensive v0 documentation suite (`README.md`, `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/API_REFERENCE.md`, refreshed `docs/PRODUCT_SPEC.md`, `docs/DATA_MODEL.md`, `docs/MILESTONES.md`, `docs/DELEGATION_AND_WORKFLOW.md`)

## Milestone 1 — Universal Personalization, Design Polish, Live Vault Sync & Windows Installer (`v0.3.0`)
- [x] Removed hardcoded personal assumptions across seed data, schemas (`Heavy workload` label), and UI copy
- [x] Additive SQLite migration `003_universal_personalization` (`display_name`, `accent_color`, `ui_density`, `auto_vault_sync`, `onboarding_completed`)
- [x] 3-step First-Run Onboarding Studio (`POST /api/onboarding/apply`) with 5 universal templates (`balanced_life`, `builder_student`, `creator_writer`, `engineer_maker`, `blank`) and safe history preservation
- [x] Flat Emerald Light (`#FAFAF9`) & Dark (`#0B0D10`) design tokens, 6 live accent palettes, Comfortable / Compact density, Small / Default / Large text size (`rem`), and personalized time-aware greeting on Today
- [x] Live background two-way Markdown vault sync (`VaultSyncController` with debounced `fs.watch`, outbound auto-sync, `GET /api/vault/status`, UI toggle & status indicator)
- [x] Windows NSIS Installer (`BrainTrust Setup 0.3.0.exe` with Desktop + Start Menu shortcuts) and **Launch with Windows** login-item toggle

## Milestone 2 — GitHub Actions CI & Automated Windows Release Workflow
- [x] Added `.github/workflows/ci.yml` on `windows-latest` with Node 24 (`npm ci`, `typecheck`, `test`, `build`, `smoke:desktop`)
- [x] Conditional NSIS Windows installer build & artifact upload on version tags (`v*`)

## Milestone 3 — Digital Brain Power Upgrades (v1.5)
- [x] Additive SQLite migration `004_brain_upgrades` (`flashcards` table with SM-2 scheduling index)
- [x] Universal Markdown flashcard extraction (`Term :: Definition` and `Q: / A:` syntax), SM-2 scheduler (`computeNextSm2State`), `/card` slash command, and `FlashcardStudyModal` (`Space` flip, `1–4` rating)
- [x] Deterministic SVG `KnowledgeGraphView` with zoom/pan, hover neighbor highlight, Track color legend, and 1-click ghost-node creation (`GET /api/notes/graph`)
- [x] Multi-week momentum bar chart (rolling 8 weeks) and 56-day activity heatmap inside Weekly Review (`GET /api/review/trends`)

## Focus Music Studio (`006_focus_music`)
- [x] **8 Offline Synthesized Soundscapes** (`Silence`, `Brown Noise`, `Pink Noise`, `Soft Rain`, `Ocean Waves`, `Lo-Fi Vinyl`, `Warm Drone`, `Alpha Focus 10 Hz Binaural`) — layerable under any song or radio stream
- [x] **100% Offline Local Music Library** with recursive folder scan, search, shuffle, repeat (`off / all / one`), and HTTP `206 Range` seeking/streaming (strict traversal protection)
- [x] **10 Curated Ad-Free Study Radio Stations** (SomaFM HTTPS streams across 7 study genres)
- [x] **Connected Apps & Saved Playlists** (Spotify, Apple Music, YouTube / YouTube Music, SoundCloud, Direct Streams) persisted in SQLite (`music_presets`) with graceful offline detection
- [x] Global persistent `MusicContext` + sidebar **Now Playing** mini bar + auto-pause during Pomodoro breaks

## Release Engineering & Open Source (`v0.4.0`)
- [x] In-app **Reset Workspace** and **1-Click JSON Backup Restore** (`POST /api/workspace/reset`, `POST /api/workspace/restore`) with automatic pre-reset / pre-restore safety backups and Zod validation
- [x] Desktop auto-updater (`electron-updater`) connected to GitHub Releases (`latest.yml`, `BrainTrust-Setup-<version>.exe`, `.blockmap`) with **Settings → Desktop App → App Updates** and `Help → Check for Updates...`
- [x] Automated GitHub Release publishing on `v*` tags in `.github/workflows/ci.yml`
- [x] MIT `LICENSE`, `CONTRIBUTING.md`, and public open-source GitHub repository

## Phase 4 — Welcome / Sign-In Gate, Auth, Cloud Sync & Privacy-Safe Sharing (`v0.5.0`)
- [x] Dedicated full-screen **Welcome & Sign-In Studio** (`WelcomeAuthScreen`) with **Continue Locally**, **Sign In**, **Create Account**, and standalone first-run **Setup Wizard** (no dashboard rendered behind entry/onboarding)
- [x] Optional cryptographic account & session auth (`node:crypto` PBKDF2-SHA256 password hashing + SHA-256 hashed session tokens, dual `HttpOnly` cookie + `Authorization: Bearer` middleware, `"Stay signed in"`, password change, and sidebar **Sign Out**)
- [x] Self-hostable two-instance **Cloud Sync** (`GET/POST /api/cloud/snapshot`, `POST /api/cloud/sync`) supporting `merge` (newer `updated_at` wins) and `overwrite` modes with automatic pre-sync backups
- [x] **Privacy-Safe Accountability Sharing** (`ShareProgressModal`, `PublicShareView` at `/?share=<slug>`, `GET/POST/DELETE /api/share/*`) — shares focus minutes, consistency %, track balance, and streaks while strictly excluding private notes, daily logs, captures, and reflections
- [ ] Hosted multi-tenant Postgres adapter implementing `BrainTrustRepository` interface
- [ ] Re-evaluate native iOS (Capacitor / React Native) based on real-world PWA usage
