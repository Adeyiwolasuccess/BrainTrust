import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import electron, {
  type BrowserWindow as ElectronBrowserWindow,
  type Tray as ElectronTray,
} from 'electron';
import electronUpdater from 'electron-updater';
import { startBrainTrustServer, type RunningBrainTrustServer } from '@braintrust/api';
import type { DesktopUpdateState } from '@braintrust/shared';

const { autoUpdater } = electronUpdater;

const {
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  app,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = electron;

const distDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(distDir, '..', '..', '..');
const isDevMode = Boolean(process.env.BRAINTRUST_DEV_URL);
const smokeMsRaw = process.env.BRAINTRUST_DESKTOP_SMOKE_MS;
const smokeMs = smokeMsRaw ? Number(smokeMsRaw) : 0;

const ZOOM_STEPS = [0.8, 0.9, 1.0, 1.1, 1.25, 1.4, 1.5] as const;
const MIN_ZOOM = 0.8;
const MAX_ZOOM = 1.5;
const GITHUB_REPO_URL = 'https://github.com/Adeyiwolasuccess/BrainTrust';
const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;

let mainWindow: ElectronBrowserWindow | null = null;
let miniWindow: ElectronBrowserWindow | null = null;
let tray: ElectronTray | null = null;
let runningServer: RunningBrainTrustServer | null = null;
let baseUrl = '';
let dataDir = '';
let isQuitting = false;
let shownTrayHint = false;
let currentZoomFactor = 1.0;
let updateState: DesktopUpdateState = {
  status: 'idle',
  currentVersion: app.getVersion(),
  availableVersion: null,
  downloadPercent: null,
  releaseUrl: GITHUB_RELEASES_URL,
  canAutoInstall: app.isPackaged,
  message: null,
  checkedAt: null,
};

const iconPath = resolve(distDir, 'icon.png');
const trayIconPath = resolve(distDir, 'tray-icon.png');
const preloadPath = resolve(distDir, 'preload.cjs');

// Ensure crisp Windows AppUserModelId for notifications
if (process.platform === 'win32') {
  app.setAppUserModelId('com.braintrust.desktop');
}

function prefsFilePath(): string {
  return join(dataDir || app.getPath('userData'), 'window-prefs.json');
}

function clampZoom(factor: number): number {
  if (!Number.isFinite(factor)) return 1.0;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, factor)) * 100) / 100;
}

function loadSavedZoomFactor(): number {
  try {
    const file = prefsFilePath();
    if (!existsSync(file)) return 1.0;
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { zoomFactor?: number };
    return clampZoom(raw.zoomFactor ?? 1.0);
  } catch {
    return 1.0;
  }
}

function saveZoomFactor(factor: number): void {
  try {
    const file = prefsFilePath();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ zoomFactor: clampZoom(factor) }, null, 2), 'utf8');
  } catch {
    // ignore preference write failures
  }
}

function applyZoomFactor(target: ElectronBrowserWindow | null, nextFactor: number, persist = true): number {
  const clamped = clampZoom(nextFactor);
  currentZoomFactor = clamped;
  if (target && !target.isDestroyed()) {
    target.webContents.setZoomFactor(clamped);
    target.webContents.send('braintrust:zoom-changed', clamped);
  }
  if (persist) {
    saveZoomFactor(clamped);
  }
  return clamped;
}

function stepZoom(direction: 1 | -1): number {
  const base = currentZoomFactor;
  if (direction === 1) {
    const next = ZOOM_STEPS.find((step) => step > base + 0.005) ?? MAX_ZOOM;
    return applyZoomFactor(mainWindow, next, true);
  }
  const lower = [...ZOOM_STEPS].reverse().find((step) => step < base - 0.005) ?? MIN_ZOOM;
  return applyZoomFactor(mainWindow, lower, true);
}

