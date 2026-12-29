import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  CompleteFocusSessionResponse,
  FocusSession,
  Note,
  NoteWithBacklinks,
  QuickCaptureResponse,
  TodayResponse,
  WeeklyReviewResponse,
} from '@braintrust/shared';
import { createApp } from '../app.js';
import { createBrainTrustAppWithStatic } from '../server.js';
import { openDatabase } from '../db/connection.js';
import { runMigrations } from '../db/migrations.js';
import { BrainTrustRepository } from '../db/repository.js';
import { seedIfEmpty } from '../db/seed.js';

describe('BrainTrust API integration', () => {
  let tempDir: string;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'braintrust-test-'));
    const db = openDatabase(':memory:');
    runMigrations(db);
    seedIfEmpty(db);
    const repo = new BrainTrustRepository(db);
    app = createApp(repo, { vaultExportDir: join(tempDir, 'vault') });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('seeds 4 starter 2027 tracks and returns today snapshot', async () => {
    const res = await app.request('/api/today?date=2027-01-04');
    expect(res.status).toBe(200);
    const data = (await res.json()) as TodayResponse;
    expect(data.tracks.map((t) => t.name)).toEqual([
      'CS Degree (Y2)',
      'Data Science',
      'Writing',
      'Personal / Other',
    ]);
    expect(data.commitments.length).toBe(4);
    expect(data.dailyNote.type).toBe('daily_note');
    expect(data.settings.dayRolloverHour).toBe(3);
  });

  it('starts and completes a Pomodoro session, auto-crediting commitment minutes and Daily Note', async () => {
    const todayRes = await app.request('/api/today?date=2027-01-04');
    const today = (await todayRes.json()) as TodayResponse;
    const ds = today.commitments.find((c) => c.track.name === 'Data Science')!;

    const startRes = await app.request('/api/focus-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackId: ds.track.id,
        commitmentId: ds.commitment.id,
        logicalDate: '2027-01-04',
        intention: 'Finish Pandas EDA notebook',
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
        reflection: 'Cleaned missing values cleanly.',
      }),
    });
    expect(completeRes.status).toBe(200);
    const completed = (await completeRes.json()) as CompleteFocusSessionResponse;

    expect(completed.creditedCheckIn).not.toBeNull();
    // 30m >= 15m floor and < 50m target -> partial!
    expect(completed.creditedCheckIn?.status).toBe('partial');
    expect(completed.creditedCheckIn?.metricValue).toBe(30);
    expect(completed.dailyNote.body).toContain('Finish Pandas EDA notebook');
    expect(completed.dailyNote.body).toContain('+5m flow');
  });

  it('captures parked thoughts to Notes + Daily Note and optionally credits Writing words', async () => {
    const todayRes = await app.request('/api/today?date=2027-01-04');
    const today = (await todayRes.json()) as TodayResponse;
    const writingTrack = today.tracks.find((t) => t.name === 'Writing')!;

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
    const cs = today.commitments.find((c) => c.track.name === 'CS Degree (Y2)')!;

    await app.request('/api/checkins', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commitmentId: cs.commitment.id,
        logicalDate: '2027-01-04',
        status: 'skipped',
        metricValue: 0,
        frictionTag: 'cs_crunch',
        note: 'Midterm prep took over',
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
    const welcomeFile = readFileSync(join(vaultJson.vaultDir, 'notes', 'welcome-to-braintrust-2027.md'), 'utf8');
    expect(welcomeFile).toContain('title: Welcome to BrainTrust (2027)');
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
});
