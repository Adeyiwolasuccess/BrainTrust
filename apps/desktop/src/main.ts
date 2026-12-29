import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import electron, {
  type BrowserWindow as ElectronBrowserWindow,
  type Tray as ElectronTray,
} from 'electron';
import { startBrainTrustServer, type RunningBrainTrustServer } from '@braintrust/api';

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

let mainWindow: ElectronBrowserWindow | null = null;
let miniWindow: ElectronBrowserWindow | null = null;
let tray: ElectronTray | null = null;
let runningServer: RunningBrainTrustServer | null = null;
let baseUrl = '';
let dataDir = '';
let isQuitting = false;
let shownTrayHint = false;

const iconPath = resolve(distDir, 'icon.png');
const trayIconPath = resolve(distDir, 'tray-icon.png');
const preloadPath = resolve(distDir, 'preload.cjs');

// Ensure crisp Windows AppUserModelId for notifications
if (process.platform === 'win32') {
  app.setAppUserModelId('com.braintrust.desktop');
}

function sendToMain(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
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
    backgroundColor: '#090b11',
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

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 620,
    autoHideMenuBar: true,
    backgroundColor: '#090b11',
    title: 'BrainTrust — Accountability & Focus',
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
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
          'Minimized to your System Tray so your Pomodoro timer stays active. Right-click the tray icon to Quit.',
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
  tray.setToolTip('BrainTrust — Accountability & Focus');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open BrainTrust',
      click: () => focusOrShowMainWindow(),
    },
    {
      label: 'Toggle Mini Pomodoro (Ctrl+Shift+P)',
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
          title: 'Select Obsidian / Markdown Vault Folder',
        })
      : await dialog.showOpenDialog({
          properties: ['openDirectory', 'createDirectory'],
          title: 'Select Obsidian / Markdown Vault Folder',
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

  registerIpcHandlers();
  createMainWindow();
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
