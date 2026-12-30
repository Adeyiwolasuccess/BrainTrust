import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApplyOnboardingResponse,
  CompleteFocusSessionResponse,
  Flashcard,
  FocusSession,
  HabitTrendsResponse,
  LocalMusicLibraryResponse,
  MusicPreset,
  Note,
  NoteGraphResponse,
  NoteWithBacklinks,
  QuickCaptureResponse,
  SavedSearch,
  TodayResponse,
  UpdateNoteResponse,
  VaultSyncResult,
  VaultWatcherStatus,
  WeeklyReviewResponse,
} from '@braintrust/shared';
import { createApp } from '../app.js';
import { createBrainTrustAppWithStatic } from '../server.js';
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
    vaultController = new VaultSyncController(repo, vaultDir);
    app = createApp(repo, { vaultExportDir: vaultDir, vaultController });
  });

  afterEach(() => {
    vaultController.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('seeds 4 universal starter tracks and returns today snapshot', async () => {
    const res = await app.request('/api/today?date=2027-01-04');
    expect(res.status).toBe(200);
    const data = (await res.json()) as TodayResponse;
    expect(data.tracks.map((t) => t.name)).toEqual([
      'Deep Work',
      'Learning & Craft',
      'Writing & Ideas',
      'Health & Recharge',
    ]);
    expect(data.commitments.length).toBe(4);
    expect(data.dailyNote.type).toBe('daily_note');
    expect(data.settings.dayRolloverHour).toBe(3);
    expect(data.settings.onboardingCompleted).toBe(false);
    expect(data.settings.accentColor).toBe('emerald');
    expect(data.settings.uiDensity).toBe('comfortable');
  });

  it('starts and completes a Pomodoro session, auto-crediting commitment minutes and Daily Note', async () => {
    const todayRes = await app.request('/api/today?date=2027-01-04');
    const today = (await todayRes.json()) as TodayResponse;
    const learn = today.commitments.find((c) => c.track.name === 'Learning & Craft')!;

    const startRes = await app.request('/api/focus-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackId: learn.track.id,
        commitmentId: learn.commitment.id,
        logicalDate: '2027-01-04',
        intention: 'Finish practice notebook',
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
    // 30m >= 15m floor and < 45m target -> partial!
    expect(completed.creditedCheckIn?.status).toBe('partial');
    expect(completed.creditedCheckIn?.metricValue).toBe(30);
    expect(completed.dailyNote.body).toContain('Finish practice notebook');
    expect(completed.dailyNote.body).toContain('+5m flow');
  });

  it('captures parked thoughts to Notes + Daily Note and optionally credits Writing words', async () => {
    const todayRes = await app.request('/api/today?date=2027-01-04');
    const today = (await todayRes.json()) as TodayResponse;
    const writingTrack = today.tracks.find((t) => t.name === 'Writing & Ideas')!;

    const captureRes = await app.request('/api/notes/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logicalDate: '2027-01-04',
        text: 'Draft opening paragraph about why learning systems thinking helps CS and writing equally well.',
        trackId: writingTrack.id,
        source: 'parking_lot',
        creditWritingWords: true,
      }),
    });
    expect(captureRes.status).toBe(201);
    const captured = (await captureRes.json()) as QuickCaptureResponse;
    expect(captured.note.type).toBe('capture');
    expect(captured.creditedWords).toBeGreaterThan(10);
    expect(captured.dailyNote.body).toContain('systems thinking');

    const afterToday = (await (await app.request('/api/today?date=2027-01-04')).json()) as TodayResponse;
    expect(afterToday.summary.wordsLogged).toBe(captured.creditedWords);
  });

  it('indexes wikilinks for backlinks and handles FTS5 punctuation safely', async () => {
    const targetRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Gradient Boosting Notes',
        type: 'study_note',
        body: 'Core ideas for C++ vs Python tree libraries in 2027-01.',
        tags: ['ds', 'ml'],
      }),
    });
    const target = (await targetRes.json()) as Note;

    const sourceRes = await app.request('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'DS Project Plan',
        type: 'study_note',
        body: 'Compare baselines against [[Gradient Boosting Notes|XGBoost]] carefully.',
        tags: ['ds'],
      }),
    });
    expect(sourceRes.status).toBe(201);

    const detailRes = await app.request(`/api/notes/${target.id}`);
    const detail = (await detailRes.json()) as NoteWithBacklinks;
    expect(detail.backlinks.map((b) => b.title)).toEqual(['DS Project Plan']);
    expect(detail.backlinks[0]?.snippet).toContain('Gradient Boosting Notes');

    // Search with tricky punctuation that would break unsanitized FTS5
    for (const q of ['C++', '2027-01', 'boosting', 'foo*bar (test)']) {
      const searchRes = await app.request(`/api/notes?q=${encodeURIComponent(q)}`);
      expect(searchRes.status).toBe(200);
    }
    const found = (await (await app.request('/api/notes?q=C%2B%2B')).json()) as Note[];
    expect(found.some((n) => n.id === target.id)).toBe(true);
  });

  it('computes Weekly Review track balance, friction tags, and exports JSON/CSV/vault', async () => {
    const today = (await (await app.request('/api/today?date=2027-01-04')).json()) as TodayResponse;
    const deepWork = today.commitments.find((c) => c.track.name === 'Deep Work')!;

    await app.request('/api/checkins', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commitmentId: deepWork.commitment.id,
        logicalDate: '2027-01-04',
        status: 'skipped',
        metricValue: 0,
        frictionTag: 'cs_crunch',
        note: 'Deadline week took over',
      }),
    });

    const reviewRes = await app.request('/api/review/weekly?weekStart=2027-01-04');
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
    const welcomeFile = readFileSync(join(vaultJson.vaultDir, 'notes', 'welcome-to-braintrust.md'), 'utf8');
    expect(welcomeFile).toContain('title: Welcome to BrainTrust');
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

  it('supports Writing Studio word-delta crediting, saved searches, and idempotent two-way vault sync', async () => {
    // 1. Starter writing draft exists
    const draftsRes = await app.request('/api/notes?type=writing_draft');
    const drafts = (await draftsRes.json()) as Note[];
    expect(drafts.length).toBeGreaterThanOrEqual(1);
    const draft = drafts[0]!;
    expect(draft.writingStage).toBe('outline');

    // 2. Adding words with creditWordDelta credits only positive increases
    const expandedBody = `${draft.body}\n\nAdding ten brand new thoughtful words for this essay today.`;
    const updateRes = await app.request(`/api/notes/${draft.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: expandedBody, writingStage: 'draft', creditWordDelta: true }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as UpdateNoteResponse;
    expect(updated.writingStage).toBe('draft');
    expect(updated.creditedWordsDelta).toBeGreaterThanOrEqual(8);

    // Deleting words does NOT subtract credited words
    const shrinkRes = await app.request(`/api/notes/${draft.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Short edit.', creditWordDelta: true }),
    });
    const shrunk = (await shrinkRes.json()) as UpdateNoteResponse;
    expect(shrunk.creditedWordsDelta).toBe(0);

    // 3. Saved searches CRUD
    const createSearchRes = await app.request('/api/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Essays', query: 'systems', noteType: 'writing_draft', trackId: null }),
    });
    expect(createSearchRes.status).toBe(201);
    const createdSearch = (await createSearchRes.json()) as SavedSearch;
    const listSearches = (await (await app.request('/api/saved-searches')).json()) as SavedSearch[];
    expect(listSearches.some((s) => s.id === createdSearch.id)).toBe(true);
    const delSearchRes = await app.request(`/api/saved-searches/${createdSearch.id}`, { method: 'DELETE' });
    expect(delSearchRes.status).toBe(200);

    // 4. Two-way vault sync: export -> external edit + new note -> pull & import -> idempotent sync
    const syncDir = join(tempDir, 'obsidian-sync');
    const sync1 = (await (await app.request('/api/vault/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vaultDir: syncDir }),
    })).json()) as VaultSyncResult;
    expect(sync1.exported).toBeGreaterThanOrEqual(2);

    // Create a brand new external Obsidian note
    const externalNotePath = join(syncDir, 'External Idea.md');
    writeFileSync(externalNotePath, '# External Idea\nCreated straight inside Obsidian.', 'utf8');

    // Edit exported welcome note with newer mtime (+10s)
    const welcomePath = join(syncDir, 'notes', 'welcome-to-braintrust.md');
    expect(existsSync(welcomePath)).toBe(true);
    const oldWelcome = readFileSync(welcomePath, 'utf8');
    writeFileSync(welcomePath, `${oldWelcome}\nEdited from Obsidian!\n`, 'utf8');
    const future = new Date(Date.now() + 10_000);
    utimesSync(welcomePath, future, future);

    const sync2 = (await (await app.request('/api/vault/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vaultDir: syncDir }),
    })).json()) as VaultSyncResult;
    expect(sync2.imported).toBe(1);
    expect(sync2.pulled).toBe(1);

    // Verify immediate third sync converges to 0 mutations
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

  it('applies onboarding template/custom tracks safely and exposes live vault watcher status', async () => {
    // Apply engineer_maker template with displayName, accentColor, uiDensity
    const res1 = await app.request('/api/onboarding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Alex',
        templateId: 'engineer_maker',
        accentColor: 'emerald',
        uiDensity: 'compact',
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
    expect(onboarded.settings.theme).toBe('light');
    expect(onboarded.tracks.map((t) => t.name)).toEqual([
      'Building & Shipping',
      'Learning & R&D',
      'Writing & Logs',
    ]);

    // Log a real check-in, then confirm re-running onboarding never deletes user history
    const firstCommitment = onboarded.commitments[0]!;
    await app.request('/api/checkins', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commitmentId: firstCommitment.id,
        logicalDate: '2027-01-04',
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
    expect(afterReapply.tracks.length).toBe(3);

    // Enable live auto vault sync and check watcher status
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
      body: JSON.stringify({ rating: 'good', logicalDate: '2027-01-04' }),
    });
    expect(reviewRes.status).toBe(200);
    const reviewed = (await reviewRes.json()) as Flashcard;
    expect(reviewed.repetitions).toBe(1);
    expect(reviewed.intervalDays).toBe(1);
    expect(reviewed.dueDate).toBe('2027-01-05');

    const graphRes = await app.request('/api/notes/graph');
    expect(graphRes.status).toBe(200);
    const graph = (await graphRes.json()) as NoteGraphResponse;
    expect(graph.nodes.some((n) => n.id === note.id)).toBe(true);
    expect(graph.nodes.some((n) => n.type === 'unresolved' && n.title === 'Unresolved Future Topic')).toBe(true);
    expect(graph.edges.some((e) => e.sourceId === note.id && !e.resolved)).toBe(true);

    const trendsRes = await app.request('/api/review/trends?weeks=8&refDate=2027-01-04');
    expect(trendsRes.status).toBe(200);
    const trends = (await trendsRes.json()) as HabitTrendsResponse;
    expect(trends.weeks.length).toBe(8);
    expect(trends.heatmap.length).toBe(56);
  });

  it('manages Focus Music presets, scans local audio folder, streams HTTP 206 ranges, and blocks traversal', async () => {
    // 1. Presets CRUD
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

    // 2. Local music folder scan + 200 full + 206 range + traversal rejection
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
});
