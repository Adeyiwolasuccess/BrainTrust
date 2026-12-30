# Contributing to BrainTrust

Thanks for helping improve BrainTrust — a local-first accountability workspace, Pomodoro Focus Studio, and plain-text Markdown digital brain.

## Prerequisites

- **Node.js `>= 24.0.0`** (uses built-in `node:sqlite` + FTS5)
- **npm `>= 11`**

## Local Setup

```bash
npm install
npm run dev          # Starts API (:3001) + Vite web UI (:5173)
npm run dev:desktop  # Launches Electron desktop shell against dev server
```

## Monorepo Layout

- `packages/shared` — Zod schemas, date/rollover math, accountability algorithms, Markdown helpers, unit tests
- `apps/api` — Hono REST API, `node:sqlite` WAL database, migrations, two-way vault sync, backup/restore, integration tests
- `apps/web` — React 19 + Vite + Tailwind CSS v4 UI
- `apps/desktop` — Electron shell, system tray, global hotkeys, mini timer, GitHub Releases updater

## Core Principles

1. **Local-first & zero lock-in:** Keep user data in local SQLite and plain Markdown with clean export/import paths.
2. **Universal by default:** New databases start completely empty with the optional 4-step Setup Wizard — never hardcode personal tracks, goals, or notes.
3. **Calm flat UI:** Keep `1px` borders, `8px` control / `12px` card radii, `rem`-scaled typography (`14px` minimum secondary text), and one primary button per screen.
4. **Additive migrations:** Never break existing user databases. Version `5` is reserved for parked cloud sync work.

## Quality Gates

Before opening a pull request, run:

```bash
npm run typecheck
npm test
npm run build
npm run smoke:desktop
```

## Releases

Desktop builds are automated via GitHub Actions (`.github/workflows/ci.yml`). Pushing a `v*` tag (for example `v0.4.0`) packages `BrainTrust-Setup-<version>.exe`, `.blockmap`, and `latest.yml`, and publishes a GitHub Release consumed by the desktop auto-updater.