function sendToMain(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function setUpdateState(patch: Partial<DesktopUpdateState>): DesktopUpdateState {
  updateState = { ...updateState, ...patch };
  sendToMain('braintrust:updater-changed', updateState);
  return updateState;
}

function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v.replace(/^v/i, '').split('-')[0]!.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function isNoReleaseError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /404|no published versions|cannot find latest\.yml/i.test(msg);
}

function setupAutoUpdater(): void {
  if (smokeMs > 0 || !app.isPackaged) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  autoUpdater.on('checking-for-update', () => {
    setUpdateState({ status: 'checking', message: null, checkedAt: new Date().toISOString() });
  });
  autoUpdater.on('update-available', (info) => {
    setUpdateState({
      status: 'available',
      availableVersion: info.version,
      downloadPercent: null,
      canAutoInstall: true,
      message: null,
      checkedAt: new Date().toISOString(),
    });
  });
  autoUpdater.on('update-not-available', () => {
    setUpdateState({
      status: 'not-available',
      availableVersion: null,
      downloadPercent: null,
      message: 'BrainTrust is up to date.',
      checkedAt: new Date().toISOString(),
    });
  });
  autoUpdater.on('download-progress', (prog) => {
    setUpdateState({
      status: 'downloading',
      downloadPercent: Math.round(prog.percent),
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    setUpdateState({
      status: 'downloaded',
      availableVersion: info.version,
      downloadPercent: 100,
      message: 'Update downloaded — restart to install.',
    });
  });
  autoUpdater.on('error', (err) => {
    if (isNoReleaseError(err)) {
      setUpdateState({
        status: 'not-available',
        availableVersion: null,
        downloadPercent: null,
        message: 'BrainTrust is up to date (no newer release published yet).',
        checkedAt: new Date().toISOString(),
      });
      return;
    }
    setUpdateState({
      status: 'error',
      downloadPercent: null,
      message: 'Could not check for updates right now.',
      checkedAt: new Date().toISOString(),
    });
  });
}

async function checkForDesktopUpdates(): Promise<DesktopUpdateState> {
  if (smokeMs > 0) return updateState;
  if (app.isPackaged) {
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      if (isNoReleaseError(err)) {
        return setUpdateState({
          status: 'not-available',
          availableVersion: null,
          downloadPercent: null,
          message: 'BrainTrust is up to date (no newer release published yet).',
          checkedAt: new Date().toISOString(),
        });
      }
      return setUpdateState({
        status: 'error',
        downloadPercent: null,
        message: 'Could not check for updates right now.',
        checkedAt: new Date().toISOString(),
      });
    }
    return updateState;
  }

  setUpdateState({ status: 'checking', message: null, checkedAt: new Date().toISOString() });
  try {
    const res = await fetch('https://api.github.com/repos/Adeyiwolasuccess/BrainTrust/releases/latest', {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'BrainTrust-Desktop',
      },
    });
    if (res.status === 404) {
      return setUpdateState({
        status: 'not-available',
        availableVersion: null,
        downloadPercent: null,
        message: 'No public release published yet.',
        checkedAt: new Date().toISOString(),
      });
    }
    if (!res.ok) {
      return setUpdateState({
        status: 'error',
        message: 'Could not check for updates right now.',
        checkedAt: new Date().toISOString(),
      });
    }
    const data = (await res.json()) as { tag_name?: string; html_url?: string };
    const tag = data.tag_name ?? '';
    if (tag && compareSemver(tag, app.getVersion()) > 0) {
      return setUpdateState({
        status: 'available',
        availableVersion: tag.replace(/^v/i, ''),
        downloadPercent: null,
        releaseUrl: data.html_url || GITHUB_RELEASES_URL,
        canAutoInstall: false,
        message: 'Dev build — open GitHub Releases to download installer.',
        checkedAt: new Date().toISOString(),
      });
    }
    return setUpdateState({
      status: 'not-available',
      availableVersion: null,
      downloadPercent: null,
      message: 'BrainTrust is up to date.',
      checkedAt: new Date().toISOString(),
    });
  } catch {
    return setUpdateState({
      status: 'error',
      message: 'Could not check for updates right now.',
      checkedAt: new Date().toISOString(),
    });
  }
}

