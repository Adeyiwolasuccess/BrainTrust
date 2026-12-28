import { useCallback, useEffect, useState } from 'react';
import type { Settings, TodayResponse } from '@braintrust/shared';
import {
  CalendarCheck2,
  FileText,
  Layers,
  Menu,
  Scale,
  Settings as SettingsIcon,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { PomodoroBar } from './components/PomodoroBar.js';
import { QuickCaptureModal } from './components/QuickCaptureModal.js';
import { PomodoroProvider, usePomodoro } from './context/PomodoroContext.js';
import { api } from './lib/api.js';
import { FocusPage } from './pages/FocusPage.js';
import { NotesPage } from './pages/NotesPage.js';
import { SettingsExportPage } from './pages/SettingsExportPage.js';
import { TodayPage } from './pages/TodayPage.js';
import { TracksPage } from './pages/TracksPage.js';
import { WeeklyReviewPage } from './pages/WeeklyReviewPage.js';

type RouteId = 'today' | 'focus' | 'tracks' | 'review' | 'notes' | 'settings';

const NAV_ITEMS: Array<{ id: RouteId; label: string; icon: typeof CalendarCheck2 }> = [
  { id: 'today', label: 'Today', icon: CalendarCheck2 },
  { id: 'focus', label: 'Focus Timer', icon: Timer },
  { id: 'tracks', label: 'Tracks & Goals', icon: Layers },
  { id: 'review', label: 'Weekly Review', icon: Scale },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'settings', label: 'Settings & Export', icon: SettingsIcon },
];

