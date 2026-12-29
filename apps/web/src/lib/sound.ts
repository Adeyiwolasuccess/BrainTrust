let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function primeAudio(): void {
  try {
    getAudioContext();
  } catch {
    // ignore autoplay restriction errors
  }
}

export function playChime(kind: 'focus_done' | 'break_done' = 'focus_done'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = kind === 'focus_done' ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 440];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.095, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.85);
    });
  } catch {
    // Graceful silence if audio blocked
  }
}

export function playMicroSound(kind: 'check' | 'done' | 'bump' | 'toggle'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const specs: Record<typeof kind, Array<{ freq: number; delay: number; dur: number; peak: number; type: OscillatorType }>> = {
      check: [{ freq: 520, delay: 0, dur: 0.09, peak: 0.045, type: 'triangle' }],
      done: [
        { freq: 523.25, delay: 0, dur: 0.12, peak: 0.055, type: 'sine' },
        { freq: 783.99, delay: 0.065, dur: 0.22, peak: 0.065, type: 'sine' },
      ],
      bump: [{ freq: 620, delay: 0, dur: 0.065, peak: 0.035, type: 'sine' }],
      toggle: [{ freq: 440, delay: 0, dur: 0.06, peak: 0.03, type: 'triangle' }],
    };

    for (const s of specs[kind]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = s.type;
      osc.frequency.setValueAtTime(s.freq, now + s.delay);
      gain.gain.setValueAtTime(0.0001, now + s.delay);
      gain.gain.exponentialRampToValueAtTime(s.peak, now + s.delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + s.delay + s.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + s.delay);
      osc.stop(now + s.delay + s.dur + 0.03);
    }
  } catch {
    // Graceful silence
  }
}
