# Delegation & Workflow Contract

BrainTrust uses a **Reviewer-First Delegation Model**: the user owns product direction, daily UX judgment, and critical invariants; the AI owns architecture execution, implementation, testing, packaging, and documentation within strict automated gates.

---

## 4-Tier Ownership Table

| Tier | Mode | User (Reviewer / Product Owner) | AI (Architect & Builder) |
| :--- | :--- | :--- | :--- |
| **1. Human-Owned** | User decides; AI critiques | 2027 goals, scope discipline, daily UX feel, privacy & sharing stance | Stress-test ideas, surface tradeoffs, flag scope creep |
| **2. Co-Designed** | User sets invariants; AI proposes | Core mental model, day-rollover rules, schema & export invariants | Data model drafts, architecture options, spike prototypes |
| **3. AI-Built, Human-Gated** | AI builds inside spec; user reviews | Review schema changes, accountability math, vault sync behavior, export formats, future auth | Domain logic, SQLite migrations, Pomodoro-to-CheckIn wiring, Electron IPC, tests |
| **4. AI-Delegated** | AI executes behind automated checks | Approve quality bar (`typecheck`, `test`, `build`, desktop smoke test) | UI components, CRUD plumbing, synthetic/seed data, docs, refactors, launch video pipeline |

---

## What the User Always Reviews

1. **Schema & export changes** — Your 2027 data lives in SQLite and exports cleanly to JSON, Pandas-ready CSV, and Obsidian-compatible Markdown (two-way vault sync).
2. **Accountability logic** — Streak rules, grace days, rest days, Floor vs. Target evaluation, day-rollover hour (`3:00 AM` default), positive Writing word-delta crediting, and weekly track balance math.
3. **Daily feel** — Click-through testing in the real web and Windows desktop app (capture friction, Pomodoro & Mini Timer flow, White/Dark readability).
4. **Future privacy/sharing boundaries** — Whenever multi-user or cloud sync is added in Phase 4.

---

## Automated Quality Gates (Before Any Review Request)

Every code milestone must pass all checks across **all four workspaces** before handoff:

- **`npm run typecheck`** — zero TypeScript errors across `@braintrust/shared`, `@braintrust/api`, `@braintrust/web`, and `@braintrust/desktop`.
- **`npm test`** — Vitest unit tests (`packages/shared/src/__tests__`: date/rollover, accountability math, Markdown/frontmatter) and API integration tests (`apps/api/src/__tests__/api.test.ts` with in-memory SQLite + FTS5).
- **`npm run build`** — production builds green for `@braintrust/shared`, `@braintrust/api`, `@braintrust/web`, and `@braintrust/desktop`.
- **Desktop Smoke Test** *(when touching `apps/desktop`, API startup, or static hosting)* — set `BRAINTRUST_DESKTOP_SMOKE_MS=2500` and launch Electron or packaged `BrainTrust.exe` to confirm `DESKTOP_SMOKE_OK` with zero load errors.

> **PowerShell 5.1 convention:** Always chain with `;` and inspect `$LASTEXITCODE` (do not use `&&` or `||`). Unset `ELECTRON_RUN_AS_NODE` before launching Electron binaries.

---

## Review Pack Format

Every checkpoint handoff includes:
1. **What changed & why** (concise plain-English bullets)
2. **Decisions & defaults** (anything easy to override)
3. **Automated gate results** (`typecheck`, `test`, `build`, runtime/desktop smoke test)
4. **3–5 minute click-through checklist** (exact user flows to test)

---

## Living Documentation Suite

Keep these documents synchronized with every behavioral change:

- [`../README.md`](../README.md) — Monorepo overview, quickstart, data paths, and docs index
- [`./USER_GUIDE.md`](./USER_GUIDE.md) — End-user manual, workflows, shortcuts, and Pandas recipes
- [`./PRODUCT_SPEC.md`](./PRODUCT_SPEC.md) — Shipped scope and Phase 4+ non-goals
- [`./ARCHITECTURE.md`](./ARCHITECTURE.md) — Diagrams, workspace deep dives, and env vars
- [`./DATA_MODEL.md`](./DATA_MODEL.md) — ER diagram, SQLite schema, invariants, and export formats
- [`./API_REFERENCE.md`](./API_REFERENCE.md) — REST endpoints and Electron IPC bridge
- [`./MILESTONES.md`](./MILESTONES.md) — Completed phases and roadmap
