import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AccentColor, AuthStatusResponse, Settings, TextSize, Theme, TodayResponse, UiDensity } from '@braintrust/shared';
import {
  CalendarCheck2,
  ChevronDown,
  ChevronUp,
  Feather,
  FileText,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Music2,
  Pause,
  PictureInPicture2,
  Play,
  Scale,
  Settings as SettingsIcon,
  SkipForward,
  Sparkles,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { CelebrationBurst, type BurstEvent } from './components/CelebrationBurst.js';
import { GlobalEmbedDock } from './components/GlobalEmbedDock.js';
import { OnboardingModal } from './components/OnboardingModal.js';
import { PomodoroBar } from './components/PomodoroBar.js';
import { PomodoroMiniView } from './components/PomodoroMiniView.js';
import { PublicShareView } from './components/PublicShareView.js';
import { QuickCaptureModal } from './components/QuickCaptureModal.js';
import { SegmentedControl } from './components/SegmentedControl.js';
import { WelcomeAuthScreen, type WelcomeMode } from './components/WelcomeAuthScreen.js';
import { MusicProvider, useMusic } from './context/MusicContext.js';
import { PomodoroProvider, usePomodoro } from './context/PomodoroContext.js';
import { AMBIENT_LABELS } from './lib/ambient.js';
import { useMiniWindow } from './hooks/useMiniWindow.js';
import {
  api,
  clearStoredAuthToken,
  isLocalSessionUnlocked,
  setLocalSessionUnlocked,
} from './lib/api.js';
import { getDesktopBridge } from './lib/desktop.js';
import { playMicroSound, primeAudio } from './lib/sound.js';
import { FocusPage } from './pages/FocusPage.js';
import { NotesPage } from './pages/NotesPage.js';
import { SettingsExportPage } from './pages/SettingsExportPage.js';
import { TodayPage } from './pages/TodayPage.js';
import { TracksPage } from './pages/TracksPage.js';
import { WeeklyReviewPage } from './pages/WeeklyReviewPage.js';
import { WritingPage } from './pages/WritingPage.js';

type RouteId = 'today' | 'focus' | 'tracks' | 'review' | 'writing' | 'notes' | 'settings';

const NAV_ITEMS: Array<{ id: RouteId; label: string; icon: typeof CalendarCheck2; shortcut: string; group: number }> = [
  { id: 'today', label: 'Today', icon: CalendarCheck2, shortcut: '1', group: 0 },
  { id: 'focus', label: 'Focus Timer', icon: Timer, shortcut: '2', group: 0 },
  { id: 'tracks', label: 'Tracks & Goals', icon: Layers, shortcut: '3', group: 1 },
  { id: 'review', label: 'Weekly Review', icon: Scale, shortcut: '4', group: 1 },
  { id: 'writing', label: 'Writing', icon: Feather, shortcut: '5', group: 2 },
  { id: 'notes', label: 'Notes', icon: FileText, shortcut: '6', group: 2 },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, shortcut: '7', group: 3 },
];

const NAV_GROUPS: number[] = [0, 1, 2, 3];

