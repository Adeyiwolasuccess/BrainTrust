import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import {
  ApplyOnboardingSchema,
  CompleteFocusSessionSchema,
  CreateCommitmentSchema,
  CreateGoalSchema,
  CreateMusicPresetSchema,
  CreateNoteSchema,
  CreateSavedSearchSchema,
  CreateTrackSchema,
  LogicalDateSchema,
  NoteTypeSchema,
  parseMusicSourceUrl,
  QuickCaptureSchema,
  ReviewFlashcardSchema,
  SaveIntentionsSchema,
  SaveWeeklyReflectionSchema,
  StartFocusSessionSchema,
  ToggleIntentionSchema,
  UpdateCommitmentSchema,
  UpdateGoalSchema,
  UpdateNoteSchema,
  UpdateSettingsSchema,
  UpdateTrackSchema,
  UpsertCheckInSchema,
  VaultSyncRequestSchema,
  WorkspaceBackupPayloadSchema,
  WritingStageSchema,
} from '@braintrust/shared';
import { resolveSafeMusicFile, scanMusicFolder } from './db/musicLibrary.js';
import { NotFoundError, type BrainTrustRepository } from './db/repository.js';
import { syncVaultFolder } from './db/vaultSync.js';
import type { VaultSyncController } from './db/vaultWatcher.js';

async function parseJson<S extends ZodTypeAny>(c: Context, schema: S): Promise<z.output<S>> {
  const body = await c.req.json();
  return schema.parse(body) as z.output<S>;
}

export interface CreateAppOptions {
  vaultExportDir?: string;
  vaultController?: VaultSyncController;
  backupDir?: string;
}

