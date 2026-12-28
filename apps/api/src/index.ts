import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { openDatabase } from './db/connection.js';
import { runMigrations } from './db/migrations.js';
import { BrainTrustRepository } from './db/repository.js';
import { seedIfEmpty } from './db/seed.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(currentDir, '..', '..', '..');
const dbPath = process.env.BRAINTRUST_DB_PATH ?? resolve(currentDir, '..', 'data', 'braintrust.db');
const vaultExportDir = process.env.VAULT_EXPORT_DIR ?? resolve(repoRoot, 'exports', 'vault');
const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';

const db = openDatabase(dbPath);
runMigrations(db);
seedIfEmpty(db);

const repo = new BrainTrustRepository(db);
const app = createApp(repo, { vaultExportDir });

serve({ fetch: app.fetch, port, hostname: host }, (info) => {
  console.log(`BrainTrust API running at http://${info.address}:${info.port} (db: ${dbPath})`);
});
