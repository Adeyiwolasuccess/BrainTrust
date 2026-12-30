import { useEffect, useState } from 'react';
import {
  ACCENT_PALETTES,
  type AccentColor,
  type PomodoroPreset,
  type Settings,
  type Theme,
  type UiDensity,
  type VaultSyncResult,
  type VaultWatcherStatus,
} from '@braintrust/shared';
import {
  Database,
  Download,
  FileCode2,
  FolderOpen,
  FolderOutput,
  Monitor,
  Moon,
  Power,
  RefreshCw,
  Save,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader.js';
import { api } from '../lib/api.js';
import { getDesktopBridge } from '../lib/desktop.js';

const ACCENT_KEYS = Object.keys(ACCENT_PALETTES) as AccentColor[];

export function SettingsExportPage({
  settings,
  onThemePreview,
  onAccentPreview,
  onDensityPreview,
  onOpenOnboarding,
  onSettingsUpdated,
  onToast,
}: {
  settings: Settings;
  onThemePreview: (next: Theme) => void;
  onAccentPreview: (next: AccentColor) => void;
  onDensityPreview: (next: UiDensity) => void;
  onOpenOnboarding: () => void;
  onSettingsUpdated: (next: Settings) => void;
  onToast: (message: string) => void;
}) {
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [rolloverHour, setRolloverHour] = useState(settings.dayRolloverHour);
  const [theme, setTheme] = useState<Theme>(settings.theme);
  const [accentColor, setAccentColor] = useState<AccentColor>(settings.accentColor);
  const [uiDensity, setUiDensity] = useState<UiDensity>(settings.uiDensity);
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

  const desktop = getDesktopBridge();

  useEffect(() => {
    setDisplayName(settings.displayName);
    setAccentColor(settings.accentColor);
    setUiDensity(settings.uiDensity);
    setAutoVaultSync(settings.autoVaultSync);
  }, [settings.displayName, settings.accentColor, settings.uiDensity, settings.autoVaultSync]);

  useEffect(() => {
    api.getVaultStatus().then(setVaultStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (!desktop) return;
    desktop.getAutoLaunch().then(setAutoLaunch).catch(() => {});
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

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        displayName: displayName.trim(),
        dayRolloverHour: rolloverHour,
        theme,
        accentColor,
        uiDensity,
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        secondaryActions={(
          <button
            onClick={onOpenOnboarding}
            className="bt-btn bt-btn-ghost px-3 py-2 text-[12px]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Setup Wizard
          </button>
        )}
        primaryAction={(
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="bt-btn bt-btn-primary px-4 py-2 text-[14px]"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      />

      {/* Appearance & Preferences */}
      <section className="bt-card p-5 space-y-5">
        <h2 className="text-[18px] font-semibold">Appearance</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[12px] text-[var(--bt-text-muted)] mb-1 font-medium">Display Name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Optional name..."
              className="bt-input w-full px-3 py-2 text-[14px]"
            />
          </div>

          <div>
            <label className="block text-[12px] text-[var(--bt-text-muted)] mb-1 font-medium">Density</label>
            <div className="grid grid-cols-2 gap-2">
              {(['comfortable', 'compact'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => handlePickDensity(d)}
                  className="bt-btn py-2 text-[12px] border capitalize"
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
        </div>

        <div>
          <label className="block text-[12px] text-[var(--bt-text-muted)] mb-2 font-medium">Accent Palette</label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {ACCENT_KEYS.map((key) => {
              const pal = ACCENT_PALETTES[key];
              const active = accentColor === key;
              return (
                <button
                  key={key}
                  onClick={() => handlePickAccent(key)}
                  className="px-2.5 py-2 rounded-[8px] border flex flex-col items-center gap-1.5 text-[12px] font-medium cursor-pointer transition-colors"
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
            <label className="block text-[12px] text-[var(--bt-text-muted)] mb-1 font-medium">
              Day Rollover Hour
            </label>
            <select
              value={rolloverHour}
              onChange={(e) => setRolloverHour(Number(e.target.value))}
              className="bt-input w-full px-3 py-2 text-[14px]"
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
            <label className="block text-[12px] text-[var(--bt-text-muted)] mb-1 font-medium">Theme</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handlePickTheme('light')}
                className="bt-btn py-2 text-[12px] border"
                style={{
                  borderColor: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'light' ? 'var(--bt-accent-soft)' : 'transparent',
                  color: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Sun className="w-3.5 h-3.5" /> Light
              </button>
              <button
                onClick={() => handlePickTheme('dark')}
                className="bt-btn py-2 text-[12px] border"
                style={{
                  borderColor: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'dark' ? 'var(--bt-accent-soft)' : 'transparent',
                  color: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Moon className="w-3.5 h-3.5" /> Dark
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[12px] text-[var(--bt-text-muted)] mb-1 font-medium">Default Focus Preset</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as PomodoroPreset)}
              className="bt-input w-full px-3 py-2 text-[14px]"
            >
              <option value="15/3">15 / 3 — Starter</option>
              <option value="25/5">25 / 5 — Classic</option>
              <option value="50/10">50 / 10 — Deep Work</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label className="block text-[12px] text-[var(--bt-text-muted)] mb-1 font-medium">Custom Timer (Focus / Break min)</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={180}
                value={customFocus}
                onChange={(e) => setCustomFocus(Number(e.target.value) || 45)}
                className="bt-input w-full px-3 py-2 text-[14px] font-mono"
              />
              <input
                type="number"
                min={1}
                max={60}
                value={customBreak}
                onChange={(e) => setCustomBreak(Number(e.target.value) || 10)}
                className="bt-input w-full px-3 py-2 text-[14px] font-mono"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-[var(--bt-border)]">
          <button
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px]"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundEnabled ? 'Sounds enabled' : 'Sounds muted'}
          </button>
        </div>
      </section>

      {/* Export & Folder Sync */}
      <section className="bt-card p-5 space-y-4">
        <h2 className="text-[18px] font-semibold flex items-center gap-2">
          <Database className="w-4 h-4 text-[var(--bt-text-muted)]" />
          Export & Sync
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="/api/export/json"
            download="braintrust-backup.json"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <Download className="w-4 h-4 text-[var(--bt-text-muted)] mt-0.5 shrink-0" />
            <div>
              <div className="text-[14px] font-semibold">Full JSON Backup</div>
              <div className="text-[12px] text-[var(--bt-text-muted)]">All tracks, goals, commitments, logs, and notes.</div>
            </div>
          </a>

          <a
            href="/api/export/markdown?format=bundle"
            download="braintrust-vault-bundle.md"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <FileCode2 className="w-4 h-4 text-[var(--bt-text-muted)] mt-0.5 shrink-0" />
            <div>
              <div className="text-[14px] font-semibold">Markdown Bundle (.md)</div>
              <div className="text-[12px] text-[var(--bt-text-muted)]">All notes as Markdown with frontmatter.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/checkins"
            download="braintrust-checkins.csv"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <Download className="w-4 h-4 text-[var(--bt-text-muted)] mt-0.5 shrink-0" />
            <div>
              <div className="text-[14px] font-semibold">checkins.csv</div>
              <div className="text-[12px] text-[var(--bt-text-muted)]">Track, target, floor, status, and friction tags.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/focus-sessions"
            download="braintrust-focus-sessions.csv"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <Download className="w-4 h-4 text-[var(--bt-text-muted)] mt-0.5 shrink-0" />
            <div>
              <div className="text-[14px] font-semibold">focus-sessions.csv</div>
              <div className="text-[12px] text-[var(--bt-text-muted)]">Focus presets, duration, overtime, and outcomes.</div>
            </div>
          </a>
        </div>

        <div className="pt-3 border-t border-[var(--bt-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[12px] text-[var(--bt-text-muted)]">
            Write individual <code className="font-mono">.md</code> files to <code className="font-mono">exports/vault/</code>.
          </div>
          <button
            onClick={() => void handleExportVault()}
            disabled={exportingVault}
            className="bt-btn bt-btn-ghost px-3.5 py-2 text-[12px] shrink-0"
          >
            <FolderOutput className="w-4 h-4" />
            {exportingVault ? 'Exporting...' : 'Export Markdown Vault'}
          </button>
        </div>

        {vaultResult && (
          <div className="text-[12px] font-mono p-2.5 rounded-[8px] bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
            Wrote {vaultResult.fileCount} files to {vaultResult.vaultDir}
          </div>
        )}

        <div className="pt-4 border-t border-[var(--bt-border)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold">Two-Way Local Markdown Folder Sync</h3>
              <p className="text-[12px] text-[var(--bt-text-muted)] mt-0.5">
                Sync notes cleanly with any local folder on disk.
              </p>
            </div>
            <button
              onClick={() => void handleToggleAutoVaultSync()}
              className="bt-btn px-3 py-1.5 text-[12px] border shrink-0"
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
              className="bt-input flex-1 px-3 py-2 text-[12px] font-mono"
            />
            {desktop && (
              <button
                onClick={() => void handleChooseVaultDir()}
                className="bt-btn bt-btn-ghost px-3 py-2 text-[12px] shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Choose Folder
              </button>
            )}
            <button
              onClick={() => void handleSyncVault()}
              disabled={syncingVault}
              className="bt-btn bt-btn-ghost px-3.5 py-2 text-[12px] shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingVault ? 'animate-spin' : ''}`} />
              {syncingVault ? 'Syncing...' : 'Sync Now'}
            </button>
          </div>

          {vaultStatus?.watching && (
            <div className="text-[12px] font-mono text-[var(--bt-text-muted)] flex flex-wrap items-center gap-2">
              <span>Watching: {vaultStatus.vaultDir}</span>
              {vaultStatus.lastSyncAt && (
                <span>· Last sync {new Date(vaultStatus.lastSyncAt).toLocaleTimeString()}</span>
              )}
            </div>
          )}

          {vaultStatus?.lastError && (
            <div className="text-[12px] font-mono p-2 rounded-[8px] bg-[var(--bt-danger-soft)] text-[var(--bt-danger)]">
              Watcher error: {vaultStatus.lastError}
            </div>
          )}

          {syncResult && (
            <div className="text-[12px] font-mono p-2.5 rounded-[8px] bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
              {syncResult.imported} imported · {syncResult.pulled} pulled · {syncResult.pushed} pushed · {syncResult.exported} exported · {syncResult.unchanged} unchanged
            </div>
          )}
        </div>
      </section>

      {/* Desktop App Settings (Electron only) */}
      {desktop && (
        <section className="bt-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[18px] font-semibold flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[var(--bt-text-muted)]" />
              Desktop App
            </h2>
            <button
              onClick={() => void desktop.openDataFolder()}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px]"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open Data Folder
            </button>
          </div>

          {autoLaunch.supported && (
            <div className="bt-card-subtle p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Power className="w-4 h-4 text-[var(--bt-text-muted)]" />
                <div>
                  <div className="text-[14px] font-medium">Launch with Windows</div>
                  <div className="text-[12px] text-[var(--bt-text-muted)]">Starts quietly for hotkeys and timers.</div>
                </div>
              </div>
              <button
                onClick={() => void handleToggleAutoLaunch()}
                className="bt-btn px-3 py-1.5 text-[12px] border"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px] text-[var(--bt-text-muted)]">
            <div className="bt-card-subtle p-3 flex items-center justify-between gap-2">
              <span>Global Quick Capture</span>
              <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">Space</kbd></span>
            </div>
            <div className="bt-card-subtle p-3 flex items-center justify-between gap-2">
              <span>Mini Timer</span>
              <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">P</kbd></span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
