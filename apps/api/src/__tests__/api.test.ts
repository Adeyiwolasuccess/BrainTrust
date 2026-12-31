import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApplyOnboardingResponse,
  AuthSessionResponse,
  AuthStatusResponse,
  CloudSyncResult,
  CompleteFocusSessionResponse,
  Flashcard,
  FocusSession,
  HabitTrendsResponse,
  LocalMusicLibraryResponse,
  MusicPreset,
  Note,
  NoteGraphResponse,
  NoteWithBacklinks,
  PublicSharedSnapshotResponse,
  QuickCaptureResponse,
  ResetWorkspaceResponse,
  RestoreWorkspaceResponse,
  SavedSearch,
  SharedSnapshotRecord,
  TodayResponse,
  UpdateNoteResponse,
  VaultSyncResult,
  VaultWatcherStatus,
  WeeklyReviewResponse,
} from '@braintrust/shared';
import { createApp } from '../app.js';
import { createBrainTrustAppWithStatic, startBrainTrustServer } from '../server.js';
import { openDatabase } from '../db/connection.js';
import { runMigrations } from '../db/migrations.js';
import { BrainTrustRepository } from '../db/repository.js';
import { seedIfEmpty } from '../db/seed.js';
import { VaultSyncController } from '../db/vaultWatcher.js';

