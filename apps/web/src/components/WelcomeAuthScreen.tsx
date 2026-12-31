import { useState, type FormEvent } from 'react';
import {
  formatDisplayDate,
  type AuthStatusResponse,
  type Theme,
} from '@braintrust/shared';
import {
  ArrowLeft,
  ArrowRight,
  Cloud,
  Eye,
  EyeOff,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { api, setLocalSessionUnlocked, setStoredAuthToken } from '../lib/api.js';
import { SegmentedControl } from './SegmentedControl.js';

export type WelcomeMode = 'welcome' | 'signin' | 'signup';

export function WelcomeAuthScreen({
  status,
  theme,
  initialMode = 'welcome',
  onToggleTheme,
  onUnlocked,
  onBackToWorkspace,
}: {
  status: AuthStatusResponse;
  theme: Theme;
  initialMode?: WelcomeMode;
  onToggleTheme: (next?: Theme) => void;
  onUnlocked: (nextStatus: AuthStatusResponse) => void;
  onBackToWorkspace?: () => void;
}) {
  const effectiveInitial: WelcomeMode = status.hasAccount ? 'signin' : initialMode;
  const [mode, setMode] = useState<WelcomeMode>(effectiveInitial);
  const [skipNextTime, setSkipNextTime] = useState(status.skipWelcomeScreen);
  const [showRemoteField, setShowRemoteField] = useState(false);

  const [name, setName] = useState(status.displayName);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remoteUrl, setRemoteUrl] = useState(status.cloudSyncUrl);
  const [remember, setRemember] = useState(true);
  const [showPw, setShowPw] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedName = status.displayName.trim();
  const heading = !status.onboardingCompleted
    ? 'Welcome to BrainTrust'
    : trimmedName
      ? `Welcome back, ${trimmedName}`
      : 'Welcome back';
  const subtitle = status.onboardingCompleted
    ? formatDisplayDate(status.logicalDate)
    : 'A calm local-first studio for commitments, deep focus, and linked notes.';

  const handleContinueLocally = async () => {
    setError(null);
    setSubmitting(true);
    try {
      setLocalSessionUnlocked(true);
      let nextSkip = status.skipWelcomeScreen;
      if (status.onboardingCompleted && skipNextTime !== status.skipWelcomeScreen) {
        await api.updateSettings({ skipWelcomeScreen: skipNextTime });
        nextSkip = skipNextTime;
      }
      onUnlocked({ ...status, skipWelcomeScreen: nextSkip });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const cleanedRemote = remoteUrl.trim();
      if (!status.hasAccount && showRemoteField && cleanedRemote) {
        const synced = await api.syncCloud({
          remoteUrl: cleanedRemote,
          email: email.trim(),
          password,
          direction: 'pull',
          mode: 'merge',
        });
        setLocalSessionUnlocked(true);
        const refreshed = await api.getAuthStatus();
        onUnlocked({
          ...refreshed,
          cloudSyncUrl: synced.remoteUrl,
          cloudSyncEnabled: true,
          lastCloudSyncAt: synced.syncedAt,
        });
        return;
      }

      const res = await api.loginAccount({ email: email.trim(), password, remember });
      setStoredAuthToken(res.token, remember);
      setLocalSessionUnlocked(true);
      onUnlocked(res.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.registerAccount({
        email: email.trim(),
        password,
        displayName: name.trim() || undefined,
        remember,
      });
      setStoredAuthToken(res.token, remember);
      setLocalSessionUnlocked(true);
      onUnlocked(res.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between p-5 sm:p-8 bt-app-bg text-[var(--bt-text)]">
      {/* Top Bar */}
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBackToWorkspace && (
            <button
              type="button"
              onClick={onBackToWorkspace}
              className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back
            </button>
          )}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-[10px] bg-[var(--bt-surface)] border border-[var(--bt-border)] shrink-0">
              <img src="/icon.svg" alt="" className="w-6 h-6 rounded-[5px]" />
            </div>
            <span className="bt-display text-[1.35rem] font-medium tracking-[-0.02em] leading-none truncate">
              BrainTrust
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleTheme()}
          className="bt-btn bt-btn-ghost p-2 rounded-full"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle Light or Dark Mode"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
        </button>
      </header>

      {/* Center Editorial Studio Stage */}
      <main className="w-full max-w-md mx-auto my-8 space-y-6 bt-page-in">
        <div className="text-center space-y-2">
          <h1 className="bt-display text-[clamp(2rem,1.6rem+1.5vw,2.7rem)] leading-[1.08] font-medium tracking-[-0.025em] text-[var(--bt-text)]">
            {heading}
          </h1>
          <p className="text-base text-[var(--bt-text-muted)]">
            {subtitle}
          </p>
        </div>

        <section className="bt-card-elevated p-6 sm:p-7 space-y-5">
          {!status.hasAccount && (
            <SegmentedControl
              ariaLabel="Entry mode"
              mode="tablist"
              fullWidth
              size="md"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setError(null);
              }}
              options={[
                { value: 'welcome', label: 'Welcome' },
                { value: 'signin', label: 'Sign In' },
                { value: 'signup', label: 'Account' },
              ]}
            />
          )}

          {status.hasAccount && (
            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--bt-border)]">
              <Lock className="w-4 h-4 text-[var(--bt-accent)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-base font-semibold leading-tight">Sign in to unlock</div>
                {status.emailHint && (
                  <div className="text-sm text-[var(--bt-text-muted)] truncate">{status.emailHint}</div>
                )}
              </div>
            </div>
          )}

          {/* Mode: Welcome (Local-First) */}
          {!status.hasAccount && mode === 'welcome' && (
            <div className="space-y-5">
              <p className="text-base text-[var(--bt-text-muted)] leading-relaxed">
                Your workspace stays stored locally in SQLite first. Open straight into your desk, or create an optional account for device lock, cloud sync, and streak sharing.
              </p>

              <button
                type="button"
                onClick={() => void handleContinueLocally()}
                disabled={submitting}
                className="bt-btn bt-btn-primary w-full py-2.5 text-base"
              >
                {submitting ? 'Opening...' : 'Continue Locally'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              {status.onboardingCompleted && (
                <label className="flex items-center gap-2.5 text-sm text-[var(--bt-text-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipNextTime}
                    onChange={(e) => setSkipNextTime(e.target.checked)}
                  />
                  <span>Open straight to workspace next time</span>
                </label>
              )}

              <div className="pt-4 border-t border-[var(--bt-border)] flex flex-wrap items-center justify-between gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setError(null); }}
                  className="font-medium text-[var(--bt-accent)] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('signin'); setShowRemoteField(true); setError(null); }}
                  className="inline-flex items-center gap-1.5 text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] cursor-pointer transition-colors duration-150"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  Sync from server
                </button>
              </div>
            </div>
          )}

          {/* Mode: Sign In */}
          {(status.hasAccount || mode === 'signin') && (
            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
              {!status.hasAccount && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-[var(--bt-text-muted)]">
                    Connect to a self-hosted BrainTrust server to pull your workspace.
                  </span>
                </div>
              )}

              <div>
                <label htmlFor="signin-email" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Email
                </label>
                <input
                  id="signin-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="bt-input w-full px-3.5 py-2.5 text-base"
                />
              </div>

              <div>
                <label htmlFor="signin-password" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="signin-password"
                    name="password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="bt-input w-full pl-3.5 pr-11 py-2.5 text-base"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((prev) => !prev)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-[8px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] cursor-pointer"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {!status.hasAccount && (
                <div className="space-y-1.5">
                  <label htmlFor="signin-cloud-url" className="block text-sm font-medium text-[var(--bt-text-muted)]">
                    Cloud Server URL
                  </label>
                  <input
                    id="signin-cloud-url"
                    name="cloudUrl"
                    type="url"
                    spellCheck={false}
                    required={showRemoteField}
                    value={remoteUrl}
                    onChange={(e) => {
                      setRemoteUrl(e.target.value);
                      if (!showRemoteField) setShowRemoteField(true);
                    }}
                    placeholder="https://braintrust.example.com"
                    className="bt-input w-full px-3.5 py-2 text-sm font-mono"
                  />
                </div>
              )}

              <label className="flex items-center gap-2.5 text-sm text-[var(--bt-text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span>Stay signed in on this device</span>
              </label>

              {error && (
                <p role="alert" className="text-sm text-[var(--bt-danger)] bg-[var(--bt-danger-soft)] px-3 py-2 rounded-[10px]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="bt-btn bt-btn-primary w-full py-2.5 text-base"
              >
                {submitting ? 'Signing in...' : (!status.hasAccount && showRemoteField && remoteUrl.trim() ? 'Sign In & Sync' : 'Sign In')}
              </button>
            </form>
          )}

          {/* Mode: Create Account */}
          {!status.hasAccount && mode === 'signup' && (
            <form onSubmit={(e) => void handleSignUp(e)} className="space-y-4">
              <div>
                <label htmlFor="signup-name" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Name (optional)
                </label>
                <input
                  id="signup-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="bt-input w-full px-3.5 py-2.5 text-base"
                />
              </div>

              <div>
                <label htmlFor="signup-email" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Email
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="bt-input w-full px-3.5 py-2.5 text-base"
                />
              </div>

              <div>
                <label htmlFor="signup-password" className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    name="new-password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    enterKeyHint="done"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="bt-input w-full pl-3.5 pr-11 py-2.5 text-base"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((prev) => !prev)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-[8px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] cursor-pointer"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[var(--bt-text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span>Stay signed in on this device</span>
              </label>

              {error && (
                <p role="alert" className="text-sm text-[var(--bt-danger)] bg-[var(--bt-danger-soft)] px-3 py-2 rounded-[10px]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="bt-btn bt-btn-primary w-full py-2.5 text-base"
              >
                {submitting ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          )}
        </section>
      </main>

      {/* Bottom Privacy Line */}
      <footer className="w-full max-w-5xl mx-auto text-center text-sm text-[var(--bt-text-muted)] flex items-center justify-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[var(--bt-accent)] shrink-0" aria-hidden="true" />
        <span>Local-first SQLite storage. Notes never leave your device unless you enable sync.</span>
      </footer>
    </div>
  );
}
