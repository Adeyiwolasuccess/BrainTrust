import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(scriptDir, '..');
const repoRoot = resolve(desktopDir, '..', '..');
const distDir = resolve(desktopDir, 'dist');
const webDistSource = resolve(repoRoot, 'apps', 'web', 'dist');
const webDistTarget = resolve(distDir, 'web');

mkdirSync(distDir, { recursive: true });

await build({
  entryPoints: [resolve(desktopDir, 'src', 'main.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  outfile: resolve(distDir, 'main.mjs'),
  external: ['electron', 'node:sqlite'],
  banner: {
    js: "import { createRequire as __btCreateRequire } from 'node:module'; const require = __btCreateRequire(import.meta.url);",
  },
  sourcemap: true,
});

cpSync(resolve(desktopDir, 'src', 'preload.cjs'), resolve(distDir, 'preload.cjs'));

if (existsSync(webDistSource)) {
  rmSync(webDistTarget, { recursive: true, force: true });
  cpSync(webDistSource, webDistTarget, { recursive: true });
  console.log('[desktop-build] Bundled main.mjs, preload.cjs, and apps/web/dist -> dist/web');
} else {
  console.log('[desktop-build] Bundled main.mjs and preload.cjs (apps/web/dist not found yet)');
}
