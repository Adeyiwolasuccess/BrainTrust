import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ACCENT_PALETTES,
  TEXT_SIZE_LABELS,
  type AccentColor,
  type AuthStatusResponse,
  type CloudSyncResult,
  type DesktopUpdateState,
  type PomodoroPreset,
  type RemoteSyncMode,
  type Settings,
  type TextSize,
  type Theme,
  type UiDensity,
  type VaultSyncResult,
  type VaultWatcherStatus,
} from '@braintrust/shared';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  FolderOutput,
  KeyRound,
  LogIn,
  LogOut,
  Minus,
  Monitor,
  Moon,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Share2,
  Save,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader.js';
import { SegmentedControl } from '../components/SegmentedControl.js';
import { ShareProgressModal } from '../components/ShareProgressModal.js';
import { api } from '../lib/api.js';
import { getDesktopBridge } from '../lib/desktop.js';

const ACCENT_KEYS = Object.keys(ACCENT_PALETTES) as AccentColor[];
const TEXT_SIZE_OPTIONS: TextSize[] = ['small', 'default', 'large'];

export function SettingsExportPage({
  settings,
  authStatus,
  onAuthStatusUpdated,
  onOpenAuthGate,
  onSignOut,
  onThemePreview,
  onAccentPreview,
  onDensityPreview,
  onTextSizePreview,
  onOpenOnboarding,
  onSettingsUpdated,
  onToast,
}: {
  settings: Settings;
  authStatus?: AuthStatusResponse | null;
  onAuthStatusUpdated?: (next: AuthStatusResponse) => void;
  onOpenAuthGate?: (mode: 'welcome' | 'signin' | 'signup') => void;
  onSignOut?: () => void;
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
  const [skipWelcomeScreen, setSkipWelcomeScreen] = useState(settings.skipWelcomeScreen);
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [changingPw, setChangingPw] = useState(false);
  const [cloudUrl, setCloudUrl] = useState(settings.cloudSyncUrl);
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudToken, setCloudToken] = useState('');
  const [cloudMode, setCloudMode] = useState<RemoteSyncMode>('merge');
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudResult, setCloudResult] = useState<CloudSyncResult | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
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
    setSkipWelcomeScreen(settings.skipWelcomeScreen);
    setCloudUrl(settings.cloudSyncUrl);
  }, [settings.displayName, settings.accentColor, settings.uiDensity, settings.textSize, settings.autoVaultSync, settings.skipWelcomeScreen, settings.cloudSyncUrl]);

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
          res.backupPath ? 'Workspace reset. JSON backup saved.' : 'Workspace reset.',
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

  const handleToggleSkipWelcome = async () => {
    const next = !skipWelcomeScreen;
    setSkipWelcomeScreen(next);
    try {
      const updated = await api.updateSettings({ skipWelcomeScreen: next });
      onSettingsUpdated(updated);
      if (authStatus && onAuthStatusUpdated) {
        onAuthStatusUpdated({ ...authStatus, skipWelcomeScreen: next });
      }
      onToast(next ? 'BrainTrust will open straight to Today.' : 'Welcome screen enabled on launch.');
    } catch {
      setSkipWelcomeScreen(!next);
    }
  };

  const handleChangePassword = async () => {
    setPwError(null);
    setChangingPw(true);
    try {
      await api.changePassword({ currentPassword: currentPw, newPassword: newPw });
      setCurrentPw('');
      setNewPw('');
      setPwOpen(false);
      onToast('Password updated.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setChangingPw(false);
    }
  };

  const handleCloudSync = async (direction: 'push' | 'pull') => {
    setCloudError(null);
    setCloudResult(null);
    const trimmedUrl = cloudUrl.trim();
    if (!trimmedUrl) {
      setCloudError('Enter your BrainTrust Cloud Server URL first.');
      return;
    }
    setCloudSyncing(true);
    try {
      const res = await api.syncCloud({
        remoteUrl: trimmedUrl,
        direction,
        mode: cloudMode,
        ...(cloudToken.trim() ? { token: cloudToken.trim() } : {}),
        ...(!cloudToken.trim() && cloudEmail.trim() && cloudPassword
          ? { email: cloudEmail.trim(), password: cloudPassword }
          : {}),
      });
      setCloudResult(res);
      if (res.remoteToken && !cloudToken.trim()) {
        setCloudToken(res.remoteToken);
      }
      setCloudPassword('');
      const refreshedSettings = await api.getSettings();
      onSettingsUpdated(refreshedSettings);
      if (onAuthStatusUpdated) {
        const refreshedAuth = await api.getAuthStatus();
        onAuthStatusUpdated(refreshedAuth);
      }
      onToast(direction === 'push' ? 'Pushed workspace to cloud server.' : 'Pulled workspace from cloud server.');
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setCloudSyncing(false);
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
            type="button"
            onClick={onOpenOnboarding}
            className="bt-btn bt-btn-ghost px-3 py-2 text-sm"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Setup Wizard
          </button>
        )}
        primaryAction={(
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="bt-btn bt-btn-primary px-4 py-2 text-base"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      />

      {/* Appearance & Timer Defaults */}
      <section className="bt-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--bt-border)]">
          <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em]">Appearance & Rhythm</h2>
        </div>

        <div className="divide-y divide-[var(--bt-border)]">
          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label htmlFor="settings-display-name" className="min-w-0">
              <div className="text-base font-medium">Display Name</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Used for your workspace title and greeting.</div>
            </label>
            <input
              id="settings-display-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="bt-input w-full sm:w-64 px-3 py-2 text-base shrink-0"
            />
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Theme</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Shortcut: Alt + T</div>
            </div>
            <SegmentedControl
              ariaLabel="Theme"
              size="md"
              value={theme}
              onChange={handlePickTheme}
              options={[
                { value: 'light', label: 'Light', icon: <Sun className="w-4 h-4" aria-hidden="true" /> },
                { value: 'dark', label: 'Dark', icon: <Moon className="w-4 h-4" aria-hidden="true" /> },
              ]}
            />
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Accent Palette</div>
              <div className="text-sm text-[var(--bt-text-muted)]">{ACCENT_PALETTES[accentColor].label}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5" role="radiogroup" aria-label="Accent palette">
              {ACCENT_KEYS.map((key) => {
                const pal = ACCENT_PALETTES[key];
                const active = accentColor === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={pal.label}
                    title={pal.label}
                    onClick={() => handlePickAccent(key)}
                    className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform duration-150 hover:scale-105"
                    style={{
                      backgroundColor: pal.swatch,
                      outline: active ? '2px solid var(--bt-text)' : '2px solid transparent',
                      outlineOffset: '3px',
                      boxShadow: active ? `0 0 16px -1px ${pal.swatch}88` : undefined,
                    }}
                  >
                    {active && <Check className="w-3.5 h-3.5 text-white stroke-[3]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Text Size</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Scales all interface typography consistently.</div>
            </div>
            <SegmentedControl
              ariaLabel="Text size"
              size="md"
              value={textSize}
              onChange={handlePickTextSize}
              options={TEXT_SIZE_OPTIONS.map((sz) => ({ value: sz, label: TEXT_SIZE_LABELS[sz] }))}
            />
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Density</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Adjust vertical padding across cards and lists.</div>
            </div>
            <SegmentedControl
              ariaLabel="UI density"
              size="md"
              value={uiDensity}
              onChange={handlePickDensity}
              options={[
                { value: 'comfortable', label: 'Comfortable' },
                { value: 'compact', label: 'Compact' },
              ]}
            />
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label htmlFor="settings-rollover" className="min-w-0">
              <div className="text-base font-medium">Day Rollover Hour</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Late-night sessions before this hour count toward yesterday.</div>
            </label>
            <select
              id="settings-rollover"
              value={rolloverHour}
              onChange={(e) => setRolloverHour(Number(e.target.value))}
              className="bt-input w-full sm:w-52 px-3 py-2 text-base shrink-0"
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

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label htmlFor="settings-preset" className="min-w-0">
              <div className="text-base font-medium">Default Focus Preset</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Starting focus and break interval.</div>
            </label>
            <select
              id="settings-preset"
              value={preset}
              onChange={(e) => setPreset(e.target.value as PomodoroPreset)}
              className="bt-input w-full sm:w-52 px-3 py-2 text-base shrink-0"
            >
              <option value="15/3">15 / 3 · Starter</option>
              <option value="25/5">25 / 5 · Classic</option>
              <option value="50/10">50 / 10 · Deep Work</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Custom Timer</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Focus and break minutes when Custom is selected.</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                aria-label="Custom focus minutes"
                type="number"
                min={1}
                max={180}
                value={customFocus}
                onChange={(e) => setCustomFocus(Number(e.target.value) || 45)}
                className="bt-input w-20 px-3 py-2 text-base tabular-nums text-center"
              />
              <span className="text-sm text-[var(--bt-text-muted)]">/</span>
              <input
                aria-label="Custom break minutes"
                type="number"
                min={1}
                max={60}
                value={customBreak}
                onChange={(e) => setCustomBreak(Number(e.target.value) || 10)}
                className="bt-input w-20 px-3 py-2 text-base tabular-nums text-center"
              />
              <span className="text-sm text-[var(--bt-text-muted)]">min</span>
            </div>
          </div>

          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Sound Effects</div>
              <div className="text-sm text-[var(--bt-text-muted)]">Completion chimes and subtle check-in cues.</div>
            </div>
            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" aria-hidden="true" /> : <VolumeX className="w-4 h-4" aria-hidden="true" />}
              {soundEnabled ? 'Sounds enabled' : 'Sounds muted'}
            </button>
          </div>
        </div>
      </section>

      {/* Export & Folder Sync */}
      <section className="bt-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--bt-border)]">
          <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em] flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--bt-text-muted)]" aria-hidden="true" />
            Export & Sync
          </h2>
        </div>

        <div className="divide-y divide-[var(--bt-border)]">
          <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-y sm:divide-y-0 divide-[var(--bt-border)]">
            <a
              href="/api/export/json"
              download="braintrust-backup.json"
              className="px-5 py-4 flex items-center gap-3 hover:bg-[var(--bt-surface-2)]/60 transition-colors duration-150 min-w-0"
            >
              <Download className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-base font-medium">Full JSON Backup</div>
                <div className="text-sm text-[var(--bt-text-muted)]">All tracks, goals, logs, and notes.</div>
              </div>
            </a>

            <a
              href="/api/export/markdown?format=bundle"
              download="braintrust-vault-bundle.md"
              className="px-5 py-4 flex items-center gap-3 hover:bg-[var(--bt-surface-2)]/60 transition-colors duration-150 min-w-0"
            >
              <FileCode2 className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-base font-medium">Markdown Bundle (.md)</div>
                <div className="text-sm text-[var(--bt-text-muted)]">All notes with YAML frontmatter.</div>
              </div>
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-y sm:divide-y-0 divide-[var(--bt-border)]">
            <a
              href="/api/export/csv/checkins"
              download="braintrust-checkins.csv"
              className="px-5 py-4 flex items-center gap-3 hover:bg-[var(--bt-surface-2)]/60 transition-colors duration-150 min-w-0"
            >
              <Download className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-base font-medium">checkins.csv</div>
                <div className="text-sm text-[var(--bt-text-muted)]">Track, target, floor, status, and tags.</div>
              </div>
            </a>

            <a
              href="/api/export/csv/focus-sessions"
              download="braintrust-focus-sessions.csv"
              className="px-5 py-4 flex items-center gap-3 hover:bg-[var(--bt-surface-2)]/60 transition-colors duration-150 min-w-0"
            >
              <Download className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-base font-medium">focus-sessions.csv</div>
                <div className="text-sm text-[var(--bt-text-muted)]">Presets, duration, overtime, and outcomes.</div>
              </div>
            </a>
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm text-[var(--bt-text-muted)]">
              Write individual <code className="font-mono">.md</code> files to <code className="font-mono">exports/vault/</code>.
            </div>
            <button
              type="button"
              onClick={() => void handleExportVault()}
              disabled={exportingVault}
              className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
            >
              <FolderOutput className="w-4 h-4" aria-hidden="true" />
              {exportingVault ? 'Exporting...' : 'Export Markdown'}
            </button>
          </div>

          {vaultResult && (
            <div className="px-5 py-3 text-sm font-mono bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] break-all">
              Wrote {vaultResult.fileCount} files to {vaultResult.vaultDir}
            </div>
          )}

          <div className="px-5 py-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-medium">Two-Way Local Folder Sync</h3>
                <p className="text-sm text-[var(--bt-text-muted)] mt-0.5">
                  Sync notes cleanly with any local Markdown folder.
                </p>
              </div>
              <button
                type="button"
                aria-pressed={autoVaultSync}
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
                  aria-hidden="true"
                />
                {autoVaultSync ? 'Auto-Sync: ON' : 'Auto-Sync: OFF'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                aria-label="Local Markdown vault folder path"
                value={vaultSyncDir}
                onChange={(e) => setVaultSyncDir(e.target.value)}
                placeholder="Leave blank for exports/vault..."
                className="bt-input flex-1 px-3 py-2 text-sm font-mono min-w-0"
              />
              {desktop && (
                <button
                  type="button"
                  onClick={() => void handleChooseVaultDir()}
                  className="bt-btn bt-btn-ghost px-3 py-2 text-sm shrink-0"
                >
                  <FolderOpen className="w-4 h-4" aria-hidden="true" />
                  Choose Folder
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSyncVault()}
                disabled={syncingVault}
                className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${syncingVault ? 'animate-spin' : ''}`} aria-hidden="true" />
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
              <div role="alert" className="text-sm font-mono p-2.5 rounded-[8px] bg-[var(--bt-danger-soft)] text-[var(--bt-danger)] break-all">
                Watcher error: {vaultStatus.lastError}
              </div>
            )}

            {syncResult && (
              <div className="text-sm tabular-nums p-2.5 rounded-[8px] bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
                {syncResult.imported} imported · {syncResult.pulled} pulled · {syncResult.pushed} pushed · {syncResult.exported} exported · {syncResult.unchanged} unchanged
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Desktop App Settings */}
      {desktop && (
        <section className="bt-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--bt-border)] flex flex-wrap items-center justify-between gap-3">
            <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em] flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[var(--bt-text-muted)]" aria-hidden="true" />
              Desktop App
            </h2>
            <button
              type="button"
              onClick={() => void desktop.openDataFolder()}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
            >
              <FolderOpen className="w-4 h-4" aria-hidden="true" />
              Open Data Folder
            </button>
          </div>

          <div className="divide-y divide-[var(--bt-border)]">
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-medium">
                  App Updates
                  {updateState && (
                    <span className="ml-2 text-sm tabular-nums text-[var(--bt-text-muted)]">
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
                    updateState.message ?? `Version v${updateState.availableVersion} ready. Restart to install.`
                  )}
                  {updateState?.status === 'error' && (updateState.message ?? 'Could not check for updates right now.')}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {updateState && (
                  <button
                    type="button"
                    onClick={() => void desktop.openExternal(updateState.releaseUrl)}
                    className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                  >
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    Releases
                  </button>
                )}
                <button
                  type="button"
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
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                      Restart & Install
                    </>
                  ) : updateState?.status === 'available' ? (
                    <>
                      <Download className="w-4 h-4" aria-hidden="true" />
                      {updateState.canAutoInstall ? 'Download Update' : 'Open Release'}
                    </>
                  ) : updateState?.status === 'downloading' ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Downloading...
                    </>
                  ) : updateState?.status === 'checking' ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Checking...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                      Check for Updates
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-base font-medium">Window Zoom</div>
                <div className="text-sm text-[var(--bt-text-muted)]">
                  Shortcuts: Ctrl +, Ctrl =, Ctrl -, Ctrl 0 (including numpad)
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void desktop.setZoomFactor(zoomFactor - 0.1).then(setZoomFactor)}
                  className="bt-btn bt-btn-ghost p-1.5"
                  aria-label="Zoom out"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="text-sm font-semibold tabular-nums w-14 text-center">
                  {Math.round(zoomFactor * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => void desktop.setZoomFactor(zoomFactor + 0.1).then(setZoomFactor)}
                  className="bt-btn bt-btn-ghost p-1.5"
                  aria-label="Zoom in"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => void desktop.resetZoom().then(setZoomFactor)}
                  className="bt-btn bt-btn-ghost px-2.5 py-1.5 text-sm"
                >
                  Reset
                </button>
              </div>
            </div>

            {autoLaunch.supported && (
              <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Power className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="text-base font-medium">Launch with Windows</div>
                    <div className="text-sm text-[var(--bt-text-muted)]">Starts quietly for hotkeys and timers.</div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-pressed={autoLaunch.enabled}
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

            <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[var(--bt-text-muted)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Quick Capture</span>
                <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">Space</kbd></span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Mini Timer</span>
                <span className="font-mono"><kbd className="bt-kbd">Ctrl</kbd>+<kbd className="bt-kbd">Shift</kbd>+<kbd className="bt-kbd">P</kbd></span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Account, Cloud Sync & Sharing */}
      <section className="bt-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--bt-border)]">
          <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em] flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[var(--bt-text-muted)]" aria-hidden="true" />
            Account, Cloud Sync & Sharing
          </h2>
        </div>

        <div className="divide-y divide-[var(--bt-border)]">
          {/* Account */}
          <div className="px-5 py-4 space-y-3">
            {authStatus?.account ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-base font-medium truncate">
                      Signed in as {authStatus.account.displayName || authStatus.account.email}
                    </div>
                    <div className="text-sm text-[var(--bt-text-muted)] truncate">{authStatus.account.email}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => { setPwOpen((v) => !v); setPwError(null); }}
                      className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                    >
                      <KeyRound className="w-4 h-4" aria-hidden="true" />
                      Change Password
                    </button>
                    {onSignOut && (
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                      >
                        <LogOut className="w-4 h-4" aria-hidden="true" />
                        Sign Out
                      </button>
                    )}
                  </div>
                </div>

                {pwOpen && (
                  <div className="pt-3 border-t border-[var(--bt-border)] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      aria-label="Current password"
                      type="password"
                      autoComplete="current-password"
                      value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)}
                      placeholder="Current password"
                      className="bt-input px-3 py-2 text-sm"
                    />
                    <input
                      aria-label="New password"
                      type="password"
                      autoComplete="new-password"
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      placeholder="New password (8+ chars)"
                      className="bt-input px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleChangePassword()}
                      disabled={changingPw || !currentPw || newPw.length < 8}
                      className="bt-btn bt-btn-ghost px-3 py-2 text-sm"
                    >
                      {changingPw ? 'Updating...' : 'Update Password'}
                    </button>
                    {pwError && (
                      <p role="alert" className="sm:col-span-3 text-sm text-[var(--bt-danger)]">
                        {pwError}
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-base font-medium">Local-only workspace</div>
                  <div className="text-sm text-[var(--bt-text-muted)]">
                    Create an optional account to lock this device with email and password.
                  </div>
                </div>
                {onOpenAuthGate && (
                  <button
                    type="button"
                    onClick={() => onOpenAuthGate('signup')}
                    className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    Create Account / Sign In
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Startup Welcome Screen (local mode) */}
          {!authStatus?.hasAccount && (
            <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-base font-medium">Welcome screen on launch</div>
                <div className="text-sm text-[var(--bt-text-muted)]">
                  Show the Welcome / Sign-In screen before entering your workspace.
                </div>
              </div>
              <button
                type="button"
                aria-pressed={!skipWelcomeScreen}
                onClick={() => void handleToggleSkipWelcome()}
                className="bt-btn px-3 py-1.5 text-sm border shrink-0"
                style={{
                  borderColor: !skipWelcomeScreen ? 'var(--bt-accent)' : 'var(--bt-border)',
                  backgroundColor: !skipWelcomeScreen ? 'var(--bt-accent-soft)' : 'transparent',
                  color: !skipWelcomeScreen ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                }}
              >
                {!skipWelcomeScreen ? 'Shown on launch' : 'Skipped on launch'}
              </button>
            </div>
          )}

          {/* Self-Hosted Cloud Sync */}
          <div className="px-5 py-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-medium">Self-Hosted Cloud Sync</h3>
                <p className="text-sm text-[var(--bt-text-muted)]">
                  Sync with any remote BrainTrust server you host.
                  {settings.lastCloudSyncAt ? ` Last synced ${new Date(settings.lastCloudSyncAt).toLocaleString()}.` : ''}
                </p>
              </div>
              <SegmentedControl
                ariaLabel="Cloud sync mode"
                value={cloudMode}
                onChange={setCloudMode}
                options={[
                  { value: 'merge', label: 'Merge' },
                  { value: 'overwrite', label: 'Overwrite' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label htmlFor="settings-cloud-url" className="visually-hidden">Cloud Server URL</label>
                <input
                  id="settings-cloud-url"
                  type="url"
                  spellCheck={false}
                  value={cloudUrl}
                  onChange={(e) => setCloudUrl(e.target.value)}
                  placeholder="https://braintrust.example.com"
                  className="bt-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
              <input
                aria-label="Remote account email"
                type="email"
                spellCheck={false}
                value={cloudEmail}
                onChange={(e) => setCloudEmail(e.target.value)}
                placeholder="Remote email (optional)"
                className="bt-input px-3 py-2 text-sm"
              />
              <input
                aria-label="Remote account password"
                type="password"
                value={cloudPassword}
                onChange={(e) => setCloudPassword(e.target.value)}
                placeholder="Remote password (optional)"
                className="bt-input px-3 py-2 text-sm"
              />
              <div className="sm:col-span-2">
                <input
                  aria-label="Remote bearer token"
                  type="password"
                  value={cloudToken}
                  onChange={(e) => setCloudToken(e.target.value)}
                  placeholder="Or paste remote session token (optional)"
                  className="bt-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCloudSync('push')}
                disabled={cloudSyncing}
                className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm"
              >
                <CloudUpload className="w-4 h-4" aria-hidden="true" />
                {cloudSyncing ? 'Syncing...' : 'Push to Cloud'}
              </button>
              <button
                type="button"
                onClick={() => void handleCloudSync('pull')}
                disabled={cloudSyncing}
                className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm"
              >
                <CloudDownload className="w-4 h-4" aria-hidden="true" />
                {cloudSyncing ? 'Syncing...' : 'Pull from Cloud'}
              </button>
            </div>

            {cloudError && (
              <div role="alert" className="text-sm p-2.5 rounded-[8px] bg-[var(--bt-danger-soft)] text-[var(--bt-danger)]">
                {cloudError}
              </div>
            )}

            {cloudResult && (
              <div className="text-sm tabular-nums p-2.5 rounded-[8px] bg-[var(--bt-accent-soft)] text-[var(--bt-accent)]">
                {cloudResult.action === 'pushed' ? 'Pushed' : 'Pulled'} ({cloudResult.mode}): {cloudResult.tracks} tracks, {cloudResult.commitments} commitments, {cloudResult.notes} notes.
              </div>
            )}
          </div>

          {/* Privacy-Safe Sharing */}
          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-base font-medium">Privacy-Safe Progress Sharing</div>
              <div className="text-sm text-[var(--bt-text-muted)]">
                Share weekly focus hours, consistency, and streaks without exposing private notes.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              Share Weekly Progress
            </button>
          </div>
        </div>
      </section>

      {/* Workspace Data */}
      <section className="bt-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--bt-border)]">
          <h2 className="bt-display text-[1.35rem] leading-tight font-medium tracking-[-0.015em]">Workspace Data</h2>
        </div>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleRestoreFileChange(e)}
        />

        <div className="divide-y divide-[var(--bt-border)]">
          <div className="px-5 py-4 space-y-3">
            {!pendingRestore ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-[var(--bt-text-muted)]">
                  Restore tracks, goals, commitments, history, and notes from a BrainTrust JSON backup.
                </p>
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  Choose Backup (.json)
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-base font-medium truncate">
                    Restore {pendingRestore.fileName}?
                  </div>
                  <p className="text-sm text-[var(--bt-text-muted)] tabular-nums">
                    {pendingRestore.displayName ? `${pendingRestore.displayName} · ` : ''}
                    {pendingRestore.trackCount} tracks · {pendingRestore.commitmentCount} commitments · {pendingRestore.noteCount} notes.
                    Current data is backed up automatically first.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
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
                    type="button"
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
              <div role="alert" className="text-sm p-2.5 rounded-[8px] bg-[var(--bt-danger-soft)] text-[var(--bt-danger)]">
                {restoreError}
              </div>
            )}
          </div>

          <div className="px-5 py-4">
            {!confirmResetOpen ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-[var(--bt-text-muted)]">
                  Saves an automatic JSON backup, clears all tracks, commitments, sessions, and notes, and reopens the Setup Wizard.
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="bt-btn bt-btn-ghost px-3.5 py-2 text-sm shrink-0"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Reset Workspace
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-base font-medium">Reset this workspace to blank?</div>
                  <p className="text-sm text-[var(--bt-text-muted)]">
                    A JSON backup will be saved to your data backups folder before clearing everything.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    disabled={resetting}
                    className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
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
        </div>
      </section>
      <ShareProgressModal
        open={shareOpen}
        cloudSyncUrl={cloudUrl || settings.cloudSyncUrl}
        onClose={() => setShareOpen(false)}
        onToast={onToast}
      />
    </div>
  );
}
