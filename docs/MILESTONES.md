# BrainTrust Milestones

## Phase 0 — Foundation & Repo Memory
- [x] Verify local toolchain (`Node v24.18.1` with built-in `node:sqlite` + FTS5, `npm 11.16.0`, `git 2.53.0`)
- [x] Initialize Git repository and `.gitignore`
- [x] Create monorepo structure (`packages/shared`, `apps/api`, `apps/web`)
- [x] Write living specs (`docs/DELEGATION_AND_WORKFLOW.md`, `docs/PRODUCT_SPEC.md`, `docs/DATA_MODEL.md`, `docs/MILESTONES.md`)
- [x] Install dependencies & verify toolchain scripts

## Phase 1 — Minimal Testable v0 (Accountability Core + Pomodoro Focus Studio)
- [x] `packages/shared`: Zod schemas, date/rollover math, streak/quota/balance/friction math, markdown/wikilink utils, unit tests
- [x] `apps/api`: SQLite + FTS5 migrations, idempotent 2027 seed, repository, Hono REST routes, exports, integration tests
- [x] `apps/web`: Design tokens (Obsidian dark + Notion light), persistent Pomodoro engine + floating bar + Web Audio chime, `Ctrl+K` Quick Capture, PWA manifest
- [x] Views: Today, Focus Studio, Tracks & Commitments, Weekly Review, Notes (with `[[wikilinks]]` + backlinks), Settings & Export
- [x] Verification gates green: `typecheck`, `test`, `build`, live HTTP smoke test
- [x] First Reviewer Pack delivered

## Agreed Execution Order
1. **Phase 0 + Phase 1 (v0)** — Completed (Accountability, Pomodoro, White Mode, Always-on-Top Mini Window)
2. **Phase 3 — Windows Desktop App (Electron)** — Completed (`BrainTrust.exe` + native tray/hotkeys/mini window)
3. **Phase 2 — Digital Brain & Writing Studio** — Completed (synced into Web & rebuilt `BrainTrust.exe`)
4. **v0 Motion Design Video** — Script drafted for user approval FIRST before creating video

## Phase 2 — Digital Brain & Writing Studio
- [x] Slash-command (`/`) Markdown editor + `[[` wikilink autocomplete + Obsidian callouts & tables + live preview
- [x] Writing Studio pipeline (`Idea → Outline → Draft → Editing → Published`) auto-feeding Writing accountability (positive word-delta crediting)
- [x] Two-way sync with a local Markdown vault folder (Obsidian/VS Code interoperable + native Electron folder picker)
- [x] Rich backlink context cards (excerpts), note pinning & saved searches

## Phase 3 — Windows Desktop App
- [x] Electron shell wrapping web UI + embedded local SQLite server (`apps/desktop`)
- [x] System tray, global hotkeys (`Ctrl+Shift+Space` Quick Capture, `Ctrl+Shift+P` Mini Timer), native Pomodoro notifications
- [x] Native always-on-top frameless Mini Pomodoro Window & packaged Windows executable (`BrainTrust.exe`)

## Phase 4 — Sharing, Cloud & Mobile Re-evaluation
- [ ] Hosted Postgres repository adapter + auth
- [ ] Privacy-safe accountability sharing (share streaks/weekly stats while keeping notes private)
- [ ] Re-evaluate native iOS (Capacitor / React Native) based on PWA usage
