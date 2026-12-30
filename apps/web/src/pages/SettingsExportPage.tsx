import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ACCENT_PALETTES,
  TEXT_SIZE_LABELS,
  type AccentColor,
  type DesktopUpdateState,
  type PomodoroPreset,
  type Settings,
  type TextSize,
  type Theme,
  type UiDensity,
  type VaultSyncResult,
  type VaultWatcherStatus,
} from '@braintrust/shared';
import {
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  FolderOutput,
  Minus,
  Monitor,
  Moon,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader.js';
import { api } from '../lib/api.js';
import { getDesktopBridge } from '../lib/desktop.js';

const ACCENT_KEYS = Object.keys(ACCENT_PALETTES) as AccentColor[];
const TEXT_SIZE_OPTIONS: TextSize[] = ['small', 'default', 'large'];

export function SettingsExportPage({
  settings,
  onThemePreview,
  onAccentPreview,
  onDensityPreview,
  onTextSizePreview,
  onOpenOnboarding,
  onSettingsUpdated,
  onToast,
}: {
  settings: Settings;
  onThemePreview: (next: Theme) => void;
  onAccentPreview: (next: AccentColor) => void;
  onDensityPreview: (next: UiDensity) => void;
  onTextSizePreview: (next: TextSize) => void;
  onOpenOnboarding: () => void;
  onSettingsUpdated: (next: Settings) => void;
  onToast: (message: string) => void;
}) {
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [rolloverHour, setRolloverHour] = useState(settings.dayRolloverHour);
  const [theme, setTheme] = useState<Theme>(settings.theme);
  const [accentColor, setAccentColor] = useState<AccentColor>(settings.accentColor);
  const [uiDensity, setUiDensity] = useState<UiDensity>(settings.uiDensity);
  const [textSize, setTextSize] = useState<TextSize>(settings.textSize);
  const [preset, setPreset] = useState<PomodoroPreset>(settings.defaultPomodoroPreset);
  const [customFocus, setCustomFocus] = useState(settings.customFocusMinutes);
  const [customBreak, setCustomBreak] = useState(settings.customBreakMinutes);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [saving, setSaving] = useState(false);

  const [vaultSyncDir, setVaultSyncDir] = useState(settings.vaultSyncDir);
  const [autoVaultSync, setAutoVaultSync] = useState(settings.autoVaultSync);
  const [vaultStatus, setVaultStatus] = useState<VaultWatcherStatus | null>(null);
  const [syncingVault, setSyncingVault] = useState(false);
  const [syncResult, setSyncResult] = useState<VaultSyncResult | null>(null);
  const [vaultResult, setVaultResult] = useState<{ vaultDir: string; fileCount: number } | null>(null);
  const [exportingVault, setExportingVault] = useState(false);

  const [autoLaunch, setAutoLaunch] = useState<{ supported: boolean; enabled: boolean }>({
    supported: false,
    enabled: false,
  });
  const [zoomFactor, setZoomFactor] = useState<number>(1.0);
  const [updateState, setUpdateState] = useState<DesktopUpdateState | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    payload: unknown;
    trackCount: number;
    commitmentCount: number;
    noteCount: number;
    displayName: string;
  } | null>(null);

  const desktop = getDesktopBridge();

  useEffect(() => {
    setDisplayName(settings.displayName);
    setAccentColor(settings.accentColor);
    setUiDensity(settings.uiDensity);
    setTextSize(settings.textSize);
    setAutoVaultSync(settings.autoVaultSync);
  }, [settings.displayName, settings.accentColor, settings.uiDensity, settings.textSize, settings.autoVaultSync]);

  useEffect(() => {
    api.getVaultStatus().then(setVaultStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (!desktop) return;
    desktop.getAutoLaunch().then(setAutoLaunch).catch(() => {});
    desktop.getZoomFactor().then(setZoomFactor).catch(() => {});
    desktop.getUpdateState().then(setUpdateState).catch(() => {});
    const unsubZoom = desktop.onZoomChanged(setZoomFactor);
    const unsubUpdate = desktop.onUpdateStateChanged(setUpdateState);
    return () => {
      unsubZoom();
      unsubUpdate();
    };
  }, [desktop]);

  const handleChooseVaultDir = async () => {
    if (!desktop) return;
    const picked = await desktop.pickDirectory();
    if (picked) setVaultSyncDir(picked);
  };

  const handleToggleAutoVaultSync = async () => {
    const next = !autoVaultSync;
    setAutoVaultSync(next);
    try {
      const updated = await api.updateSettings({
        vaultSyncDir: vaultSyncDir.trim(),
        autoVaultSync: next,
      });
      onSettingsUpdated(updated);
      const status = await api.getVaultStatus();
      setVaultStatus(status);
      onToast(next ? 'Live background sync enabled.' : 'Live background sync paused.');
    } catch {
      setAutoVaultSync(!next);
    }
  };

  const handleSyncVault = async () => {
    setSyncingVault(true);
    try {
      const res = await api.syncVault(vaultSyncDir.trim() || undefined);
      setVaultSyncDir(res.vaultDir);
      setSyncResult(res);
      onSettingsUpdated({ ...settings, vaultSyncDir: res.vaultDir });
      const status = await api.getVaultStatus();
      setVaultStatus(status);
      onToast(`Synced (${res.imported} imported, ${res.pulled} pulled, ${res.pushed + res.exported} pushed).`);
    } finally {
      setSyncingVault(false);
    }
  };

  const handleToggleAutoLaunch = async () => {
    if (!desktop || !autoLaunch.supported) return;
    const next = await desktop.setAutoLaunch(!autoLaunch.enabled);
    setAutoLaunch(next);
    onToast(next.enabled ? 'BrainTrust will launch with Windows.' : 'Removed BrainTrust from Windows startup.');
  };

  const handlePickTheme = (next: Theme) => {
    setTheme(next);
    onThemePreview(next);
  };

  const handlePickAccent = (next: AccentColor) => {
    setAccentColor(next);
    onAccentPreview(next);
  };

  const handlePickDensity = (next: UiDensity) => {
    setUiDensity(next);
    onDensityPreview(next);
  };

  const handlePickTextSize = (next: TextSize) => {
    setTextSize(next);
    onTextSizePreview(next);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        displayName: displayName.trim(),
        dayRolloverHour: rolloverHour,
        theme,
        accentColor,
        uiDensity,
        textSize,
        defaultPomodoroPreset: preset,
        customFocusMinutes: customFocus,
        customBreakMinutes: customBreak,
        soundEnabled,
      });
      onSettingsUpdated(updated);
      onToast('Saved settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportVault = async () => {
    setExportingVault(true);
    try {
      const res = await api.exportVault();
      setVaultResult({ vaultDir: res.vaultDir, fileCount: res.fileCount });
      onToast(`Exported ${res.fileCount} Markdown files.`);
    } finally {
      setExportingVault(false);
    }
  };

  const handleResetWorkspace = async () => {
    setResetting(true);
    try {
      const res = await api.resetWorkspace();
      try {
        localStorage.removeItem('braintrust_pomodoro_v1');
        localStorage.removeItem('braintrust_theme');
        localStorage.removeItem('braintrust_accent');
        localStorage.removeItem('braintrust_density');
        localStorage.removeItem('braintrust_text_size');
        sessionStorage.setItem(
          'braintrust_reset_toast',
          res.backupPath ? 'Workspace reset — JSON backup saved.' : 'Workspace reset.',
        );
      } catch {
        // ignore storage errors
      }
      window.location.reload();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to reset workspace.');
      setResetting(false);
    }
  };

  const handleRestoreFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setPendingRestore(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        tracks?: unknown;
        commitments?: unknown;
        notes?: unknown;
        settings?: { displayName?: unknown };
      };
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tracks) || !Array.isArray(parsed.notes)) {
        setRestoreError('That file does not look like a valid BrainTrust JSON backup.');
        return;
      }
      setPendingRestore({
        fileName: file.name,
        payload: parsed,
        trackCount: parsed.tracks.length,
        commitmentCount: Array.isArray(parsed.commitments) ? parsed.commitments.length : 0,
        noteCount: parsed.notes.length,
        displayName: typeof parsed.settings?.displayName === 'string' ? parsed.settings.displayName : '',
      });
    } catch {
      setRestoreError('Could not read JSON file. Please pick a valid BrainTrust backup.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const res = await api.restoreWorkspace(pendingRestore.payload);
      try {
        localStorage.removeItem('braintrust_pomodoro_v1');
        localStorage.setItem('braintrust_theme', res.settings.theme);
        localStorage.setItem('braintrust_accent', res.settings.accentColor);
        localStorage.setItem('braintrust_density', res.settings.uiDensity);
        localStorage.setItem('braintrust_text_size', res.settings.textSize);
        sessionStorage.setItem(
          'braintrust_reset_toast',
          `Restored ${res.restoredCounts.tracks} tracks and ${res.restoredCounts.notes} notes.`,
        );
      } catch {
        // ignore storage errors
      }
      window.location.reload();
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Failed to restore backup.');
      setRestoring(false);
    }
  };

  const handleUpdateAction = async () => {
    if (!desktop || !updateState) return;
    if (updateState.status === 'downloaded') {
      await desktop.installUpdate();
      return;
    }
    if (updateState.status === 'available') {
      const next = await desktop.downloadUpdate();
      setUpdateState(next);
      return;
    }
    const next = await desktop.checkForUpdates();
    setUpdateState(next);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        secondaryActions={(
          <button
            onClick={onOpenOnboarding}
            className="bt-btn bt-btn-ghost px-3 py-2 text-sm"
          >
            <Sparkles className="w-4 h-4" />
            Setup Wizard
          </button>
        )}
        primaryAction={(
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="bt-btn bt-btn-primary px-4 py-2 text-base"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      />

      {/* Appearance & Preferences */}
      <section className="bt-card p-5 space-y-5">
        <h2 className="text-lg font-semibold">Appearance</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">Display Name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="bt-input w-full px-3 py-2 text-base"
            />
          </div>

          <div>
            <label className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">Text Size</label>
            <div className="grid grid-cols-3 gap-2">
              {TEXT_SIZE_OPTIONS.map((sz) => (
                <button
                  key={sz}
                  onClick={() => handlePickTextSize(sz)}
                  className="bt-btn py-2 text-sm border"
                  style={{
                    borderColor: textSize === sz ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: textSize === sz ? 'var(--bt-accent-soft)' : 'transparent',
                    color: textSize === sz ? 'var(--bt-accent)' : 'var(--bt-text)',
                  }}
                >
                  {TEXT_SIZE_LABELS[sz]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">Density</label>
            <div className="grid grid-cols-2 gap-2">
              {(['comfortable', 'compact'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => handlePickDensity(d)}
                  className="bt-btn py-2 text-sm border capitalize"
                  style={{
                    borderColor: uiDensity === d ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: uiDensity === d ? 'var(--bt-accent-soft)' : 'transparent',
                    color: uiDensity === d ? 'var(--bt-accent)' : 'var(--bt-text)',
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">Theme</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handlePickTheme('light')}
                className="bt-btn py-2 text-sm border"
                style={{
                  borderColor: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'light' ? 'var(--bt-accent-soft)' : 'transparent',
                  color: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Sun className="w-4 h-4" /> Light
              </button>
              <button
                onClick={() => handlePickTheme('dark')}
                className="bt-btn py-2 text-sm border"
                style={{
                  borderColor: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'dark' ? 'var(--bt-accent-soft)' : 'transparent',
                  color: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Moon className="w-4 h-4" /> Dark
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm text-[var(--bt-text-muted)] mb-2 font-medium">Accent Palette</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {ACCENT_KEYS.map((key) => {
              const pal = ACCENT_PALETTES[key];
              const active = accentColor === key;
              return (
                <button
                  key={key}
                  onClick={() => handlePickAccent(key)}
                  className="px-2.5 py-2 rounded-[8px] border flex flex-col items-center gap-1.5 text-sm font-medium cursor-pointer transition-colors"
                  style={{
                    borderColor: active ? pal.swatch : 'var(--bt-border)',
                    backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  }}
                >
                  <span className="w-4 h-4 rounded-full" style={{ backgroundColor: pal.swatch }} />
                  {pal.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--bt-border)]">
          <div>
            <label className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">
              Day Rollover Hour
            </label>
            <select
              value={rolloverHour}
              onChange={(e) => setRolloverHour(Number(e.target.value))}
              className="bt-input w-full px-3 py-2 text-base"
            >
              <option value={0}>00:00 (Midnight)</option>
              <option value={1}>01:00 AM</option>
              <option value={2}>02:00 AM</option>
              <option value={3}>03:00 AM</option>
              <option value={4}>04:00 AM</option>
              <option value={5}>05:00 AM</option>
              <option value={6}>06:00 AM</option>
            </select>
          </div>

          <div>
            <label className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">Default Focus Preset</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as PomodoroPreset)}
              className="bt-input w-full px-3 py-2 text-base"
            >
              <option value="15/3">15 / 3 — Starter</option>
              <option value="25/5">25 / 5 — Classic</option>
              <option value="50/10">50 / 10 — Deep Work</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label className="block text-sm text-[var(--bt-text-muted)] mb-1 font-medium">Custom Timer (Focus / Break min)</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={180}
                value={customFocus}
                onChange={(e) => setCustomFocus(Number(e.target.value) || 45)}
                className="bt-input w-full px-3 py-2 text-base font-mono"
              />
              <input
                type="number"
                min={1}
                max={60}
                value={customBreak}
                onChange={(e) => setCustomBreak(Number(e.target.value) || 10)}
                className="bt-input w-full px-3 py-2 text-base font-mono"
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="bt-btn bt-btn-ghost px-3 py-2 text-sm"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {soundEnabled ? 'Sounds enabled' : 'Sounds muted'}
            </button>
          </div>
        </div>
      </section>

      {/* Export & Folder Sync */}
      <section className="bt-card p-5 space-y-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Database className="w-4 h-4 text-[var(--bt-text-muted)]" />
          Export & Sync
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="/api/export/json"
            download="braintrust-backup.json"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3 min-w-0"
          >
            <Download className="w-4 h-4 text-[var(--bt-text-muted)] mt-1 shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-semibold">Full JSON Backup</div>
              <div className="text-sm text-[var(--bt-text-muted)]">All tracks, goals, logs, and notes.</div>
            </div>
          </a>

          <a
            href="/api/export/markdown?format=bundle"
            download="braintrust-vault-bundle.md"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3 min-w-0"
          >
            <FileCode2 className="w-4 h-4 text-[var(--bt-text-muted)] mt-1 shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-semibold">Markdown Bundle (.md)</div>
              <div className="text-sm text-[var(--bt-text-muted)]">All notes as Markdown with frontmatter.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/checkins"
            download="braintrust-checkins.csv"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3 min-w-0"
          >
            <Download className="w-4 h-4 text-[var(--bt-text-muted)] mt-1 shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-semibold">checkins.csv</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Track, target, floor, status, and tags.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/focus-sessions"
            download="braintrust-focus-sessions.csv"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3 min-w-0"
          >
            <Download className="w-4 h-4 text-[var(--bt-text-muted)] mt-1 shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-semibold">focus-sessions.csv</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Presets, duration, overtime, and outcomes.</div>
            </div>
          </a>
        </div>

        <div className="pt-3 border-t border-[var(--bt-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-[var(--bt-text-muted)]">
            Write individual <code className="font-mono">.md</code> files to <code className="font-mono">exports/vault/</code>.
          </div>
          <button
            onClick={() => void handleExportVault()}
            disabled={exportingVault}
            className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
          >
            <FolderOutput className="w-4 h-4" />
            {exportingVault ? 'Exporting...' : 'Export Markdown'}
          </button>
        </div>

        {vaultResult && (
          <div className="text-sm font-mono p-2.5 rounded-[8px] bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] break-all">
            Wrote {vaultResult.fileCount} files to {vaultResult.vaultDir}
          </div>
        )}

        <div className="pt-4 border-t border-[var(--bt-border)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Two-Way Local Folder Sync</h3>
              <p className="text-sm text-[var(--bt-text-muted)] mt-0.5">
                Sync notes cleanly with any local Markdown folder.
              </p>
            </div>
            <button
              onClick={() => void handleToggleAutoVaultSync()}
              className="bt-btn px-3 py-1.5 text-sm border shrink-0"
              style={{
                borderColor: autoVaultSync ? 'var(--bt-accent)' : 'var(--bt-border)',
                backgroundColor: autoVaultSync ? 'var(--bt-accent-soft)' : 'transparent',
                color: autoVaultSync ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
              }}
            >
              <span
                className={`w-2 h-2 rounded-full ${vaultStatus?.watching ? 'bt-pulse-dot' : ''}`}
                style={{ backgroundColor: vaultStatus?.watching ? 'var(--bt-accent)' : 'var(--bt-border-strong)' }}
              />
              {autoVaultSync ? 'Auto-Sync: ON' : 'Auto-Sync: OFF'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={vaultSyncDir}
              onChange={(e) => setVaultSyncDir(e.target.value)}
              placeholder="Leave blank for exports/vault..."
              className="bt-input flex-1 px-3 py-2 text-sm font-mono min-w-0"
            />
            {desktop && (
              <button
                onClick={() => void handleChooseVaultDir()}
                className="bt-btn bt-btn-ghost px-3 py-2 text-sm shrink-0"
              >
                <FolderOpen className="w-4 h-4" />
                Choose Folder
              </button>
            )}
            <button
              onClick={() => void handleSyncVault()}
              disabled={syncingVault}
              className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${syncingVault ? 'animate-spin' : ''}`} />
              {syncingVault ? 'Syncing...' : 'Sync Now'}
            </button>
          </div>

          {vaultStatus?.watching && (
            <div className="text-sm font-mono text-[var(--bt-text-muted)] break-all">
              Watching: {vaultStatus.vaultDir}
              {vaultStatus.lastSyncAt ? ` · Last sync ${new Date(vaultStatus.lastSyncAt).toLocaleTimeString()}` : ''}
            </div>
          )}

          {vaultStatus?.lastError && (
            <div className="text-sm font-mono p-2 rounded-[8px] bg-[var(--bt-danger-soft)] text-[var(--bt-danger)] break-all">
              Watcher error: {vaultStatus.lastError}
            </div>
          )}

          {syncResult && (
            <div className="text-sm font-mono p-2.5 rounded-[8px] bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
              {syncResult.imported} imported · {syncResult.pulled} pulled · {syncResult.pushed} pushed · {syncResult.exported} exported · {syncResult.unchanged} unchanged
            </div>
          )}
        </div>
      </section>

      {/* Desktop App Settings */}
      {desktop && (
        <section className="bt-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[var(--bt-text-muted)]" />
              Desktop App
            </h2>
            <button
              onClick={() => void desktop.openDataFolder()}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
            >
              <FolderOpen className="w-4 h-4" />
              Open Data Folder
            </button>
          </div>

          <div className="bt-card-subtle p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-base font-medium">
                App Updates
                {updateState && (
                  <span className="ml-2 font-mono text-sm text-[var(--bt-text-muted)]">
                    v{updateState.currentVersion}
                  </span>
                )}
              </div>
              <div className="text-sm text-[var(--bt-text-muted)]">
                {!updateState && 'Check GitHub Releases for newer desktop builds.'}
                {updateState?.status === 'idle' && 'Check GitHub Releases for newer desktop builds.'}
                {updateState?.status === 'checking' && 'Checking GitHub Releases...'}
                {updateState?.status === 'not-available' && (updateState.message ?? 'BrainTrust is up to date.')}
                {updateState?.status === 'available' && (
                  updateState.message ?? `Version v${updateState.availableVersion} is available.`
                )}
                {updateState?.status === 'downloading' && (
                  `Downloading update${updateState.downloadPercent !== null ? ` (${updateState.downloadPercent}%)` : '...'}`
                )}
                {updateState?.status === 'downloaded' && (
                  updateState.message ?? `Version v${updateState.availableVersion} ready — restart to install.`
                )}
                {updateState?.status === 'error' && (updateState.message ?? 'Could not check for updates right now.')}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {updateState && (
                <button
                  onClick={() => void desktop.openExternal(updateState.releaseUrl)}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                >
                  <ExternalLink className="w-4 h-4" />
                  Releases
                </button>
              )}
              <button
                onClick={() => void handleUpdateAction()}
                disabled={!updateState || updateState.status === 'checking' || updateState.status === 'downloading'}
                className="bt-btn px-3.5 py-1.5 text-sm border"
                style={{
                  borderColor: updateState?.status === 'available' || updateState?.status === 'downloaded'
                    ? 'var(--bt-accent)'
                    : 'var(--bt-border)',
                  backgroundColor: updateState?.status === 'available' || updateState?.status === 'downloaded'
                    ? 'var(--bt-accent-soft)'
                    : 'transparent',
                  color: updateState?.status === 'available' || updateState?.status === 'downloaded'
                    ? 'var(--bt-accent)'
                    : 'var(--bt-text)',
                }}
              >
                {updateState?.status === 'downloaded' ? (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    Restart & Install
                  </>
                ) : updateState?.status === 'available' ? (
                  <>
                    <Download className="w-4 h-4" />
                    {updateState.canAutoInstall ? 'Download Update' : 'Open Release'}
                  </>
                ) : updateState?.status === 'downloading' ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Downloading...
                  </>
                ) : updateState?.status === 'checking' ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Checking...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    Check for Updates
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="bt-card-subtle p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Window Zoom</div>
              <div className="text-sm text-[var(--bt-text-muted)]">
                Shortcuts: Ctrl +, Ctrl =, Ctrl -, Ctrl 0 (including numpad)
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => void desktop.setZoomFactor(zoomFactor - 0.1).then(setZoomFactor)}
                className="bt-btn bt-btn-ghost p-1.5"
                aria-label="Zoom out"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="font-mono text-sm font-semibold tabular-nums w-14 text-center">
                {Math.round(zoomFactor * 100)}%
              </span>
              <button
                onClick={() => void desktop.setZoomFactor(zoomFactor + 0.1).then(setZoomFactor)}
                className="bt-btn bt-btn-ghost p-1.5"
                aria-label="Zoom in"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                onClick={() => void desktop.resetZoom().then(setZoomFactor)}
                className="bt-btn bt-btn-ghost px-2.5 py-1.5 text-sm"
              >
                Reset
              </button>
            </div>
          </div>

          {autoLaunch.supported && (
            <div className="bt-card-subtle p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Power className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" />
                <div>
                  <div className="text-base font-medium">Launch with Windows</div>
                  <div className="text-sm text-[var(--bt-text-muted)]">Starts quietly for hotkeys and timers.</div>
                </div>
              </div>
              <button
                onClick={() => void handleToggleAutoLaunch()}
                className="bt-btn px-3 py-1.5 text-sm border"
                style={{
                  borderColor: autoLaunch.enabled ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: autoLaunch.enabled ? 'var(--bt-accent-soft)' : 'transparent',
                  color: autoLaunch.enabled ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                }}
              >
                {autoLaunch.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-[var(--bt-text-muted)]">
            <div className="bt-card-subtle p-3 flex flex-wrap items-center justify-between gap-2">
              <span>Quick Capture</span>
              <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">Space</kbd></span>
            </div>
            <div className="bt-card-subtle p-3 flex flex-wrap items-center justify-between gap-2">
              <span>Mini Timer</span>
              <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">P</kbd></span>
            </div>
          </div>
        </section>
      )}

      {/* Workspace Data */}
      <section className="bt-card p-5 space-y-4">
        <h2 className="text-lg font-semibold">Workspace Data</h2>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleRestoreFileChange(e)}
        />

        {!pendingRestore ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-[var(--bt-text-muted)]">
              Restore tracks, goals, commitments, history, and notes from a BrainTrust JSON backup.
            </p>
            <button
              onClick={() => restoreInputRef.current?.click()}
              className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
            >
              <Upload className="w-4 h-4" />
              Choose Backup (.json)
            </button>
          </div>
        ) : (
          <div className="bt-card-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-base font-medium truncate">
                Restore {pendingRestore.fileName}?
              </div>
              <p className="text-sm text-[var(--bt-text-muted)]">
                {pendingRestore.displayName ? `${pendingRestore.displayName} · ` : ''}
                {pendingRestore.trackCount} tracks · {pendingRestore.commitmentCount} commitments · {pendingRestore.noteCount} notes.
                Current data is backed up automatically first.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  setPendingRestore(null);
                  setRestoreError(null);
                }}
                disabled={restoring}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleConfirmRestore()}
                disabled={restoring}
                className="bt-btn px-3.5 py-1.5 text-sm border"
                style={{
                  borderColor: 'var(--bt-accent)',
                  backgroundColor: 'var(--bt-accent-soft)',
                  color: 'var(--bt-accent)',
                }}
              >
                {restoring ? 'Restoring...' : 'Confirm Restore'}
              </button>
            </div>
          </div>
        )}

        {restoreError && (
          <div className="text-sm p-2.5 rounded-[8px] bg-[var(--bt-danger-soft)] text-[var(--bt-danger)]">
            {restoreError}
          </div>
        )}

        <div className="pt-4 border-t border-[var(--bt-border)]">
          {!confirmResetOpen ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[var(--bt-text-muted)]">
                Saves an automatic JSON backup, clears all tracks, commitments, sessions, and notes, and reopens the Setup Wizard.
              </p>
              <button
                onClick={() => setConfirmResetOpen(true)}
                className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                Reset Workspace
              </button>
            </div>
          ) : (
            <div className="bt-card-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-base font-medium">Reset this workspace to blank?</div>
                <p className="text-sm text-[var(--bt-text-muted)]">
                  A JSON backup will be saved to your data backups folder before clearing everything.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setConfirmResetOpen(false)}
                  disabled={resetting}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void handleResetWorkspace()}
                  disabled={resetting}
                  className="bt-btn px-3.5 py-1.5 text-sm border"
                  style={{
                    borderColor: 'var(--bt-danger)',
                    backgroundColor: 'var(--bt-danger-soft)',
                    color: 'var(--bt-danger)',
                  }}
                >
                  {resetting ? 'Resetting...' : 'Confirm Reset'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
