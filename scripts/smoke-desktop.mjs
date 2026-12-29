import { spawn } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targetExeArg = process.argv[2];
const isWin = process.platform === 'win32';
const defaultElectron = isWin
  ? resolve(rootDir, 'node_modules', '.bin', 'electron.cmd')
  : resolve(rootDir, 'node_modules', '.bin', 'electron');

const command = targetExeArg ? resolve(rootDir, targetExeArg) : defaultElectron;
const args = targetExeArg ? [] : [resolve(rootDir, 'apps', 'desktop', 'dist', 'main.mjs')];

if (!existsSync(command)) {
  console.error(`[smoke-desktop] FAIL: executable not found at ${command}`);
  process.exit(1);
}

const tmpDb = join(tmpdir(), `bt-smoke-${Date.now()}-${Math.floor(Math.random() * 1e6)}.db`);

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
env.BRAINTRUST_DB_PATH = tmpDb;
env.BRAINTRUST_DESKTOP_SMOKE_MS = '2000';

// Clean any stray old 0-byte smoke logs if present
try {
  for (const name of readdirSync(tmpdir())) {
    if (name.startsWith('bt-smoke-v1-')) {
      rmSync(join(tmpdir(), name), { force: true });
    }
  }
} catch {
  // ignore cleanup errors
}

function cleanupDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      rmSync(`${tmpDb}${suffix}`, { force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

const TIMEOUT_MS = 15_000;
let stdout = '';
let stderr = '';
let finished = false;

console.log(`[smoke-desktop] Running ${command} ${args.join(' ')} (timeout ${TIMEOUT_MS}ms)...`);

const child = spawn(command, args, {
  cwd: rootDir,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
  shell: isWin && command.toLowerCase().endsWith('.cmd'),
});

const killTimer = setTimeout(() => {
  if (finished) return;
  finished = true;
  console.error(`[smoke-desktop] FAIL: timed out after ${TIMEOUT_MS}ms`);
  try {
    child.kill('SIGKILL');
  } catch {
    // ignore kill errors
  }
  cleanupDb();
  process.exit(1);
}, TIMEOUT_MS);

child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  stdout += chunk;
});

child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => {
  stderr += chunk;
});

child.on('error', (err) => {
  if (finished) return;
  finished = true;
  clearTimeout(killTimer);
  console.error(`[smoke-desktop] FAIL: spawn error: ${err.message}`);
  cleanupDb();
  process.exit(1);
});

child.on('close', (code) => {
  if (finished) return;
  finished = true;
  clearTimeout(killTimer);

  const hasMarker = stdout.includes('DESKTOP_SMOKE_OK');
  const dbExists = existsSync(tmpDb);

  if (stdout.trim()) process.stdout.write(`${stdout.trim()}\n`);
  if (stderr.trim()) process.stderr.write(`${stderr.trim()}\n`);

  cleanupDb();

  if (code === 0 && hasMarker && dbExists) {
    console.log('[smoke-desktop] PASS (exit=0, DESKTOP_SMOKE_OK, temp SQLite DB created)');
    process.exit(0);
  }

  console.error(
    `[smoke-desktop] FAIL (exit=${code}, hasMarker=${hasMarker}, dbExists=${dbExists})`,
  );
  process.exit(1);
});
