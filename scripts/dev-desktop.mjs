import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function runStep(label, args) {
  console.log(`\x1b[36m[braintrust-desktop]\x1b[0m ${label}...`);
  const res = spawnSync(npmCmd, args, { cwd: rootDir, stdio: 'inherit', shell: isWin });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

runStep('Building @braintrust/shared', ['run', 'build', '-w', '@braintrust/shared']);
runStep('Building @braintrust/api', ['run', 'build', '-w', '@braintrust/api']);
runStep('Building @braintrust/desktop', ['run', 'build', '-w', '@braintrust/desktop']);

const children = [];
let shuttingDown = false;

function killAllAndExit(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.pid) continue;
    if (isWin) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  }
  process.exit(code);
}

function startNpm(label, args, extraEnv = {}) {
  const child = spawn(npmCmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
    env: { ...process.env, ...extraEnv },
  });
  children.push(child);
  child.on('exit', (code) => {
    if (label === 'electron' && !shuttingDown) {
      killAllAndExit(code ?? 0);
    }
  });
  return child;
}

async function waitForUrl(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

process.on('SIGINT', () => killAllAndExit(0));
process.on('SIGTERM', () => killAllAndExit(0));

startNpm('api', ['run', 'dev', '-w', '@braintrust/api']);
startNpm('web', ['run', 'dev', '-w', '@braintrust/web']);

await waitForUrl('http://127.0.0.1:5173');
console.log('\x1b[36m[braintrust-desktop]\x1b[0m Launching Electron shell...');
startNpm('electron', ['run', 'start', '-w', '@braintrust/desktop'], {
  BRAINTRUST_DEV_URL: 'http://127.0.0.1:5173',
});