export function createApp(repo: BrainTrustRepository, options: CreateAppOptions = {}): Hono {
  const app = new Hono();

  app.use('/api/*', cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
  }));

  app.onError((err, c) => {
    if (err instanceof ZodError) {
      return c.json({
        error: 'Validation error',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      }, 400);
    }
    if (err instanceof NotFoundError) {
      return c.json({ error: err.message }, 404);
    }
    if (err instanceof Error && err.message.includes('cannot exceed target value')) {
      return c.json({ error: err.message }, 400);
    }
    console.error('[braintrust-api] Unhandled error:', err);
    return c.json({ error: 'Internal server error' }, 500);
  });

  app.get('/api/health', (c) => {
    const current = repo.getCurrentLogicalDate();
    return c.json({ ok: true, service: 'braintrust-api', version: '0.1.0', ...current });
  });

  // ---- Settings & Onboarding ----
  app.get('/api/settings', (c) => c.json(repo.getSettings()));
  app.patch('/api/settings', async (c) => {
    const input = await parseJson(c, UpdateSettingsSchema);
    const updated = repo.updateSettings(input);
    if (options.vaultController && (input.vaultSyncDir !== undefined || input.autoVaultSync !== undefined)) {
      options.vaultController.reconfigure(updated.vaultSyncDir, updated.autoVaultSync);
    }
    return c.json(updated);
  });
  app.post('/api/onboarding/apply', async (c) => {
    const input = await parseJson(c, ApplyOnboardingSchema);
    return c.json(repo.applyOnboarding(input));
  });
  app.post('/api/workspace/reset', (c) => {
    options.vaultController?.reconfigure('', false);
    let backupPath: string | null = null;
    if (options.backupDir) {
      mkdirSync(options.backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      backupPath = resolve(options.backupDir, `braintrust-backup-${stamp}.json`);
      writeFileSync(backupPath, JSON.stringify(repo.exportJson(), null, 2), 'utf8');
    }
    const settings = repo.resetWorkspace();
    return c.json({ ok: true, backupPath, settings });
  });
  app.post('/api/workspace/restore', async (c) => {
    const input = await parseJson(c, WorkspaceBackupPayloadSchema);
    options.vaultController?.reconfigure('', false);
    let preRestoreBackupPath: string | null = null;
    const hasExistingData = repo.listTracks(true).length > 0
      || repo.listNotes().length > 0
      || repo.getSettings().displayName.trim().length > 0;
    if (options.backupDir && hasExistingData) {
      mkdirSync(options.backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      preRestoreBackupPath = resolve(options.backupDir, `pre-restore-backup-${stamp}.json`);
      writeFileSync(preRestoreBackupPath, JSON.stringify(repo.exportJson(), null, 2), 'utf8');
    }
    const { settings, restoredCounts } = repo.restoreWorkspace(input);
    return c.json({ ok: true, preRestoreBackupPath, restoredCounts, settings });
  });

  // ---- Tracks ----
  app.get('/api/tracks', (c) => {
    const includeArchived = c.req.query('includeArchived') === 'true';
    return c.json(repo.listTracks(includeArchived));
  });
  app.post('/api/tracks', async (c) => {
    const input = await parseJson(c, CreateTrackSchema);
    return c.json(repo.createTrack(input), 201);
  });
  app.patch('/api/tracks/:id', async (c) => {
    const input = await parseJson(c, UpdateTrackSchema);
    return c.json(repo.updateTrack(c.req.param('id'), input));
  });
  app.delete('/api/tracks/:id', (c) => c.json(repo.archiveTrack(c.req.param('id'))));

  // ---- Goals ----
  app.get('/api/goals', (c) => c.json(repo.listGoals(c.req.query('trackId'))));
  app.post('/api/goals', async (c) => {
    const input = await parseJson(c, CreateGoalSchema);
    return c.json(repo.createGoal(input), 201);
  });
  app.patch('/api/goals/:id', async (c) => {
    const input = await parseJson(c, UpdateGoalSchema);
    return c.json(repo.updateGoal(c.req.param('id'), input));
  });
  app.delete('/api/goals/:id', (c) => {
    repo.deleteGoal(c.req.param('id'));
    return c.json({ ok: true });
  });

  // ---- Commitments ----
  app.get('/api/commitments', (c) => {
    const includeArchived = c.req.query('includeArchived') === 'true';
    return c.json(repo.listCommitments(includeArchived));
  });
  app.post('/api/commitments', async (c) => {
    const input = await parseJson(c, CreateCommitmentSchema);
    return c.json(repo.createCommitment(input), 201);
  });
  app.patch('/api/commitments/:id', async (c) => {
    const input = await parseJson(c, UpdateCommitmentSchema);
    return c.json(repo.updateCommitment(c.req.param('id'), input));
  });
  app.delete('/api/commitments/:id', (c) => c.json(repo.archiveCommitment(c.req.param('id'))));

  // ---- Today ----
  app.get('/api/today', (c) => {
    const dateParam = c.req.query('date');
    const date = dateParam ? LogicalDateSchema.parse(dateParam) : undefined;
    return c.json(repo.getToday(date));
  });

  // ---- Check-ins ----
  app.get('/api/checkins', (c) => {
    const fromParam = c.req.query('from');
    const toParam = c.req.query('to');
    const from = fromParam ? LogicalDateSchema.parse(fromParam) : undefined;
    const to = toParam ? LogicalDateSchema.parse(toParam) : undefined;
    return c.json(repo.listCheckIns(from, to));
  });
  app.put('/api/checkins', async (c) => {
    const input = await parseJson(c, UpsertCheckInSchema);
    return c.json(repo.upsertCheckIn(input));
  });

  // ---- Daily Intentions ----
  app.get('/api/intentions', (c) => {
    const dateParam = c.req.query('date');
    const date = dateParam ? LogicalDateSchema.parse(dateParam) : repo.getCurrentLogicalDate().logicalDate;
    return c.json(repo.listIntentions(date));
  });
  app.put('/api/intentions', async (c) => {
    const input = await parseJson(c, SaveIntentionsSchema);
    return c.json(repo.saveIntentions(input));
  });
  app.patch('/api/intentions/:id', async (c) => {
    const input = await parseJson(c, ToggleIntentionSchema);
    return c.json(repo.toggleIntention(c.req.param('id'), input.completed));
  });

  // ---- Focus Sessions (Pomodoro) ----
  app.get('/api/focus-sessions', (c) => {
    const dateParam = c.req.query('date');
    const fromParam = c.req.query('from');
    const toParam = c.req.query('to');
    const date = dateParam ? LogicalDateSchema.parse(dateParam) : undefined;
    const from = fromParam ? LogicalDateSchema.parse(fromParam) : undefined;
    const to = toParam ? LogicalDateSchema.parse(toParam) : undefined;
    return c.json(repo.listFocusSessions(date, from, to));
  });
  app.post('/api/focus-sessions', async (c) => {
    const input = await parseJson(c, StartFocusSessionSchema);
    return c.json(repo.startFocusSession(input), 201);
  });
  app.patch('/api/focus-sessions/:id/complete', async (c) => {
    const input = await parseJson(c, CompleteFocusSessionSchema);
    return c.json(repo.completeFocusSession(c.req.param('id'), input));
  });
  app.patch('/api/focus-sessions/:id/abandon', (c) => {
    return c.json(repo.abandonFocusSession(c.req.param('id')));
  });

  // ---- Notes & Quick Capture ----
  app.get('/api/notes', (c) => {
    const typeParam = c.req.query('type');
    const type = typeParam ? NoteTypeSchema.parse(typeParam) : undefined;
    const stageParam = c.req.query('writingStage');
    const writingStage = stageParam ? WritingStageSchema.parse(stageParam) : undefined;
    const trackId = c.req.query('trackId') || undefined;
    const q = c.req.query('q') || undefined;
    return c.json(repo.listNotes({ type, trackId, q, writingStage }));
  });
  app.get('/api/notes/graph', (c) => c.json(repo.getNoteGraph()));
  app.get('/api/notes/daily/:date', (c) => {
    const date = LogicalDateSchema.parse(c.req.param('date'));
    return c.json(repo.ensureDailyNote(date));
  });
  app.post('/api/notes/capture', async (c) => {
    const input = await parseJson(c, QuickCaptureSchema);
    const result = repo.quickCapture(input);
    options.vaultController?.scheduleOutboundSync();
    return c.json(result, 201);
  });
  app.get('/api/notes/:id', (c) => {
    const result = repo.getNoteWithBacklinks(c.req.param('id'));
    if (!result) throw new NotFoundError(`Note not found: ${c.req.param('id')}`);
    return c.json(result);
  });
  app.post('/api/notes', async (c) => {
    const input = await parseJson(c, CreateNoteSchema);
    const created = repo.createNote(input);
    options.vaultController?.scheduleOutboundSync();
    return c.json(created, 201);
  });
  app.patch('/api/notes/:id', async (c) => {
    const input = await parseJson(c, UpdateNoteSchema);
    const updated = repo.updateNote(c.req.param('id'), input);
    options.vaultController?.scheduleOutboundSync();
    return c.json(updated);
  });
  app.delete('/api/notes/:id', (c) => {
    repo.deleteNote(c.req.param('id'));
    options.vaultController?.scheduleOutboundSync();
    return c.json({ ok: true });
  });

  // ---- Flashcards (Spaced Repetition / SM-2) ----
  app.get('/api/flashcards', (c) => {
    const dueOnly = c.req.query('dueOnly') === 'true';
    const trackId = c.req.query('trackId') || undefined;
    const noteId = c.req.query('noteId') || undefined;
    return c.json(repo.listFlashcards({ dueOnly, trackId, noteId }));
  });
  app.post('/api/flashcards/:id/review', async (c) => {
    const input = await parseJson(c, ReviewFlashcardSchema);
    return c.json(repo.reviewFlashcard(c.req.param('id'), input.rating, input.logicalDate));
  });

  // ---- Saved Searches ----
  app.get('/api/saved-searches', (c) => c.json(repo.listSavedSearches()));
  app.post('/api/saved-searches', async (c) => {
    const input = await parseJson(c, CreateSavedSearchSchema);
    return c.json(repo.createSavedSearch(input), 201);
  });
  app.delete('/api/saved-searches/:id', (c) => {
    repo.deleteSavedSearch(c.req.param('id'));
    return c.json({ ok: true });
  });

  // ---- Focus Music Presets & Local Audio Library ----
  app.get('/api/music/presets', (c) => c.json(repo.listMusicPresets()));
  app.post('/api/music/presets', async (c) => {
    const input = await parseJson(c, CreateMusicPresetSchema);
    let candidateUrl = input.sourceUrl;

    // Resolve YouTube Music album browse URLs (/browse/MPREb_...) into OLAK5uy_ playlist URLs when online
    if (/^https?:\/\/music\.youtube\.com\/browse\/MPREb_[A-Za-z0-9_-]+/i.test(candidateUrl)) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(candidateUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        if (res.ok) {
          const html = await res.text();
          const match = /OLAK5uy_[A-Za-z0-9_-]{10,}/.exec(html);
          if (match?.[0]) {
            candidateUrl = `https://music.youtube.com/playlist?list=${match[0]}`;
          }
        }
      } catch {
        // Fall through to parseMusicSourceUrl which returns a clear offline/resolution message
      } finally {
        clearTimeout(timeout);
      }
    }

    let parsed;
    try {
      parsed = parseMusicSourceUrl(candidateUrl);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Invalid music URL' }, 400);
    }
    const created = repo.createMusicPreset({
      ...input,
      sourceUrl: parsed.sourceUrl,
      provider: parsed.provider,
      embedUrl: parsed.embedUrl,
    });
    return c.json(created, 201);
  });
  app.delete('/api/music/presets/:id', (c) => {
    repo.deleteMusicPreset(c.req.param('id'));
    return c.json({ ok: true });
  });
  app.get('/api/music/local', (c) => {
    const requestedDir = c.req.query('dir');
    const dir = requestedDir !== undefined ? requestedDir : repo.getSettings().musicDir;
    return c.json(scanMusicFolder(dir));
  });
  app.get('/api/music/file', (c) => {
    const relPath = c.req.query('path') ?? '';
    const musicDir = repo.getSettings().musicDir;
    const resolved = resolveSafeMusicFile(musicDir, relPath);
    if (!resolved) {
      return c.json({ error: 'Audio file not found' }, 404);
    }

    const { fullPath, mimeType, sizeBytes } = resolved;
    const rangeHeader = c.req.header('range');
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        return c.body(null, 416, { 'Content-Range': `bytes */${sizeBytes}` });
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Number(match[2]) : sizeBytes - 1;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || end >= sizeBytes) {
        return c.body(null, 416, { 'Content-Range': `bytes */${sizeBytes}` });
      }
      const chunkSize = end - start + 1;
      const nodeStream = createReadStream(fullPath, { start, end });
      return new Response(Readable.toWeb(nodeStream) as ReadableStream, {
        status: 206,
        headers: {
          'Content-Type': mimeType,
          'Content-Range': `bytes ${start}-${end}/${sizeBytes}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
        },
      });
    }

    const nodeStream = createReadStream(fullPath);
    return new Response(Readable.toWeb(nodeStream) as ReadableStream, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(sizeBytes),
      },
    });
  });

  // ---- Two-Way Markdown Vault Sync ----
  app.get('/api/vault/status', (c) => {
    const defaultDir = options.vaultExportDir ?? resolve(process.cwd(), '..', '..', 'exports', 'vault');
    if (options.vaultController) {
      return c.json(options.vaultController.getStatus());
    }
    const settings = repo.getSettings();
    return c.json({
      enabled: settings.autoVaultSync,
      watching: false,
      vaultDir: settings.vaultSyncDir.trim() || defaultDir,
      lastSyncAt: null,
      lastResult: null,
      lastError: null,
    });
  });
  app.post('/api/vault/sync', async (c) => {
    const rawBody = await c.req.text();
    const input = rawBody.trim() ? VaultSyncRequestSchema.parse(JSON.parse(rawBody)) : {};
    const defaultDir = options.vaultExportDir ?? resolve(process.cwd(), '..', '..', 'exports', 'vault');
    const settings = repo.getSettings();
    const targetDir = (input.vaultDir?.trim() || settings.vaultSyncDir.trim() || defaultDir);
    if (input.vaultDir?.trim() && input.vaultDir.trim() !== settings.vaultSyncDir) {
      repo.updateSettings({ vaultSyncDir: input.vaultDir.trim() });
    }
    const result = options.vaultController
      ? options.vaultController.syncNow(targetDir)
      : syncVaultFolder(repo, targetDir);
    if (options.vaultController && repo.getSettings().autoVaultSync) {
      options.vaultController.reconfigure(targetDir, true);
    }
    return c.json(result);
  });

  // ---- Weekly Review & Trends ----
  app.get('/api/review/trends', (c) => {
    const rawWeeks = Number(c.req.query('weeks') ?? 8);
    const weeks = Number.isFinite(rawWeeks) ? rawWeeks : 8;
    const refDateParam = c.req.query('refDate');
    const refDate = refDateParam ? LogicalDateSchema.parse(refDateParam) : undefined;
    return c.json(repo.getHabitTrends(weeks, refDate));
  });
  app.get('/api/review/weekly', (c) => {
    const weekStartParam = c.req.query('weekStart');
    const weekStart = weekStartParam ? LogicalDateSchema.parse(weekStartParam) : undefined;
    return c.json(repo.getWeeklyReview(weekStart));
  });
  app.put('/api/review/weekly/reflection', async (c) => {
    const input = await parseJson(c, SaveWeeklyReflectionSchema);
    const saved = repo.saveWeeklyReflection(input);
    options.vaultController?.scheduleOutboundSync();
    return c.json(saved);
  });

  // ---- Exports ----
  app.get('/api/export/json', (c) => {
    const payload = repo.exportJson();
    return c.body(JSON.stringify(payload, null, 2), 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="braintrust-backup.json"',
    });
  });

  app.get('/api/export/csv/checkins', (c) => {
    return c.body(repo.exportCheckInsCsv(), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="braintrust-checkins.csv"',
    });
  });

  app.get('/api/export/csv/focus-sessions', (c) => {
    return c.body(repo.exportFocusSessionsCsv(), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="braintrust-focus-sessions.csv"',
    });
  });

  app.get('/api/export/markdown', (c) => {
    const files = repo.exportMarkdownFiles();
    if (c.req.query('format') === 'bundle') {
      const combined = files
        .map((f) => `<!-- FILE: ${f.filename} -->\n\n${f.content}`)
        .join('\n---\n\n');
      return c.body(combined, 200, {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': 'attachment; filename="braintrust-vault-bundle.md"',
      });
    }
    return c.json({ files });
  });

  app.post('/api/export/vault', (c) => {
    const vaultDir = options.vaultExportDir ?? resolve(process.cwd(), '..', '..', 'exports', 'vault');
    const files = repo.exportMarkdownFiles();
    for (const file of files) {
      const fullPath = resolve(vaultDir, file.filename);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, file.content, 'utf8');
    }
    return c.json({ ok: true, vaultDir, fileCount: files.length });
  });

  return app;
}
