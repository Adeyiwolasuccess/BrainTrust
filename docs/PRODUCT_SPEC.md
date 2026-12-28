# BrainTrust Product Spec (2027)

## Vision

BrainTrust is a calm, personal **Accountability + Digital Brain + Productivity** workspace built to sustain a demanding 2027 across four core pillars:

1. **CS Degree (Y2)** — coursework, problem sets, debugging, exam prep.
2. **Data Science** — advancing from almost-intermediate toward strong applied modeling & analysis.
3. **Writing** — serious, consistent essays/drafts tracked by real word output.
4. **Personal / Other** — health, walks, reset habits, and life administration.

It combines **Notion-style structured accountability views** with **Obsidian-style Markdown ownership and `[[wikilinks]]`**.

## v0 Scope (Accountability Core + Pomodoro Focus Studio)

Built to test daily workflows immediately in early 2027:

- **Today View (Daily Command Center)**
  - Logical day aware of configurable **day-rollover hour** (default **3:00 AM** so late-night study sessions count for "today").
  - **Top 3 Launchpad** (Today's intentions) with 1-click **Start Focus** launch.
  - Commitments grouped by Track supporting **scheduled habits** (specific weekdays) and **flexible weekly quotas** (e.g., `4×/week`).
  - **Floor vs. Target ("Minimum Viable Day")**: hitting the floor logs `partial` and keeps momentum alive during exam weeks.
  - 1-click check-ins (`Done`, `Partial`, `Skip`, `Rest`) + numeric metric logging (minutes/words/sessions).
  - **Friction tags** on `Skipped` / `Partial` check-ins (`CS crunch`, `Too tired`, `Unclear next step`, `Distracted`, `Overplanned`, `Other`).
  - Embedded **Daily Note** scratchpad with live word count, auto-appended Focus Log & parked thoughts, and 1-click word crediting to the Writing track.
  - **60-Second "Plan Tomorrow"** card for tomorrow's Top 3 intentions.
- **Pomodoro Focus Studio**
  - Presets: `15 / 3` (anti-procrastination starter), `25 / 5` (classic), `50 / 10` (deep work), and `custom`.
  - Wall-clock persistent timer surviving tab switches and refreshes, plus live tab title countdown and subtle Web Audio chime.
  - Floating mini-bar visible whenever a session runs outside the Focus page.
  - **Flow Overtime** (`+MM:SS` count-up after 00:00) so you never lose extra minutes when riding focus.
  - **In-Timer Distraction Parking Lot** that saves stray thoughts directly to Captures + Today's Daily Note without leaving focus mode.
  - **10-Second End-of-Session Micro-Log** (`Hit intention`, `Partial`, `Got stuck`) auto-crediting minutes (and optional words) to the linked Commitment & appending to Today's Daily Note.
- **Tracks, Goals & Commitments Manager** — create, edit, and archive Tracks, Goals, and Commitments.
- **Honest Weekly Review**
  - **Track Balance Mirror**: Planned Weekly Minutes vs. Actual Focus Minutes per track.
  - Ranked **Friction Tag** insights.
  - Commitment scoreboard (streaks & weekly quotas).
  - Weekly Markdown reflection saved as a `weekly_review` Note.
- **Quick Capture (`Ctrl+K`) & Notes (v0 Foundation)**
  - Global modal capture with live word count, Track tag, and optional *"Credit X words to Writing track"* toggle.
  - Split-pane Note browser with FTS5 full-text search, type/track filters, live word count, clickable `[[wikilinks]]`, and backlinks.
- **Data Ownership & Exports**
  - Full JSON backup download.
  - Pandas-ready CSV downloads (`checkins.csv` and `focus-sessions.csv`) for personal DS habit analysis.
  - Obsidian-compatible Markdown export (bundle download + local `exports/vault/` writer).
- **Mobile-ready PWA shell** — responsive layout + web app manifest for iPhone Safari home-screen pinning.

## Explicit v0 Non-Goals

- Visual knowledge-graph canvas (Phase 2+).
- Gamification (XP, badges, leaderboards) — noise weakens real accountability.
- Multi-user authentication, cloud database, or public sharing (Phase 4).
- Native iOS binary / App Store packaging (Phase 4, only if mobile PWA feels limiting).
- Rich slash-command editor & two-way folder watcher sync (Phase 2).
