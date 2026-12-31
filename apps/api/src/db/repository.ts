import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  addDays,
  buildDailyNoteTemplate,
  buildWeeklyReviewTemplate,
  calculateScheduledStreak,
  calculateWeeklyQuotaProgress,
  computeNextSm2State,
  computeWeeklyTrackBalance,
  countWords,
  evaluateMetricStatus,
  extractBacklinkSnippet,
  extractFlashcardsFromMarkdown,
  extractWikilinks,
  formatLocalTimeHHMM,
  getLogicalDate,
  getWeekDates,
  getWeekStart,
  isCommitmentScheduledForDate,
  isInRolloverWindow,
  serializeNoteToMarkdown,
  slugify,
  summarizeFrictionTags,
  type AccountSummary,
  type ApplyOnboardingInput,
  type ApplyOnboardingResponse,
  type AuthStatusResponse,
  type CheckIn,
  type Commitment,
  type CommitmentWithProgress,
  type CompleteFocusSessionInput,
  type CompleteFocusSessionResponse,
  type CreateCommitmentInput,
  type CreateGoalInput,
  type CreateMusicPresetInput,
  type CreateNoteInput,
  type CreateSavedSearchInput,
  type CreateShareSnapshotInput,
  type CreateTrackInput,
  type DailyIntention,
  type Flashcard,
  type FlashcardRating,
  type FocusSession,
  type FrictionTag,
  type Goal,
  type HabitHeatmapDay,
  type HabitTrendsResponse,
  type HabitTrendsWeek,
  type LoginAccountInput,
  type MusicPreset,
  type MusicProvider,
  type Note,
  type NoteBacklink,
  type NoteGraphEdge,
  type NoteGraphNode,
  type NoteGraphResponse,
  type NoteType,
  type NoteWithBacklinks,
  type PublicSharedSnapshotResponse,
  type PublicShareSummary,
  type QuickCaptureInput,
  type QuickCaptureResponse,
  type RegisterAccountInput,
  type RestoreWorkspaceResponse,
  type SaveIntentionsInput,
  type SharedSnapshotRecord,
  type WorkspaceBackupPayload,
  type SaveWeeklyReflectionInput,
  type SavedSearch,
  type Settings,
  type StartFocusSessionInput,
  type TodayResponse,
  type Track,
  type UpdateCommitmentInput,
  type UpdateGoalInput,
  type UpdateNoteInput,
  type UpdateNoteResponse,
  type UpdateSettingsInput,
  type UpdateTrackInput,
  type UpsertCheckInInput,
  type WeeklyReviewResponse,
  type WritingStage,
  WORKSPACE_TEMPLATES,
} from '@braintrust/shared';
import {
  generateSessionToken,
  generateShareSlug,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './auth.js';
import { toPlainRow } from './connection.js';

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

function maskEmailHint(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***@${domain}`;
}

interface RawSettingsRow {
  day_rollover_hour: number;
  theme: 'dark' | 'light';
  display_name: string;
  accent_color: 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'graphite';
  ui_density: 'comfortable' | 'compact';
  text_size?: 'small' | 'default' | 'large';
  default_pomodoro_preset: '15/3' | '25/5' | '50/10' | 'custom';
  custom_focus_minutes: number;
  custom_break_minutes: number;
  sound_enabled: number;
  vault_sync_dir: string;
  auto_vault_sync: number;
  onboarding_completed: number;
  music_dir?: string;
  skip_welcome_screen?: number;
  cloud_sync_url?: string;
  cloud_sync_enabled?: number;
  last_cloud_sync_at?: string | null;
}

interface RawAccountRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  created_at: string;
  updated_at: string;
}

interface RawSharedSnapshotRow {
  id: string;
  slug: string;
  title: string;
  summary_json: string;
  revoked: number;
  created_at: string;
}

interface RawMusicPresetRow {
  id: string;
  name: string;
  category: string;
  provider: MusicProvider;
  source_url: string;
  embed_url: string;
  created_at: string;
}

interface RawTrackRow {
  id: string;
  name: string;
  slug: string;
  color: string;
  icon: string;
  weekly_target_minutes: number;
  sort_order: number;
  archived: number;
  created_at: string;
}

interface RawGoalRow {
  id: string;
  track_id: string;
  title: string;
  description: string;
  target_date: string | null;
  status: 'active' | 'completed' | 'paused';
  created_at: string;
}

interface RawCommitmentRow {
  id: string;
  track_id: string;
  goal_id: string | null;
  title: string;
  schedule_type: 'scheduled' | 'weekly_quota';
  days_of_week: string;
  weekly_quota_count: number | null;
  metric_unit: 'boolean' | 'minutes' | 'words' | 'sessions';
  target_value: number;
  floor_value: number | null;
  grace_days_per_week: number;
  archived: number;
  created_at: string;
}

interface RawCheckInRow {
  id: string;
  commitment_id: string;
  logical_date: string;
  status: 'done' | 'partial' | 'skipped' | 'rest';
  metric_value: number;
  friction_tag: FrictionTag | null;
  note: string;
  updated_at: string;
}

interface RawFocusSessionRow {
  id: string;
  track_id: string;
  commitment_id: string | null;
  goal_id: string | null;
  logical_date: string;
  intention: string;
  preset: '15/3' | '25/5' | '50/10' | 'custom';
  planned_minutes: number;
  actual_minutes: number;
  overtime_minutes: number;
  status: 'in_progress' | 'completed' | 'abandoned';
  outcome: 'hit' | 'partial' | 'blocked' | null;
  reflection: string;
  started_at: string;
  ended_at: string | null;
}

interface RawIntentionRow {
  id: string;
  logical_date: string;
  position: 1 | 2 | 3;
  title: string;
  track_id: string | null;
  commitment_id: string | null;
  completed: number;
  created_at: string;
}

interface RawNoteRow {
  id: string;
  title: string;
  slug: string;
  type: NoteType;
  logical_date: string | null;
  track_id: string | null;
  goal_id: string | null;
  body: string;
  tags: string;
  word_count: number;
  writing_stage: WritingStage | null;
  word_target: number | null;
  pinned: number;
  vault_path: string | null;
  created_at: string;
  updated_at: string;
}

interface RawSavedSearchRow {
  id: string;
  name: string;
  query: string;
  note_type: NoteType | null;
  track_id: string | null;
  created_at: string;
}

function mapSettings(raw: RawSettingsRow): Settings {
  const row = toPlainRow<RawSettingsRow>(raw);
  return {
    dayRolloverHour: row.day_rollover_hour,
    theme: row.theme,
    displayName: row.display_name ?? '',
    accentColor: row.accent_color ?? 'emerald',
    uiDensity: row.ui_density ?? 'comfortable',
    textSize: row.text_size ?? 'default',
    defaultPomodoroPreset: row.default_pomodoro_preset,
    customFocusMinutes: row.custom_focus_minutes,
    customBreakMinutes: row.custom_break_minutes,
    soundEnabled: row.sound_enabled === 1,
    vaultSyncDir: row.vault_sync_dir ?? '',
    autoVaultSync: row.auto_vault_sync === 1,
    onboardingCompleted: row.onboarding_completed === 1,
    musicDir: row.music_dir ?? '',
    skipWelcomeScreen: row.skip_welcome_screen === 1,
    cloudSyncUrl: row.cloud_sync_url ?? '',
    cloudSyncEnabled: row.cloud_sync_enabled === 1,
    lastCloudSyncAt: row.last_cloud_sync_at ?? null,
  };
}

function mapTrack(raw: RawTrackRow): Track {
  const row = toPlainRow<RawTrackRow>(raw);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    color: row.color,
    icon: row.icon,
    weeklyTargetMinutes: row.weekly_target_minutes,
    sortOrder: row.sort_order,
    archived: row.archived === 1,
    createdAt: row.created_at,
  };
}

function mapGoal(raw: RawGoalRow): Goal {
  const row = toPlainRow<RawGoalRow>(raw);
  return {
    id: row.id,
    trackId: row.track_id,
    title: row.title,
    description: row.description,
    targetDate: row.target_date,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapCommitment(raw: RawCommitmentRow): Commitment {
  const row = toPlainRow<RawCommitmentRow>(raw);
  let daysOfWeek: number[] = [];
  try {
    daysOfWeek = JSON.parse(row.days_of_week) as number[];
  } catch {
    daysOfWeek = [];
  }
  return {
    id: row.id,
    trackId: row.track_id,
    goalId: row.goal_id,
    title: row.title,
    scheduleType: row.schedule_type,
    daysOfWeek,
    weeklyQuotaCount: row.weekly_quota_count,
    metricUnit: row.metric_unit,
    targetValue: row.target_value,
    floorValue: row.floor_value,
    graceDaysPerWeek: row.grace_days_per_week,
    archived: row.archived === 1,
    createdAt: row.created_at,
  };
}

function mapCheckIn(raw: RawCheckInRow): CheckIn {
  const row = toPlainRow<RawCheckInRow>(raw);
  return {
    id: row.id,
    commitmentId: row.commitment_id,
    logicalDate: row.logical_date,
    status: row.status,
    metricValue: row.metric_value,
    frictionTag: row.friction_tag,
    note: row.note,
    updatedAt: row.updated_at,
  };
}

function mapFocusSession(raw: RawFocusSessionRow): FocusSession {
  const row = toPlainRow<RawFocusSessionRow>(raw);
  return {
    id: row.id,
    trackId: row.track_id,
    commitmentId: row.commitment_id,
    goalId: row.goal_id,
    logicalDate: row.logical_date,
    intention: row.intention,
    preset: row.preset,
    plannedMinutes: row.planned_minutes,
    actualMinutes: row.actual_minutes,
    overtimeMinutes: row.overtime_minutes,
    status: row.status,
    outcome: row.outcome,
    reflection: row.reflection,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  };
}

function mapIntention(raw: RawIntentionRow): DailyIntention {
  const row = toPlainRow<RawIntentionRow>(raw);
  return {
    id: row.id,
    logicalDate: row.logical_date,
    position: row.position,
    title: row.title,
    trackId: row.track_id,
    commitmentId: row.commitment_id,
    completed: row.completed === 1,
    createdAt: row.created_at,
  };
}

function mapNote(raw: RawNoteRow): Note {
  const row = toPlainRow<RawNoteRow>(raw);
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags) as string[];
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    type: row.type,
    logicalDate: row.logical_date,
    trackId: row.track_id,
    goalId: row.goal_id,
    body: row.body,
    tags,
    wordCount: row.word_count,
    writingStage: row.writing_stage ?? null,
    wordTarget: row.word_target ?? null,
    pinned: row.pinned === 1,
    vaultPath: row.vault_path ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSavedSearch(raw: RawSavedSearchRow): SavedSearch {
  const row = toPlainRow<RawSavedSearchRow>(raw);
  return {
    id: row.id,
    name: row.name,
    query: row.query,
    noteType: row.note_type ?? null,
    trackId: row.track_id ?? null,
    createdAt: row.created_at,
  };
}

function buildSafeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/"/g, '').trim())
    .filter((t) => t.length > 0 && /[\p{L}\p{N}]/u.test(t));

  if (tokens.length === 0) return '';
  return tokens
    .map((token) => {
      const safe = `"${token}"`;
      return /^[\p{L}\p{N}_]+$/u.test(token) ? `${safe}*` : safe;
    })
    .join(' AND ');
}

function insertLineUnderHeading(body: string, heading: string, line: string): string {
  const lines = body.split('\n');
  const headingIdx = lines.findIndex((l) => l.trim() === heading.trim());
  if (headingIdx === -1) {
    const trimmed = body.trimEnd();
    return `${trimmed}\n\n${heading}\n${line}\n`;
  }

  let insertIdx = lines.length;
  for (let i = headingIdx + 1; i < lines.length; i += 1) {
    if ((lines[i] ?? '').startsWith('## ')) {
      insertIdx = i;
      break;
    }
  }

  // Insert right after last non-empty line in the section so list items stay tight
  let cursor = insertIdx;
  while (cursor > headingIdx + 1 && (lines[cursor - 1] ?? '').trim() === '') {
    cursor -= 1;
  }
  lines.splice(cursor, 0, line);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

function csvEscape(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export class BrainTrustRepository {
  private txDepth = 0;

  constructor(private readonly db: DatabaseSync) {}

  private runInTransaction<T>(fn: () => T): T {
    const depth = this.txDepth;
    const savepoint = `bt_sp_${depth}`;
    if (depth === 0) {
      this.db.exec('BEGIN;');
    } else {
      this.db.exec(`SAVEPOINT ${savepoint};`);
    }
    this.txDepth += 1;
    try {
      const result = fn();
      this.txDepth -= 1;
      if (depth === 0) {
        this.db.exec('COMMIT;');
      } else {
        this.db.exec(`RELEASE SAVEPOINT ${savepoint};`);
      }
      return result;
    } catch (err) {
      this.txDepth -= 1;
      if (depth === 0) {
        this.db.exec('ROLLBACK;');
      } else {
        this.db.exec(`ROLLBACK TO SAVEPOINT ${savepoint};`);
        this.db.exec(`RELEASE SAVEPOINT ${savepoint};`);
      }
      throw err;
    }
  }

  private syncNoteLinks(noteId: string, body: string): void {
    this.db.prepare('DELETE FROM note_links WHERE source_note_id = ?').run(noteId);
    const links = extractWikilinks(body);
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO note_links (id, source_note_id, target_title, target_title_lower)
      VALUES (?, ?, ?, ?)
    `);
    for (const target of links) {
      insert.run(randomUUID(), noteId, target, target.toLowerCase());
    }
  }

  private syncNoteFlashcards(noteId: string, body: string): void {
    const extracted = extractFlashcardsFromMarkdown(body);
    const { logicalDate } = this.getCurrentLogicalDate();
    const now = new Date().toISOString();
    const existingRows = this.db.prepare(
      'SELECT id, front FROM flashcards WHERE note_id = ?',
    ).all(noteId) as Array<{ id: string; front: string }>;
    const existingByFront = new Map(existingRows.map((r) => [r.front.toLowerCase(), r.id]));
    const keepIds = new Set<string>();

    const insertStmt = this.db.prepare(`
      INSERT INTO flashcards (id, note_id, front, back, ease_factor, interval_days, repetitions, due_date, last_reviewed_at, created_at)
      VALUES (?, ?, ?, ?, 2.5, 0, 0, ?, NULL, ?)
    `);
    const updateBackStmt = this.db.prepare(
      'UPDATE flashcards SET front = ?, back = ? WHERE id = ?',
    );

    for (const card of extracted) {
      const existingId = existingByFront.get(card.front.toLowerCase());
      if (existingId) {
        updateBackStmt.run(card.front, card.back, existingId);
        keepIds.add(existingId);
      } else {
        const id = randomUUID();
        insertStmt.run(id, noteId, card.front, card.back, logicalDate, now);
        keepIds.add(id);
      }
    }

    const deleteStmt = this.db.prepare('DELETE FROM flashcards WHERE id = ?');
    for (const row of existingRows) {
      if (!keepIds.has(row.id)) {
        deleteStmt.run(row.id);
      }
    }
  }

  listFlashcards(filters: { dueOnly?: boolean; trackId?: string; noteId?: string } = {}): Flashcard[] {
    const clauses: string[] = [];
    const params: string[] = [];
    if (filters.dueOnly) {
      const { logicalDate } = this.getCurrentLogicalDate();
      clauses.push('f.due_date <= ?');
      params.push(logicalDate);
    }
    if (filters.trackId) {
      clauses.push('n.track_id = ?');
      params.push(filters.trackId);
    }
    if (filters.noteId) {
      clauses.push('f.note_id = ?');
      params.push(filters.noteId);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db.prepare(`
      SELECT f.*, n.title AS note_title, n.track_id AS track_id
      FROM flashcards f
      JOIN notes n ON n.id = f.note_id
      ${whereSql}
      ORDER BY f.due_date ASC, f.created_at ASC
    `).all(...params) as Array<{
      id: string;
      note_id: string;
      note_title: string;
      track_id: string | null;
      front: string;
      back: string;
      ease_factor: number;
      interval_days: number;
      repetitions: number;
      due_date: string;
      last_reviewed_at: string | null;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      noteId: r.note_id,
      noteTitle: r.note_title,
      trackId: r.track_id,
      front: r.front,
      back: r.back,
      easeFactor: r.ease_factor,
      intervalDays: r.interval_days,
      repetitions: r.repetitions,
      dueDate: r.due_date,
      lastReviewedAt: r.last_reviewed_at,
      createdAt: r.created_at,
    }));
  }

  reviewFlashcard(id: string, rating: FlashcardRating, requestedDate?: string): Flashcard {
    const existing = this.db.prepare(`
      SELECT f.*, n.title AS note_title, n.track_id AS track_id
      FROM flashcards f
      JOIN notes n ON n.id = f.note_id
      WHERE f.id = ?
    `).get(id) as {
      id: string;
      note_id: string;
      note_title: string;
      track_id: string | null;
      front: string;
      back: string;
      ease_factor: number;
      interval_days: number;
      repetitions: number;
      due_date: string;
      last_reviewed_at: string | null;
      created_at: string;
    } | undefined;
    if (!existing) throw new NotFoundError(`Flashcard not found: ${id}`);

    const todayDate = requestedDate ?? this.getCurrentLogicalDate().logicalDate;
    const next = computeNextSm2State(
      {
        easeFactor: existing.ease_factor,
        intervalDays: existing.interval_days,
        repetitions: existing.repetitions,
      },
      rating,
      todayDate,
    );
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE flashcards
      SET ease_factor = ?, interval_days = ?, repetitions = ?, due_date = ?, last_reviewed_at = ?
      WHERE id = ?
    `).run(next.easeFactor, next.intervalDays, next.repetitions, next.dueDate, now, id);

    return {
      id: existing.id,
      noteId: existing.note_id,
      noteTitle: existing.note_title,
      trackId: existing.track_id,
      front: existing.front,
      back: existing.back,
      easeFactor: next.easeFactor,
      intervalDays: next.intervalDays,
      repetitions: next.repetitions,
      dueDate: next.dueDate,
      lastReviewedAt: now,
      createdAt: existing.created_at,
    };
  }

  getNoteGraph(): NoteGraphResponse {
    const notes = this.listNotes();
    const tracks = new Map(this.listTracks(true).map((t) => [t.id, t]));
    const noteByTitleLower = new Map(notes.map((n) => [n.title.toLowerCase(), n]));
    const nodeMap = new Map<string, NoteGraphNode>();

    for (const n of notes) {
      nodeMap.set(n.id, {
        id: n.id,
        title: n.title,
        type: n.type,
        trackId: n.trackId,
        color: n.trackId ? (tracks.get(n.trackId)?.color ?? null) : null,
        pinned: n.pinned,
        wordCount: n.wordCount,
        degree: 0,
      });
    }

    const linkRows = this.db.prepare(
      'SELECT source_note_id, target_title, target_title_lower FROM note_links',
    ).all() as Array<{ source_note_id: string; target_title: string; target_title_lower: string }>;

    const edges: NoteGraphEdge[] = [];
    for (const row of linkRows) {
      const sourceNode = nodeMap.get(row.source_note_id);
      if (!sourceNode) continue;
      const resolvedNote = noteByTitleLower.get(row.target_title_lower);
      if (resolvedNote) {
        if (resolvedNote.id === row.source_note_id) continue;
        edges.push({ sourceId: row.source_note_id, targetId: resolvedNote.id, resolved: true });
        sourceNode.degree += 1;
        const targetNode = nodeMap.get(resolvedNote.id);
        if (targetNode) targetNode.degree += 1;
      } else {
        const ghostId = `ghost:${row.target_title_lower}`;
        if (!nodeMap.has(ghostId)) {
          nodeMap.set(ghostId, {
            id: ghostId,
            title: row.target_title,
            type: 'unresolved',
            trackId: null,
            color: null,
            pinned: false,
            wordCount: 0,
            degree: 0,
          });
        }
        edges.push({ sourceId: row.source_note_id, targetId: ghostId, resolved: false });
        sourceNode.degree += 1;
        const ghostNode = nodeMap.get(ghostId)!;
        ghostNode.degree += 1;
      }
    }

    return {
      nodes: [...nodeMap.values()],
      edges,
    };
  }

  getHabitTrends(weeksCount = 8, refDate?: string): HabitTrendsResponse {
    const safeWeeks = Math.max(1, Math.min(26, Math.round(weeksCount)));
    const endDate = refDate ?? this.getCurrentLogicalDate().logicalDate;
    const currentWeekStart = getWeekStart(endDate);
    const earliestWeekStart = addDays(currentWeekStart, -(safeWeeks - 1) * 7);
    const weekEnd = addDays(currentWeekStart, 6);

    const tracks = this.listTracks(false);
    const commitments = this.listCommitments(false);
    const checkIns = this.listCheckIns(earliestWeekStart, weekEnd);
    const sessions = this.listFocusSessions(undefined, earliestWeekStart, weekEnd);

    const weeks: HabitTrendsWeek[] = [];
    for (let i = 0; i < safeWeeks; i += 1) {
      const ws = addDays(earliestWeekStart, i * 7);
      const dates = getWeekDates(ws);
      const balance = computeWeeklyTrackBalance(tracks, commitments, checkIns, sessions, dates);
      const focusMinutes = balance.reduce((acc, b) => acc + b.actualFocusMinutes, 0);
      const wordsLogged = balance.reduce((acc, b) => acc + b.wordsLogged, 0);
      const scheduledTotal = balance.reduce((acc, b) => acc + b.scheduledTotal, 0);
      const effectiveCompleted = balance.reduce((acc, b) => acc + b.completedCount + b.partialCount * 0.5, 0);
      const completionRate = scheduledTotal > 0 ? Math.min(100, Math.round((effectiveCompleted / scheduledTotal) * 100)) : 0;

      weeks.push({
        weekStart: ws,
        focusMinutes,
        wordsLogged,
        completionRate,
        byTrack: balance.map((b) => ({
          trackId: b.trackId,
          trackName: b.trackName,
          color: b.color,
          focusMinutes: b.actualFocusMinutes,
        })),
      });
    }

    const heatmapDays = 56;
    const heatStart = addDays(endDate, -(heatmapDays - 1));
    const heatCheckIns = this.listCheckIns(heatStart, endDate);
    const heatSessions = this.listFocusSessions(undefined, heatStart, endDate);

    const heatmap: HabitHeatmapDay[] = [];
    for (let i = 0; i < heatmapDays; i += 1) {
      const d = addDays(heatStart, i);
      const focusMinutes = Math.round(
        heatSessions
          .filter((s) => s.logicalDate === d && s.status === 'completed')
          .reduce((acc, s) => acc + s.actualMinutes, 0),
      );
      const completedCount = heatCheckIns.filter((ci) => ci.logicalDate === d && ci.status === 'done').length;
      const partialCount = heatCheckIns.filter((ci) => ci.logicalDate === d && ci.status === 'partial').length;
      heatmap.push({ date: d, focusMinutes, completedCount, partialCount });
    }

    return { weeks, heatmap };
  }

  private makeUniqueTrackSlug(name: string, excludeId?: string): string {
    const base = slugify(name);
    let candidate = base;
    let suffix = 2;
    while (true) {
      const row = excludeId
        ? (this.db.prepare('SELECT id FROM tracks WHERE slug = ? AND id != ?').get(candidate, excludeId) as { id: string } | undefined)
        : (this.db.prepare('SELECT id FROM tracks WHERE slug = ?').get(candidate) as { id: string } | undefined);
      if (!row) return candidate;
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
  }

  // ---- Settings ----
  getSettings(): Settings {
    const row = this.db.prepare('SELECT * FROM settings WHERE id = 1').get() as RawSettingsRow | undefined;
    if (!row) {
      this.db.prepare(`
        INSERT INTO settings (id, day_rollover_hour, theme, default_pomodoro_preset, custom_focus_minutes, custom_break_minutes, sound_enabled)
        VALUES (1, 3, 'dark', '25/5', 45, 10, 1)
      `).run();
      return this.getSettings();
    }
    return mapSettings(row);
  }

  updateSettings(input: UpdateSettingsInput): Settings {
    const current = this.getSettings();
    const next: Settings = {
      dayRolloverHour: input.dayRolloverHour ?? current.dayRolloverHour,
      theme: input.theme ?? current.theme,
      displayName: input.displayName ?? current.displayName,
      accentColor: input.accentColor ?? current.accentColor,
      uiDensity: input.uiDensity ?? current.uiDensity,
      textSize: input.textSize ?? current.textSize,
      defaultPomodoroPreset: input.defaultPomodoroPreset ?? current.defaultPomodoroPreset,
      customFocusMinutes: input.customFocusMinutes ?? current.customFocusMinutes,
      customBreakMinutes: input.customBreakMinutes ?? current.customBreakMinutes,
      soundEnabled: input.soundEnabled ?? current.soundEnabled,
      vaultSyncDir: input.vaultSyncDir ?? current.vaultSyncDir,
      autoVaultSync: input.autoVaultSync ?? current.autoVaultSync,
      onboardingCompleted: input.onboardingCompleted ?? current.onboardingCompleted,
      musicDir: input.musicDir ?? current.musicDir,
      skipWelcomeScreen: input.skipWelcomeScreen ?? current.skipWelcomeScreen,
      cloudSyncUrl: input.cloudSyncUrl ?? current.cloudSyncUrl,
      cloudSyncEnabled: input.cloudSyncEnabled ?? current.cloudSyncEnabled,
      lastCloudSyncAt: input.lastCloudSyncAt !== undefined ? input.lastCloudSyncAt : current.lastCloudSyncAt,
    };
    this.db.prepare(`
      UPDATE settings
      SET day_rollover_hour = ?, theme = ?, display_name = ?, accent_color = ?, ui_density = ?, text_size = ?,
          default_pomodoro_preset = ?, custom_focus_minutes = ?, custom_break_minutes = ?,
          sound_enabled = ?, vault_sync_dir = ?, auto_vault_sync = ?, onboarding_completed = ?,
          music_dir = ?, skip_welcome_screen = ?, cloud_sync_url = ?, cloud_sync_enabled = ?,
          last_cloud_sync_at = ?
      WHERE id = 1
    `).run(
      next.dayRolloverHour,
      next.theme,
      next.displayName,
      next.accentColor,
      next.uiDensity,
      next.textSize,
      next.defaultPomodoroPreset,
      next.customFocusMinutes,
      next.customBreakMinutes,
      next.soundEnabled ? 1 : 0,
      next.vaultSyncDir,
      next.autoVaultSync ? 1 : 0,
      next.onboardingCompleted ? 1 : 0,
      next.musicDir,
      next.skipWelcomeScreen ? 1 : 0,
      next.cloudSyncUrl,
      next.cloudSyncEnabled ? 1 : 0,
      next.lastCloudSyncAt,
    );
    return next;
  }

  // ---- Accounts & Session Auth ----
  getPrimaryAccount(): (AccountSummary & { passwordHash: string }) | null {
    const row = this.db.prepare('SELECT * FROM accounts ORDER BY created_at ASC LIMIT 1').get() as RawAccountRow | undefined;
    if (!row) return null;
    const p = toPlainRow<RawAccountRow>(row);
    return {
      id: p.id,
      email: p.email,
      displayName: p.display_name,
      passwordHash: p.password_hash,
      createdAt: p.created_at,
    };
  }

  hasAccount(): boolean {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM accounts').get() as { count: number };
    return row.count > 0;
  }

  private createSessionForAccount(accountId: string, remember: boolean): string {
    const now = new Date();
    const ttlMs = remember ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
    const { token, tokenHash } = generateSessionToken();
    this.db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(now.toISOString());
    this.db.prepare(`
      INSERT INTO auth_sessions (token_hash, account_id, remember, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(tokenHash, accountId, remember ? 1 : 0, now.toISOString(), expiresAt);
    return token;
  }

  registerAccount(input: RegisterAccountInput): { account: AccountSummary; token: string } {
    return this.runInTransaction(() => {
      if (this.hasAccount()) {
        throw new ConflictError('An account already exists on this workspace. Sign in instead.');
      }
      const email = input.email.trim().toLowerCase();
      const existingSettings = this.getSettings();
      const displayName = (input.displayName ?? '').trim() || existingSettings.displayName;
      const id = randomUUID();
      const now = new Date().toISOString();
      const passwordHash = hashPassword(input.password);

      this.db.prepare(`
        INSERT INTO accounts (id, email, display_name, password_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, email, displayName, passwordHash, now, now);

      if (displayName && displayName !== existingSettings.displayName) {
        this.updateSettings({ displayName });
      }

      const token = this.createSessionForAccount(id, input.remember ?? true);
      return {
        account: { id, email, displayName, createdAt: now },
        token,
      };
    });
  }

  loginAccount(input: LoginAccountInput): { account: AccountSummary; token: string } {
    const email = input.email.trim().toLowerCase();
    const row = this.db.prepare('SELECT * FROM accounts WHERE email = ? LIMIT 1').get(email) as RawAccountRow | undefined;
    if (!row) {
      throw new UnauthorizedError('Invalid email or password.');
    }
    const p = toPlainRow<RawAccountRow>(row);
    if (!verifyPassword(input.password, p.password_hash)) {
      throw new UnauthorizedError('Invalid email or password.');
    }
    const token = this.createSessionForAccount(p.id, input.remember ?? true);
    return {
      account: {
        id: p.id,
        email: p.email,
        displayName: p.display_name,
        createdAt: p.created_at,
      },
      token,
    };
  }

  verifySessionToken(rawToken: string | null | undefined): AccountSummary | null {
    if (!rawToken || !rawToken.trim()) return null;
    const tokenHash = hashSessionToken(rawToken.trim());
    const nowIso = new Date().toISOString();
    const row = this.db.prepare(`
      SELECT a.id, a.email, a.display_name, a.created_at
      FROM auth_sessions s
      JOIN accounts a ON a.id = s.account_id
      WHERE s.token_hash = ? AND s.expires_at > ?
      LIMIT 1
    `).get(tokenHash, nowIso) as { id: string; email: string; display_name: string; created_at: string } | undefined;
    if (!row) return null;
    const p = toPlainRow<typeof row>(row);
    return {
      id: p.id,
      email: p.email,
      displayName: p.display_name,
      createdAt: p.created_at,
    };
  }

  revokeSessionToken(rawToken: string | null | undefined): void {
    if (!rawToken || !rawToken.trim()) return;
    const tokenHash = hashSessionToken(rawToken.trim());
    this.db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
  }

  changePassword(accountId: string, currentPassword: string, newPassword: string): void {
    const row = this.db.prepare('SELECT * FROM accounts WHERE id = ? LIMIT 1').get(accountId) as RawAccountRow | undefined;
    if (!row) throw new NotFoundError('Account not found');
    const p = toPlainRow<RawAccountRow>(row);
    if (!verifyPassword(currentPassword, p.password_hash)) {
      throw new UnauthorizedError('Current password is incorrect.');
    }
    const nextHash = hashPassword(newPassword);
    this.db.prepare('UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      nextHash,
      new Date().toISOString(),
      accountId,
    );
  }

  getAuthStatus(rawToken?: string | null): AuthStatusResponse {
    const settings = this.getSettings();
    const { logicalDate } = this.getCurrentLogicalDate();
    const primary = this.getPrimaryAccount();
    const verified = primary ? this.verifySessionToken(rawToken) : null;
    return {
      hasAccount: Boolean(primary),
      authenticated: Boolean(verified),
      account: verified,
      emailHint: verified ? verified.email : (primary ? maskEmailHint(primary.email) : null),
      onboardingCompleted: settings.onboardingCompleted,
      skipWelcomeScreen: settings.skipWelcomeScreen,
      displayName: settings.displayName,
      logicalDate,
      theme: settings.theme,
      accentColor: settings.accentColor,
      uiDensity: settings.uiDensity,
      textSize: settings.textSize,
      cloudSyncUrl: settings.cloudSyncUrl,
      cloudSyncEnabled: settings.cloudSyncEnabled,
      lastCloudSyncAt: settings.lastCloudSyncAt,
    };
  }

  // ---- Privacy-Safe Accountability Sharing ----
  buildPublicShareSummary(requestedWeekStart?: string): PublicShareSummary {
    const review = this.getWeeklyReview(requestedWeekStart);
    const settings = this.getSettings();
    return {
      generatedAt: new Date().toISOString(),
      displayName: settings.displayName.trim() || 'BrainTrust User',
      weekStart: review.weekStart,
      weekEnd: review.weekEnd,
      totalFocusMinutes: review.totalFocusMinutes,
      sessionsCompleted: review.sessionsCompleted,
      overallCompletionRate: review.overallCompletionRate,
      wordsLogged: review.wordsLogged,
      activeStreaks: review.commitments.map((c) => ({
        trackName: c.track.name,
        color: c.track.color,
        commitmentTitle: c.commitment.title,
        currentStreak: c.streak.currentStreak,
        longestStreak: c.streak.longestStreak,
      })),
      trackBalance: review.trackBalance.map((t) => ({
        trackName: t.trackName,
        color: t.color,
        plannedMinutes: t.plannedMinutes,
        actualFocusMinutes: t.actualFocusMinutes,
        completionRate: t.completionRate,
      })),
    };
  }

  createShareSnapshot(input: CreateShareSnapshotInput): SharedSnapshotRecord {
    const summary = this.buildPublicShareSummary(input.weekStart);
    const id = randomUUID();
    const slug = generateShareSlug();
    const createdAt = new Date().toISOString();
    const title = (input.title?.trim() || `Week of ${summary.weekStart}`).slice(0, 120);
    this.db.prepare(`
      INSERT INTO shared_snapshots (id, slug, title, summary_json, revoked, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(id, slug, title, JSON.stringify(summary), createdAt);
    return {
      id,
      slug,
      title,
      summary,
      createdAt,
      sharePath: `/?share=${encodeURIComponent(slug)}`,
    };
  }

  listShareSnapshots(): SharedSnapshotRecord[] {
    const rows = this.db.prepare(
      'SELECT * FROM shared_snapshots WHERE revoked = 0 ORDER BY created_at DESC',
    ).all() as unknown as RawSharedSnapshotRow[];
    return rows.map((raw) => {
      const p = toPlainRow<RawSharedSnapshotRow>(raw);
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        summary: JSON.parse(p.summary_json) as PublicShareSummary,
        createdAt: p.created_at,
        sharePath: `/?share=${encodeURIComponent(p.slug)}`,
      };
    });
  }

  revokeShareSnapshot(id: string): void {
    const res = this.db.prepare('UPDATE shared_snapshots SET revoked = 1 WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError(`Share snapshot not found: ${id}`);
  }

  getPublicShareSnapshotBySlug(slug: string): PublicSharedSnapshotResponse | null {
    const row = this.db.prepare(
      'SELECT slug, title, summary_json, created_at FROM shared_snapshots WHERE slug = ? AND revoked = 0 LIMIT 1',
    ).get(slug) as { slug: string; title: string; summary_json: string; created_at: string } | undefined;
    if (!row) return null;
    const p = toPlainRow<typeof row>(row);
    return {
      slug: p.slug,
      title: p.title,
      createdAt: p.created_at,
      summary: JSON.parse(p.summary_json) as PublicShareSummary,
    };
  }

  applyOnboarding(input: ApplyOnboardingInput): ApplyOnboardingResponse {
    return this.runInTransaction(() => {
      const updatedSettings = this.updateSettings({
        displayName: input.displayName,
        theme: input.theme,
        accentColor: input.accentColor,
        uiDensity: input.uiDensity,
        textSize: input.textSize,
        dayRolloverHour: input.dayRolloverHour,
        defaultPomodoroPreset: input.defaultPomodoroPreset,
        onboardingCompleted: true,
      });

      const checkInCount = (this.db.prepare('SELECT COUNT(*) AS count FROM check_ins').get() as { count: number }).count;
      const sessionCount = (this.db.prepare('SELECT COUNT(*) AS count FROM focus_sessions').get() as { count: number }).count;
      const hasHistory = checkInCount > 0 || sessionCount > 0;

      if (input.replaceStarterData && !hasHistory) {
        this.db.prepare('DELETE FROM commitments').run();
        this.db.prepare('DELETE FROM goals').run();
        this.db.prepare('DELETE FROM tracks').run();

        const year = new Date().getFullYear();
        const template = WORKSPACE_TEMPLATES[input.templateId];

        if (input.customTracks !== undefined) {
          for (const draft of input.customTracks) {
            this.createTrack({
              name: draft.name,
              color: draft.color,
              icon: draft.icon,
              weeklyTargetMinutes: draft.weeklyTargetMinutes,
            });
          }
        } else {
          for (const tplTrack of template.tracks) {
            const track = this.createTrack({
              name: tplTrack.name,
              color: tplTrack.color,
              icon: tplTrack.icon,
              weeklyTargetMinutes: tplTrack.weeklyTargetMinutes,
            });
            let goalId: string | null = null;
            if (tplTrack.goalTitle) {
              const goal = this.createGoal({
                trackId: track.id,
                title: tplTrack.goalTitle,
                description: tplTrack.goalDescription ?? '',
                targetDate: `${year}-12-31`,
                status: 'active',
              });
              goalId = goal.id;
            }
            for (const c of tplTrack.commitments) {
              this.createCommitment({
                trackId: track.id,
                goalId,
                title: c.title,
                scheduleType: c.scheduleType,
                daysOfWeek: c.daysOfWeek,
                weeklyQuotaCount: c.weeklyQuotaCount,
                metricUnit: c.metricUnit,
                targetValue: c.targetValue,
                floorValue: c.floorValue,
                graceDaysPerWeek: 1,
              });
            }
          }
        }
      }

      return {
        settings: updatedSettings,
        tracks: this.listTracks(false),
        goals: this.listGoals(),
        commitments: this.listCommitments(false),
      };
    });
  }

  getCurrentLogicalDate(now = new Date()): { logicalDate: string; inRolloverWindow: boolean } {
    const settings = this.getSettings();
    return {
      logicalDate: getLogicalDate(now, settings.dayRolloverHour),
      inRolloverWindow: isInRolloverWindow(now, settings.dayRolloverHour),
    };
  }

  // ---- Tracks ----
  listTracks(includeArchived = false): Track[] {
    const sql = includeArchived
      ? 'SELECT * FROM tracks ORDER BY sort_order ASC, created_at ASC'
      : 'SELECT * FROM tracks WHERE archived = 0 ORDER BY sort_order ASC, created_at ASC';
    return (this.db.prepare(sql).all() as unknown as RawTrackRow[]).map(mapTrack);
  }

  getTrackById(id: string): Track | null {
    const row = this.db.prepare('SELECT * FROM tracks WHERE id = ?').get(id) as unknown as RawTrackRow | undefined;
    return row ? mapTrack(row) : null;
  }

  createTrack(input: CreateTrackInput): Track {
    const id = randomUUID();
    const now = new Date().toISOString();
    const slug = this.makeUniqueTrackSlug(input.name);
    const maxRow = this.db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM tracks').get() as { max_order: number };
    const sortOrder = maxRow.max_order + 1;
    this.db.prepare(`
      INSERT INTO tracks (id, name, slug, color, icon, weekly_target_minutes, sort_order, archived, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(id, input.name, slug, input.color, input.icon, input.weeklyTargetMinutes, sortOrder, now);
    const created = this.getTrackById(id);
    if (!created) throw new Error('Failed to create track');
    return created;
  }

  updateTrack(id: string, input: UpdateTrackInput): Track {
    const existing = this.getTrackById(id);
    if (!existing) throw new NotFoundError(`Track not found: ${id}`);
    const name = input.name ?? existing.name;
    const slug = input.name ? this.makeUniqueTrackSlug(input.name, id) : existing.slug;
    this.db.prepare(`
      UPDATE tracks
      SET name = ?, slug = ?, color = ?, icon = ?, weekly_target_minutes = ?, sort_order = ?, archived = ?
      WHERE id = ?
    `).run(
      name,
      slug,
      input.color ?? existing.color,
      input.icon ?? existing.icon,
      input.weeklyTargetMinutes ?? existing.weeklyTargetMinutes,
      input.sortOrder ?? existing.sortOrder,
      (input.archived ?? existing.archived) ? 1 : 0,
      id,
    );
    const updated = this.getTrackById(id);
    if (!updated) throw new NotFoundError(`Track not found: ${id}`);
    return updated;
  }

  archiveTrack(id: string): Track {
    return this.updateTrack(id, { archived: true });
  }

  // ---- Goals ----
  listGoals(trackId?: string): Goal[] {
    if (trackId) {
      return (this.db.prepare('SELECT * FROM goals WHERE track_id = ? ORDER BY created_at ASC').all(trackId) as unknown as RawGoalRow[]).map(mapGoal);
    }
    return (this.db.prepare('SELECT * FROM goals ORDER BY created_at ASC').all() as unknown as RawGoalRow[]).map(mapGoal);
  }

  getGoalById(id: string): Goal | null {
    const row = this.db.prepare('SELECT * FROM goals WHERE id = ?').get(id) as unknown as RawGoalRow | undefined;
    return row ? mapGoal(row) : null;
  }

  createGoal(input: CreateGoalInput): Goal {
    if (!this.getTrackById(input.trackId)) {
      throw new NotFoundError(`Track not found: ${input.trackId}`);
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO goals (id, track_id, title, description, target_date, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, input.trackId, input.title, input.description, input.targetDate, input.status, now);
    const created = this.getGoalById(id);
    if (!created) throw new Error('Failed to create goal');
    return created;
  }

  updateGoal(id: string, input: UpdateGoalInput): Goal {
    const existing = this.getGoalById(id);
    if (!existing) throw new NotFoundError(`Goal not found: ${id}`);
    this.db.prepare(`
      UPDATE goals SET track_id = ?, title = ?, description = ?, target_date = ?, status = ?
      WHERE id = ?
    `).run(
      input.trackId ?? existing.trackId,
      input.title ?? existing.title,
      input.description ?? existing.description,
      input.targetDate !== undefined ? input.targetDate : existing.targetDate,
      input.status ?? existing.status,
      id,
    );
    const updated = this.getGoalById(id);
    if (!updated) throw new NotFoundError(`Goal not found: ${id}`);
    return updated;
  }

  deleteGoal(id: string): void {
    const res = this.db.prepare('DELETE FROM goals WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError(`Goal not found: ${id}`);
  }

  // ---- Commitments ----
  listCommitments(includeArchived = false): Commitment[] {
    const sql = includeArchived
      ? 'SELECT * FROM commitments ORDER BY created_at ASC'
      : 'SELECT * FROM commitments WHERE archived = 0 ORDER BY created_at ASC';
    return (this.db.prepare(sql).all() as unknown as RawCommitmentRow[]).map(mapCommitment);
  }

  getCommitmentById(id: string): Commitment | null {
    const row = this.db.prepare('SELECT * FROM commitments WHERE id = ?').get(id) as unknown as RawCommitmentRow | undefined;
    return row ? mapCommitment(row) : null;
  }

  createCommitment(input: CreateCommitmentInput): Commitment {
    if (!this.getTrackById(input.trackId)) {
      throw new NotFoundError(`Track not found: ${input.trackId}`);
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO commitments (
        id, track_id, goal_id, title, schedule_type, days_of_week, weekly_quota_count,
        metric_unit, target_value, floor_value, grace_days_per_week, archived, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id,
      input.trackId,
      input.goalId,
      input.title,
      input.scheduleType,
      JSON.stringify(input.daysOfWeek),
      input.scheduleType === 'weekly_quota' ? input.weeklyQuotaCount : null,
      input.metricUnit,
      input.targetValue,
      input.floorValue,
      input.graceDaysPerWeek,
      now,
    );
    const created = this.getCommitmentById(id);
    if (!created) throw new Error('Failed to create commitment');
    return created;
  }

  updateCommitment(id: string, input: UpdateCommitmentInput): Commitment {
    const existing = this.getCommitmentById(id);
    if (!existing) throw new NotFoundError(`Commitment not found: ${id}`);
    const nextScheduleType = input.scheduleType ?? existing.scheduleType;
    const nextTarget = input.targetValue ?? existing.targetValue;
    const nextFloor = input.floorValue !== undefined ? input.floorValue : existing.floorValue;
    if (nextFloor !== null && nextFloor > nextTarget) {
      throw new Error('Minimum floor cannot exceed target value');
    }
    this.db.prepare(`
      UPDATE commitments
      SET track_id = ?, goal_id = ?, title = ?, schedule_type = ?, days_of_week = ?,
          weekly_quota_count = ?, metric_unit = ?, target_value = ?, floor_value = ?,
          grace_days_per_week = ?, archived = ?
      WHERE id = ?
    `).run(
      input.trackId ?? existing.trackId,
      input.goalId !== undefined ? input.goalId : existing.goalId,
      input.title ?? existing.title,
      nextScheduleType,
      JSON.stringify(input.daysOfWeek ?? existing.daysOfWeek),
      nextScheduleType === 'weekly_quota'
        ? (input.weeklyQuotaCount !== undefined ? input.weeklyQuotaCount : existing.weeklyQuotaCount)
        : null,
      input.metricUnit ?? existing.metricUnit,
      nextTarget,
      nextFloor,
      input.graceDaysPerWeek ?? existing.graceDaysPerWeek,
      (input.archived ?? existing.archived) ? 1 : 0,
      id,
    );
    const updated = this.getCommitmentById(id);
    if (!updated) throw new NotFoundError(`Commitment not found: ${id}`);
    return updated;
  }

  archiveCommitment(id: string): Commitment {
    return this.updateCommitment(id, { archived: true });
  }

  // ---- Check-ins ----
  listCheckIns(from?: string, to?: string): CheckIn[] {
    if (from && to) {
      return (this.db.prepare('SELECT * FROM check_ins WHERE logical_date BETWEEN ? AND ? ORDER BY logical_date ASC').all(from, to) as unknown as RawCheckInRow[]).map(mapCheckIn);
    }
    if (from) {
      return (this.db.prepare('SELECT * FROM check_ins WHERE logical_date >= ? ORDER BY logical_date ASC').all(from) as unknown as RawCheckInRow[]).map(mapCheckIn);
    }
    if (to) {
      return (this.db.prepare('SELECT * FROM check_ins WHERE logical_date <= ? ORDER BY logical_date ASC').all(to) as unknown as RawCheckInRow[]).map(mapCheckIn);
    }
    return (this.db.prepare('SELECT * FROM check_ins ORDER BY logical_date ASC').all() as unknown as RawCheckInRow[]).map(mapCheckIn);
  }

  getCheckIn(commitmentId: string, logicalDate: string): CheckIn | null {
    const row = this.db.prepare('SELECT * FROM check_ins WHERE commitment_id = ? AND logical_date = ?').get(commitmentId, logicalDate) as unknown as RawCheckInRow | undefined;
    return row ? mapCheckIn(row) : null;
  }

  upsertCheckIn(input: UpsertCheckInInput): CheckIn {
    const commitment = this.getCommitmentById(input.commitmentId);
    if (!commitment) throw new NotFoundError(`Commitment not found: ${input.commitmentId}`);
    const existing = this.getCheckIn(input.commitmentId, input.logicalDate);
    const id = existing?.id ?? randomUUID();
    const now = new Date().toISOString();
    const frictionTag = input.status === 'skipped' || input.status === 'partial' ? input.frictionTag : null;

    this.db.prepare(`
      INSERT INTO check_ins (id, commitment_id, logical_date, status, metric_value, friction_tag, note, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(commitment_id, logical_date) DO UPDATE SET
        status = excluded.status,
        metric_value = excluded.metric_value,
        friction_tag = excluded.friction_tag,
        note = excluded.note,
        updated_at = excluded.updated_at
    `).run(id, input.commitmentId, input.logicalDate, input.status, input.metricValue, frictionTag, input.note, now);

    const saved = this.getCheckIn(input.commitmentId, input.logicalDate);
    if (!saved) throw new Error('Failed to save check-in');
    return saved;
  }

  private creditCommitmentMetric(commitment: Commitment, logicalDate: string, deltaValue: number): CheckIn {
    const existing = this.getCheckIn(commitment.id, logicalDate);
    const nextValue = Math.round(((existing?.metricValue ?? 0) + deltaValue) * 100) / 100;
    const evaluated = evaluateMetricStatus(nextValue, commitment.targetValue, commitment.floorValue);
    let nextStatus: CheckIn['status'] = existing?.status ?? 'partial';
    if (commitment.metricUnit === 'boolean') {
      nextStatus = 'done';
    } else if (evaluated === 'done') {
      nextStatus = 'done';
    } else if (existing?.status === 'done') {
      nextStatus = 'done';
    } else {
      nextStatus = 'partial';
    }
    return this.upsertCheckIn({
      commitmentId: commitment.id,
      logicalDate,
      status: nextStatus,
      metricValue: nextValue,
      frictionTag: nextStatus === 'done' ? null : (existing?.frictionTag ?? null),
      note: existing?.note ?? '',
    });
  }

  // ---- Daily Intentions ----
  listIntentions(logicalDate: string): DailyIntention[] {
    return (this.db.prepare('SELECT * FROM daily_intentions WHERE logical_date = ? ORDER BY position ASC').all(logicalDate) as unknown as RawIntentionRow[]).map(mapIntention);
  }

  saveIntentions(input: SaveIntentionsInput): DailyIntention[] {
    const now = new Date().toISOString();
    return this.runInTransaction(() => {
      this.db.prepare('DELETE FROM daily_intentions WHERE logical_date = ?').run(input.logicalDate);
      const insert = this.db.prepare(`
        INSERT INTO daily_intentions (id, logical_date, position, title, track_id, commitment_id, completed, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of input.items) {
        if (!item.title.trim()) continue;
        insert.run(
          randomUUID(),
          input.logicalDate,
          item.position,
          item.title.trim(),
          item.trackId,
          item.commitmentId,
          item.completed ? 1 : 0,
          now,
        );
      }
      return this.listIntentions(input.logicalDate);
    });
  }

  toggleIntention(id: string, completed: boolean): DailyIntention {
    const res = this.db.prepare('UPDATE daily_intentions SET completed = ? WHERE id = ?').run(completed ? 1 : 0, id);
    if (res.changes === 0) throw new NotFoundError(`Intention not found: ${id}`);
    const row = this.db.prepare('SELECT * FROM daily_intentions WHERE id = ?').get(id) as unknown as RawIntentionRow;
    return mapIntention(row);
  }

  // ---- Notes & FTS5 ----
  getNoteById(id: string): Note | null {
    const row = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as unknown as RawNoteRow | undefined;
    return row ? mapNote(row) : null;
  }

  getNoteWithBacklinks(id: string): NoteWithBacklinks | null {
    const note = this.getNoteById(id);
    if (!note) return null;
    const rows = this.db.prepare(`
      SELECT DISTINCT n.id, n.title, n.type, n.logical_date, n.updated_at, n.body
      FROM note_links nl
      JOIN notes n ON n.id = nl.source_note_id
      WHERE nl.target_title_lower = ? AND n.id != ?
      ORDER BY n.updated_at DESC
    `).all(note.title.toLowerCase(), note.id) as unknown as Array<{
      id: string;
      title: string;
      type: NoteType;
      logical_date: string | null;
      updated_at: string;
      body: string;
    }>;

    const backlinks: NoteBacklink[] = rows.map((r) => {
      const p = toPlainRow<typeof r>(r);
      return {
        id: p.id,
        title: p.title,
        type: p.type,
        logicalDate: p.logical_date,
        updatedAt: p.updated_at,
        snippet: extractBacklinkSnippet(p.body, note.title),
      };
    });

    return { note, backlinks };
  }

  listNotes(filters: { type?: NoteType; trackId?: string; q?: string; writingStage?: WritingStage } = {}): Note[] {
    const clauses: string[] = [];
    const params: Array<string> = [];

    if (filters.type) {
      clauses.push('n.type = ?');
      params.push(filters.type);
    }
    if (filters.trackId) {
      clauses.push('n.track_id = ?');
      params.push(filters.trackId);
    }
    if (filters.writingStage) {
      clauses.push('n.writing_stage = ?');
      params.push(filters.writingStage);
    }

    const q = filters.q?.trim() ?? '';
    if (q.length > 0) {
      const ftsQuery = buildSafeFtsQuery(q);
      if (ftsQuery.length > 0) {
        clauses.push('notes_fts MATCH ?');
        params.push(ftsQuery);
        const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const rows = this.db.prepare(`
          SELECT n.*
          FROM notes n
          JOIN notes_fts ON notes_fts.rowid = n.rowid
          ${whereSql}
          ORDER BY n.pinned DESC, rank, n.updated_at DESC
        `).all(...params) as unknown as RawNoteRow[];
        return rows.map(mapNote);
      }
      // Fallback LIKE search for pure punctuation queries
      clauses.push('(n.title LIKE ? OR n.body LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db.prepare(`
      SELECT n.*
      FROM notes n
      ${whereSql}
      ORDER BY n.pinned DESC, n.updated_at DESC
    `).all(...params) as unknown as RawNoteRow[];
    return rows.map(mapNote);
  }

  createNote(input: CreateNoteInput): Note {
    const id = randomUUID();
    const now = new Date().toISOString();
    const wordCount = countWords(input.body);
    const writingStage = input.writingStage ?? (input.type === 'writing_draft' ? 'idea' : null);
    this.runInTransaction(() => {
      this.db.prepare(`
        INSERT INTO notes (
          id, title, slug, type, logical_date, track_id, goal_id, body, tags, word_count,
          writing_stage, word_target, pinned, vault_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      `).run(
        id,
        input.title,
        slugify(input.title),
        input.type,
        input.logicalDate,
        input.trackId,
        input.goalId,
        input.body,
        JSON.stringify(input.tags),
        wordCount,
        writingStage,
        input.wordTarget ?? null,
        input.pinned ? 1 : 0,
        now,
        now,
      );
      this.syncNoteLinks(id, input.body);
      this.syncNoteFlashcards(id, input.body);
    });
    const created = this.getNoteById(id);
    if (!created) throw new Error('Failed to create note');
    return created;
  }

  updateNote(id: string, input: UpdateNoteInput): UpdateNoteResponse {
    const existing = this.getNoteById(id);
    if (!existing) throw new NotFoundError(`Note not found: ${id}`);
    const title = input.title ?? existing.title;
    const nextType = input.type ?? existing.type;
    const body = input.body ?? existing.body;
    const tags = input.tags ?? existing.tags;
    const wordCount = countWords(body);
    const writingStage = input.writingStage !== undefined
      ? input.writingStage
      : (existing.writingStage ?? (nextType === 'writing_draft' ? 'idea' : null));
    const wordTarget = input.wordTarget !== undefined ? input.wordTarget : existing.wordTarget;
    const pinned = input.pinned !== undefined ? input.pinned : existing.pinned;
    const now = new Date().toISOString();

    return this.runInTransaction(() => {
      this.db.prepare(`
        UPDATE notes
        SET title = ?, slug = ?, type = ?, track_id = ?, goal_id = ?, body = ?, tags = ?,
            word_count = ?, writing_stage = ?, word_target = ?, pinned = ?, updated_at = ?
        WHERE id = ?
      `).run(
        title,
        slugify(title),
        nextType,
        input.trackId !== undefined ? input.trackId : existing.trackId,
        input.goalId !== undefined ? input.goalId : existing.goalId,
        body,
        JSON.stringify(tags),
        wordCount,
        writingStage,
        wordTarget,
        pinned ? 1 : 0,
        now,
        id,
      );
      this.syncNoteLinks(id, body);
      this.syncNoteFlashcards(id, body);

      let creditedWordsDelta: number | undefined;
      if (input.creditWordDelta === true) {
        const delta = Math.max(0, wordCount - existing.wordCount);
        creditedWordsDelta = delta;
        if (delta > 0) {
          const { logicalDate } = this.getCurrentLogicalDate();
          const commitments = this.listCommitments(false);
          const nextTrackId = input.trackId !== undefined ? input.trackId : existing.trackId;
          const match = (nextTrackId ? commitments.find((c) => c.trackId === nextTrackId && c.metricUnit === 'words') : undefined)
            ?? commitments.find((c) => c.metricUnit === 'words');
          if (match) {
            this.creditCommitmentMetric(match, logicalDate, delta);
          }
        }
      }

      const updated = this.getNoteById(id);
      if (!updated) throw new NotFoundError(`Note not found: ${id}`);
      return creditedWordsDelta !== undefined ? { ...updated, creditedWordsDelta } : updated;
    });
  }

  setNoteVaultPath(id: string, vaultPath: string | null): void {
    this.db.prepare('UPDATE notes SET vault_path = ? WHERE id = ?').run(vaultPath, id);
  }

  updateNoteFromVault(
    id: string,
    payload: {
      title: string;
      type: NoteType;
      trackId: string | null;
      tags: string[];
      body: string;
      writingStage: WritingStage | null;
      wordTarget: number | null;
      pinned: boolean;
      vaultPath: string;
      updatedAt: string;
    },
  ): Note {
    const wordCount = countWords(payload.body);
    this.runInTransaction(() => {
      this.db.prepare(`
        UPDATE notes
        SET title = ?, slug = ?, type = ?, track_id = ?, tags = ?, body = ?,
            word_count = ?, writing_stage = ?, word_target = ?, pinned = ?,
            vault_path = ?, updated_at = ?
        WHERE id = ?
      `).run(
        payload.title,
        slugify(payload.title),
        payload.type,
        payload.trackId,
        JSON.stringify(payload.tags),
        payload.body,
        wordCount,
        payload.writingStage,
        payload.wordTarget,
        payload.pinned ? 1 : 0,
        payload.vaultPath,
        payload.updatedAt,
        id,
      );
      this.syncNoteLinks(id, payload.body);
      this.syncNoteFlashcards(id, payload.body);
    });
    const updated = this.getNoteById(id);
    if (!updated) throw new NotFoundError(`Note not found: ${id}`);
    return updated;
  }

  // ---- Saved Searches ----
  listSavedSearches(): SavedSearch[] {
    return (this.db.prepare('SELECT * FROM saved_searches ORDER BY created_at DESC').all() as unknown as RawSavedSearchRow[])
      .map(mapSavedSearch);
  }

  createSavedSearch(input: CreateSavedSearchInput): SavedSearch {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO saved_searches (id, name, query, note_type, track_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, input.name, input.query, input.noteType, input.trackId, now);
    const row = this.db.prepare('SELECT * FROM saved_searches WHERE id = ?').get(id) as unknown as RawSavedSearchRow;
    return mapSavedSearch(row);
  }

  deleteSavedSearch(id: string): void {
    const res = this.db.prepare('DELETE FROM saved_searches WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError(`Saved search not found: ${id}`);
  }

  // ---- Focus Music Presets ----
  listMusicPresets(): MusicPreset[] {
    const rows = this.db.prepare(
      'SELECT * FROM music_presets ORDER BY created_at DESC',
    ).all() as unknown as RawMusicPresetRow[];
    return rows.map((r) => {
      const row = toPlainRow<RawMusicPresetRow>(r);
      return {
        id: row.id,
        name: row.name,
        category: row.category,
        provider: row.provider,
        sourceUrl: row.source_url,
        embedUrl: row.embed_url,
        createdAt: row.created_at,
      };
    });
  }

  createMusicPreset(
    input: CreateMusicPresetInput & { provider: MusicProvider; embedUrl: string },
  ): MusicPreset {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO music_presets (id, name, category, provider, source_url, embed_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, input.name, input.category, input.provider, input.sourceUrl, input.embedUrl, now);
    return {
      id,
      name: input.name,
      category: input.category,
      provider: input.provider,
      sourceUrl: input.sourceUrl,
      embedUrl: input.embedUrl,
      createdAt: now,
    };
  }

  deleteMusicPreset(id: string): void {
    const res = this.db.prepare('DELETE FROM music_presets WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError(`Music preset not found: ${id}`);
  }

  deleteNote(id: string): void {
    const res = this.db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError(`Note not found: ${id}`);
  }

  ensureDailyNote(logicalDate: string): Note {
    const row = this.db.prepare(`
      SELECT * FROM notes WHERE type = 'daily_note' AND logical_date = ? LIMIT 1
    `).get(logicalDate) as unknown as RawNoteRow | undefined;
    if (row) return mapNote(row);
    return this.createNote({
      title: `Daily Note ${logicalDate}`,
      type: 'daily_note',
      logicalDate,
      trackId: null,
      goalId: null,
      body: buildDailyNoteTemplate(logicalDate),
      tags: ['daily'],
      writingStage: null,
      wordTarget: null,
      pinned: false,
    });
  }

  quickCapture(input: QuickCaptureInput): QuickCaptureResponse {
    const logicalDate = input.logicalDate ?? this.getCurrentLogicalDate().logicalDate;
    const now = new Date();
    const hhmm = formatLocalTimeHHMM(now);
    const track = input.trackId ? this.getTrackById(input.trackId) : null;
    const words = countWords(input.text);
    const autoTitle = input.title?.trim() || `${input.source === 'parking_lot' ? 'Parked' : 'Capture'}: ${input.text.split(/\s+/).slice(0, 6).join(' ')}`;

    return this.runInTransaction(() => {
      const note = this.createNote({
        title: autoTitle.slice(0, 120),
        type: 'capture',
        logicalDate,
        trackId: track?.id ?? null,
        goalId: null,
        body: input.text,
        tags: input.source === 'parking_lot' ? ['capture', 'parked-thought'] : ['capture'],
        writingStage: null,
        wordTarget: null,
        pinned: false,
      });

      const daily = this.ensureDailyNote(logicalDate);
      const label = track ? `**${track.name}**` : (input.source === 'parking_lot' ? '**Parked**' : '**Capture**');
      const bullet = `- [${hhmm}] ${label}: ${input.text.replace(/\s+/g, ' ').trim()}`;
      const nextBody = insertLineUnderHeading(daily.body, '## Captures & Parked Thoughts', bullet);
      const dailyNote = this.updateNote(daily.id, { body: nextBody });

      let creditedWords = 0;
      let creditedCommitmentId: string | null = null;
      if (input.creditWritingWords && words > 0) {
        const commitments = this.listCommitments(false);
        const match = (track ? commitments.find((c) => c.trackId === track.id && c.metricUnit === 'words') : undefined)
          ?? commitments.find((c) => c.metricUnit === 'words');
        if (match) {
          this.creditCommitmentMetric(match, logicalDate, words);
          creditedWords = words;
          creditedCommitmentId = match.id;
        }
      }

      return { note, dailyNote, creditedWords, creditedCommitmentId };
    });
  }

  // ---- Focus Sessions ----
  listFocusSessions(logicalDate?: string, from?: string, to?: string): FocusSession[] {
    if (logicalDate) {
      return (this.db.prepare('SELECT * FROM focus_sessions WHERE logical_date = ? ORDER BY started_at DESC').all(logicalDate) as unknown as RawFocusSessionRow[]).map(mapFocusSession);
    }
    if (from && to) {
      return (this.db.prepare('SELECT * FROM focus_sessions WHERE logical_date BETWEEN ? AND ? ORDER BY started_at DESC').all(from, to) as unknown as RawFocusSessionRow[]).map(mapFocusSession);
    }
    return (this.db.prepare('SELECT * FROM focus_sessions ORDER BY started_at DESC').all() as unknown as RawFocusSessionRow[]).map(mapFocusSession);
  }

  getFocusSessionById(id: string): FocusSession | null {
    const row = this.db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id) as unknown as RawFocusSessionRow | undefined;
    return row ? mapFocusSession(row) : null;
  }

  startFocusSession(input: StartFocusSessionInput): FocusSession {
    if (!this.getTrackById(input.trackId)) {
      throw new NotFoundError(`Track not found: ${input.trackId}`);
    }
    const id = randomUUID();
    const logicalDate = input.logicalDate ?? this.getCurrentLogicalDate().logicalDate;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO focus_sessions (
        id, track_id, commitment_id, goal_id, logical_date, intention, preset,
        planned_minutes, actual_minutes, overtime_minutes, status, outcome, reflection, started_at, ended_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'in_progress', NULL, '', ?, NULL)
    `).run(
      id,
      input.trackId,
      input.commitmentId,
      input.goalId,
      logicalDate,
      input.intention,
      input.preset,
      input.plannedMinutes,
      now,
    );
    const created = this.getFocusSessionById(id);
    if (!created) throw new Error('Failed to start focus session');
    return created;
  }

  completeFocusSession(id: string, input: CompleteFocusSessionInput): CompleteFocusSessionResponse {
    const existing = this.getFocusSessionById(id);
    if (!existing) throw new NotFoundError(`Focus session not found: ${id}`);
    const endedAt = new Date();

    return this.runInTransaction(() => {
      const actualMinutes = Math.round(input.actualMinutes * 10) / 10;
      const overtimeMinutes = Math.round(input.overtimeMinutes * 10) / 10;

      this.db.prepare(`
        UPDATE focus_sessions
        SET actual_minutes = ?, overtime_minutes = ?, status = 'completed',
            outcome = ?, reflection = ?, ended_at = ?
        WHERE id = ?
      `).run(actualMinutes, overtimeMinutes, input.outcome, input.reflection, endedAt.toISOString(), id);

      const session = this.getFocusSessionById(id)!;
      let creditedCheckIn: CheckIn | null = null;

      if (session.commitmentId) {
        const commitment = this.getCommitmentById(session.commitmentId);
        if (commitment && !commitment.archived) {
          if (commitment.metricUnit === 'words' && input.wordsLogged && input.wordsLogged > 0) {
            creditedCheckIn = this.creditCommitmentMetric(commitment, session.logicalDate, input.wordsLogged);
          } else if (commitment.metricUnit === 'minutes' && actualMinutes > 0) {
            creditedCheckIn = this.creditCommitmentMetric(commitment, session.logicalDate, actualMinutes);
          } else if (commitment.metricUnit === 'sessions') {
            creditedCheckIn = this.creditCommitmentMetric(commitment, session.logicalDate, 1);
          } else if (commitment.metricUnit === 'boolean') {
            creditedCheckIn = this.creditCommitmentMetric(commitment, session.logicalDate, 1);
          }
        }
      }

      const track = this.getTrackById(session.trackId);
      const daily = this.ensureDailyNote(session.logicalDate);
      const hhmm = formatLocalTimeHHMM(endedAt);
      const flowSuffix = overtimeMinutes > 0 ? `, +${Math.round(overtimeMinutes)}m flow` : '';
      const wordsSuffix = input.wordsLogged && input.wordsLogged > 0 ? `, ${input.wordsLogged}w` : '';
      const intentionText = session.intention || 'Focus block';
      const outcomeLabel = input.outcome === 'hit' ? 'Hit intention' : input.outcome === 'partial' ? 'Partial' : 'Got stuck';
      const line = `- [${hhmm}] ${Math.round(actualMinutes)}m${flowSuffix}${wordsSuffix} — **${track?.name ?? 'Focus'}**: ${intentionText} (${outcomeLabel})${input.reflection ? ` — ${input.reflection.trim()}` : ''}`;
      const dailyNote = this.updateNote(daily.id, {
        body: insertLineUnderHeading(daily.body, '## Focus Log', line),
      });

      return { session, dailyNote, creditedCheckIn };
    });
  }

  abandonFocusSession(id: string): FocusSession {
    const existing = this.getFocusSessionById(id);
    if (!existing) throw new NotFoundError(`Focus session not found: ${id}`);
    this.db.prepare(`
      UPDATE focus_sessions SET status = 'abandoned', ended_at = ? WHERE id = ?
    `).run(new Date().toISOString(), id);
    return this.getFocusSessionById(id)!;
  }

  // ---- Composite Views ----
  private buildCommitmentsWithProgress(logicalDate: string): CommitmentWithProgress[] {
    const tracks = this.listTracks(true);
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const commitments = this.listCommitments(false);
    const allCheckIns = this.listCheckIns(addDays(logicalDate, -365), logicalDate);
    const weekDates = getWeekDates(getWeekStart(logicalDate));
    const weekSet = new Set(weekDates);

    return commitments
      .filter((c) => {
        const track = trackMap.get(c.trackId);
        return track !== undefined && !track.archived;
      })
      .map((commitment) => {
        const track = trackMap.get(commitment.trackId)!;
        const forCommitment = allCheckIns.filter((ci) => ci.commitmentId === commitment.id);
        const checkIn = forCommitment.find((ci) => ci.logicalDate === logicalDate) ?? null;
        const inWeek = forCommitment.filter((ci) => weekSet.has(ci.logicalDate));
        const streak = calculateScheduledStreak(commitment, forCommitment, logicalDate);
        const weeklyQuota = commitment.scheduleType === 'weekly_quota'
          ? calculateWeeklyQuotaProgress(commitment, inWeek)
          : null;
        return {
          commitment,
          track,
          scheduledToday: isCommitmentScheduledForDate(commitment, logicalDate),
          checkIn,
          streak,
          weeklyQuota,
        };
      });
  }

  getToday(requestedDate?: string): TodayResponse {
    const settings = this.getSettings();
    const current = this.getCurrentLogicalDate();
    const logicalDate = requestedDate ?? current.logicalDate;
    const tomorrowDate = addDays(logicalDate, 1);
    const tracks = this.listTracks(false);
    const goals = this.listGoals();
    const commitments = this.buildCommitmentsWithProgress(logicalDate);
    const todayIntentions = this.listIntentions(logicalDate);
    const tomorrowIntentions = this.listIntentions(tomorrowDate);
    const focusSessions = this.listFocusSessions(logicalDate);
    const dailyNote = this.ensureDailyNote(logicalDate);

    const focusMinutes = Math.round(
      focusSessions.filter((s) => s.status === 'completed').reduce((acc, s) => acc + s.actualMinutes, 0),
    );
    const sessionsCompleted = focusSessions.filter((s) => s.status === 'completed').length;
    const wordsLogged = Math.round(
      commitments
        .filter((c) => c.commitment.metricUnit === 'words' && c.checkIn)
        .reduce((acc, c) => acc + (c.checkIn?.metricValue ?? 0), 0),
    );
    const completedCommitments = commitments.filter((c) => c.checkIn?.status === 'done').length;
    const partialCommitments = commitments.filter((c) => c.checkIn?.status === 'partial').length;
    const scheduledCount = commitments.filter((c) => c.scheduledToday).length;

    return {
      logicalDate,
      tomorrowDate,
      inRolloverWindow: requestedDate ? false : current.inRolloverWindow,
      settings,
      tracks,
      goals,
      commitments,
      todayIntentions,
      tomorrowIntentions,
      focusSessions,
      dailyNote,
      summary: {
        focusMinutes,
        sessionsCompleted,
        wordsLogged,
        completedCommitments,
        partialCommitments,
        scheduledCount,
      },
    };
  }

  getWeeklyReview(requestedWeekStart?: string): WeeklyReviewResponse {
    const { logicalDate } = this.getCurrentLogicalDate();
    const weekStart = requestedWeekStart ? getWeekStart(requestedWeekStart) : getWeekStart(logicalDate);
    const weekDates = getWeekDates(weekStart);
    const weekEnd = weekDates[6] ?? weekStart;

    const tracks = this.listTracks(false);
    const rawCommitments = this.listCommitments(false);
    const weekCheckIns = this.listCheckIns(weekStart, weekEnd);
    const weekSessions = this.listFocusSessions(undefined, weekStart, weekEnd);

    const trackBalance = computeWeeklyTrackBalance(tracks, rawCommitments, weekCheckIns, weekSessions, weekDates);
    const frictionSummary = summarizeFrictionTags(weekCheckIns);

    const totalFocusMinutes = Math.round(
      weekSessions.filter((s) => s.status === 'completed').reduce((acc, s) => acc + s.actualMinutes, 0),
    );
    const sessionsCompleted = weekSessions.filter((s) => s.status === 'completed').length;
    const wordsLogged = Math.round(trackBalance.reduce((acc, t) => acc + t.wordsLogged, 0));

    const totalScheduled = trackBalance.reduce((acc, t) => acc + t.scheduledTotal, 0);
    const totalEffective = trackBalance.reduce((acc, t) => acc + t.completedCount + t.partialCount * 0.5, 0);
    const overallCompletionRate = totalScheduled > 0 ? Math.min(100, Math.round((totalEffective / totalScheduled) * 100)) : 0;

    const reflectionRow = this.db.prepare(`
      SELECT * FROM notes WHERE type = 'weekly_review' AND logical_date = ? LIMIT 1
    `).get(weekStart) as unknown as RawNoteRow | undefined;
    const reflectionNote = reflectionRow ? mapNote(reflectionRow) : null;

    const refDate = logicalDate >= weekStart && logicalDate <= weekEnd ? logicalDate : weekEnd;
    const commitments = this.buildCommitmentsWithProgress(refDate);

    return {
      weekStart,
      weekEnd,
      weekDates,
      totalFocusMinutes,
      sessionsCompleted,
      wordsLogged,
      overallCompletionRate,
      trackBalance,
      frictionSummary,
      weekCheckIns,
      commitments,
      reflectionNote,
      reflectionTemplate: buildWeeklyReviewTemplate(
        weekStart,
        weekEnd,
        trackBalance,
        frictionSummary,
        totalFocusMinutes,
        wordsLogged,
      ),
    };
  }

  saveWeeklyReflection(input: SaveWeeklyReflectionInput): Note {
    const weekStart = getWeekStart(input.weekStart);
    const existing = this.db.prepare(`
      SELECT * FROM notes WHERE type = 'weekly_review' AND logical_date = ? LIMIT 1
    `).get(weekStart) as unknown as RawNoteRow | undefined;
    if (existing) {
      return this.updateNote(existing.id, { body: input.body, tags: input.tags });
    }
    return this.createNote({
      title: `Weekly Review ${weekStart}`,
      type: 'weekly_review',
      logicalDate: weekStart,
      trackId: null,
      goalId: null,
      body: input.body,
      tags: input.tags,
      writingStage: null,
      wordTarget: null,
      pinned: false,
    });
  }

  resetWorkspace(): Settings {
    return this.runInTransaction(() => {
      this.db.prepare('DELETE FROM shared_snapshots').run();
      this.db.prepare('DELETE FROM auth_sessions').run();
      this.db.prepare('DELETE FROM accounts').run();
      this.db.prepare('DELETE FROM flashcards').run();
      this.db.prepare('DELETE FROM note_links').run();
      this.db.prepare('DELETE FROM notes').run();
      this.db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild');");
      this.db.prepare('DELETE FROM saved_searches').run();
      this.db.prepare('DELETE FROM daily_intentions').run();
      this.db.prepare('DELETE FROM focus_sessions').run();
      this.db.prepare('DELETE FROM check_ins').run();
      this.db.prepare('DELETE FROM commitments').run();
      this.db.prepare('DELETE FROM goals').run();
      this.db.prepare('DELETE FROM tracks').run();
      this.db.prepare('DELETE FROM music_presets').run();

      return this.updateSettings({
        dayRolloverHour: 3,
        theme: 'dark',
        displayName: '',
        accentColor: 'emerald',
        uiDensity: 'comfortable',
        textSize: 'default',
        defaultPomodoroPreset: '25/5',
        customFocusMinutes: 45,
        customBreakMinutes: 10,
        soundEnabled: true,
        vaultSyncDir: '',
        autoVaultSync: false,
        onboardingCompleted: false,
        musicDir: '',
        skipWelcomeScreen: false,
        cloudSyncUrl: '',
        cloudSyncEnabled: false,
        lastCloudSyncAt: null,
      });
    });
  }

  mergeWorkspaceSnapshot(payload: WorkspaceBackupPayload): RestoreWorkspaceResponse['restoredCounts'] {
    return this.runInTransaction(() => {
      const trackIds = new Set<string>(this.listTracks(true).map((t) => t.id));
      const upsertTrack = this.db.prepare(`
        INSERT INTO tracks (id, name, slug, color, icon, weekly_target_minutes, sort_order, archived, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          color = excluded.color,
          icon = excluded.icon,
          weekly_target_minutes = excluded.weekly_target_minutes,
          sort_order = excluded.sort_order,
          archived = excluded.archived
      `);
      for (const t of payload.tracks) {
        const safeSlug = this.makeUniqueTrackSlug(t.name, t.id);
        upsertTrack.run(
          t.id,
          t.name,
          safeSlug,
          t.color,
          t.icon,
          t.weeklyTargetMinutes,
          t.sortOrder,
          t.archived ? 1 : 0,
          t.createdAt,
        );
        trackIds.add(t.id);
      }

      const goalIds = new Set<string>(this.listGoals().map((g) => g.id));
      const upsertGoal = this.db.prepare(`
        INSERT INTO goals (id, track_id, title, description, target_date, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          track_id = excluded.track_id,
          title = excluded.title,
          description = excluded.description,
          target_date = excluded.target_date,
          status = excluded.status
      `);
      for (const g of payload.goals) {
        if (!trackIds.has(g.trackId)) continue;
        upsertGoal.run(g.id, g.trackId, g.title, g.description, g.targetDate, g.status, g.createdAt);
        goalIds.add(g.id);
      }

      const commitmentIds = new Set<string>(this.listCommitments(true).map((c) => c.id));
      const upsertCommitment = this.db.prepare(`
        INSERT INTO commitments (
          id, track_id, goal_id, title, schedule_type, days_of_week, weekly_quota_count,
          metric_unit, target_value, floor_value, grace_days_per_week, archived, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          track_id = excluded.track_id,
          goal_id = excluded.goal_id,
          title = excluded.title,
          schedule_type = excluded.schedule_type,
          days_of_week = excluded.days_of_week,
          weekly_quota_count = excluded.weekly_quota_count,
          metric_unit = excluded.metric_unit,
          target_value = excluded.target_value,
          floor_value = excluded.floor_value,
          grace_days_per_week = excluded.grace_days_per_week,
          archived = excluded.archived
      `);
      for (const c of payload.commitments) {
        if (!trackIds.has(c.trackId)) continue;
        upsertCommitment.run(
          c.id,
          c.trackId,
          c.goalId && goalIds.has(c.goalId) ? c.goalId : null,
          c.title,
          c.scheduleType,
          JSON.stringify(c.daysOfWeek),
          c.scheduleType === 'weekly_quota' ? c.weeklyQuotaCount : null,
          c.metricUnit,
          c.targetValue,
          c.floorValue,
          c.graceDaysPerWeek,
          c.archived ? 1 : 0,
          c.createdAt,
        );
        commitmentIds.add(c.id);
      }

      let checkInsCount = 0;
      const upsertCheckIn = this.db.prepare(`
        INSERT INTO check_ins (
          id, commitment_id, logical_date, status, metric_value, friction_tag, note, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(commitment_id, logical_date) DO UPDATE SET
          status = CASE WHEN excluded.updated_at >= check_ins.updated_at THEN excluded.status ELSE check_ins.status END,
          metric_value = CASE WHEN excluded.updated_at >= check_ins.updated_at THEN excluded.metric_value ELSE check_ins.metric_value END,
          friction_tag = CASE WHEN excluded.updated_at >= check_ins.updated_at THEN excluded.friction_tag ELSE check_ins.friction_tag END,
          note = CASE WHEN excluded.updated_at >= check_ins.updated_at THEN excluded.note ELSE check_ins.note END,
          updated_at = CASE WHEN excluded.updated_at >= check_ins.updated_at THEN excluded.updated_at ELSE check_ins.updated_at END
      `);
      for (const ci of payload.checkIns) {
        if (!commitmentIds.has(ci.commitmentId)) continue;
        upsertCheckIn.run(
          ci.id,
          ci.commitmentId,
          ci.logicalDate,
          ci.status,
          ci.metricValue,
          ci.frictionTag,
          ci.note,
          ci.updatedAt,
        );
        checkInsCount += 1;
      }

      let focusSessionsCount = 0;
      const upsertSession = this.db.prepare(`
        INSERT OR REPLACE INTO focus_sessions (
          id, track_id, commitment_id, goal_id, logical_date, intention, preset,
          planned_minutes, actual_minutes, overtime_minutes, status, outcome, reflection, started_at, ended_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const fs of payload.focusSessions) {
        if (!trackIds.has(fs.trackId)) continue;
        upsertSession.run(
          fs.id,
          fs.trackId,
          fs.commitmentId && commitmentIds.has(fs.commitmentId) ? fs.commitmentId : null,
          fs.goalId && goalIds.has(fs.goalId) ? fs.goalId : null,
          fs.logicalDate,
          fs.intention,
          fs.preset,
          fs.plannedMinutes,
          fs.actualMinutes,
          fs.overtimeMinutes,
          fs.status,
          fs.outcome,
          fs.reflection,
          fs.startedAt,
          fs.endedAt,
        );
        focusSessionsCount += 1;
      }

      const insertIntention = this.db.prepare(`
        INSERT OR IGNORE INTO daily_intentions (
          id, logical_date, position, title, track_id, commitment_id, completed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const di of payload.dailyIntentions) {
        insertIntention.run(
          di.id,
          di.logicalDate,
          di.position,
          di.title,
          di.trackId && trackIds.has(di.trackId) ? di.trackId : null,
          di.commitmentId && commitmentIds.has(di.commitmentId) ? di.commitmentId : null,
          di.completed ? 1 : 0,
          di.createdAt,
        );
      }

      const noteIds = new Set<string>(this.listNotes().map((n) => n.id));
      const getNoteUpdatedStmt = this.db.prepare('SELECT updated_at FROM notes WHERE id = ?');
      const insertNoteStmt = this.db.prepare(`
        INSERT INTO notes (
          id, title, slug, type, logical_date, track_id, goal_id, body, tags, word_count,
          writing_stage, word_target, pinned, vault_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      `);
      const updateNoteStmt = this.db.prepare(`
        UPDATE notes SET
          title = ?, slug = ?, type = ?, logical_date = ?, track_id = ?, goal_id = ?, body = ?,
          tags = ?, word_count = ?, writing_stage = ?, word_target = ?, pinned = ?, updated_at = ?
        WHERE id = ?
      `);
      const mergedNoteIds: string[] = [];
      for (const n of payload.notes) {
        const existingRow = getNoteUpdatedStmt.get(n.id) as { updated_at: string } | undefined;
        if (!existingRow) {
          insertNoteStmt.run(
            n.id,
            n.title,
            n.slug || slugify(n.title),
            n.type,
            n.logicalDate,
            n.trackId && trackIds.has(n.trackId) ? n.trackId : null,
            n.goalId && goalIds.has(n.goalId) ? n.goalId : null,
            n.body,
            JSON.stringify(n.tags),
            n.wordCount,
            n.writingStage ?? (n.type === 'writing_draft' ? 'idea' : null),
            n.wordTarget ?? null,
            n.pinned ? 1 : 0,
            n.createdAt,
            n.updatedAt,
          );
          this.syncNoteLinks(n.id, n.body);
          this.syncNoteFlashcards(n.id, n.body);
          noteIds.add(n.id);
          mergedNoteIds.push(n.id);
        } else if (n.updatedAt >= existingRow.updated_at) {
          updateNoteStmt.run(
            n.title,
            n.slug || slugify(n.title),
            n.type,
            n.logicalDate,
            n.trackId && trackIds.has(n.trackId) ? n.trackId : null,
            n.goalId && goalIds.has(n.goalId) ? n.goalId : null,
            n.body,
            JSON.stringify(n.tags),
            n.wordCount,
            n.writingStage ?? (n.type === 'writing_draft' ? 'idea' : null),
            n.wordTarget ?? null,
            n.pinned ? 1 : 0,
            n.updatedAt,
            n.id,
          );
          this.syncNoteLinks(n.id, n.body);
          this.syncNoteFlashcards(n.id, n.body);
          mergedNoteIds.push(n.id);
        }
      }

      const upsertFlashcard = this.db.prepare(`
        INSERT OR REPLACE INTO flashcards (
          id, note_id, front, back, ease_factor, interval_days, repetitions, due_date, last_reviewed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const fc of payload.flashcards) {
        if (!noteIds.has(fc.noteId)) continue;
        upsertFlashcard.run(
          fc.id,
          fc.noteId,
          fc.front,
          fc.back,
          fc.easeFactor,
          fc.intervalDays,
          fc.repetitions,
          fc.dueDate,
          fc.lastReviewedAt,
          fc.createdAt,
        );
      }

      this.db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild');");

      const upsertSearch = this.db.prepare(`
        INSERT OR REPLACE INTO saved_searches (id, name, query, note_type, track_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const ss of payload.savedSearches) {
        upsertSearch.run(
          ss.id,
          ss.name,
          ss.query,
          ss.noteType,
          ss.trackId && trackIds.has(ss.trackId) ? ss.trackId : null,
          ss.createdAt,
        );
      }

      const upsertMusicPreset = this.db.prepare(`
        INSERT OR REPLACE INTO music_presets (id, name, category, provider, source_url, embed_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const mp of payload.musicPresets) {
        upsertMusicPreset.run(mp.id, mp.name, mp.category, mp.provider, mp.sourceUrl, mp.embedUrl, mp.createdAt);
      }

      const currentSettings = this.getSettings();
      if (!currentSettings.onboardingCompleted && (payload.tracks.length > 0 || payload.settings?.displayName)) {
        this.updateSettings({
          onboardingCompleted: true,
          displayName: currentSettings.displayName || payload.settings?.displayName || '',
        });
      }

      const fcCountRow = this.db.prepare('SELECT COUNT(*) AS count FROM flashcards').get() as { count: number };
      return {
        tracks: payload.tracks.length,
        goals: payload.goals.length,
        commitments: payload.commitments.length,
        checkIns: checkInsCount,
        focusSessions: focusSessionsCount,
        notes: mergedNoteIds.length,
        flashcards: fcCountRow.count,
        musicPresets: payload.musicPresets.length,
      };
    });
  }

  // ---- Exports ----
  restoreWorkspace(payload: WorkspaceBackupPayload): {
    settings: Settings;
    restoredCounts: RestoreWorkspaceResponse['restoredCounts'];
  } {
    return this.runInTransaction(() => {
      this.db.prepare('DELETE FROM flashcards').run();
      this.db.prepare('DELETE FROM note_links').run();
      this.db.prepare('DELETE FROM notes').run();
      this.db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild');");
      this.db.prepare('DELETE FROM saved_searches').run();
      this.db.prepare('DELETE FROM daily_intentions').run();
      this.db.prepare('DELETE FROM focus_sessions').run();
      this.db.prepare('DELETE FROM check_ins').run();
      this.db.prepare('DELETE FROM commitments').run();
      this.db.prepare('DELETE FROM goals').run();
      this.db.prepare('DELETE FROM tracks').run();
      this.db.prepare('DELETE FROM music_presets').run();

      const trackIds = new Set<string>();
      const usedSlugs = new Set<string>();
      const insertTrack = this.db.prepare(`
        INSERT INTO tracks (id, name, slug, color, icon, weekly_target_minutes, sort_order, archived, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const t of payload.tracks) {
        const candidate = t.slug && !usedSlugs.has(t.slug)
          ? t.slug
          : this.makeUniqueTrackSlug(t.name);
        usedSlugs.add(candidate);
        insertTrack.run(
          t.id,
          t.name,
          candidate,
          t.color,
          t.icon,
          t.weeklyTargetMinutes,
          t.sortOrder,
          t.archived ? 1 : 0,
          t.createdAt,
        );
        trackIds.add(t.id);
      }

      const goalIds = new Set<string>();
      const insertGoal = this.db.prepare(`
        INSERT INTO goals (id, track_id, title, description, target_date, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const g of payload.goals) {
        if (!trackIds.has(g.trackId)) continue;
        insertGoal.run(g.id, g.trackId, g.title, g.description, g.targetDate, g.status, g.createdAt);
        goalIds.add(g.id);
      }

      const commitmentIds = new Set<string>();
      const insertCommitment = this.db.prepare(`
        INSERT INTO commitments (
          id, track_id, goal_id, title, schedule_type, days_of_week, weekly_quota_count,
          metric_unit, target_value, floor_value, grace_days_per_week, archived, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const c of payload.commitments) {
        if (!trackIds.has(c.trackId)) continue;
        insertCommitment.run(
          c.id,
          c.trackId,
          c.goalId && goalIds.has(c.goalId) ? c.goalId : null,
          c.title,
          c.scheduleType,
          JSON.stringify(c.daysOfWeek),
          c.scheduleType === 'weekly_quota' ? c.weeklyQuotaCount : null,
          c.metricUnit,
          c.targetValue,
          c.floorValue,
          c.graceDaysPerWeek,
          c.archived ? 1 : 0,
          c.createdAt,
        );
        commitmentIds.add(c.id);
      }

      let checkInsCount = 0;
      const insertCheckIn = this.db.prepare(`
        INSERT OR REPLACE INTO check_ins (
          id, commitment_id, logical_date, status, metric_value, friction_tag, note, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ci of payload.checkIns) {
        if (!commitmentIds.has(ci.commitmentId)) continue;
        insertCheckIn.run(
          ci.id,
          ci.commitmentId,
          ci.logicalDate,
          ci.status,
          ci.metricValue,
          ci.frictionTag,
          ci.note,
          ci.updatedAt,
        );
        checkInsCount += 1;
      }

      let focusSessionsCount = 0;
      const insertSession = this.db.prepare(`
        INSERT INTO focus_sessions (
          id, track_id, commitment_id, goal_id, logical_date, intention, preset,
          planned_minutes, actual_minutes, overtime_minutes, status, outcome, reflection, started_at, ended_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const fs of payload.focusSessions) {
        if (!trackIds.has(fs.trackId)) continue;
        insertSession.run(
          fs.id,
          fs.trackId,
          fs.commitmentId && commitmentIds.has(fs.commitmentId) ? fs.commitmentId : null,
          fs.goalId && goalIds.has(fs.goalId) ? fs.goalId : null,
          fs.logicalDate,
          fs.intention,
          fs.preset,
          fs.plannedMinutes,
          fs.actualMinutes,
          fs.overtimeMinutes,
          fs.status,
          fs.outcome,
          fs.reflection,
          fs.startedAt,
          fs.endedAt,
        );
        focusSessionsCount += 1;
      }

      const insertIntention = this.db.prepare(`
        INSERT OR REPLACE INTO daily_intentions (
          id, logical_date, position, title, track_id, commitment_id, completed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const di of payload.dailyIntentions) {
        insertIntention.run(
          di.id,
          di.logicalDate,
          di.position,
          di.title,
          di.trackId && trackIds.has(di.trackId) ? di.trackId : null,
          di.commitmentId && commitmentIds.has(di.commitmentId) ? di.commitmentId : null,
          di.completed ? 1 : 0,
          di.createdAt,
        );
      }

      const noteIds = new Set<string>();
      const insertNote = this.db.prepare(`
        INSERT INTO notes (
          id, title, slug, type, logical_date, track_id, goal_id, body, tags, word_count,
          writing_stage, word_target, pinned, vault_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      `);
      for (const n of payload.notes) {
        insertNote.run(
          n.id,
          n.title,
          n.slug || slugify(n.title),
          n.type,
          n.logicalDate,
          n.trackId && trackIds.has(n.trackId) ? n.trackId : null,
          n.goalId && goalIds.has(n.goalId) ? n.goalId : null,
          n.body,
          JSON.stringify(n.tags),
          n.wordCount,
          n.writingStage ?? (n.type === 'writing_draft' ? 'idea' : null),
          n.wordTarget ?? null,
          n.pinned ? 1 : 0,
          n.createdAt,
          n.updatedAt,
        );
        this.syncNoteLinks(n.id, n.body);
        noteIds.add(n.id);
      }

      const notesWithRestoredCards = new Set<string>();
      let flashcardsCount = 0;
      const insertFlashcard = this.db.prepare(`
        INSERT OR REPLACE INTO flashcards (
          id, note_id, front, back, ease_factor, interval_days, repetitions, due_date, last_reviewed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const fc of payload.flashcards) {
        if (!noteIds.has(fc.noteId)) continue;
        insertFlashcard.run(
          fc.id,
          fc.noteId,
          fc.front,
          fc.back,
          fc.easeFactor,
          fc.intervalDays,
          fc.repetitions,
          fc.dueDate,
          fc.lastReviewedAt,
          fc.createdAt,
        );
        notesWithRestoredCards.add(fc.noteId);
        flashcardsCount += 1;
      }
      for (const n of payload.notes) {
        if (!notesWithRestoredCards.has(n.id)) {
          this.syncNoteFlashcards(n.id, n.body);
        }
      }
      const totalFlashcardsRow = this.db.prepare('SELECT COUNT(*) AS count FROM flashcards').get() as { count: number };
      flashcardsCount = totalFlashcardsRow.count;

      this.db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild');");

      const insertSavedSearch = this.db.prepare(`
        INSERT INTO saved_searches (id, name, query, note_type, track_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const ss of payload.savedSearches) {
        insertSavedSearch.run(
          ss.id,
          ss.name,
          ss.query,
          ss.noteType,
          ss.trackId && trackIds.has(ss.trackId) ? ss.trackId : null,
          ss.createdAt,
        );
      }

      const insertMusicPreset = this.db.prepare(`
        INSERT INTO music_presets (id, name, category, provider, source_url, embed_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const mp of payload.musicPresets) {
        insertMusicPreset.run(
          mp.id,
          mp.name,
          mp.category,
          mp.provider,
          mp.sourceUrl,
          mp.embedUrl,
          mp.createdAt,
        );
      }

      const s = payload.settings ?? {};
      const inferredOnboarded = s.onboardingCompleted ?? (payload.tracks.length > 0 || Boolean(s.displayName?.trim()));
      const settings = this.updateSettings({
        dayRolloverHour: s.dayRolloverHour ?? 3,
        theme: s.theme ?? 'dark',
        displayName: s.displayName ?? '',
        accentColor: s.accentColor ?? 'emerald',
        uiDensity: s.uiDensity ?? 'comfortable',
        textSize: s.textSize ?? 'default',
        defaultPomodoroPreset: s.defaultPomodoroPreset ?? '25/5',
        customFocusMinutes: s.customFocusMinutes ?? 45,
        customBreakMinutes: s.customBreakMinutes ?? 10,
        soundEnabled: s.soundEnabled ?? true,
        vaultSyncDir: s.vaultSyncDir ?? '',
        autoVaultSync: false,
        onboardingCompleted: inferredOnboarded,
        musicDir: s.musicDir ?? '',
      });

      return {
        settings,
        restoredCounts: {
          tracks: trackIds.size,
          goals: goalIds.size,
          commitments: commitmentIds.size,
          checkIns: checkInsCount,
          focusSessions: focusSessionsCount,
          notes: noteIds.size,
          flashcards: flashcardsCount,
          musicPresets: payload.musicPresets.length,
        },
      };
    });
  }

  exportJson(): Record<string, unknown> {
    const dailyIntentionRows = this.db
      .prepare('SELECT * FROM daily_intentions ORDER BY logical_date DESC, position ASC')
      .all() as unknown as RawIntentionRow[];
    return {
      exportedAt: new Date().toISOString(),
      app: 'BrainTrust',
      version: '0.1.0',
      settings: this.getSettings(),
      tracks: this.listTracks(true),
      goals: this.listGoals(),
      commitments: this.listCommitments(true),
      checkIns: this.listCheckIns(),
      focusSessions: this.listFocusSessions(),
      notes: this.listNotes(),
      dailyIntentions: dailyIntentionRows.map(mapIntention),
      savedSearches: this.listSavedSearches(),
      flashcards: this.listFlashcards(),
      musicPresets: this.listMusicPresets(),
    };
  }

  exportCheckInsCsv(): string {
    const tracks = new Map(this.listTracks(true).map((t) => [t.id, t]));
    const commitments = new Map(this.listCommitments(true).map((c) => [c.id, c]));
    const rows = this.listCheckIns();

    const header = [
      'logical_date',
      'track',
      'commitment',
      'schedule_type',
      'status',
      'metric_unit',
      'metric_value',
      'target_value',
      'floor_value',
      'friction_tag',
      'note',
      'updated_at',
    ];
    const lines = [header.join(',')];
    for (const r of rows) {
      const c = commitments.get(r.commitmentId);
      const t = c ? tracks.get(c.trackId) : undefined;
      lines.push([
        csvEscape(r.logicalDate),
        csvEscape(t?.name ?? ''),
        csvEscape(c?.title ?? ''),
        csvEscape(c?.scheduleType ?? ''),
        csvEscape(r.status),
        csvEscape(c?.metricUnit ?? ''),
        csvEscape(r.metricValue),
        csvEscape(c?.targetValue ?? ''),
        csvEscape(c?.floorValue ?? ''),
        csvEscape(r.frictionTag ?? ''),
        csvEscape(r.note),
        csvEscape(r.updatedAt),
      ].join(','));
    }
    return lines.join('\n') + '\n';
  }

  exportFocusSessionsCsv(): string {
    const tracks = new Map(this.listTracks(true).map((t) => [t.id, t]));
    const commitments = new Map(this.listCommitments(true).map((c) => [c.id, c]));
    const rows = this.listFocusSessions();

    const header = [
      'logical_date',
      'track',
      'commitment',
      'preset',
      'planned_minutes',
      'actual_minutes',
      'overtime_minutes',
      'status',
      'outcome',
      'intention',
      'reflection',
      'started_at',
      'ended_at',
    ];
    const lines = [header.join(',')];
    for (const s of rows) {
      const t = tracks.get(s.trackId);
      const c = s.commitmentId ? commitments.get(s.commitmentId) : undefined;
      lines.push([
        csvEscape(s.logicalDate),
        csvEscape(t?.name ?? ''),
        csvEscape(c?.title ?? ''),
        csvEscape(s.preset),
        csvEscape(s.plannedMinutes),
        csvEscape(s.actualMinutes),
        csvEscape(s.overtimeMinutes),
        csvEscape(s.status),
        csvEscape(s.outcome ?? ''),
        csvEscape(s.intention),
        csvEscape(s.reflection),
        csvEscape(s.startedAt),
        csvEscape(s.endedAt ?? ''),
      ].join(','));
    }
    return lines.join('\n') + '\n';
  }

  exportMarkdownFiles(): Array<{ filename: string; content: string }> {
    const tracks = new Map(this.listTracks(true).map((t) => [t.id, t]));
    const notes = this.listNotes();
    const usedNames = new Set<string>();

    return notes.map((note) => {
      const folder = note.type === 'daily_note'
        ? 'daily'
        : note.type === 'weekly_review'
          ? 'reviews'
          : note.type === 'capture'
            ? 'captures'
            : note.type === 'writing_draft'
              ? 'writing'
              : 'notes';

      let base = `${folder}/${slugify(note.title)}.md`;
      let counter = 2;
      while (usedNames.has(base)) {
        base = `${folder}/${slugify(note.title)}-${counter}.md`;
        counter += 1;
      }
      usedNames.add(base);
      const trackName = note.trackId ? tracks.get(note.trackId)?.name : undefined;
      return {
        filename: base,
        content: serializeNoteToMarkdown(note, trackName),
      };
    });
  }
}
