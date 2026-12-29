import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBrainTrustServer } from './server.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(currentDir, '..', '..', '..');
const dbPath = process.env.BRAINTRUST_DB_PATH ?? resolve(currentDir, '..', 'data', 'braintrust.db');
const vaultExportDir = process.env.VAULT_EXPORT_DIR ?? resolve(repoRoot, 'exports', 'vault');
const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';

startBrainTrustServer({ port, host, dbPath, vaultExportDir })
  .then((running) => {
    console.log(`BrainTrust API running at ${running.url} (db: ${dbPath})`);
  })
  .catch((err) => {
    console.error('Failed to start BrainTrust API:', err);
    process.exit(1);
  });
