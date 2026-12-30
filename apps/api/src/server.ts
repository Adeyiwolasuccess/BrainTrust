import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { serve, type ServerType } from '@hono/node-server';
import { createApp } from './app.js';
import { openDatabase } from './db/connection.js';
import { runMigrations } from './db/migrations.js';
import { BrainTrustRepository } from './db/repository.js';
import { seedIfEmpty } from './db/seed.js';
import { VaultSyncController } from './db/vaultWatcher.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

export interface StartBrainTrustServerOptions {
  port: number;
  host?: string;
  dbPath: string;
  vaultExportDir: string;
  webDistDir?: string;
  fallbackToRandomPort?: boolean;
}

export interface RunningBrainTrustServer {
  server: ServerType;
  port: number;
  host: string;
  url: string;
  close: () => Promise<void>;
}

function attachStaticWebHandler(app: ReturnType<typeof createApp>, webDistDir: string): void {
  const resolvedRoot = resolve(webDistDir);
  const indexHtmlPath = resolve(resolvedRoot, 'index.html');

  app.get('*', (c) => {
    const reqPath = c.req.path;
    if (reqPath.startsWith('/api/')) {
      return c.json({ error: 'Not found' }, 404);
    }

    const relativePath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const candidatePath = resolve(resolvedRoot, relativePath);
    const isInsideRoot =
      candidatePath === resolvedRoot || candidatePath.startsWith(`${resolvedRoot}${sep}`);

    if (isInsideRoot && existsSync(candidatePath) && statSync(candidatePath).isFile()) {
      const ext = extname(candidatePath).toLowerCase();
      const body = readFileSync(candidatePath);
      return c.body(body, 200, {
        'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
      });
    }

    // SPA fallback for client routes (e.g., /, /?mini=1)
    if (existsSync(indexHtmlPath)) {
      const html = readFileSync(indexHtmlPath);
      return c.body(html, 200, {
        'Content-Type': 'text/html; charset=utf-8',
      });
    }

    return c.text('BrainTrust web bundle not found.', 404);
  });
}

export function createBrainTrustAppWithStatic(
  repo: BrainTrustRepository,
  options: { vaultExportDir: string; webDistDir?: string; vaultController?: VaultSyncController; backupDir?: string },
) {
  const app = createApp(repo, {
    vaultExportDir: options.vaultExportDir,
    vaultController: options.vaultController,
    backupDir: options.backupDir,
  });
  if (options.webDistDir) {
    attachStaticWebHandler(app, options.webDistDir);
  }
  return app;
}

function listenOnce(
  fetchHandler: ReturnType<typeof createApp>['fetch'],
  port: number,
  host: string,
): Promise<{ server: ServerType; port: number }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = serve(
      { fetch: fetchHandler, port, hostname: host },
      (info) => {
        server.off('error', onError);
        resolvePromise({ server, port: info.port });
      },
    );
    const onError = (err: NodeJS.ErrnoException) => {
      rejectPromise(err);
    };
    server.once('error', onError);
  });
}

export async function startBrainTrustServer(
  options: StartBrainTrustServerOptions,
): Promise<RunningBrainTrustServer> {
  const host = options.host ?? '127.0.0.1';
  const db = openDatabase(options.dbPath);
  runMigrations(db);
  seedIfEmpty(db);

  const repo = new BrainTrustRepository(db);
  const vaultController = new VaultSyncController(repo, options.vaultExportDir);
  if (repo.getSettings().autoVaultSync) {
    vaultController.reconfigure();
  }
  const app = createBrainTrustAppWithStatic(repo, {
    vaultExportDir: options.vaultExportDir,
    webDistDir: options.webDistDir,
    vaultController,
    backupDir: options.dbPath === ':memory:' ? undefined : resolve(dirname(options.dbPath), 'backups'),
  });

  let bound: { server: ServerType; port: number };
  try {
    bound = await listenOnce(app.fetch, options.port, host);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (options.fallbackToRandomPort && code === 'EADDRINUSE' && options.port !== 0) {
      bound = await listenOnce(app.fetch, 0, host);
    } else {
      vaultController.close();
      db.close();
      throw err;
    }
  }

  const url = `http://${host}:${bound.port}`;
  let closed = false;

  const close = async () => {
    if (closed) return;
    closed = true;
    vaultController.close();
    await new Promise<void>((res) => {
      bound.server.close(() => res());
    });
    try {
      db.close();
    } catch {
      // ignore close errors
    }
  };

  return {
    server: bound.server,
    port: bound.port,
    host,
    url,
    close,
  };
}
