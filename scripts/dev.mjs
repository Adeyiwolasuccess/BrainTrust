import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

console.log('\x1b[36m[braintrust]\x1b[0m Building @braintrust/shared...');
const buildShared = spawnSync(npmCmd, ['run', 'build', '-w', '@braintrust/shared'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: isWin,
});

if (buildShared.status !== 0) {
  process.exit(buildShared.status ?? 1);
}

const children = [];

function startProcess(label, colorCode, args) {
  const child = spawn(npmCmd, args, {
    cwd: rootDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin,
    env: { ...process.env, FORCE_COLOR: '1' },
  });

  const prefix = `\x1b[${colorCode}m[${label}]\x1b[0m `;
  const forward = (stream, target) => {
    let buffer = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        target.write(`${prefix}${line}\n`);
      }
    });
    stream.on('end', () => {
      if (buffer.length > 0) {
        target.write(`${prefix}${buffer}\n`);
      }
    });
  };

  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);

  child.on('exit', (code) => {
    if (code !== null && code !== 0 && !shuttingDown) {
      console.error(`${prefix}exited with code ${code}`);
    }
  });

  children.push(child);
  return child;
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n\x1b[36m[braintrust]\x1b[0m Shutting down dev servers...');
  for (const child of children) {
    if (!child.pid) continue;
    if (isWin) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log('\x1b[36m[braintrust]\x1b[0m Starting API (http://localhost:3001) and Web (http://localhost:5173)...');
startProcess('api', '35', ['run', 'dev', '-w', '@braintrust/api']);
startProcess('web', '32', ['run', 'dev', '-w', '@braintrust/web']);
