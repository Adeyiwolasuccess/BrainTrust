import { useState } from 'react';
import {
  ACCENT_PALETTES,
  STARTER_TEMPLATE_IDS,
  TEXT_SIZE_LABELS,
  WORKSPACE_TEMPLATES,
  type AccentColor,
  type OnboardingTrackDraft,
  type Settings,
  type StarterTemplateId,
  type TextSize,
  type Theme,
} from '@braintrust/shared';
import { ArrowLeft, ArrowRight, Check, Minus, Moon, Plus, Sun, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';

const ACCENT_KEYS = Object.keys(ACCENT_PALETTES) as AccentColor[];
const TRACK_COLORS = ['#10B981', '#6366F1', '#F59E0B', '#EC4899', '#0EA5E9', '#8B5CF6'];
const TEXT_SIZE_OPTIONS: TextSize[] = ['small', 'default', 'large'];

function toDrafts(templateId: StarterTemplateId): OnboardingTrackDraft[] {
  return WORKSPACE_TEMPLATES[templateId].tracks.slice(0, 4).map((t) => ({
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
  onPreviewTextSize,
  onCompleted,
  onSkip,
  onClose,
  isRerun = false,
}: {
  settings: Settings;
  onPreviewTheme: (next: Theme) => void;
  onPreviewAccent: (next: AccentColor) => void;
  onPreviewTextSize: (next: TextSize) => void;
  onCompleted: (next: Settings) => void;
  onSkip: () => void;
  onClose?: () => void;
  isRerun?: boolean;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [templateId, setTemplateId] = useState<StarterTemplateId>('blank');
  const [tracks, setTracks] = useState<OnboardingTrackDraft[]>([]);
  const [tracksEdited, setTracksEdited] = useState(false);
  const [skippedTracks, setSkippedTracks] = useState(false);
  const [newTrackName, setNewTrackName] = useState('');

  const [theme, setTheme] = useState<Theme>(settings.theme);
  const [accentColor, setAccentColor] = useState<AccentColor>(settings.accentColor);
  const [textSize, setTextSize] = useState<TextSize>(settings.textSize);
  const [submitting, setSubmitting] = useState(false);

  const pickTemplate = (id: StarterTemplateId) => {
    setTemplateId(id);
    setTracks(toDrafts(id));
    setTracksEdited(false);
    setSkippedTracks(false);
  };

  const handleAddTrack = () => {
    const trimmed = newTrackName.trim();
    if (!trimmed || tracks.length >= 4) return;
    setTracks((prev) => [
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
    setSkippedTracks(false);
  };

  const handleAdjustTarget = (idx: number, delta: number) => {
    setTracks((prev) =>
      prev.map((item, i) =>
        i === idx
          ? { ...item, weeklyTargetMinutes: Math.max(0, Math.min(2400, item.weeklyTargetMinutes + delta)) }
          : item,
      ),
    );
    setTracksEdited(true);
  };

  const handleSubmit = async (skipAllTracks = false) => {
    setSubmitting(true);
    try {
      const effectiveSkipped = skipAllTracks || skippedTracks;
      const cleanedTracks = tracks.filter((t) => t.name.trim().length > 0);
      const customTracks = effectiveSkipped
        ? []
        : tracksEdited
          ? cleanedTracks
          : templateId === 'blank'
            ? []
            : undefined;

      const res = await api.applyOnboarding({
        displayName: displayName.trim(),
        templateId: effectiveSkipped ? 'blank' : templateId,
        theme,
        accentColor,
        textSize,
        customTracks,
        replaceStarterData: !isRerun,
      });
      onCompleted(res.settings);
    } finally {
      setSubmitting(false);
    }
  };

  const stepTitles: Record<1 | 2 | 3 | 4, string> = {
    1: 'Welcome',
    2: 'Choose tracks',
    3: 'Weekly targets',
    4: 'Theme & text size',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div className="bt-card w-full max-w-2xl overflow-hidden bt-page-in flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--bt-border)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight">
              {isRerun ? 'Setup Wizard' : 'Welcome to BrainTrust'}
            </h2>
            <p className="text-sm text-[var(--bt-text-muted)]">
              Step {step} of 4 · {stepTitles[step]}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {([1, 2, 3, 4] as const).map((s) => (
              <span
                key={s}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: step === s ? '1.5rem' : '0.625rem',
                  backgroundColor: step >= s ? 'var(--bt-accent)' : 'var(--bt-border-strong)',
                }}
              />
            ))}
            {(isRerun || onClose) && (
              <button
                onClick={onClose ?? onSkip}
                className="ml-2 p-1.5 rounded-[8px] hover:bg-[var(--bt-surface-2)] text-[var(--bt-text-muted)] cursor-pointer"
                aria-label="Close setup wizard"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold">What should we call you?</h3>
                <p className="text-sm text-[var(--bt-text-muted)] mt-1">
                  Your name sets your workspace title and greeting.
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-[var(--bt-text-muted)] mb-1.5">
                  Name
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setStep(2);
                  }}
                  placeholder="Enter your name"
                  className="bt-input w-full px-3.5 py-2.5 text-base"
                  autoFocus
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold">Pick 1–4 tracks (optional)</h3>
                <p className="text-sm text-[var(--bt-text-muted)] mt-1">
                  Choose a starter template, customize tracks, or start blank.
                  {isRerun && ' Existing data is kept safe.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_TEMPLATE_IDS.map((id) => {
                  const tpl = WORKSPACE_TEMPLATES[id];
                  const active = !skippedTracks && templateId === id;
                  return (
                    <button
                      key={id}
                      onClick={() => pickTemplate(id)}
                      className="p-3.5 rounded-[12px] border text-left cursor-pointer transition-colors"
                      style={{
                        borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                        backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                      }}
                    >
                      <div className="text-base font-semibold flex items-center justify-between gap-2">
                        <span>{tpl.label}</span>
                        {active && <Check className="w-4 h-4 text-[var(--bt-accent)] shrink-0" />}
                      </div>
                      <div className="text-sm text-[var(--bt-text-muted)] mt-0.5">{tpl.description}</div>
                    </button>
                  );
                })}
              </div>

              {!isRerun && (
                <div className="space-y-2.5 pt-3 border-t border-[var(--bt-border)]">
                  <div className="text-sm font-medium text-[var(--bt-text-muted)]">
                    Tracks ({tracks.length}/4)
                  </div>
                  {tracks.map((t, idx) => (
                    <div key={`${idx}-${t.color}`} className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                      <input
                        value={t.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTracks((prev) => prev.map((item, i) => (i === idx ? { ...item, name: val } : item)));
                          setTracksEdited(true);
                          setSkippedTracks(false);
                        }}
                        className="bt-input flex-1 px-3 py-1.5 text-base min-w-0"
                        placeholder="Track name"
                      />
                      <button
                        onClick={() => {
                          setTracks((prev) => prev.filter((_, i) => i !== idx));
                          setTracksEdited(true);
                        }}
                        className="p-2 rounded-[8px] hover:bg-[var(--bt-danger-soft)] text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer shrink-0"
                        aria-label="Remove track"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  {tracks.length < 4 && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={newTrackName}
                        onChange={(e) => setNewTrackName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddTrack();
                        }}
                        placeholder="Add a track..."
                        className="bt-input flex-1 px-3 py-1.5 text-base min-w-0"
                      />
                      <button
                        onClick={handleAddTrack}
                        disabled={!newTrackName.trim()}
                        className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm shrink-0"
                      >
                        <Plus className="w-4 h-4" /> Add
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold">Set weekly targets (optional)</h3>
                <p className="text-sm text-[var(--bt-text-muted)] mt-1">
                  Adjust target minutes per week for each track. You can change these anytime.
                </p>
              </div>

              {tracks.length === 0 || isRerun ? (
                <div className="bt-card-subtle p-5 text-sm text-[var(--bt-text-muted)]">
                  {isRerun
                    ? 'You can update weekly targets anytime inside Tracks & Goals.'
                    : 'No tracks selected yet — you can add tracks and weekly targets later in Tracks & Goals.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {tracks.map((t, idx) => (
                    <div
                      key={`${idx}-${t.name}`}
                      className="bt-card-subtle p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                        <span className="text-base font-medium truncate">{t.name || `Track ${idx + 1}`}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => handleAdjustTarget(idx, -30)}
                          className="bt-chip p-1.5"
                          aria-label="Decrease target by 30 minutes"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono text-sm font-semibold tabular-nums w-20 text-center">
                          {t.weeklyTargetMinutes}m ({(t.weeklyTargetMinutes / 60).toFixed(1)}h)
                        </span>
                        <button
                          onClick={() => handleAdjustTarget(idx, 30)}
                          className="bt-chip p-1.5"
                          aria-label="Increase target by 30 minutes"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-lg font-semibold">Choose your theme (optional)</h3>
                <p className="text-sm text-[var(--bt-text-muted)] mt-1">
                  Pick Light or Dark, an accent color, and text size.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => { setTheme('light'); onPreviewTheme('light'); }}
                  className="p-4 rounded-[12px] border text-left transition-colors cursor-pointer"
                  style={{
                    borderColor: theme === 'light' ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: theme === 'light' ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  }}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <Sun className="w-4 h-4 text-[var(--bt-text-muted)]" />
                    {theme === 'light' && <Check className="w-4 h-4 text-[var(--bt-accent)]" />}
                  </div>
                  <div className="text-base font-semibold">Light</div>
                </button>
                <button
                  onClick={() => { setTheme('dark'); onPreviewTheme('dark'); }}
                  className="p-4 rounded-[12px] border text-left transition-colors cursor-pointer"
                  style={{
                    borderColor: theme === 'dark' ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: theme === 'dark' ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  }}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <Moon className="w-4 h-4 text-[var(--bt-text-muted)]" />
                    {theme === 'dark' && <Check className="w-4 h-4 text-[var(--bt-accent)]" />}
                  </div>
                  <div className="text-base font-semibold">Dark</div>
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium text-[var(--bt-text-muted)] mb-2">
                  Accent
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {ACCENT_KEYS.map((key) => {
                    const palette = ACCENT_PALETTES[key];
                    const active = accentColor === key;
                    return (
                      <button
                        key={key}
                        onClick={() => { setAccentColor(key); onPreviewAccent(key); }}
                        className="px-2 py-2 rounded-[8px] border flex flex-col items-center gap-1.5 text-sm font-medium cursor-pointer transition-colors"
                        style={{
                          borderColor: active ? palette.swatch : 'var(--bt-border)',
                          backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                        }}
                      >
                        <span className="w-4 h-4 rounded-full" style={{ backgroundColor: palette.swatch }} />
                        <span>{palette.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[var(--bt-text-muted)] mb-2">
                  Text size
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {TEXT_SIZE_OPTIONS.map((sz) => (
                    <button
                      key={sz}
                      onClick={() => { setTextSize(sz); onPreviewTextSize(sz); }}
                      className="py-2 rounded-[8px] border text-sm font-medium cursor-pointer transition-colors"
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
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3 | 4)}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {step === 2 && (
              <>
                <button
                  onClick={() => {
                    setSkippedTracks(true);
                    setTracks([]);
                    setStep(4);
                  }}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm text-[var(--bt-text-muted)]"
                >
                  Skip
                </button>
              </>
            )}
            {step === 3 && (
              <button
                onClick={() => setStep(4)}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm text-[var(--bt-text-muted)]"
              >
                Skip
              </button>
            )}
            {step === 4 && (
              <button
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm text-[var(--bt-text-muted)]"
              >
                Skip
              </button>
            )}

            {step < 4 ? (
              <button
                onClick={() => {
                  if (step === 2 && tracks.length === 0 && templateId === 'blank') {
                    setStep(4);
                  } else {
                    setStep((prev) => (prev + 1) as 1 | 2 | 3 | 4);
                  }
                }}
                className="bt-btn bt-btn-primary px-4 py-1.5 text-sm"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="bt-btn bt-btn-primary px-4 py-1.5 text-sm"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Saving...' : 'Finish'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