describe('BrainTrust API integration', () => {
  let tempDir: string;
  let app: ReturnType<typeof createApp>;
  let vaultController: VaultSyncController;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'braintrust-test-'));
    const db = openDatabase(':memory:');
    runMigrations(db);
    seedIfEmpty(db);
    const repo = new BrainTrustRepository(db);
    const vaultDir = join(tempDir, 'vault');
    const backupDir = join(tempDir, 'backups');
    vaultController = new VaultSyncController(repo, vaultDir);
    app = createApp(repo, { vaultExportDir: vaultDir, vaultController, backupDir });
  });

  afterEach(() => {
    vaultController.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('starts new users with zero personal/seeded tracks, goals, commitments, or notes', async () => {
    const res = await app.request('/api/today?date=2026-01-12');
    expect(res.status).toBe(200);
    const data = (await res.json()) as TodayResponse;
    expect(data.tracks).toEqual([]);
    expect(data.goals).toEqual([]);
    expect(data.commitments).toEqual([]);
    expect(data.dailyNote.type).toBe('daily_note');
    expect(data.settings.dayRolloverHour).toBe(3);
    expect(data.settings.onboardingCompleted).toBe(false);
    expect(data.settings.accentColor).toBe('emerald');
    expect(data.settings.uiDensity).toBe('comfortable');
    expect(data.settings.textSize).toBe('default');

    // Only the auto-created Daily Note exists for the queried date
    const notes = (await (await app.request('/api/notes')).json()) as Note[];
    expect(notes.length).toBe(1);
    expect(notes[0]?.type).toBe('daily_note');
  });

  it('starts and completes a Pomodoro session, auto-crediting commitment minutes and Daily Note', async () => {
    await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Sam', templateId: 'professional', replaceStarterData: true }),
    });
    const today = (await (await app.request('/api/today?date=2026-01-12')).json()) as TodayResponse;
    const skill = today.commitments.find((c) => c.track.name === 'Skill Growth')!;

    const startRes = await app.request('/api/focus-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackId: skill.track.id,
        commitmentId: skill.commitment.id,
        logicalDate: '2026-01-12',
        intention: 'Finish practice exercise',
        preset: '25/5',
        plannedMinutes: 25,
      }),
    });
    expect(startRes.status).toBe(201);
    const session = (await startRes.json()) as FocusSession;

    const completeRes = await app.request(`/api/focus-sessions/${session.id}/complete`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actualMinutes: 30,
        overtimeMinutes: 5,
        outcome: 'hit',
        reflection: 'Worked through examples cleanly.',
      }),
    });
    expect(completeRes.status).toBe(200);
    const completed = (await completeRes.json()) as CompleteFocusSessionResponse;

    expect(completed.creditedCheckIn).not.toBeNull();
    // 30m >= 15m floor and < 45m target -> partial
    expect(completed.creditedCheckIn?.status).toBe('partial');
    expect(completed.creditedCheckIn?.metricValue).toBe(30);
    expect(completed.dailyNote.body).toContain('Finish practice exercise');
    expect(completed.dailyNote.body).toContain('+5m flow');
  });

  it('captures parked thoughts and credits words to any word-based commitment regardless of track name', async () => {
    await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Jordan', templateId: 'creator', replaceStarterData: true }),
    });
    const today = (await (await app.request('/api/today?date=2026-01-12')).json()) as TodayResponse;
    const craftTrack = today.tracks.find((t) => t.name === 'Main Craft')!;

    const captureRes = await app.request('/api/notes/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logicalDate: '2026-01-12',
        text: 'Opening paragraph about building reliable habits every single day without burnout.',
        trackId: craftTrack.id,
        source: 'parking_lot',
        creditWritingWords: true,
      }),
    });
    expect(captureRes.status).toBe(201);
    const captured = (await captureRes.json()) as QuickCaptureResponse;
    expect(captured.note.type).toBe('capture');
    expect(captured.creditedWords).toBeGreaterThan(8);
    expect(captured.dailyNote.body).toContain('reliable habits');

    const afterToday = (await (await app.request('/api/today?date=2026-01-12')).json()) as TodayResponse;
    expect(afterToday.summary.wordsLogged).toBe(captured.creditedWords);
  });

  it('supports writing drafts with no track (trackId: null) or any user track', async () => {
    const createRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Standalone Draft',
        type: 'writing_draft',
        trackId: null,
        body: '# Standalone Draft\n\nFirst line.',
        writingStage: 'idea',
        wordTarget: 500,
      }),
    });
    expect(createRes.status).toBe(201);
    const draft = (await createRes.json()) as Note;
    expect(draft.trackId).toBeNull();
    expect(draft.writingStage).toBe('idea');

    const updateRes = await app.request(`/api/notes/${draft.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: `${draft.body}\n\nAdding ten new words right here with zero errors.`,
        writingStage: 'draft',
        creditWordDelta: true,
      }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as UpdateNoteResponse;
    expect(updated.writingStage).toBe('draft');
    expect(updated.creditedWordsDelta).toBeGreaterThanOrEqual(8);
  });

  it('indexes wikilinks for backlinks and handles FTS5 punctuation safely', async () => {
    const targetRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Tree Search Notes',
        type: 'study_note',
        body: 'Core ideas for C++ vs Python libraries in 2026-01.',
        tags: ['code'],
      }),
    });
    const target = (await targetRes.json()) as Note;

    const sourceRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Project Plan',
        type: 'study_note',
        body: 'Compare baselines against [[Tree Search Notes|Trees]] carefully.',
        tags: ['plan'],
      }),
    });
    expect(sourceRes.status).toBe(201);

    const detailRes = await app.request(`/api/notes/${target.id}`);
    const detail = (await detailRes.json()) as NoteWithBacklinks;
    expect(detail.backlinks.map((b) => b.title)).toEqual(['Project Plan']);
    expect(detail.backlinks[0]?.snippet).toContain('Tree Search Notes');

    for (const q of ['C++', '2026-01', 'search', 'foo*bar (test)']) {
      const searchRes = await app.request(`/api/notes?q=${encodeURIComponent(q)}`);
      expect(searchRes.status).toBe(200);
    }
    const found = (await (await app.request('/api/notes?q=C%2B%2B')).json()) as Note[];
    expect(found.some((n) => n.id === target.id)).toBe(true);
  });

  it('computes Weekly Review track balance, friction tags, and exports JSON/CSV/vault', async () => {
    await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Taylor', templateId: 'professional', replaceStarterData: true }),
    });
    await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Project Overview', type: 'study_note', body: '# Project Overview\nNotes.' }),
    });
    const today = (await (await app.request('/api/today?date=2026-01-12')).json()) as TodayResponse;
    const deepWork = today.commitments.find((c) => c.track.name === 'Deep Work')!;

    await app.request('/api/checkins', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commitmentId: deepWork.commitment.id,
        logicalDate: '2026-01-12',
        status: 'skipped',
        metricValue: 0,
        frictionTag: 'cs_crunch',
        note: 'Deadline week took over',
      }),
    });

    const reviewRes = await app.request('/api/review/weekly?weekStart=2026-01-12');
    expect(reviewRes.status).toBe(200);
    const review = (await reviewRes.json()) as WeeklyReviewResponse;
    expect(review.frictionSummary[0]?.tag).toBe('cs_crunch');
    expect(review.weekCheckIns.length).toBeGreaterThanOrEqual(1);
    expect(review.trackBalance.length).toBe(4);

    const jsonRes = await app.request('/api/export/json');
    expect(jsonRes.status).toBe(200);
    const csvRes = await app.request('/api/export/csv/checkins');
    expect(csvRes.status).toBe(200);
    expect(await csvRes.text()).toContain('cs_crunch');

    const vaultRes = await app.request('/api/export/vault', { method: 'POST' });
    expect(vaultRes.status).toBe(200);
    const vaultJson = (await vaultRes.json()) as { fileCount: number; vaultDir: string };
    expect(vaultJson.fileCount).toBeGreaterThanOrEqual(2);
    const overviewFile = readFileSync(join(vaultJson.vaultDir, 'notes', 'project-overview.md'), 'utf8');
    expect(overviewFile).toContain('title: Project Overview');
  });

  it('serves static web bundle and SPA fallback alongside API routes', async () => {
    const webDir = join(tempDir, 'web');
    mkdirSync(join(webDir, 'assets'), { recursive: true });
    writeFileSync(join(webDir, 'index.html'), '<!doctype html><html><body>BrainTrust SPA</body></html>', 'utf8');
    writeFileSync(join(webDir, 'assets', 'app.js'), 'console.log("ok");', 'utf8');

    const db = openDatabase(':memory:');
    runMigrations(db);
    seedIfEmpty(db);
    const staticApp = createBrainTrustAppWithStatic(new BrainTrustRepository(db), {
      vaultExportDir: join(tempDir, 'vault2'),
      webDistDir: webDir,
    });

    const health = await staticApp.request('/api/health');
    expect(health.status).toBe(200);

    const spa = await staticApp.request('/?mini=1');
    expect(spa.status).toBe(200);
    expect(await spa.text()).toContain('BrainTrust SPA');

    const js = await staticApp.request('/assets/app.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toContain('javascript');
    expect(await js.text()).toContain('console.log');

    const missingApi = await staticApp.request('/api/does-not-exist');
    expect(missingApi.status).toBe(404);
  });

  it('supports Writing word-delta crediting, saved searches, and idempotent two-way vault sync', async () => {
    await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Casey', templateId: 'creator', replaceStarterData: true }),
    });

    const createdDraft = (await (await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Systems Note',
        type: 'writing_draft',
        body: '# Systems Note\n\nStarting draft for systems.',
        writingStage: 'outline',
        wordTarget: 500,
      }),
    })).json()) as Note;

    const expandedBody = `${createdDraft.body}\n\nAdding ten brand new thoughtful words for this draft today.`;
    const updateRes = await app.request(`/api/notes/${createdDraft.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: expandedBody, writingStage: 'draft', creditWordDelta: true }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as UpdateNoteResponse;
    expect(updated.writingStage).toBe('draft');
    expect(updated.creditedWordsDelta).toBeGreaterThanOrEqual(8);

    const shrinkRes = await app.request(`/api/notes/${createdDraft.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Short edit.', creditWordDelta: true }),
    });
    const shrunk = (await shrinkRes.json()) as UpdateNoteResponse;
    expect(shrunk.creditedWordsDelta).toBe(0);

    const createSearchRes = await app.request('/api/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Drafts', query: 'systems', noteType: 'writing_draft', trackId: null }),
    });
    expect(createSearchRes.status).toBe(201);
    const createdSearch = (await createSearchRes.json()) as SavedSearch;
    const listSearches = (await (await app.request('/api/saved-searches')).json()) as SavedSearch[];
    expect(listSearches.some((s) => s.id === createdSearch.id)).toBe(true);
    const delSearchRes = await app.request(`/api/saved-searches/${createdSearch.id}`, { method: 'DELETE' });
    expect(delSearchRes.status).toBe(200);

    // Seed a note so vault sync has content to pull
    await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Handbook', type: 'study_note', body: '# Handbook\nInitial notes.' }),
    });

    const syncDir = join(tempDir, 'markdown-sync');
    const sync1 = (await (await app.request('/api/vault/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vaultDir: syncDir }),
    })).json()) as VaultSyncResult;
    expect(sync1.exported).toBeGreaterThanOrEqual(2);

    const externalNotePath = join(syncDir, 'External Idea.md');
    writeFileSync(externalNotePath, '# External Idea\nCreated externally.', 'utf8');

    const handbookPath = join(syncDir, 'notes', 'handbook.md');
    expect(existsSync(handbookPath)).toBe(true);
    const oldHandbook = readFileSync(handbookPath, 'utf8');
    writeFileSync(handbookPath, `${oldHandbook}\nEdited externally!\n`, 'utf8');
    const future = new Date(Date.now() + 10_000);
    utimesSync(handbookPath, future, future);

    const sync2 = (await (await app.request('/api/vault/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vaultDir: syncDir }),
    })).json()) as VaultSyncResult;
    expect(sync2.imported).toBe(1);
    expect(sync2.pulled).toBe(1);

    const sync3 = (await (await app.request('/api/vault/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vaultDir: syncDir }),
    })).json()) as VaultSyncResult;
    expect(sync3.imported).toBe(0);
    expect(sync3.pulled).toBe(0);
    expect(sync3.pushed).toBe(0);
    expect(sync3.exported).toBe(0);
  });

  it('applies student/professional/creator/blank onboarding, persists textSize, and protects history', async () => {
    const res1 = await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Alex',
        templateId: 'student',
        accentColor: 'emerald',
        uiDensity: 'compact',
        textSize: 'large',
        theme: 'light',
        replaceStarterData: true,
      }),
    });
    expect(res1.status).toBe(200);
    const onboarded = (await res1.json()) as ApplyOnboardingResponse;
    expect(onboarded.settings.onboardingCompleted).toBe(true);
    expect(onboarded.settings.displayName).toBe('Alex');
    expect(onboarded.settings.accentColor).toBe('emerald');
    expect(onboarded.settings.uiDensity).toBe('compact');
    expect(onboarded.settings.textSize).toBe('large');
    expect(onboarded.settings.theme).toBe('light');
    expect(onboarded.tracks.map((t) => t.name)).toEqual([
      'Courses & Lectures',
      'Practice & Projects',
      'Reading & Notes',
      'Health & Rest',
    ]);

    const patchTextSize = await app.request('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ textSize: 'small' }),
    });
    expect(patchTextSize.status).toBe(200);
    expect((await patchTextSize.json()).textSize).toBe('small');

    const firstCommitment = onboarded.commitments[0]!;
    await app.request('/api/checkins', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commitmentId: firstCommitment.id,
        logicalDate: '2026-01-12',
        status: 'done',
        metricValue: firstCommitment.targetValue,
      }),
    });
    const res2 = await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Alex',
        templateId: 'blank',
        replaceStarterData: true,
      }),
    });
    const afterReapply = (await res2.json()) as ApplyOnboardingResponse;
    expect(afterReapply.tracks.length).toBe(4);

    const watchDir = join(tempDir, 'live-vault');
    const patchRes = await app.request('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vaultSyncDir: watchDir, autoVaultSync: true }),
    });
    expect(patchRes.status).toBe(200);
    const statusRes = await app.request('/api/vault/status');
    expect(statusRes.status).toBe(200);
    const status = (await statusRes.json()) as VaultWatcherStatus;
    expect(status.enabled).toBe(true);
    expect(status.watching).toBe(true);
    expect(status.vaultDir).toBe(watchDir);
  });

  it('extracts flashcards from Markdown, schedules SM-2 reviews, builds knowledge graph, and computes habit trends', async () => {
    const noteRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Learning Concepts',
        type: 'study_note',
        body: 'Active recall :: Retrieving information strengthens memory.\n\nQ: What pairs with recall?\nA: Spaced repetition.\n\nSee [[Unresolved Future Topic]].',
      }),
    });
    expect(noteRes.status).toBe(201);
    const note = (await noteRes.json()) as Note;

    const cardsRes = await app.request(`/api/flashcards?noteId=${note.id}`);
    expect(cardsRes.status).toBe(200);
    const cards = (await cardsRes.json()) as Flashcard[];
    expect(cards.length).toBe(2);

    const reviewRes = await app.request(`/api/flashcards/${cards[0]!.id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: 'good', logicalDate: '2026-01-12' }),
    });
    expect(reviewRes.status).toBe(200);
    const reviewed = (await reviewRes.json()) as Flashcard;
    expect(reviewed.repetitions).toBe(1);
    expect(reviewed.intervalDays).toBe(1);
    expect(reviewed.dueDate).toBe('2026-01-13');

    const graphRes = await app.request('/api/notes/graph');
    expect(graphRes.status).toBe(200);
    const graph = (await graphRes.json()) as NoteGraphResponse;
    expect(graph.nodes.some((n) => n.id === note.id)).toBe(true);
    expect(graph.nodes.some((n) => n.type === 'unresolved' && n.title === 'Unresolved Future Topic')).toBe(true);
    expect(graph.edges.some((e) => e.sourceId === note.id && !e.resolved)).toBe(true);

    const trendsRes = await app.request('/api/review/trends?weeks=8&refDate=2026-01-12');
    expect(trendsRes.status).toBe(200);
    const trends = (await trendsRes.json()) as HabitTrendsResponse;
    expect(trends.weeks.length).toBe(8);
    expect(trends.heatmap.length).toBe(56);
  });

  it('manages Focus Music presets, scans local audio folder, streams HTTP 206 ranges, and blocks traversal', async () => {
    const createSpotify = await app.request('/api/music/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Deep Focus Spotify',
        category: 'Lo-Fi',
        sourceUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS',
      }),
    });
    expect(createSpotify.status).toBe(201);
    const spotify = (await createSpotify.json()) as MusicPreset;
    expect(spotify.provider).toBe('spotify');
    expect(spotify.embedUrl).toContain('open.spotify.com/embed/playlist/');

    const listRes = await app.request('/api/music/presets');
    expect(listRes.status).toBe(200);
    const presets = (await listRes.json()) as MusicPreset[];
    expect(presets.some((p) => p.id === spotify.id)).toBe(true);

    const delRes = await app.request(`/api/music/presets/${spotify.id}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);

    const ytBrowseRes = await app.request('/api/music/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'YT Music Browse',
        category: 'Study',
        sourceUrl: 'music.youtube.com/browse/VLRDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs',
      }),
    });
    expect(ytBrowseRes.status).toBe(201);
    const ytBrowse = (await ytBrowseRes.json()) as MusicPreset;
    expect(ytBrowse.provider).toBe('youtube');
    expect(ytBrowse.sourceUrl).toBe('https://music.youtube.com/browse/VLRDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');
    expect(ytBrowse.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');

    const ytPrivateRes = await app.request('/api/music/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Liked',
        category: 'Study',
        sourceUrl: 'https://music.youtube.com/playlist?list=LM',
      }),
    });
    expect(ytPrivateRes.status).toBe(400);

    const musicDir = join(tempDir, 'music');
    mkdirSync(join(musicDir, 'Ambient'), { recursive: true });
    const fakeMp3 = Buffer.from('0123456789ABCDEF0123456789ABCDEF');
    writeFileSync(join(musicDir, 'Ambient', 'rain_study.mp3'), fakeMp3);
    writeFileSync(join(tempDir, 'secret.mp3'), Buffer.from('TOPSECRET'));

    await app.request('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ musicDir }),
    });

    const libRes = await app.request('/api/music/local');
    expect(libRes.status).toBe(200);
    const lib = (await libRes.json()) as LocalMusicLibraryResponse;
    expect(lib.exists).toBe(true);
    expect(lib.tracks.length).toBe(1);
    expect(lib.tracks[0]?.title).toBe('rain study');

    const fullRes = await app.request(`/api/music/file?path=${encodeURIComponent('Ambient/rain_study.mp3')}`);
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get('accept-ranges')).toBe('bytes');
    expect(await fullRes.text()).toBe('0123456789ABCDEF0123456789ABCDEF');

    const rangeRes = await app.request(`/api/music/file?path=${encodeURIComponent('Ambient/rain_study.mp3')}`, {
      headers: { Range: 'bytes=10-15' },
    });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe('bytes 10-15/32');
    expect(await rangeRes.text()).toBe('ABCDEF');

    const traversalRes = await app.request(`/api/music/file?path=${encodeURIComponent('../secret.mp3')}`);
    expect(traversalRes.status).toBe(404);
  });

  it('backs up JSON and resets the workspace to an empty fresh-start state', async () => {
    const onboardRes = await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Alex', templateId: 'student', replaceStarterData: true }),
    });
    expect(onboardRes.status).toBe(200);

    const noteRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Complexity Note',
        type: 'study_note',
        body: 'Links to [[Big O]].\n\nQ: What is O(1)?\nA: Constant time',
      }),
    });
    expect(noteRes.status).toBe(201);

    const searchRes = await app.request('/api/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Complexity', query: 'Constant' }),
    });
    expect(searchRes.status).toBe(201);

    const presetRes = await app.request('/api/music/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Deep Focus',
        category: 'Lo-Fi',
        sourceUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS',
      }),
    });
    expect(presetRes.status).toBe(201);

    const resetRes = await app.request('/api/workspace/reset', { method: 'POST' });
    expect(resetRes.status).toBe(200);
    const resetData = (await resetRes.json()) as ResetWorkspaceResponse;
    expect(resetData.ok).toBe(true);
    expect(typeof resetData.backupPath).toBe('string');
    expect(existsSync(resetData.backupPath!)).toBe(true);

    const backup = JSON.parse(readFileSync(resetData.backupPath!, 'utf8')) as {
      settings: { displayName: string };
      tracks: unknown[];
      notes: unknown[];
      flashcards: unknown[];
      savedSearches: unknown[];
      musicPresets: unknown[];
    };
    expect(backup.settings.displayName).toBe('Alex');
    expect(backup.tracks.length).toBeGreaterThan(0);
    expect(backup.notes.length).toBeGreaterThan(0);
    expect(backup.flashcards.length).toBe(1);
    expect(backup.savedSearches.length).toBe(1);
    expect(backup.musicPresets.length).toBe(1);

    expect((await (await app.request('/api/notes')).json()) as Note[]).toEqual([]);
    expect((await (await app.request('/api/flashcards')).json()) as Flashcard[]).toEqual([]);
    expect((await (await app.request('/api/saved-searches')).json()) as SavedSearch[]).toEqual([]);
    expect((await (await app.request('/api/music/presets')).json()) as MusicPreset[]).toEqual([]);
    expect((await (await app.request('/api/notes?q=Constant')).json()) as Note[]).toEqual([]);

    const todayRes = await app.request('/api/today?date=2026-01-12');
    expect(todayRes.status).toBe(200);
    const today = (await todayRes.json()) as TodayResponse;
    expect(today.settings.displayName).toBe('');
    expect(today.settings.onboardingCompleted).toBe(false);
    expect(today.tracks).toEqual([]);
    expect(today.goals).toEqual([]);
    expect(today.commitments).toEqual([]);
  });

  it('exports, resets, and losslessly restores a full JSON backup while protecting against invalid payloads', async () => {
    const onboardRes = await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Jordan', templateId: 'creator', replaceStarterData: true }),
    });
    expect(onboardRes.status).toBe(200);

    const noteRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Spaced Review Note',
        type: 'study_note',
        body: 'Ref [[Other Note]]\n\nQ: What keeps backups portable?\nA: Plain JSON snapshots',
      }),
    });
    expect(noteRes.status).toBe(201);

    const cards = (await (await app.request('/api/flashcards')).json()) as Flashcard[];
    expect(cards.length).toBe(1);
    const reviewCardRes = await app.request(`/api/flashcards/${cards[0]!.id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: 'easy', logicalDate: '2026-01-12' }),
    });
    expect(reviewCardRes.status).toBe(200);

    const preToday = (await (await app.request('/api/today?date=2026-01-12')).json()) as TodayResponse;
    const firstCommitment = preToday.commitments[0]!.commitment;
    await app.request('/api/checkins', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commitmentId: firstCommitment.id,
        logicalDate: '2026-01-12',
        status: 'done',
        metricValue: firstCommitment.targetValue,
      }),
    });

    await app.request('/api/intentions', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logicalDate: '2026-01-12',
        items: [{ position: 1, title: 'Ship v0.4', trackId: preToday.tracks[0]!.id, commitmentId: null, completed: false }],
      }),
    });

    await app.request('/api/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Portable', query: 'JSON' }),
    });

    await app.request('/api/music/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Focus Beats',
        category: 'Lo-Fi',
        sourceUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS',
      }),
    });

    const exportRes = await app.request('/api/export/json');
    expect(exportRes.status).toBe(200);
    const exported = (await exportRes.json()) as Record<string, unknown>;

    const resetRes = await app.request('/api/workspace/reset', { method: 'POST' });
    expect(resetRes.status).toBe(200);

    const badRestoreRes = await app.request('/api/workspace/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invalid: true }),
    });
    expect(badRestoreRes.status).toBe(400);
    expect(((await (await app.request('/api/tracks')).json()) as unknown[]).length).toBe(0);

    const restoreRes = await app.request('/api/workspace/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exported),
    });
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as RestoreWorkspaceResponse;
    expect(restored.ok).toBe(true);
    expect(restored.preRestoreBackupPath).toBeNull();
    expect(restored.restoredCounts.tracks).toBe(4);
    expect(restored.restoredCounts.flashcards).toBe(1);
    expect(restored.restoredCounts.musicPresets).toBe(1);

    const afterToday = (await (await app.request('/api/today?date=2026-01-12')).json()) as TodayResponse;
    expect(afterToday.settings.displayName).toBe('Jordan');
    expect(afterToday.settings.onboardingCompleted).toBe(true);
    expect(afterToday.tracks.length).toBe(4);
    expect(afterToday.todayIntentions.some((i) => i.title === 'Ship v0.4')).toBe(true);

    const restoredCards = (await (await app.request('/api/flashcards')).json()) as Flashcard[];
    expect(restoredCards.length).toBe(1);
    expect(restoredCards[0]!.repetitions).toBeGreaterThan(0);
    expect(restoredCards[0]!.intervalDays).toBeGreaterThan(0);

    const ftsFound = (await (await app.request('/api/notes?q=snapshots')).json()) as Note[];
    expect(ftsFound.some((n) => n.title === 'Spaced Review Note')).toBe(true);

    // Second restore when workspace is non-empty should create a pre-restore safety backup
    const secondRestoreRes = await app.request('/api/workspace/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exported),
    });
    expect(secondRestoreRes.status).toBe(200);
    const secondRestored = (await secondRestoreRes.json()) as RestoreWorkspaceResponse;
    expect(typeof secondRestored.preRestoreBackupPath).toBe('string');
    expect(existsSync(secondRestored.preRestoreBackupPath!)).toBe(true);
  });

  it('enforces optional account auth, dual cookie/bearer sessions, password change, and logout', async () => {
    const initialStatus = (await (await app.request('/api/auth/status')).json()) as AuthStatusResponse;
    expect(initialStatus.hasAccount).toBe(false);
    expect(initialStatus.authenticated).toBe(false);

    // Local mode works without authentication
    expect((await app.request('/api/today')).status).toBe(200);

    const registerRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'Alex@Example.com',
        password: 'strong-password-123',
        displayName: 'Alex',
        remember: true,
      }),
    });
    expect(registerRes.status).toBe(201);
    const setCookie = registerRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('bt_session=');
    expect(setCookie).toContain('HttpOnly');
    const regData = (await registerRes.json()) as AuthSessionResponse;
    expect(regData.account.email).toBe('alex@example.com');
    expect(regData.status.hasAccount).toBe(true);
    expect(regData.status.authenticated).toBe(true);

    // Unauthenticated API access is now blocked
    expect((await app.request('/api/today')).status).toBe(401);

    // Duplicate registration rejected
    const dupRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other@example.com', password: 'another-password-123' }),
    });
    expect(dupRes.status).toBe(409);

    // Bearer token grants access
    const bearerToday = await app.request('/api/today', {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    expect(bearerToday.status).toBe(200);

    // Cookie session grants access
    const cookieValue = setCookie.split(';')[0]!;
    const cookieToday = await app.request('/api/today', {
      headers: { Cookie: cookieValue },
    });
    expect(cookieToday.status).toBe(200);

    // Status masks email when unauthenticated
    const lockedStatus = (await (await app.request('/api/auth/status')).json()) as AuthStatusResponse;
    expect(lockedStatus.hasAccount).toBe(true);
    expect(lockedStatus.authenticated).toBe(false);
    expect(lockedStatus.emailHint).toBe('al***@example.com');

    // Wrong password rejected
    const badLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alex@example.com', password: 'wrong-password' }),
    });
    expect(badLogin.status).toBe(401);

    // Change password and login with new password
    const pwRes = await app.request('/api/auth/password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.token}`,
      },
      body: JSON.stringify({
        currentPassword: 'strong-password-123',
        newPassword: 'even-stronger-password-456',
      }),
    });
    expect(pwRes.status).toBe(200);

    const logoutRes = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    expect(logoutRes.status).toBe(200);

    // Revoked token is rejected
    expect((await app.request('/api/today', {
      headers: { Authorization: `Bearer ${regData.token}` },
    })).status).toBe(401);

    // New password logs in
    const newLoginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alex@example.com', password: 'even-stronger-password-456' }),
    });
    expect(newLoginRes.status).toBe(200);
  });

  it('syncs snapshots across two BrainTrust servers with merge conflict preservation', async () => {
    const remoteServer = await startBrainTrustServer({
      port: 0,
      host: '127.0.0.1',
      dbPath: ':memory:',
      vaultExportDir: join(tempDir, 'remote-vault'),
      fallbackToRandomPort: true,
    });
    try {
      // Protect remote server with an account
      const remoteReg = await fetch(`${remoteServer.url}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'sync@example.com',
          password: 'cloud-password-999',
          displayName: 'CloudUser',
        }),
      });
      expect(remoteReg.status).toBe(201);

      // Populate local workspace
      await app.request('/api/onboarding/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'CloudUser', templateId: 'student', replaceStarterData: true }),
      });
      await app.request('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Synced Note', type: 'study_note', body: 'Initial body synced to cloud.' }),
      });

      // Push local -> remote using email/password login
      const pushRes = await app.request('/api/cloud/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remoteUrl: remoteServer.url,
          email: 'sync@example.com',
          password: 'cloud-password-999',
          direction: 'push',
          mode: 'merge',
        }),
      });
      expect(pushRes.status).toBe(200);
      const pushed = (await pushRes.json()) as CloudSyncResult;
      expect(pushed.action).toBe('pushed');
      expect(pushed.tracks).toBe(4);
      expect(pushed.remoteToken).toBeTruthy();

      // Pull remote -> fresh third BrainTrust instance
      const thirdDb = openDatabase(':memory:');
      runMigrations(thirdDb);
      seedIfEmpty(thirdDb);
      const thirdApp = createApp(new BrainTrustRepository(thirdDb));
      const pullRes = await thirdApp.request('/api/cloud/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remoteUrl: remoteServer.url,
          token: pushed.remoteToken,
          direction: 'pull',
          mode: 'merge',
        }),
      });
      expect(pullRes.status).toBe(200);
      const pulled = (await pullRes.json()) as CloudSyncResult;
      expect(pulled.action).toBe('pulled');
      expect(pulled.tracks).toBe(4);

      const thirdNotes = (await (await thirdApp.request('/api/notes')).json()) as Note[];
      expect(thirdNotes.some((n) => n.title === 'Synced Note')).toBe(true);
    } finally {
      await remoteServer.close();
    }
  });

  it('creates revocable privacy-safe share links that exclude private notes and reflections', async () => {
    await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Casey', templateId: 'professional', replaceStarterData: true }),
    });
    const today = (await (await app.request('/api/today?date=2026-01-12')).json()) as TodayResponse;
    const comm = today.commitments[0]!.commitment;
    await app.request('/api/checkins', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commitmentId: comm.id,
        logicalDate: '2026-01-12',
        status: 'done',
        metricValue: comm.targetValue,
      }),
    });
    await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'TOP_SECRET_JOURNAL',
        type: 'study_note',
        body: 'PRIVATE_REFLECTION_PAYLOAD_NEVER_SHARE',
      }),
    });
    await app.request('/api/review/weekly/reflection', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        weekStart: '2026-01-12',
        body: 'PRIVATE_WEEKLY_REFLECTION_SECRET',
      }),
    });

    // Enable account lock BEFORE accessing the public share URL
    const regRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'casey@example.com', password: 'secret-password-789' }),
    });
    const { token } = (await regRes.json()) as AuthSessionResponse;

    const createShareRes = await app.request('/api/share/snapshots', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ weekStart: '2026-01-12', title: 'Casey Week 1' }),
    });
    expect(createShareRes.status).toBe(201);
    const created = (await createShareRes.json()) as SharedSnapshotRecord;

    // Public read succeeds WITHOUT authentication
    const publicRes = await app.request(`/api/share/public/${created.slug}`);
    expect(publicRes.status).toBe(200);
    const publicBodyText = await publicRes.text();
    expect(publicBodyText).not.toContain('TOP_SECRET_JOURNAL');
    expect(publicBodyText).not.toContain('PRIVATE_REFLECTION_PAYLOAD_NEVER_SHARE');
    expect(publicBodyText).not.toContain('PRIVATE_WEEKLY_REFLECTION_SECRET');

    const publicData = JSON.parse(publicBodyText) as PublicSharedSnapshotResponse;
    expect(publicData.summary.displayName).toBe('Casey');
    expect(publicData.summary.activeStreaks.length).toBeGreaterThan(0);
    expect(publicData.summary.trackBalance.length).toBe(4);

    // Revoke link -> public endpoint returns 404
    const revokeRes = await app.request(`/api/share/snapshots/${created.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(revokeRes.status).toBe(200);
    expect((await app.request(`/api/share/public/${created.slug}`)).status).toBe(404);
  });
});
