export type AmbientMode = 'off' | 'brown' | 'rain' | 'drone';

export const AMBIENT_LABELS: Record<AmbientMode, string> = {
  off: 'Silence',
  brown: 'Brown Noise',
  rain: 'Soft Rain',
  drone: 'Warm Drone',
};

/**
 * Pure offline Web Audio ambient soundscape generator (no external MP3 downloads).
 */
export class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private cleanupFns: Array<() => void> = [];
  private mode: AmbientMode = 'off';
  private volume = 0.45;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private clearNodes(): void {
    const fns = this.cleanupFns;
    this.cleanupFns = [];
    for (const fn of fns) {
      try {
        fn();
      } catch {
        // ignore stop errors
      }
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 3, brown = false): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.1;
      } else {
        data[i] = white * 0.45;
      }
    }
    return buffer;
  }

  public setMode(nextMode: AmbientMode): void {
    if (this.mode === nextMode) return;
    this.mode = nextMode;

    if (nextMode === 'off') {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
        this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
        window.setTimeout(() => {
          if (this.mode === 'off') this.clearNodes();
        }, 280);
      } else {
        this.clearNodes();
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.clearNodes();
    const now = ctx.currentTime;

    if (nextMode === 'brown') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 4, true);
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, now);

      source.connect(filter);
      filter.connect(this.masterGain);
      source.start(now);
      this.cleanupFns.push(() => {
        source.stop();
        source.disconnect();
        filter.disconnect();
      });
    } else if (nextMode === 'rain') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 4, false);
      source.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, now);
      bp.Q.setValueAtTime(0.55, now);

      const rainGain = ctx.createGain();
      rainGain.gain.setValueAtTime(0.55, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.16, now);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(0.12, now);
      lfo.connect(lfoDepth);
      lfoDepth.connect(rainGain.gain);

      source.connect(bp);
      bp.connect(rainGain);
      rainGain.connect(this.masterGain);

      source.start(now);
      lfo.start(now);
      this.cleanupFns.push(() => {
        source.stop();
        lfo.stop();
        source.disconnect();
        lfo.disconnect();
        bp.disconnect();
        rainGain.disconnect();
        lfoDepth.disconnect();
      });
    } else if (nextMode === 'drone') {
      const freqs = [130.81, 196.0, 261.63];
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.connect(this.masterGain);

      const oscs: OscillatorNode[] = [];
      const gains: GainNode[] = [];

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 2 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.detune.setValueAtTime(idx === 1 ? 3 : -2, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(idx === 0 ? 0.14 : 0.08, now);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        oscs.push(osc);
        gains.push(g);
      });

      this.cleanupFns.push(() => {
        oscs.forEach((o) => {
          o.stop();
          o.disconnect();
        });
        gains.forEach((g) => g.disconnect());
        filter.disconnect();
      });
    }

    this.applyVolume();
  }

  private applyVolume(): void {
    if (!this.ctx || !this.masterGain || this.mode === 'off') return;
    const now = this.ctx.currentTime;
    const target = Math.max(0.0001, Math.min(0.6, this.volume * 0.45));
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(target, now + 0.35);
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.applyVolume();
  }

  public dispose(): void {
    this.mode = 'off';
    this.clearNodes();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
