import { useState } from 'react';
import type { PomodoroPreset, Settings, Theme, VaultSyncResult } from '@braintrust/shared';
import {
  Database,
  Download,
  FileCode2,
  FolderOpen,
  FolderOutput,
  Monitor,
  Moon,
  RefreshCw,
  Save,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { getDesktopBridge } from '../lib/desktop.js';

export function SettingsExportPage({
  settings,
  onThemePreview,
  onSettingsUpdated,
  onToast,
}: {
  settings: Settings;
  onThemePreview: (next: Theme) => void;
  onSettingsUpdated: (next: Settings) => void;
  onToast: (message: string) => void;
}) {
  const [rolloverHour, setRolloverHour] = useState(settings.dayRolloverHour);
  const [theme, setTheme] = useState<Theme>(settings.theme);
  const [preset, setPreset] = useState<PomodoroPreset>(settings.defaultPomodoroPreset);
  const [customFocus, setCustomFocus] = useState(settings.customFocusMinutes);
  const [customBreak, setCustomBreak] = useState(settings.customBreakMinutes);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [saving, setSaving] = useState(false);

  const [vaultSyncDir, setVaultSyncDir] = useState(settings.vaultSyncDir);
  const [syncingVault, setSyncingVault] = useState(false);
  const [syncResult, setSyncResult] = useState<VaultSyncResult | null>(null);
  const [vaultResult, setVaultResult] = useState<{ vaultDir: string; fileCount: number } | null>(null);
  const [exportingVault, setExportingVault] = useState(false);
  const desktop = getDesktopBridge();

  const handleChooseVaultDir = async () => {
    if (!desktop) return;
    const picked = await desktop.pickDirectory();
    if (picked) setVaultSyncDir(picked);
  };

  const handleSyncVault = async () => {
    setSyncingVault(true);
    try {
      const res = await api.syncVault(vaultSyncDir.trim() || undefined);
      setVaultSyncDir(res.vaultDir);
      setSyncResult(res);
      onSettingsUpdated({ ...settings, vaultSyncDir: res.vaultDir });
      onToast(`Synced vault (${res.imported} imported, ${res.pulled} pulled, ${res.pushed + res.exported} pushed).`);
    } finally {
      setSyncingVault(false);
    }
  };

  const handlePickTheme = (next: Theme) => {
    setTheme(next);
    onThemePreview(next);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        dayRolloverHour: rolloverHour,
        theme,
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
      onToast(`Exported ${res.fileCount} Obsidian Markdown files!`);
    } finally {
      setExportingVault(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <div className="text-xs text-[var(--bt-text-muted)] uppercase tracking-wider font-medium">
          Preferences & Data Ownership
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
          Settings & Export
        </h1>
        <p className="text-sm text-[var(--bt-text-muted)] mt-1">
          Switch between White Mode and Dark Mode anytime, or press <kbd className="bt-kbd">Alt+T</kbd> anywhere in the app.
        </p>
      </div>

      {/* Preferences Card */}
      <section className="bt-card p-5 space-y-5">
        <h2 className="text-sm font-semibold">Workspace Defaults</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1 font-medium">
              Day-Rollover Hour (Late-Night Study Grace)
            </label>
            <select
              value={rolloverHour}
              onChange={(e) => setRolloverHour(Number(e.target.value))}
              className="bt-input w-full px-3 py-2 text-sm"
            >
              <option value={0}>00:00 (Midnight)</option>
              <option value={1}>01:00 AM</option>
              <option value={2}>02:00 AM</option>
              <option value={3}>03:00 AM (Recommended for CS nights)</option>
              <option value={4}>04:00 AM</option>
              <option value={5}>05:00 AM</option>
              <option value={6}>06:00 AM</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1 font-medium">Appearance</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handlePickTheme('light')}
                className="bt-btn py-2 text-xs border"
                style={{
                  borderColor: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'light' ? 'var(--bt-accent-soft)' : 'transparent',
                  color: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Sun className="w-3.5 h-3.5 text-amber-500" /> White Mode
              </button>
              <button
                onClick={() => handlePickTheme('dark')}
                className="bt-btn py-2 text-xs border"
                style={{
                  borderColor: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'dark' ? 'var(--bt-accent-soft)' : 'transparent',
                  color: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Moon className="w-3.5 h-3.5 text-indigo-400" /> Dark Mode
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1 font-medium">Default Pomodoro Preset</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as PomodoroPreset)}
              className="bt-input w-full px-3 py-2 text-sm"
            >
              <option value="15/3">15 / 3 — Starter</option>
              <option value="25/5">25 / 5 — Classic</option>
              <option value="50/10">50 / 10 — Deep Work</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1 font-medium">Custom Timer (Focus / Break min)</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={180}
                value={customFocus}
                onChange={(e) => setCustomFocus(Number(e.target.value) || 45)}
                className="bt-input w-full px-3 py-2 text-sm font-mono"
              />
              <input
                type="number"
                min={1}
                max={60}
                value={customBreak}
                onChange={(e) => setCustomBreak(Number(e.target.value) || 10)}
                className="bt-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[var(--bt-border)]">
          <button
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[var(--bt-success)]" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundEnabled ? 'Sounds & chimes enabled' : 'Sounds & chimes muted'}
          </button>

          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="bt-btn bt-btn-primary px-4 py-2 text-xs"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </section>

      {/* Exports Card */}
      <section className="bt-card p-5 space-y-4">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Database className="w-4 h-4 text-[var(--bt-accent)]" />
          <span>Backups, Data Science CSVs & Obsidian Export</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="/api/export/json"
            download="braintrust-backup.json"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <Download className="w-4 h-4 text-[var(--bt-accent)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">Full JSON Backup</div>
              <div className="text-xs text-[var(--bt-text-faint)]">Tracks, goals, commitments, check-ins, focus logs, notes.</div>
            </div>
          </a>

          <a
            href="/api/export/markdown?format=bundle"
            download="braintrust-vault-bundle.md"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <FileCode2 className="w-4 h-4 text-[var(--bt-warn)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">Markdown Bundle (.md)</div>
              <div className="text-xs text-[var(--bt-text-faint)]">All notes with Obsidian YAML frontmatter.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/checkins"
            download="braintrust-checkins.csv"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <Download className="w-4 h-4 text-[var(--bt-success)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">checkins.csv (Pandas-ready)</div>
              <div className="text-xs text-[var(--bt-text-faint)]">Includes track, unit, target, floor, friction tags.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/focus-sessions"
            download="braintrust-focus-sessions.csv"
            className="bt-card-subtle bt-card-interactive p-3.5 flex items-start gap-3"
          >
            <Download className="w-4 h-4 text-[var(--bt-success)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">focus-sessions.csv (Pandas-ready)</div>
              <div className="text-xs text-[var(--bt-text-faint)]">Pomodoro presets, actual vs overtime mins, outcomes.</div>
            </div>
          </a>
        </div>

        <div className="pt-3 border-t border-[var(--bt-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[var(--bt-text-muted)]">
            Write individual Obsidian-compatible <code className="font-mono">.md</code> files straight into your local <code className="font-mono">exports/vault/</code> folder.
          </div>
          <button
            onClick={() => void handleExportVault()}
            disabled={exportingVault}
            className="bt-btn bt-btn-ghost px-3.5 py-2 text-xs shrink-0"
          >
            <FolderOutput className="w-4 h-4" />
            {exportingVault ? 'Exporting...' : 'Export Obsidian Vault'}
          </button>
        </div>

        {vaultResult && (
          <div className="text-xs font-mono p-2.5 rounded-lg bg-[var(--bt-success-soft)] text-[var(--bt-success)]">
            Wrote {vaultResult.fileCount} files to {vaultResult.vaultDir}
          </div>
        )}

        {/* Two-Way Local Markdown Vault Sync */}
        <div className="pt-4 border-t border-[var(--bt-border)] space-y-3">
          <div>
            <h3 className="text-xs font-semibold">Two-Way Local Vault Sync (Obsidian / VS Code)</h3>
            <p className="text-[11px] text-[var(--bt-text-faint)] mt-0.5">
              Point to any folder on your PC. Newer edits on disk pull into BrainTrust; newer BrainTrust notes push back as clean Markdown.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={vaultSyncDir}
              onChange={(e) => setVaultSyncDir(e.target.value)}
              placeholder="Leave blank to use default exports/vault folder..."
              className="bt-input flex-1 px-3 py-2 text-xs font-mono"
            />
            {desktop && (
              <button
                onClick={() => void handleChooseVaultDir()}
                className="bt-btn bt-btn-ghost px-3 py-2 text-xs shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Choose Folder
              </button>
            )}
            <button
              onClick={() => void handleSyncVault()}
              disabled={syncingVault}
              className="bt-btn bt-btn-primary px-3.5 py-2 text-xs shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingVault ? 'animate-spin' : ''}`} />
              {syncingVault ? 'Syncing...' : 'Sync Vault Now'}
            </button>
          </div>
          {syncResult && (
            <div className="text-xs font-mono p-2.5 rounded-lg bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
              {syncResult.imported} imported · {syncResult.pulled} pulled · {syncResult.pushed} pushed · {syncResult.exported} exported · {syncResult.unchanged} unchanged
            </div>
          )}
        </div>
      </section>

      {/* Desktop App Integration Card (visible inside Electron) */}
      {desktop && (
        <section className="bt-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Monitor className="w-4 h-4 text-[var(--bt-accent)]" />
              <span>Windows Desktop App</span>
            </div>
            <button
              onClick={() => void desktop.openDataFolder()}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open Data Folder
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[var(--bt-text-muted)]">
            <div className="bt-card-subtle p-3 flex items-center justify-between gap-2">
              <span>Global Quick Capture</span>
              <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">Space</kbd></span>
            </div>
            <div className="bt-card-subtle p-3 flex items-center justify-between gap-2">
              <span>Toggle Always-on-Top Timer</span>
              <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">P</kbd></span>
            </div>
          </div>
          <p className="text-xs text-[var(--bt-text-faint)]">
            Closing the main window minimizes BrainTrust to your Windows System Tray so your Pomodoro timer and notifications keep running. Right-click the tray icon to quit completely.
          </p>
        </section>
      )}
    </div>
  );
}
