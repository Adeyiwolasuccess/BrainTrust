# Delegation & Workflow Contract

BrainTrust uses a **Reviewer-First Delegation Model**: the user owns product direction, daily UX judgment, and critical invariants; the AI owns architecture execution, implementation, testing, and documentation within strict automated gates.

## 4-Tier Ownership Table

| Tier | Mode | User (Reviewer / Product Owner) | AI (Architect & Builder) |
| :--- | :--- | :--- | :--- |
| **1. Human-Owned** | User decides; AI critiques | 2027 goals, scope discipline, daily UX feel, privacy & sharing stance | Stress-test ideas, surface tradeoffs, flag scope creep |
| **2. Co-Designed** | User sets invariants; AI proposes | Core mental model, day-rollover rules, schema & export invariants | Data model drafts, architecture options, spike prototypes |
| **3. AI-Built, Human-Gated** | AI builds inside spec; user reviews | Review schema changes, accountability math, export format, future auth | Domain logic, SQLite migrations, Pomodoro-to-CheckIn wiring, tests |
| **4. AI-Delegated** | AI executes behind automated checks | Approve quality bar (`typecheck`, `test`, `build`) | UI components, CRUD plumbing, synthetic/seed data, docs, refactors |

## What the User Always Reviews

1. **Schema & export changes** — Your 2027 data lives in SQLite and exports cleanly to JSON, CSV, and Obsidian-compatible Markdown.
2. **Accountability logic** — Streak rules, grace days, Floor vs. Target evaluation, day-rollover hour (`3:00 AM` default), and weekly track balance math.
3. **Daily feel** — Click-through testing in the real app (capture friction, Pomodoro flow, readability).
4. **Future privacy/sharing boundaries** — Whenever multi-user or cloud sync is added in Phase 4.

## Automated Quality Gates (Before Any Review Request)

Every milestone must pass all three before handoff:
- `npm run typecheck` — zero TypeScript errors across `@braintrust/shared`, `@braintrust/api`, `@braintrust/web`.
- `npm test` — unit tests (date math, streaks, quotas, markdown/wikilinks) and API integration tests (in-memory SQLite).
- `npm run build` — production builds green for all three packages.

## Review Pack Format

Every checkpoint handoff includes:
1. **What changed & why** (concise plain-English bullets)
2. **Decisions & defaults** (anything easy to override)
3. **Automated gate results** (`typecheck`, `test`, `build`, runtime smoke test)
4. **3–5 minute click-through checklist** (exact user flows to test)
