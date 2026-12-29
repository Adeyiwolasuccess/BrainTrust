import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import electron from 'electron';

const { app, BrowserWindow } = electron;

const videoDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(videoDir, '..');
const manifestPath = resolve(videoDir, 'temp', 'vo_manifest.json');
let manifestDuration = 60.0;
if (existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (typeof manifest.duration === 'number' && manifest.duration > 0) {
      manifestDuration = manifest.duration;
    }
  } catch (err) {
    console.warn('[render] Could not parse vo_manifest.json, using 60.0s:', err);
  }
}

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = Number(process.env.VIDEO_FPS ?? 60);
const DURATION = Number(process.env.VIDEO_DURATION ?? manifestDuration);
const TOTAL_FRAMES = Math.round(FPS * DURATION);

const sceneUrl = pathToFileURL(resolve(videoDir, 'scene.html')).href;
const audioPath = process.env.VIDEO_AUDIO
  ? resolve(repoRoot, process.env.VIDEO_AUDIO)
  : resolve(videoDir, 'temp', 'soundtrack.wav');
const outputPath = process.env.VIDEO_OUTPUT
  ? resolve(repoRoot, process.env.VIDEO_OUTPUT)
  : resolve(repoRoot, 'BrainTrust-v0-Launch.mp4');
const ffmpegPath = process.env.FFMPEG_PATH;

if (!ffmpegPath || !existsSync(ffmpegPath)) {
  console.error('[render] Missing valid FFMPEG_PATH env var:', ffmpegPath);
  process.exit(1);
}
if (!existsSync(audioPath)) {
  console.error('[render] Missing soundtrack:', audioPath);
  process.exit(1);
}

// Enforce exact 1:1 pixel ratio regardless of Windows display DPI scaling
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-gpu-sandbox');

function writeWithBackpressure(stream, chunk) {
  return new Promise((res, rej) => {
    const ok = stream.write(chunk, (err) => {
      if (err) rej(err);
    });
    if (ok) res();
    else stream.once('drain', res);
  });
}

async function run() {
  await app.whenReady();

  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    useContentSize: true,
    show: false,
    frame: false,
    backgroundColor: '#090b11',
    webPreferences: {
      offscreen: true,
      backgroundThrottling: false,
      contextIsolation: true,
    },
  });

  win.setContentSize(WIDTH, HEIGHT);
  await win.loadURL(sceneUrl);

  // Wait for fonts & initial frame paint
  await win.webContents.executeJavaScript(`
    (async () => {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      window.renderAt(0);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return true;
    })()
  `);

  console.log(`[render] Encoding ${TOTAL_FRAMES} frames (${WIDTH}x${HEIGHT} @ ${FPS}fps) -> ${outputPath}`);

  const ffmpeg = spawn(
    ffmpegPath,
    [
      '-y',
      '-f', 'rawvideo',
      '-pix_fmt', 'bgra',
      '-s', `${WIDTH}x${HEIGHT}`,
      '-r', String(FPS),
      '-i', 'pipe:0',
      '-i', audioPath,
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      '-shortest',
      outputPath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );

  let ffmpegErr = '';
  ffmpeg.stderr.setEncoding('utf8');
  ffmpeg.stderr.on('data', (chunk) => {
    ffmpegErr += chunk;
  });

  const ffmpegDone = new Promise((res, rej) => {
    ffmpeg.on('close', (code) => {
      if (code === 0) res();
      else rej(new Error(`ffmpeg exited with code ${code}: ${ffmpegErr.slice(-1000)}`));
    });
    ffmpeg.on('error', rej);
  });

  const startedAt = Date.now();

  for (let frame = 0; frame < TOTAL_FRAMES; frame += 1) {
    const t = frame / FPS;
    await win.webContents.executeJavaScript(
      `window.renderAt(${t.toFixed(5)}); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
    let img = await win.webContents.capturePage();
    const size = img.getSize();
    if (size.width !== WIDTH || size.height !== HEIGHT) {
      img = img.resize({ width: WIDTH, height: HEIGHT, quality: 'best' });
    }
    const raw = img.toBitmap();
    await writeWithBackpressure(ffmpeg.stdin, raw);

    if (frame > 0 && frame % Math.round(FPS * 4) === 0) {
      const elapsed = (Date.now() - startedAt) / 1000;
      const pct = Math.round((frame / TOTAL_FRAMES) * 100);
      console.log(`[render] ${pct}% (${frame}/${TOTAL_FRAMES}) — ${elapsed.toFixed(1)}s elapsed`);
    }
  }

  ffmpeg.stdin.end();
  await ffmpegDone;

  const totalElapsed = (Date.now() - startedAt) / 1000;
  console.log(`[render] DONE in ${totalElapsed.toFixed(1)}s -> ${outputPath}`);

  win.destroy();
  app.quit();
}

run().catch((err) => {
  console.error('[render] FATAL:', err);
  app.exit(1);
});
