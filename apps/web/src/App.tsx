import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AccentColor, Settings, TextSize, Theme, TodayResponse, UiDensity } from '@braintrust/shared';
import {
  CalendarCheck2,
  ChevronDown,
  ChevronUp,
  Feather,
  FileText,
  Layers,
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
import { QuickCaptureModal } from './components/QuickCaptureModal.js';
import { MusicProvider, useMusic } from './context/MusicContext.js';
import { PomodoroProvider, usePomodoro } from './context/PomodoroContext.js';
import { AMBIENT_LABELS } from './lib/ambient.js';
import { useMiniWindow } from './hooks/useMiniWindow.js';
import { api } from './lib/api.js';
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

const NAV_ITEMS: Array<{ id: RouteId; label: string; icon: typeof CalendarCheck2; shortcut: string }> = [
  { id: 'today', label: 'Today', icon: CalendarCheck2, shortcut: '1' },
  { id: 'focus', label: 'Focus Timer', icon: Timer, shortcut: '2' },
  { id: 'tracks', label: 'Tracks & Goals', icon: Layers, shortcut: '3' },
  { id: 'review', label: 'Weekly Review', icon: Scale, shortcut: '4' },
  { id: 'writing', label: 'Writing', icon: Feather, shortcut: '5' },
  { id: 'notes', label: 'Notes', icon: FileText, shortcut: '6' },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, shortcut: '7' },
];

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
    meta.setAttribute('content', isDark ? '#0B0D10' : '#FAFAF9');
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function ShellInner({
  data,
  theme,
  accent,
  density,
  textSize,
  onToggleTheme,
  onPreviewAccent,
  onPreviewDensity,
  onPreviewTextSize,
  onOpenOnboarding,
  onRefresh,
  onSettingsUpdated,
  onToast,
  onCelebrate,
}: {
  data: TodayResponse;
  theme: Theme;
  accent: AccentColor;
  density: UiDensity;
  textSize: TextSize;
  onToggleTheme: (next?: Theme) => void;
  onPreviewAccent: (next: AccentColor) => void;
  onPreviewDensity: (next: UiDensity) => void;
  onPreviewTextSize: (next: TextSize) => void;
  onOpenOnboarding: () => void;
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

  return (
    <div className="min-h-screen flex bt-app-bg text-[var(--bt-text)]">
      {/* Desktop Sidebar */}
      {!hideChrome && (
        <aside className="hidden md:flex md:flex-col w-56 shrink-0 border-r border-[var(--bt-border)] bg-[var(--bt-surface)] sticky top-0 h-screen">
          <div className="p-3.5 flex items-center gap-2.5 border-b border-[var(--bt-border)]">
            <div className="p-1 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] shrink-0">
              <img src="/icon.svg" alt="BrainTrust" className="w-6 h-6 rounded-[4px]" />
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight leading-tight">BrainTrust</div>
              <div className="text-sm text-[var(--bt-text-muted)] truncate">
                {workspaceLabel}
              </div>
            </div>
          </div>

          <div className="p-2.5">
            <button
              onClick={() => setCaptureOpen(true)}
              className="w-full bt-btn bt-btn-ghost justify-between px-2.5 py-2 text-sm text-[var(--bt-text-muted)]"
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Capture</span>
              </span>
              <kbd className="bt-kbd shrink-0">^K</kbd>
            </button>
          </div>

          <nav className="px-2 space-y-0.5 flex-1 overflow-y-auto">
            {NAV_ITEMS.map(({ id, label, icon: Icon, shortcut }) => {
              const active = route === id;
              return (
                <button
                  key={id}
                  onClick={() => navigate(id)}
                  className="group w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] text-base transition-colors cursor-pointer relative"
                  style={{
                    backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                    color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r-[4px]"
                      style={{ backgroundColor: 'var(--bt-accent)' }}
                    />
                  )}
                  <span className="flex items-center gap-2 pl-1 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  {id === 'focus' && isActive ? (
                    <span
                      className="inline-flex items-center gap-1 font-mono text-sm font-semibold tabular-nums shrink-0"
                      style={{ color: isOvertime ? 'var(--bt-warn)' : 'var(--bt-accent)' }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bt-pulse-dot"
                        style={{ backgroundColor: isOvertime ? 'var(--bt-warn)' : 'var(--bt-accent)' }}
                      />
                      {isOvertime ? `+${formatClock(overtimeSeconds)}` : formatClock(remainingSeconds)}
                    </span>
                  ) : id === 'focus' ? (
                    <span
                      role="button"
                      tabIndex={0}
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
                      className="p-1 rounded-[8px] opacity-70 group-hover:opacity-100 hover:bg-[var(--bt-surface-2)] transition-opacity shrink-0"
                      style={{ color: isMiniOpen ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
                      title={isMiniOpen ? 'Close Mini Timer' : 'Pop out Mini Timer'}
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <kbd className="bt-kbd opacity-0 group-hover:opacity-100 transition-opacity shrink-0">{shortcut}</kbd>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact Now-Playing Bar */}
          {(music.sourceKind !== 'none' || music.ambientMode !== 'off') && (
            <div className="mx-2.5 mb-2 p-2.5 rounded-[12px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] flex items-center justify-between gap-2">
              <button
                onClick={() => navigate('focus')}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                title="Open Focus Timer"
              >
                <Music2
                  className={`w-3.5 h-3.5 shrink-0 ${(music.isPlaying || music.sourceKind === 'embed') ? 'bt-pulse-dot' : ''}`}
                  style={{ color: (music.isPlaying || music.sourceKind === 'embed') ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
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
                      onClick={music.togglePlay}
                      className="p-1 rounded-[8px] hover:bg-[var(--bt-surface)] text-[var(--bt-text)] cursor-pointer"
                      title={music.isPlaying ? 'Pause music' : 'Play music'}
                    >
                      {music.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                    </button>
                    <button
                      onClick={music.nextTrack}
                      className="p-1 rounded-[8px] hover:bg-[var(--bt-surface)] text-[var(--bt-text-muted)] cursor-pointer"
                      title="Next track / station"
                    >
                      <SkipForward className="w-3 h-3" />
                    </button>
                  </>
                )}
                {music.sourceKind === 'embed' && (
                  <>
                    <button
                      onClick={music.toggleEmbedMinimized}
                      className="p-1 rounded-[8px] hover:bg-[var(--bt-surface)] text-[var(--bt-text)] cursor-pointer"
                      title={music.embedMinimized ? 'Show player' : 'Minimize player (keeps playing)'}
                      aria-label={music.embedMinimized ? 'Show player' : 'Minimize player (keeps playing)'}
                    >
                      {music.embedMinimized ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                    <button
                      onClick={music.closeEmbed}
                      className="p-1 rounded-[8px] hover:bg-[var(--bt-surface)] text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer"
                      title="Stop & close player"
                      aria-label="Stop and close player"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Light / Dark Mode Switch */}
          <div className="p-2.5 border-t border-[var(--bt-border)] space-y-2">
            <div
              className="grid grid-cols-2 p-1 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)]"
              role="group"
              aria-label="Color theme"
            >
              <button
                onClick={() => onToggleTheme('light')}
                className="bt-btn py-1.5 text-sm rounded-[8px]"
                style={{
                  backgroundColor: theme === 'light' ? 'var(--bt-surface)' : 'transparent',
                  color: theme === 'light' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                  border: theme === 'light' ? '1px solid var(--bt-border)' : '1px solid transparent',
                }}
                title="Switch to Light Mode (Alt+T)"
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
              <button
                onClick={() => onToggleTheme('dark')}
                className="bt-btn py-1.5 text-sm rounded-[8px]"
                style={{
                  backgroundColor: theme === 'dark' ? 'var(--bt-surface)' : 'transparent',
                  color: theme === 'dark' ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                  border: theme === 'dark' ? '1px solid var(--bt-border)' : '1px solid transparent',
                }}
                title="Switch to Dark Mode (Alt+T)"
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {!hideChrome && (
          <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-[var(--bt-border)] bg-[var(--bt-surface)] gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="p-1.5 rounded-[8px] hover:bg-[var(--bt-surface-2)] cursor-pointer shrink-0"
                aria-label="Toggle navigation"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
              <img src="/icon.svg" alt="BrainTrust" className="w-6 h-6 rounded-[4px] shrink-0" />
              <span className="font-bold text-base tracking-tight truncate">{workspaceLabel}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => onToggleTheme()}
                className="bt-btn bt-btn-ghost p-2"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle Light or Dark Mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={() => setCaptureOpen(true)}
                className="bt-btn bt-btn-ghost px-2.5 py-1.5 text-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Capture
              </button>
            </div>
          </header>
        )}

        {!hideChrome && mobileMenuOpen && (
          <div className="md:hidden border-b border-[var(--bt-border)] bg-[var(--bt-surface)] p-2.5 grid grid-cols-2 gap-1.5 bt-page-in">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => navigate(id)}
                className="flex items-center gap-2 px-3 py-2 rounded-[8px] text-sm font-medium cursor-pointer min-w-0"
                style={{
                  backgroundColor: route === id ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  color: route === id ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        )}

        <main
          className={`flex-1 w-full mx-auto min-w-0 ${
            hideChrome
              ? 'max-w-3xl p-4 sm:p-6 flex items-center justify-center min-h-screen'
              : 'max-w-5xl px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24'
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
      if (!res.settings.onboardingCompleted) {
        setOnboardingRerun(false);
        setOnboardingOpen(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach BrainTrust API');
    }
  }, []);

  const isStandaloneMini = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('mini') === '1';

  useEffect(() => {
    void refresh();
  }, [refresh]);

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
      if (data?.settings.soundEnabled !== false) {
        playMicroSound('toggle');
      }
      api.updateSettings({ theme: next }).catch(() => {});
      showToast(next === 'light' ? 'Switched to Light Mode' : 'Switched to Dark Mode');
    },
    [theme, data?.settings.soundEnabled, showToast],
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
            className="fixed top-4 right-4 z-50 bt-card px-4 py-2.5 text-sm font-semibold bt-page-in flex items-center gap-2 max-w-[calc(100vw-2rem)]"
            style={{ borderColor: 'var(--bt-border-strong)' }}
          >
            <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] shrink-0" />
            <span className="truncate">{toast}</span>
          </div>
        )}
      </MusicProvider>
    </PomodoroProvider>
  );
}
export default App;