function applyDomTheme(
  theme: Theme,
  accent?: AccentColor,
  density?: UiDensity,
  textSize?: TextSize,
): void {
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  if (accent) {
    document.documentElement.setAttribute('data-accent', accent);
    try {
      localStorage.setItem('braintrust_accent', accent);
    } catch {
      // ignore storage errors
    }
  }
  if (density) {
    document.documentElement.setAttribute('data-density', density);
    try {
      localStorage.setItem('braintrust_density', density);
    } catch {
      // ignore storage errors
    }
  }
  if (textSize) {
    document.documentElement.setAttribute('data-text-size', textSize);
    try {
      localStorage.setItem('braintrust_text_size', textSize);
    } catch {
      // ignore storage errors
    }
  }
  try {
    localStorage.setItem('braintrust_theme', theme);
  } catch {
    // ignore storage errors
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isDark ? '#0B1326' : '#F3F5FA');
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function ShellInner({
  data,
  authStatus,
  theme,
  accent,
  density,
  textSize,
  onToggleTheme,
  onPreviewAccent,
  onPreviewDensity,
  onPreviewTextSize,
  onOpenOnboarding,
  onOpenAuthGate,
  onSignOut,
  onAuthStatusUpdated,
  onRefresh,
  onSettingsUpdated,
  onToast,
  onCelebrate,
}: {
  data: TodayResponse;
  authStatus: AuthStatusResponse | null;
  theme: Theme;
  accent: AccentColor;
  density: UiDensity;
  textSize: TextSize;
  onToggleTheme: (next?: Theme) => void;
  onPreviewAccent: (next: AccentColor) => void;
  onPreviewDensity: (next: UiDensity) => void;
  onPreviewTextSize: (next: TextSize) => void;
  onOpenOnboarding: () => void;
  onOpenAuthGate: (mode: WelcomeMode) => void;
  onSignOut: () => void;
  onAuthStatusUpdated: (next: AuthStatusResponse) => void;
  onRefresh: () => void;
  onSettingsUpdated: (next: Settings) => void;
  onToast: (message: string) => void;
  onCelebrate: (color?: string) => void;
}) {
  const [route, setRoute] = useState<RouteId>('today');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const { isActive, isOvertime, remainingSeconds, overtimeSeconds, formatClock } = usePomodoro();
  const music = useMusic();
  const { isMiniOpen, pipContainer, closeMiniWindow, toggleMiniWindow } = useMiniWindow({
    theme,
    onToast,
  });

  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop) return;
    return desktop.onOpenQuickCapture(() => {
      setCaptureOpen(true);
    });
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCaptureOpen((prev) => !prev);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        onToggleTheme();
        return;
      }
      if (e.key === 'Escape' && zenMode && !captureOpen) {
        setZenMode(false);
        return;
      }
      if (!captureOpen && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(e.target)) {
        const match = NAV_ITEMS.find((item) => item.shortcut === e.key);
        if (match) {
          e.preventDefault();
          setRoute(match.id);
          setMobileMenuOpen(false);
          if (match.id !== 'focus') setZenMode(false);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [captureOpen, zenMode, onToggleTheme]);

  const navigate = (next: RouteId) => {
    setRoute(next);
    setMobileMenuOpen(false);
    if (next !== 'focus') setZenMode(false);
  };

  const hideChrome = zenMode && route === 'focus';
  const trimmedName = data.settings.displayName.trim();
  const workspaceLabel = trimmedName ? `${trimmedName}'s Workspace` : 'Workspace';
  const wordCommitment = data.commitments.find((c) => c.commitment.metricUnit === 'words')?.commitment ?? null;
  const activeRouteLabel = NAV_ITEMS.find((item) => item.id === route)?.label ?? 'Today';

  useEffect(() => {
    if (isActive) return;
    document.title = trimmedName
      ? `${activeRouteLabel} | ${trimmedName}'s Workspace`
      : `${activeRouteLabel} | BrainTrust`;
  }, [activeRouteLabel, isActive, trimmedName]);

  return (
    <div className="min-h-screen flex bt-app-bg text-[var(--bt-text)]">
      <a href="#main-content" className="bt-skip-link visually-hidden">
        Skip to content
      </a>

      {/* Floating Frosted Glass Sidebar */}
      {!hideChrome && (
        <aside className="hidden md:flex md:flex-col w-56 lg:w-60 shrink-0 bt-glass-sidebar md:m-3 md:mr-0 md:rounded-[20px] md:h-[calc(100vh-1.5rem)] sticky top-3 overflow-hidden">
          <div className="px-4 py-4 flex items-center gap-3 border-b border-[var(--bt-border)]">
            <div className="p-1.5 rounded-[10px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] shrink-0">
              <img src="/icon.svg" alt="" className="w-6 h-6 rounded-[5px]" />
            </div>
            <div className="min-w-0">
              <div className="bt-display text-[1.35rem] font-medium tracking-[-0.02em] leading-none">BrainTrust</div>
              <div className="text-sm text-[var(--bt-text-muted)] truncate mt-1">
                {workspaceLabel}
              </div>
            </div>
          </div>

          <div className="p-3">
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              className="w-full bt-btn bt-btn-ghost justify-between px-3 py-2 text-sm text-[var(--bt-text-muted)] min-h-[2.5rem]"
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="truncate">Quick Capture</span>
              </span>
              <kbd className="bt-kbd shrink-0">^K</kbd>
            </button>
          </div>

          <nav aria-label="Primary" className="px-2.5 flex-1 overflow-y-auto space-y-2 pb-3">
            {NAV_GROUPS.map((groupId, gIdx) => {
              const items = NAV_ITEMS.filter((i) => i.group === groupId);
              return (
                <div
                  key={groupId}
                  className={gIdx > 0 ? 'pt-2 border-t border-[var(--bt-border)] space-y-0.5' : 'space-y-0.5'}
                >
                  {items.map(({ id, label, icon: Icon, shortcut }) => {
                    const active = route === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => navigate(id)}
                        className="group w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[2.5rem] rounded-[10px] text-base transition-[color] duration-100 cursor-pointer relative"
                        style={{
                          backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                          color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                          fontWeight: active ? 600 : 500,
                          boxShadow: active
                            ? 'inset 0 0 0 1px color-mix(in oklab, var(--bt-accent) 28%, transparent)'
                            : undefined,
                        }}
                      >
                        {active && (
                          <span
                            className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-full"
                            style={{
                              backgroundColor: 'var(--bt-accent)',
                              boxShadow: '0 0 8px var(--bt-accent-glow)',
                            }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="flex items-center gap-2.5 pl-1 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{label}</span>
                        </span>
                        {id === 'focus' && isActive ? (
                          <span
                            className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums shrink-0"
                            style={{ color: isOvertime ? 'var(--bt-warn)' : 'var(--bt-accent)' }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full bt-pulse-dot"
                              style={{ backgroundColor: isOvertime ? 'var(--bt-warn)' : 'var(--bt-accent)' }}
                              aria-hidden="true"
                            />
                            {isOvertime ? `+${formatClock(overtimeSeconds)}` : formatClock(remainingSeconds)}
                          </span>
                        ) : id === 'focus' ? (
                          <span
                            role="button"
                            tabIndex={0}
                            aria-label={isMiniOpen ? 'Close Mini Timer' : 'Pop out Mini Timer'}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleMiniWindow();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                toggleMiniWindow();
                              }
                            }}
                            className="p-1 rounded-[6px] opacity-70 group-hover:opacity-100 hover:bg-[var(--bt-surface-2)] transition-opacity duration-150 shrink-0"
                            style={{ color: isMiniOpen ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
                            title={isMiniOpen ? 'Close Mini Timer' : 'Pop out Mini Timer'}
                          >
                            <PictureInPicture2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        ) : (
                          <kbd className="bt-kbd opacity-0 group-hover:opacity-100 transition-opacity duration-150 shrink-0">{shortcut}</kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          {/* Compact Now-Playing Bar */}
          {(music.sourceKind !== 'none' || music.ambientMode !== 'off') && (
            <div className="mx-3 mb-2.5 p-2.5 rounded-[10px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => navigate('focus')}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                title="Open Focus Timer"
              >
                <Music2
                  className={`w-4 h-4 shrink-0 ${(music.isPlaying || music.sourceKind === 'embed') ? 'bt-pulse-dot' : ''}`}
                  style={{ color: (music.isPlaying || music.sourceKind === 'embed') ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">
                    {music.activeTitle || AMBIENT_LABELS[music.ambientMode]}
                  </div>
                  <div className="text-sm text-[var(--bt-text-muted)] truncate">
                    {music.activeTitle ? music.activeSubtitle : 'Soundscape'}
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                {(music.sourceKind === 'local' || music.sourceKind === 'station') && (
                  <>
                    <button
                      type="button"
                      onClick={music.togglePlay}
                      className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface)] text-[var(--bt-text)] cursor-pointer transition-colors duration-150"
                      title={music.isPlaying ? 'Pause music' : 'Play music'}
                      aria-label={music.isPlaying ? 'Pause music' : 'Play music'}
                    >
                      {music.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                    </button>
                    <button
                      type="button"
                      onClick={music.nextTrack}
                      className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface)] text-[var(--bt-text-muted)] cursor-pointer transition-colors duration-150"
                      title="Next track or station"
                      aria-label="Next track or station"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {music.sourceKind === 'embed' && (
                  <>
                    <button
                      type="button"
                      onClick={music.toggleEmbedMinimized}
                      className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface)] text-[var(--bt-text)] cursor-pointer transition-colors duration-150"
                      title={music.embedMinimized ? 'Show player' : 'Minimize player'}
                      aria-label={music.embedMinimized ? 'Show player' : 'Minimize player'}
                    >
                      {music.embedMinimized ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={music.closeEmbed}
                      className="p-1.5 rounded-[6px] hover:bg-[var(--bt-surface)] text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer transition-colors duration-150"
                      title="Stop player"
                      aria-label="Stop and close player"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Account / Local Mode Footer Strip */}
          <div className="px-3 py-2.5 border-t border-[var(--bt-border)]">
            {authStatus?.account ? (
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-[var(--bt-accent-soft)] text-[var(--bt-accent)] text-sm font-bold flex items-center justify-center shrink-0">
                    {(authStatus.account.displayName || authStatus.account.email).slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate leading-tight">
                      {authStatus.account.displayName || 'Account'}
                    </div>
                    <div className="text-sm text-[var(--bt-text-muted)] truncate leading-tight">
                      {authStatus.account.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="p-1.5 rounded-[8px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] hover:bg-[var(--bt-surface-2)] cursor-pointer transition-colors duration-150 shrink-0"
                  title="Sign out and lock workspace"
                  aria-label="Sign out and lock workspace"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuthGate('signup')}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[8px] hover:bg-[var(--bt-surface-2)] text-sm text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] cursor-pointer transition-colors duration-150"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">Local Mode</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--bt-accent)] font-semibold shrink-0">
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign In
                </span>
              </button>
            )}
          </div>

          {/* Light / Dark Mode Segmented Switch */}
          <div className="p-3 border-t border-[var(--bt-border)]">
            <SegmentedControl
              ariaLabel="Color theme"
              fullWidth
              value={theme}
              onChange={(next) => onToggleTheme(next)}
              options={[
                { value: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />, title: 'Light mode (Alt+T)' },
                { value: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />, title: 'Dark mode (Alt+T)' },
              ]}
            />
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {!hideChrome && (
          <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bt-glass-sidebar border-x-0 border-t-0 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="p-2 rounded-[10px] hover:bg-[var(--bt-surface-2)] cursor-pointer shrink-0 transition-colors duration-150"
                aria-label="Toggle navigation"
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
              <img src="/icon.svg" alt="" className="w-6 h-6 rounded-[5px] shrink-0" />
              <span className="bt-display font-medium text-[1.25rem] tracking-[-0.02em] truncate">BrainTrust</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onToggleTheme()}
                className="bt-btn bt-btn-ghost p-2"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle Light or Dark Mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setCaptureOpen(true)}
                className="bt-btn bt-btn-ghost px-2.5 py-2 text-sm"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Capture
              </button>
            </div>
          </header>
        )}

        {!hideChrome && mobileMenuOpen && (
          <nav aria-label="Mobile" className="md:hidden bt-glass-sidebar border-x-0 border-t-0 p-2.5 grid grid-cols-2 gap-1.5 bt-page-in">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={route === id ? 'page' : undefined}
                onClick={() => navigate(id)}
                className="flex items-center gap-2 px-3 py-2.5 min-h-[2.75rem] rounded-[8px] text-sm font-medium cursor-pointer min-w-0 transition-[background-color,color] duration-150"
                style={{
                  backgroundColor: route === id ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  color: route === id ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </nav>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 w-full mx-auto min-w-0 outline-none ${
            hideChrome
              ? 'max-w-3xl p-4 sm:p-6 flex items-center justify-center min-h-screen'
              : 'max-w-6xl px-5 sm:px-7 lg:px-10 py-6 sm:py-8 pb-24'
          }`}
        >
          <div key={route} className="bt-page-in w-full min-w-0">
            {route === 'today' && (
              <TodayPage
                data={data}
                onRefresh={onRefresh}
                onGoToFocus={() => navigate('focus')}
                onGoToTracks={() => navigate('tracks')}
                onToast={onToast}
                onCelebrate={onCelebrate}
                soundEnabled={data.settings.soundEnabled}
              />
            )}
            {route === 'focus' && (
              <FocusPage
                data={data}
                zenMode={zenMode}
                isMiniOpen={isMiniOpen}
                onToggleZen={() => setZenMode((prev) => !prev)}
                onToggleMiniWindow={toggleMiniWindow}
                onGoToTracks={() => navigate('tracks')}
                onRefresh={onRefresh}
                onToast={onToast}
                onCelebrate={onCelebrate}
              />
            )}
            {route === 'tracks' && (
              <TracksPage
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                onCelebrate={onCelebrate}
                soundEnabled={data.settings.soundEnabled}
              />
            )}
            {route === 'review' && (
              <WeeklyReviewPage
                logicalDate={data.logicalDate}
                cloudSyncUrl={authStatus?.cloudSyncUrl || data.settings.cloudSyncUrl}
                onGoToTracks={() => navigate('tracks')}
                onToast={onToast}
                onCelebrate={onCelebrate}
                soundEnabled={data.settings.soundEnabled}
              />
            )}
            {route === 'writing' && (
              <WritingPage
                data={data}
                onRefresh={onRefresh}
                onGoToFocus={() => navigate('focus')}
                onToast={onToast}
                onCelebrate={onCelebrate}
              />
            )}
            {route === 'notes' && (
              <NotesPage
                tracks={data.tracks}
                logicalDate={data.logicalDate}
                vaultSyncDir={data.settings.vaultSyncDir}
                onToast={onToast}
              />
            )}
            {route === 'settings' && (
              <SettingsExportPage
                settings={{ ...data.settings, theme, accentColor: accent, uiDensity: density, textSize }}
                authStatus={authStatus}
                onAuthStatusUpdated={onAuthStatusUpdated}
                onOpenAuthGate={onOpenAuthGate}
                onSignOut={onSignOut}
                onThemePreview={onToggleTheme}
                onAccentPreview={onPreviewAccent}
                onDensityPreview={onPreviewDensity}
                onTextSizePreview={onPreviewTextSize}
                onOpenOnboarding={onOpenOnboarding}
                onSettingsUpdated={onSettingsUpdated}
                onToast={onToast}
              />
            )}
          </div>
        </main>
      </div>

      {route !== 'focus' && (
        <PomodoroBar
          tracks={data.tracks}
          isMiniOpen={isMiniOpen}
          onToggleMiniWindow={toggleMiniWindow}
          onOpenFocus={() => navigate('focus')}
        />
      )}

      <GlobalEmbedDock hasPomodoroBar={route !== 'focus' && isActive} />

      {pipContainer && createPortal(
        <PomodoroMiniView
          tracks={data.tracks}
          theme={theme}
          logicalDate={data.logicalDate}
          soundEnabled={data.settings.soundEnabled}
          onToggleTheme={() => onToggleTheme()}
          onFocusMainApp={() => window.focus()}
          onClose={closeMiniWindow}
          onRefresh={onRefresh}
          onCelebrate={onCelebrate}
        />,
        pipContainer,
      )}

      <QuickCaptureModal
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        tracks={data.tracks}
        wordCommitmentTitle={wordCommitment?.title ?? null}
        logicalDate={data.logicalDate}
        onCaptured={(msg) => {
          if (data.settings.soundEnabled) playMicroSound('check');
          onRefresh();
          onToast(msg);
        }}
      />
    </div>
  );
}

export function App() {
  const shareSlug = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('share')
    : null;
  const isStandaloneMini = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('mini') === '1';

  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [workspaceUnlocked, setWorkspaceUnlocked] = useState(false);
  const [welcomeGateMode, setWelcomeGateMode] = useState<WelcomeMode | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  const [data, setData] = useState<TodayResponse | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem('braintrust_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [accent, setAccent] = useState<AccentColor>(() => {
    try {
      const saved = localStorage.getItem('braintrust_accent');
      if (saved === 'indigo' || saved === 'emerald' || saved === 'amber' || saved === 'rose' || saved === 'sky' || saved === 'graphite') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'emerald';
  });
  const [density, setDensity] = useState<UiDensity>(() => {
    try {
      return localStorage.getItem('braintrust_density') === 'compact' ? 'compact' : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });
  const [textSize, setTextSize] = useState<TextSize>(() => {
    try {
      const saved = localStorage.getItem('braintrust_text_size');
      if (saved === 'small' || saved === 'default' || saved === 'large') return saved;
    } catch {
      // ignore
    }
    return 'default';
  });
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingRerun, setOnboardingRerun] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [burst, setBurst] = useState<BurstEvent | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const triggerCelebrate = useCallback((color?: string) => {
    setBurst({ id: Date.now() + Math.random(), color });
  }, []);

  useEffect(() => {
    if (!burst) return;
    const t = window.setTimeout(() => setBurst(null), 820);
    return () => window.clearTimeout(t);
  }, [burst]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    try {
      const savedToast = sessionStorage.getItem('braintrust_reset_toast');
      if (savedToast) {
        sessionStorage.removeItem('braintrust_reset_toast');
        showToast(savedToast);
      }
    } catch {
      // ignore storage errors
    }
  }, [showToast]);

  const refresh = useCallback(async () => {
    try {
      const res = await api.getToday();
      setData(res);
      setError(null);
      const isFreshWorkspace = !res.settings.onboardingCompleted && res.tracks.length === 0;
      if (isFreshWorkspace) {
        try {
          localStorage.removeItem('braintrust_pomodoro_v1');
          localStorage.removeItem('braintrust_theme');
        } catch {
          // ignore storage errors
        }
      }
      let savedLocal: string | null = null;
      if (!isFreshWorkspace) {
        try {
          savedLocal = localStorage.getItem('braintrust_theme');
        } catch {
          // ignore
        }
      }
      const resolvedTheme: Theme = savedLocal === 'light' || savedLocal === 'dark'
        ? savedLocal
        : res.settings.theme;
      setTheme(resolvedTheme);
      setAccent(res.settings.accentColor);
      setDensity(res.settings.uiDensity);
      setTextSize(res.settings.textSize);
      applyDomTheme(resolvedTheme, res.settings.accentColor, res.settings.uiDensity, res.settings.textSize);
      setAuthStatus((prev) => (prev ? {
        ...prev,
        displayName: res.settings.displayName,
        onboardingCompleted: res.settings.onboardingCompleted,
        skipWelcomeScreen: res.settings.skipWelcomeScreen,
        cloudSyncUrl: res.settings.cloudSyncUrl,
        cloudSyncEnabled: res.settings.cloudSyncEnabled,
        lastCloudSyncAt: res.settings.lastCloudSyncAt,
      } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach BrainTrust API');
    }
  }, []);

  const bootstrapAuth = useCallback(async () => {
    if (shareSlug) {
      setAuthChecked(true);
      return;
    }
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
      setError(null);
      let savedLocal: string | null = null;
      if (status.onboardingCompleted) {
        try {
          savedLocal = localStorage.getItem('braintrust_theme');
        } catch {
          // ignore
        }
      }
      const resolvedTheme: Theme = savedLocal === 'light' || savedLocal === 'dark'
        ? savedLocal
        : status.theme;
      setTheme(resolvedTheme);
      setAccent(status.accentColor);
      setDensity(status.uiDensity);
      setTextSize(status.textSize);
      applyDomTheme(resolvedTheme, status.accentColor, status.uiDensity, status.textSize);

      const canAutoEnter = status.hasAccount
        ? status.authenticated
        : (isStandaloneMini || isLocalSessionUnlocked() || (status.onboardingCompleted && status.skipWelcomeScreen));
      setWorkspaceUnlocked(canAutoEnter);
      setAuthChecked(true);
      if (canAutoEnter) {
        await refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach BrainTrust API');
      setAuthChecked(true);
    }
  }, [refresh, shareSlug, isStandaloneMini]);

  useEffect(() => {
    void bootstrapAuth();
  }, [bootstrapAuth]);

  useEffect(() => {
    const onExpired = () => {
      setWorkspaceUnlocked(false);
      setData(null);
      void api.getAuthStatus().then(setAuthStatus).catch(() => {});
    };
    window.addEventListener('braintrust:auth-expired', onExpired);
    return () => window.removeEventListener('braintrust:auth-expired', onExpired);
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      const res = await api.logoutAccount();
      setAuthStatus(res.status);
    } catch {
      // ignore offline logout error
    }
    clearStoredAuthToken();
    setLocalSessionUnlocked(false);
    setWorkspaceUnlocked(false);
    setWelcomeGateMode(null);
    setData(null);
    showToast('Signed out.');
  }, [showToast]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'braintrust_theme' && (e.newValue === 'light' || e.newValue === 'dark')) {
        setTheme(e.newValue);
        applyDomTheme(e.newValue);
      } else if (e.key === 'braintrust_text_size' && (e.newValue === 'small' || e.newValue === 'default' || e.newValue === 'large')) {
        setTextSize(e.newValue);
        document.documentElement.setAttribute('data-text-size', e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const handleToggleTheme = useCallback(
    (explicit?: Theme) => {
      primeAudio();
      const next: Theme = explicit ?? (theme === 'dark' ? 'light' : 'dark');
      setTheme(next);
      applyDomTheme(next);
      setData((prev) => (prev ? { ...prev, settings: { ...prev.settings, theme: next } } : prev));
      setAuthStatus((prev) => (prev ? { ...prev, theme: next } : prev));
      if (data?.settings.soundEnabled !== false) {
        playMicroSound('toggle');
      }
      if (workspaceUnlocked && !shareSlug) {
        api.updateSettings({ theme: next }).catch(() => {});
      }
      showToast(next === 'light' ? 'Switched to Light Mode' : 'Switched to Dark Mode');
    },
    [theme, data?.settings.soundEnabled, showToast, workspaceUnlocked, shareSlug],
  );

  const handlePreviewAccent = useCallback((next: AccentColor) => {
    setAccent(next);
    applyDomTheme(theme, next, density, textSize);
  }, [theme, density, textSize]);

  const handlePreviewDensity = useCallback((next: UiDensity) => {
    setDensity(next);
    applyDomTheme(theme, accent, next, textSize);
  }, [theme, accent, textSize]);

  const handlePreviewTextSize = useCallback((next: TextSize) => {
    setTextSize(next);
    applyDomTheme(theme, accent, density, next);
  }, [theme, accent, density]);

  const handleSettingsUpdated = useCallback((next: Settings) => {
    setTheme(next.theme);
    setAccent(next.accentColor);
    setDensity(next.uiDensity);
    setTextSize(next.textSize);
    applyDomTheme(next.theme, next.accentColor, next.uiDensity, next.textSize);
    void refresh();
  }, [refresh]);

  if (shareSlug) {
    return (
      <PublicShareView
        slug={shareSlug}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  if (error && !data && !authStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bt-app-bg">
        <div className="bt-card max-w-md w-full p-6 space-y-3 text-center">
          <h1 className="text-lg font-semibold">Cannot reach BrainTrust API</h1>
          <p className="text-base text-[var(--bt-text-muted)]">{error}</p>
          <p className="text-sm text-[var(--bt-text-muted)]">
            Make sure the local API is running on port 3001 (<code className="font-mono">npm run dev</code>).
          </p>
          <button onClick={() => void bootstrapAuth()} className="bt-btn bt-btn-primary px-4 py-2 text-sm mx-auto">
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center text-base text-[var(--bt-text-muted)] bt-app-bg">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--bt-accent)] bt-pulse-dot" />
          Loading BrainTrust...
        </div>
      </div>
    );
  }

  if (authStatus && (!workspaceUnlocked || welcomeGateMode !== null)) {
    return (
      <WelcomeAuthScreen
        status={authStatus}
        theme={theme}
        initialMode={welcomeGateMode ?? (authStatus.hasAccount ? 'signin' : 'welcome')}
        onToggleTheme={handleToggleTheme}
        onBackToWorkspace={workspaceUnlocked && welcomeGateMode !== null && (!authStatus.hasAccount || authStatus.authenticated)
          ? () => setWelcomeGateMode(null)
          : undefined}
        onUnlocked={(nextStatus) => {
          setAuthStatus(nextStatus);
          setWorkspaceUnlocked(true);
          setWelcomeGateMode(null);
          setOnboardingDismissed(false);
          void refresh();
        }}
      />
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bt-app-bg">
        <div className="bt-card max-w-md w-full p-6 space-y-3 text-center">
          <h1 className="text-lg font-semibold">Cannot reach BrainTrust API</h1>
          <p className="text-base text-[var(--bt-text-muted)]">{error}</p>
          <p className="text-sm text-[var(--bt-text-muted)]">
            Make sure the local API is running on port 3001 (<code className="font-mono">npm run dev</code>).
          </p>
          <button onClick={() => void refresh()} className="bt-btn bt-btn-primary px-4 py-2 text-sm mx-auto">
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center text-base text-[var(--bt-text-muted)] bt-app-bg">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--bt-accent)] bt-pulse-dot" />
          Loading BrainTrust...
        </div>
      </div>
    );
  }

  if (!isStandaloneMini && !data.settings.onboardingCompleted && !onboardingDismissed) {
    return (
      <OnboardingModal
        standalone
        settings={{ ...data.settings, theme, accentColor: accent, uiDensity: density, textSize }}
        isRerun={false}
        onPreviewTheme={handleToggleTheme}
        onPreviewAccent={handlePreviewAccent}
        onPreviewTextSize={handlePreviewTextSize}
        onCompleted={(next) => {
          setOnboardingDismissed(true);
          handleSettingsUpdated(next);
          showToast('Workspace ready.');
        }}
        onSkip={async () => {
          setOnboardingDismissed(true);
          try {
            await api.updateSettings({ onboardingCompleted: true });
            void refresh();
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  if (isStandaloneMini) {
    return (
      <PomodoroProvider
        settings={data.settings}
        tracks={data.tracks}
        logicalDate={data.logicalDate}
        onDataChanged={() => void refresh()}
        onToast={showToast}
      >
        <PomodoroMiniView
          tracks={data.tracks}
          theme={theme}
          logicalDate={data.logicalDate}
          soundEnabled={data.settings.soundEnabled}
          onToggleTheme={() => handleToggleTheme()}
          onRefresh={() => void refresh()}
          onCelebrate={triggerCelebrate}
        />
        <CelebrationBurst burst={burst} />
      </PomodoroProvider>
    );
  }

  return (
    <PomodoroProvider
      settings={data.settings}
      tracks={data.tracks}
      logicalDate={data.logicalDate}
      onDataChanged={() => void refresh()}
      onToast={showToast}
    >
      <MusicProvider initialMusicDir={data.settings.musicDir} onToast={showToast}>
        <ShellInner
          data={data}
          authStatus={authStatus}
          theme={theme}
          accent={accent}
          density={density}
          textSize={textSize}
          onToggleTheme={handleToggleTheme}
          onPreviewAccent={handlePreviewAccent}
          onPreviewDensity={handlePreviewDensity}
          onPreviewTextSize={handlePreviewTextSize}
          onOpenOnboarding={() => {
            setOnboardingRerun(true);
            setOnboardingOpen(true);
          }}
          onOpenAuthGate={(mode) => setWelcomeGateMode(mode)}
          onSignOut={() => void handleSignOut()}
          onAuthStatusUpdated={setAuthStatus}
          onRefresh={() => void refresh()}
          onSettingsUpdated={handleSettingsUpdated}
          onToast={showToast}
          onCelebrate={triggerCelebrate}
        />

        {onboardingOpen && !isStandaloneMini && (
          <OnboardingModal
            settings={{ ...data.settings, theme, accentColor: accent, uiDensity: density, textSize }}
            isRerun={onboardingRerun}
            onPreviewTheme={handleToggleTheme}
            onPreviewAccent={handlePreviewAccent}
            onPreviewTextSize={handlePreviewTextSize}
            onCompleted={(next) => {
              setOnboardingOpen(false);
              handleSettingsUpdated(next);
              showToast(onboardingRerun ? 'Preferences updated.' : 'Workspace ready.');
            }}
            onSkip={async () => {
              setOnboardingOpen(false);
              if (!data.settings.onboardingCompleted) {
                try {
                  await api.updateSettings({ onboardingCompleted: true });
                  void refresh();
                } catch {
                  // ignore
                }
              }
            }}
            onClose={onboardingRerun ? () => setOnboardingOpen(false) : undefined}
          />
        )}

        <CelebrationBurst burst={burst} />

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bt-card-elevated rounded-full px-5 py-2.5 text-sm font-semibold bt-page-in flex items-center gap-2.5 max-w-[calc(100vw-2rem)]"
          >
            <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] shrink-0" aria-hidden="true" style={{ boxShadow: '0 0 8px var(--bt-accent-glow)' }} />
            <span className="truncate">{toast}</span>
          </div>
        )}
      </MusicProvider>
    </PomodoroProvider>
  );
}
export default App;