function ShellInner({
  data,
  onRefresh,
  onSettingsUpdated,
  onToast,
}: {
  data: TodayResponse;
  onRefresh: () => void;
  onSettingsUpdated: (next: Settings) => void;
  onToast: (message: string) => void;
}) {
  const [route, setRoute] = useState<RouteId>('today');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const { isActive, isOvertime, remainingSeconds, overtimeSeconds, formatClock } = usePomodoro();

  // Global Ctrl+K / Cmd+K Quick Capture shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCaptureOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const navigate = (next: RouteId) => {
    setRoute(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[var(--bt-bg)] text-[var(--bt-text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col w-60 shrink-0 border-r border-[var(--bt-border)] bg-[var(--bt-surface)]">
        <div className="p-4 flex items-center gap-2.5 border-b border-[var(--bt-border)]">
          <img src="/icon.svg" alt="BrainTrust" className="w-7 h-7 rounded-lg" />
          <div>
            <div className="text-sm font-semibold tracking-tight leading-none">BrainTrust</div>
            <div className="text-[11px] text-[var(--bt-text-faint)] mt-0.5">2027 Command Center</div>
          </div>
        </div>

        <div className="p-3">
          <button
            onClick={() => setCaptureOpen(true)}
            className="w-full bt-btn bt-btn-ghost justify-between px-3 py-2 text-xs text-[var(--bt-text-muted)]"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[var(--bt-accent)]" />
              Quick Capture
            </span>
            <kbd className="bt-kbd">Ctrl K</kbd>
          </button>
        </div>

        <nav className="px-2.5 space-y-0.5 flex-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = route === id;
            return (
              <button
                key={id}
                onClick={() => navigate(id)}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bt-accent-soft)' : 'transparent',
                  color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                  fontWeight: active ? 500 : 400,
                }}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </span>
                {id === 'focus' && isActive && (
                  <span
                    className="font-mono text-[11px] tabular-nums"
                    style={{ color: isOvertime ? 'var(--bt-warn)' : 'var(--bt-success)' }}
                  >
                    {isOvertime ? `+${formatClock(overtimeSeconds)}` : formatClock(remainingSeconds)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[var(--bt-border)] text-[11px] text-[var(--bt-text-faint)] space-y-1">
          <div className="flex justify-between">
            <span>Logical Day</span>
            <span className="font-mono">{data.logicalDate}</span>
          </div>
          <div className="flex justify-between">
            <span>Rollover</span>
            <span className="font-mono">{String(data.settings.dayRolloverHour).padStart(2, '0')}:00</span>
          </div>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-[var(--bt-border)] bg-[var(--bt-surface)]/95 backdrop-blur">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="p-1.5 rounded-md hover:bg-[var(--bt-surface-2)] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <img src="/icon.svg" alt="BrainTrust" className="w-6 h-6 rounded" />
            <span className="font-semibold text-sm">BrainTrust</span>
          </div>
          <button
            onClick={() => setCaptureOpen(true)}
            className="bt-btn bt-btn-ghost px-2.5 py-1.5 text-xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--bt-accent)]" />
            Capture
          </button>
        </header>

        {mobileMenuOpen && (
          <div className="md:hidden border-b border-[var(--bt-border)] bg-[var(--bt-surface)] p-2 grid grid-cols-2 gap-1.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => navigate(id)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs cursor-pointer"
                style={{
                  backgroundColor: route === id ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  color: route === id ? 'var(--bt-accent)' : 'var(--bt-text)',
                }}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto pb-24">
          {route === 'today' && (
            <TodayPage
              data={data}
              onRefresh={onRefresh}
              onGoToFocus={() => navigate('focus')}
              onToast={onToast}
            />
          )}
          {route === 'focus' && (
            <FocusPage data={data} onRefresh={onRefresh} onToast={onToast} />
          )}
          {route === 'tracks' && (
            <TracksPage data={data} onRefresh={onRefresh} onToast={onToast} />
          )}
          {route === 'review' && (
            <WeeklyReviewPage logicalDate={data.logicalDate} onToast={onToast} />
          )}
          {route === 'notes' && (
            <NotesPage tracks={data.tracks} onToast={onToast} />
          )}
          {route === 'settings' && (
            <SettingsExportPage
              settings={data.settings}
              onSettingsUpdated={onSettingsUpdated}
              onToast={onToast}
            />
          )}
        </main>
      </div>

      {/* Persistent floating mini-bar when timer runs outside Focus Studio */}
      {route !== 'focus' && (
        <PomodoroBar tracks={data.tracks} onOpenFocus={() => navigate('focus')} />
      )}

      <QuickCaptureModal
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        tracks={data.tracks}
        logicalDate={data.logicalDate}
        onCaptured={(msg) => {
          onRefresh();
          onToast(msg);
        }}
      />
    </div>
  );
}

export function App() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refresh = useCallback(async () => {
    try {
      const res = await api.getToday();
      setData(res);
      setError(null);
      document.documentElement.classList.toggle('dark', res.settings.theme === 'dark');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach BrainTrust API');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSettingsUpdated = useCallback((next: Settings) => {
    document.documentElement.classList.toggle('dark', next.theme === 'dark');
    void refresh();
  }, [refresh]);

  if (error && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bt-card max-w-md w-full p-6 space-y-3 text-center">
          <h1 className="text-lg font-semibold">Cannot reach BrainTrust API</h1>
          <p className="text-sm text-[var(--bt-text-muted)]">{error}</p>
          <p className="text-xs text-[var(--bt-text-faint)]">
            Make sure the local API is running on port 3001 (<code className="font-mono">npm run dev</code>).
          </p>
          <button onClick={() => void refresh()} className="bt-btn bt-btn-primary px-4 py-2 text-xs mx-auto">
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--bt-text-muted)]">
        Loading BrainTrust...
      </div>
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
      <ShellInner
        data={data}
        onRefresh={() => void refresh()}
        onSettingsUpdated={handleSettingsUpdated}
        onToast={showToast}
      />

      {toast && (
        <div className="fixed top-4 right-4 z-50 bt-card px-4 py-2.5 text-xs font-medium shadow-xl border-[var(--bt-accent)]">
          {toast}
        </div>
      )}
    </PomodoroProvider>
  );
}
export default App;
