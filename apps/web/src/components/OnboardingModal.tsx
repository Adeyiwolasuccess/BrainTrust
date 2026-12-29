import { useState } from 'react';
import {
  ACCENT_PALETTES,
  WORKSPACE_TEMPLATES,
  type AccentColor,
  type OnboardingTrackDraft,
  type PomodoroPreset,
  type Settings,
  type Theme,
  type UiDensity,
  type WorkspaceTemplateId,
} from '@braintrust/shared';
import { ArrowLeft, ArrowRight, Check, Moon, Plus, Sparkles, Sun, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';

const ACCENT_KEYS = Object.keys(ACCENT_PALETTES) as AccentColor[];
const TEMPLATE_LIST = Object.values(WORKSPACE_TEMPLATES);
const TRACK_COLORS = ['#6366F1', '#10B981', '#F59E0B', '#EC4899', '#0EA5E9', '#8B5CF6', '#14B8A6', '#F43F5E'];

function toDrafts(templateId: WorkspaceTemplateId): OnboardingTrackDraft[] {
  return WORKSPACE_TEMPLATES[templateId].tracks.map((t) => ({
    name: t.name,
    color: t.color,
    icon: t.icon,
    weeklyTargetMinutes: t.weeklyTargetMinutes,
  }));
}

export function OnboardingModal({
  settings,
  onPreviewTheme,
  onPreviewAccent,
  onPreviewDensity,
  onCompleted,
  onSkip,
  onClose,
  isRerun = false,
}: {
  settings: Settings;
  onPreviewTheme: (next: Theme) => void;
  onPreviewAccent: (next: AccentColor) => void;
  onPreviewDensity: (next: UiDensity) => void;
  onCompleted: (next: Settings) => void;
  onSkip: () => void;
  onClose?: () => void;
  isRerun?: boolean;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [theme, setTheme] = useState<Theme>(settings.theme);
  const [accentColor, setAccentColor] = useState<AccentColor>(settings.accentColor);
  const [uiDensity, setUiDensity] = useState<UiDensity>(settings.uiDensity);
  const [dayRolloverHour, setDayRolloverHour] = useState(settings.dayRolloverHour);
  const [defaultPreset, setDefaultPreset] = useState<PomodoroPreset>(settings.defaultPomodoroPreset);
  const [templateId, setTemplateId] = useState<WorkspaceTemplateId>('balanced_life');
  const [customTracks, setCustomTracks] = useState<OnboardingTrackDraft[]>(() => toDrafts('balanced_life'));
  const [tracksEdited, setTracksEdited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newTrackName, setNewTrackName] = useState('');

  const pickTemplate = (id: WorkspaceTemplateId) => {
    setTemplateId(id);
    setCustomTracks(toDrafts(id));
    setTracksEdited(false);
  };

  const handleAddTrack = () => {
    const trimmed = newTrackName.trim();
    if (!trimmed || customTracks.length >= 8) return;
    setCustomTracks((prev) => [
      ...prev,
      {
        name: trimmed,
        color: TRACK_COLORS[prev.length % TRACK_COLORS.length]!,
        icon: 'compass',
        weeklyTargetMinutes: 180,
      },
    ]);
    setNewTrackName('');
    setTracksEdited(true);
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const payloadTracks = tracksEdited
        ? customTracks.filter((t) => t.name.trim().length > 0)
        : undefined;
      const res = await api.applyOnboarding({
        displayName: displayName.trim(),
        templateId,
        theme,
        accentColor,
        uiDensity,
        dayRolloverHour,
        defaultPomodoroPreset: defaultPreset,
        customTracks: payloadTracks,
        replaceStarterData: !isRerun,
      });
      onCompleted(res.settings);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
      <div
        className="bt-card w-full max-w-2xl overflow-hidden bt-page-in flex flex-col max-h-[90vh]"
        style={{ boxShadow: 'var(--bt-shadow-pop)' }}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--bt-border)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-1.5 rounded-xl bg-[var(--bt-accent-soft)] border border-[var(--bt-border)]">
              <Sparkles className="w-4 h-4 text-[var(--bt-accent)]" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">
                {isRerun ? 'Workspace Setup Wizard' : 'Welcome to BrainTrust'}
              </h2>
              <p className="text-[11px] text-[var(--bt-text-faint)]">
                Step {step} of 3 · Tailor everything to how you work
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {([1, 2, 3] as const).map((s) => (
              <span
                key={s}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: step === s ? '24px' : '10px',
                  backgroundColor: step >= s ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
                }}
              />
            ))}
            {(isRerun || onClose) && (
              <button
                onClick={onClose ?? onSkip}
                className="ml-2 p-1.5 rounded-lg hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-faint)] cursor-pointer"
                aria-label="Close setup wizard"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-lg font-bold tracking-tight">Make it yours</h3>
                <p className="text-xs text-[var(--bt-text-muted)] mt-1">
                  Pick a theme, live accent palette, and layout density. You can change these anytime in Settings.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Your Name (optional)
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Used for a quiet greeting on Today..."
                  className="bt-input w-full px-3.5 py-2.5 text-sm"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => { setTheme('light'); onPreviewTheme('light'); }}
                  className="p-4 rounded-xl border text-left transition-all cursor-pointer"
                  style={{
                    borderColor: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: theme === 'light' ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Sun className="w-4 h-4 text-amber-500" />
                    {theme === 'light' && <Check className="w-4 h-4 text-[var(--bt-accent)]" />}
                  </div>
                  <div className="text-sm font-semibold">Paper White</div>
                  <div className="text-[11px] text-[var(--bt-text-faint)] mt-0.5">Warm editorial daylight</div>
                </button>
                <button
                  onClick={() => { setTheme('dark'); onPreviewTheme('dark'); }}
                  className="p-4 rounded-xl border text-left transition-all cursor-pointer"
                  style={{
                    borderColor: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: theme === 'dark' ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Moon className="w-4 h-4 text-indigo-400" />
                    {theme === 'dark' && <Check className="w-4 h-4 text-[var(--bt-accent)]" />}
                  </div>
                  <div className="text-sm font-semibold">Obsidian Dark</div>
                  <div className="text-[11px] text-[var(--bt-text-faint)] mt-0.5">Calm low-glare studio</div>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--bt-text-muted)] mb-2">
                  Accent Color
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {ACCENT_KEYS.map((key) => {
                    const palette = ACCENT_PALETTES[key];
                    const active = accentColor === key;
                    return (
                      <button
                        key={key}
                        onClick={() => { setAccentColor(key); onPreviewAccent(key); }}
                        className="px-2.5 py-2 rounded-xl border flex flex-col items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-all"
                        style={{
                          borderColor: active ? palette.swatch : 'var(--bt-border)',
                          backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                        }}
                      >
                        <span
                          className="w-5 h-5 rounded-full ring-2 ring-offset-2 ring-offset-transparent"
                          style={{ backgroundColor: palette.swatch }}
                        />
                        {palette.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--bt-text-muted)] mb-2">
                  Interface Density
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['comfortable', 'compact'] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => { setUiDensity(d); onPreviewDensity(d); }}
                      className="py-2.5 px-3 rounded-xl border text-xs font-semibold capitalize cursor-pointer transition-all"
                      style={{
                        borderColor: uiDensity === d ? 'var(--bt-accent)' : 'var(--bt-border)',
                        backgroundColor: uiDensity === d ? 'var(--bt-accent-soft)' : 'transparent',
                        color: uiDensity === d ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                      }}
                    >
                      {d === 'comfortable' ? 'Comfortable — airy editorial spacing' : 'Compact — high-density focus'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-lg font-bold tracking-tight">Set your daily rhythm</h3>
                <p className="text-xs text-[var(--bt-text-muted)] mt-1">
                  Tell BrainTrust when your day ends and how long your default focus sprint should be.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Logical Day Rollover
                </label>
                <select
                  value={dayRolloverHour}
                  onChange={(e) => setDayRolloverHour(Number(e.target.value))}
                  className="bt-input w-full px-3.5 py-2.5 text-sm"
                >
                  <option value={0}>12:00 AM — Midnight</option>
                  <option value={1}>01:00 AM — Night owl (+1h)</option>
                  <option value={2}>02:00 AM — Late sessions (+2h)</option>
                  <option value={3}>03:00 AM — Recommended for late nights</option>
                  <option value={4}>04:00 AM — Extended night grace</option>
                </select>
                <p className="text-[11px] text-[var(--bt-text-faint)] mt-1.5">
                  Work done before this hour counts toward the previous day so late-night sessions keep your streak intact.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--bt-text-muted)] mb-2">
                  Default Focus Timer Preset
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {([
                    { id: '15/3', title: '15 / 3', sub: 'Starter sprint' },
                    { id: '25/5', title: '25 / 5', sub: 'Classic Pomodoro' },
                    { id: '50/10', title: '50 / 10', sub: 'Deep work flow' },
                  ] as const).map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setDefaultPreset(p.id)}
                      className="p-3.5 rounded-xl border text-left cursor-pointer transition-all"
                      style={{
                        borderColor: defaultPreset === p.id ? 'var(--bt-accent)' : 'var(--bt-border)',
                        backgroundColor: defaultPreset === p.id ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                      }}
                    >
                      <div className="font-mono text-base font-bold">{p.title}</div>
                      <div className="text-[11px] text-[var(--bt-text-faint)] mt-0.5">{p.sub}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-bold tracking-tight">Choose your focus tracks</h3>
                <p className="text-xs text-[var(--bt-text-muted)] mt-1">
                  Start from any universal template or rename, add, and remove tracks freely.
                  {isRerun && ' Re-running this wizard updates your preferences without erasing existing history.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TEMPLATE_LIST.map((tpl) => {
                  const active = templateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      onClick={() => pickTemplate(tpl.id)}
                      className="p-3 rounded-xl border text-left cursor-pointer transition-all"
                      style={{
                        borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                        backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                      }}
                    >
                      <div className="text-xs font-bold flex items-center justify-between">
                        {tpl.label}
                        {active && <Check className="w-3.5 h-3.5 text-[var(--bt-accent)]" />}
                      </div>
                      <div className="text-[11px] text-[var(--bt-text-faint)] mt-0.5">{tpl.description}</div>
                    </button>
                  );
                })}
              </div>

              {!isRerun && (
                <div className="space-y-2 pt-2 border-t border-[var(--bt-border)]">
                  <div className="text-[11px] font-semibold text-[var(--bt-text-muted)] uppercase tracking-wider">
                    Preview & Customize Tracks ({customTracks.length}/8)
                  </div>
                  {customTracks.map((t, idx) => (
                    <div key={`${idx}-${t.color}`} className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                      <input
                        value={t.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomTracks((prev) => prev.map((item, i) => (i === idx ? { ...item, name: val } : item)));
                          setTracksEdited(true);
                        }}
                        className="bt-input flex-1 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        onClick={() => {
                          setCustomTracks((prev) => prev.filter((_, i) => i !== idx));
                          setTracksEdited(true);
                        }}
                        className="p-1.5 rounded-lg hover:bg-[var(--bt-danger-soft)] text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] cursor-pointer"
                        title="Remove track"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {customTracks.length < 8 && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={newTrackName}
                        onChange={(e) => setNewTrackName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddTrack();
                        }}
                        placeholder="Add another track (e.g. Fitness, Language, Music)..."
                        className="bt-input flex-1 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        onClick={handleAddTrack}
                        disabled={!newTrackName.trim()}
                        className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--bt-border)] bg-[var(--bt-surface-2)]/50 flex items-center justify-between">
          <div>
            {step === 1 && !isRerun ? (
              <button
                onClick={onSkip}
                className="text-xs text-[var(--bt-text-faint)] hover:text-[var(--bt-text)] cursor-pointer"
              >
                Skip for now
              </button>
            ) : step > 1 ? (
              <button
                onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3)}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                onClick={() => setStep((prev) => (prev + 1) as 1 | 2 | 3)}
                className="bt-btn bt-btn-primary px-4 py-2 text-xs"
              >
                Continue <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="bt-btn bt-btn-primary px-5 py-2 text-xs"
              >
                <Check className="w-3.5 h-3.5" />
                {submitting ? 'Setting up...' : isRerun ? 'Save Preferences' : 'Launch Workspace'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