async function downloadDesktopUpdate(): Promise<DesktopUpdateState> {
  if (!app.isPackaged) {
    await shell.openExternal(updateState.releaseUrl);
    return updateState;
  }
  setUpdateState({ status: 'downloading', downloadPercent: 0, message: null });
  try {
    await autoUpdater.downloadUpdate();
  } catch {
    setUpdateState({
      status: 'error',
      downloadPercent: null,
      message: 'Failed to download update.',
    });
  }
  return updateState;
}

function installDesktopUpdate(): boolean {
  if (app.isPackaged && updateState.status === 'downloaded') {
    isQuitting = true;
    autoUpdater.quitAndInstall(false, true);
    return true;
  }
  return false;
}

function focusOrShowMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function notifyMiniChanged(isOpen: boolean): void {
  sendToMain('braintrust:mini-changed', isOpen);
}

function createOrFocusMiniWindow(): void {
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.show();
    miniWindow.focus();
    return;
  }

  const workArea = screen.getPrimaryDisplay().workArea;
  const width = 368;
  const height = 264;
  const x = Math.max(workArea.x + 12, workArea.x + workArea.width - width - 20);
  const y = Math.max(workArea.y + 12, workArea.y + workArea.height - height - 20);

  miniWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    resizable: false,
    maximizable: false,
    minimizable: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    backgroundColor: '#0B0D10',
    title: 'BrainTrust — Mini Timer',
    icon: iconPath,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  miniWindow.setAlwaysOnTop(true, 'floating');
  miniWindow.setMenuBarVisibility(false);

  void miniWindow.loadURL(`${baseUrl}/?mini=1`);

  miniWindow.on('closed', () => {
    miniWindow = null;
    notifyMiniChanged(false);
  });

  notifyMiniChanged(true);
}

function closeMiniWindow(): void {
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.close();
  }
  miniWindow = null;
  notifyMiniChanged(false);
}

function toggleMiniWindow(): boolean {
  if (miniWindow && !miniWindow.isDestroyed()) {
    closeMiniWindow();
    return false;
  }
  createOrFocusMiniWindow();
  return true;
}

function showDesktopNotification(title: string, body: string): void {
  if (!Notification.isSupported()) return;
  try {
    const notification = new Notification({
      title,
      body,
      icon: iconPath,
      silent: false,
    });
    notification.on('click', () => focusOrShowMainWindow());
    notification.show();
  } catch {
    // ignore OS notification restrictions
  }
}

