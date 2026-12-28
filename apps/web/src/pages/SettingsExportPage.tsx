import { useState } from 'react';
import type { PomodoroPreset, Settings } from '@braintrust/shared';
import {
  Database,
  Download,
  FileCode2,
  FolderOutput,
  Moon,
  Save,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../lib/api.js';

export function SettingsExportPage({
  settings,
  onSettingsUpdated,
  onToast,
}: {
  settings: Settings;
  onSettingsUpdated: (next: Settings) => void;
  onToast: (message: string) => void;
}) {
  const [rolloverHour, setRolloverHour] = useState(settings.dayRolloverHour);
  const [theme, setTheme] = useState(settings.theme);
  const [preset, setPreset] = useState<PomodoroPreset>(settings.defaultPomodoroPreset);
  const [customFocus, setCustomFocus] = useState(settings.customFocusMinutes);
  const [customBreak, setCustomBreak] = useState(settings.customBreakMinutes);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [saving, setSaving] = useState(false);

  const [vaultResult, setVaultResult] = useState<{ vaultDir: string; fileCount: number } | null>(null);
  const [exportingVault, setExportingVault] = useState(false);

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
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
          Settings & Export
        </h1>
        <p className="text-sm text-[var(--bt-text-muted)] mt-1">
          Your 2027 data belongs to you — export to JSON, Pandas-ready CSV, or an Obsidian Markdown vault anytime.
        </p>
      </div>

      {/* Preferences Card */}
      <section className="bt-card p-5 space-y-5">
        <h2 className="text-sm font-medium">Workspace Defaults</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1">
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
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1">Theme</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setTheme('dark')}
                className="bt-btn py-2 text-xs border"
                style={{
                  borderColor: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'dark' ? 'var(--bt-accent-soft)' : 'transparent',
                }}
              >
                <Moon className="w-3.5 h-3.5" /> Obsidian Dark
              </button>
              <button
                onClick={() => setTheme('light')}
                className="bt-btn py-2 text-xs border"
                style={{
                  borderColor: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: theme === 'light' ? 'var(--bt-accent-soft)' : 'transparent',
                }}
              >
                <Sun className="w-3.5 h-3.5" /> Notion Light
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1">Default Pomodoro Preset</label>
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
            <label className="block text-xs text-[var(--bt-text-muted)] mb-1">Custom Timer (Focus / Break min)</label>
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
            {soundEnabled ? 'Timer chime enabled' : 'Timer chime muted'}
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
        <div className="flex items-center gap-2 font-medium text-sm">
          <Database className="w-4 h-4 text-[var(--bt-accent)]" />
          <span>Backups, Data Science CSVs & Obsidian Export</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="/api/export/json"
            download="braintrust-backup.json"
            className="bt-card-subtle p-3.5 flex items-start gap-3 hover:border-[var(--bt-accent)] transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--bt-accent)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium">Full JSON Backup</div>
              <div className="text-xs text-[var(--bt-text-faint)]">Tracks, goals, commitments, check-ins, focus logs, notes.</div>
            </div>
          </a>

          <a
            href="/api/export/markdown?format=bundle"
            download="braintrust-vault-bundle.md"
            className="bt-card-subtle p-3.5 flex items-start gap-3 hover:border-[var(--bt-accent)] transition-colors"
          >
            <FileCode2 className="w-4 h-4 text-[var(--bt-warn)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium">Markdown Bundle (.md)</div>
              <div className="text-xs text-[var(--bt-text-faint)]">All notes with Obsidian YAML frontmatter.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/checkins"
            download="braintrust-checkins.csv"
            className="bt-card-subtle p-3.5 flex items-start gap-3 hover:border-[var(--bt-success)] transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--bt-success)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium">checkins.csv (Pandas-ready)</div>
              <div className="text-xs text-[var(--bt-text-faint)]">Includes track, unit, target, floor, friction tags.</div>
            </div>
          </a>

          <a
            href="/api/export/csv/focus-sessions"
            download="braintrust-focus-sessions.csv"
            className="bt-card-subtle p-3.5 flex items-start gap-3 hover:border-[var(--bt-success)] transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--bt-success)] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium">focus-sessions.csv (Pandas-ready)</div>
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
      </section>
    </div>
  );
}