function createApplicationMenu(): void {
  const menu = Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { label: 'Quick Capture', accelerator: 'CommandOrControl+K', click: () => sendToMain('braintrust:open-quick-capture') },
        { type: 'separator' },
        {
          label: 'Quit',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Zoom In', click: () => { stepZoom(1); } },
        { label: 'Zoom Out', click: () => { stepZoom(-1); } },
        { label: 'Reset Zoom', click: () => { applyZoomFactor(mainWindow, 1.0, true); } },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: () => {
            focusOrShowMainWindow();
            void checkForDesktopUpdates();
          },
        },
        {
          label: 'GitHub Repository',
          click: () => {
            void shell.openExternal(GITHUB_REPO_URL);
          },
        },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

function createMainWindow(): void {
  currentZoomFactor = loadSavedZoomFactor();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 820,
    minHeight: 580,
    autoHideMenuBar: true,
    backgroundColor: '#0B0D10',
    title: 'BrainTrust',
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Disable accidental pinch-zoom drift while keeping crisp layout zoom controlled explicitly
  void mainWindow.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});

  const restoreZoom = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(currentZoomFactor);
      mainWindow.webContents.send('braintrust:zoom-changed', currentZoomFactor);
    }
  };
  mainWindow.webContents.on('dom-ready', restoreZoom);
  mainWindow.webContents.on('did-finish-load', restoreZoom);

  // Explicit zoom shortcut handler covering Ctrl+, Ctrl=, Ctrl-, Ctrl0 and all Numpad equivalents
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.alt || (!input.control && !input.meta)) return;

    const isZoomIn =
      input.key === '+' ||
      input.key === '=' ||
      input.code === 'Equal' ||
      input.code === 'NumpadAdd';
    const isZoomOut =
      input.key === '-' ||
      input.key === '_' ||
      input.code === 'Minus' ||
      input.code === 'NumpadSubtract';
    const isZoomReset =
      input.key === '0' ||
      input.code === 'Digit0' ||
      input.code === 'Numpad0';

    if (isZoomIn) {
      event.preventDefault();
      stepZoom(1);
    } else if (isZoomOut) {
      event.preventDefault();
      stepZoom(-1);
    } else if (isZoomReset) {
      event.preventDefault();
      applyZoomFactor(mainWindow, 1.0, true);
    }
  });

  mainWindow.once('ready-to-show', () => {
    restoreZoom();
    if (!smokeMs) {
      mainWindow?.show();
    }
  });

  // Route external links to default OS browser while keeping same-origin exports working
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(baseUrl)) {
      return { action: 'allow' };
    }
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && !smokeMs) {
      event.preventDefault();
      mainWindow?.hide();
      if (!shownTrayHint) {
        shownTrayHint = true;
        showDesktopNotification(
          'BrainTrust is still running',
          'Minimized to your System Tray so your timer stays active. Right-click the tray icon to Quit.',
        );
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(baseUrl);
}

function createSystemTray(): void {
  if (smokeMs > 0) return;
  const img = nativeImage.createFromPath(trayIconPath);
  tray = new Tray(img);
  tray.setToolTip('BrainTrust');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open BrainTrust',
      click: () => focusOrShowMainWindow(),
    },
    {
      label: 'Toggle Mini Timer (Ctrl+Shift+P)',
      click: () => toggleMiniWindow(),
    },
    {
      label: 'Quick Capture (Ctrl+Shift+Space)',
      click: () => {
        focusOrShowMainWindow();
        sendToMain('braintrust:open-quick-capture');
      },
    },
    { type: 'separator' },
    {
      label: 'Open Data Folder',
      click: () => {
        if (dataDir) void shell.openPath(dataDir);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit BrainTrust',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => focusOrShowMainWindow());
}

function registerGlobalShortcuts(): void {
  if (smokeMs > 0) return;
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    focusOrShowMainWindow();
    sendToMain('braintrust:open-quick-capture');
  });
  globalShortcut.register('CommandOrControl+Shift+P', () => {
    toggleMiniWindow();
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('braintrust:mini:open', () => {
    createOrFocusMiniWindow();
    return true;
  });
  ipcMain.handle('braintrust:mini:close', () => {
    closeMiniWindow();
    return false;
  });
  ipcMain.handle('braintrust:mini:toggle', () => toggleMiniWindow());
  ipcMain.handle('braintrust:mini:is-open', () => Boolean(miniWindow && !miniWindow.isDestroyed()));
  ipcMain.handle('braintrust:main:focus', () => {
    focusOrShowMainWindow();
    return true;
  });
  ipcMain.handle('braintrust:zoom:get', () => currentZoomFactor);
  ipcMain.handle('braintrust:zoom:set', (_event, factor: number) => applyZoomFactor(mainWindow, Number(factor), true));
  ipcMain.handle('braintrust:zoom:reset', () => applyZoomFactor(mainWindow, 1.0, true));
  ipcMain.handle('braintrust:data:open', async () => {
    if (!dataDir) return false;
    mkdirSync(dataDir, { recursive: true });
    await shell.openPath(dataDir);
    return true;
  });
  ipcMain.handle('braintrust:dialog:pick-dir', async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const result = parent
      ? await dialog.showOpenDialog(parent, {
          properties: ['openDirectory', 'createDirectory'],
          title: 'Select Markdown Sync Folder',
        })
      : await dialog.showOpenDialog({
          properties: ['openDirectory', 'createDirectory'],
          title: 'Select Markdown Sync Folder',
        });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0] ?? null;
  });
  ipcMain.handle('braintrust:autolaunch:get', () => {
    const supported = process.platform === 'win32' && app.isPackaged;
    if (!supported) return { supported: false, enabled: false };
    const status = app.getLoginItemSettings();
    return { supported: true, enabled: Boolean(status.openAtLogin) };
  });
  ipcMain.handle('braintrust:autolaunch:set', (_event, enabled: boolean) => {
    const supported = process.platform === 'win32' && app.isPackaged;
    if (!supported) return { supported: false, enabled: false };
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    const status = app.getLoginItemSettings();
    return { supported: true, enabled: Boolean(status.openAtLogin) };
  });
  ipcMain.handle('braintrust:notify', (_event, payload: { title?: string; body?: string }) => {
    showDesktopNotification(payload?.title ?? 'BrainTrust', payload?.body ?? '');
    return true;
  });
  ipcMain.handle('braintrust:updater:get', () => updateState);
  ipcMain.handle('braintrust:updater:check', () => checkForDesktopUpdates());
  ipcMain.handle('braintrust:updater:download', () => downloadDesktopUpdate());
  ipcMain.handle('braintrust:updater:install', () => installDesktopUpdate());
  ipcMain.handle('braintrust:shell:open-external', (_event, url: string) => {
    if (typeof url === 'string' && /^https:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return true;
  });
}

async function bootstrap(): Promise<void> {
  if (isDevMode) {
    baseUrl = process.env.BRAINTRUST_DEV_URL!;
    dataDir = resolve(repoRoot, 'apps', 'api', 'data');
  } else {
    const usePackagedPaths = app.isPackaged;
    const overrideDb = process.env.BRAINTRUST_DB_PATH;
    const dbPath = overrideDb
      ? resolve(overrideDb)
      : usePackagedPaths
        ? join(app.getPath('userData'), 'braintrust.db')
        : resolve(repoRoot, 'apps', 'api', 'data', 'braintrust.db');
    dataDir = dirname(dbPath);
    const vaultExportDir = usePackagedPaths
      ? join(app.getPath('documents'), 'BrainTrustVault')
      : resolve(repoRoot, 'exports', 'vault');

    runningServer = await startBrainTrustServer({
      port: smokeMs > 0 ? 0 : 34731,
      host: '127.0.0.1',
      dbPath,
      vaultExportDir,
      webDistDir: resolve(distDir, 'web'),
      fallbackToRandomPort: true,
    });
    baseUrl = runningServer.url;
  }

  createApplicationMenu();
  registerIpcHandlers();
  createMainWindow();
  setupAutoUpdater();
  createSystemTray();
  registerGlobalShortcuts();

  if (smokeMs > 0) {
    const waitTimer = setTimeout(async () => {
      console.log(`DESKTOP_SMOKE_OK ${baseUrl}`);
      isQuitting = true;
      try {
        if (runningServer) {
          await runningServer.close();
          runningServer = null;
        }
      } catch {
        // ignore close error
      }
      app.exit(0);
    }, smokeMs);
    mainWindow?.webContents.once('did-fail-load', (_e, code, desc) => {
      clearTimeout(waitTimer);
      console.error(`DESKTOP_SMOKE_FAIL ${code} ${desc}`);
      isQuitting = true;
      app.exit(1);
    });
  }
}

const gotSingleLock = smokeMs > 0 ? true : app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    focusOrShowMainWindow();
  });

  app.whenReady().then(() => {
    bootstrap().catch((err) => {
      console.error('[braintrust-desktop] Fatal startup error:', err);
      app.exit(1);
    });
  });

  app.on('window-all-closed', () => {
    if (isQuitting || smokeMs > 0) {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (runningServer) {
      void runningServer.close();
      runningServer = null;
    }
  });
}
