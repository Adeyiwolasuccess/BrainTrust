export type AmbientMode =
  | 'off'
  | 'brown'
  | 'pink'
  | 'rain'
  | 'ocean'
  | 'vinyl'
  | 'drone'
  | 'binaural';

export const AMBIENT_MODES: AmbientMode[] = [
  'off',
  'brown',
  'pink',
  'rain',
  'ocean',
  'vinyl',
  'drone',
  'binaural',
];

export const AMBIENT_LABELS: Record<AmbientMode, string> = {
  off: 'Silence',
  brown: 'Brown Noise',
  pink: 'Pink Noise',
  rain: 'Soft Rain',
  ocean: 'Ocean Waves',
  vinyl: 'Lo-Fi Vinyl',
  drone: 'Warm Drone',
  binaural: 'Alpha Focus (10 Hz)',
};

export const AMBIENT_HINTS: Record<AmbientMode, string> = {
  off: 'No ambient texture layered',
  brown: 'Deep low-end rumble for masking chatter',
  pink: 'Balanced natural hiss (Paul Kellet filter)',
  rain: 'Gentle swaying raindrop band-pass',
  ocean: 'Slow rhythmic surf swell & retreat',
  vinyl: 'Subtle turntable warmth + sparse crackle',
  drone: 'Soft C3/G3/C4 harmonic pad',
  binaural: 'Stereo 200/210 Hz Alpha beat (headphones)',
};

/**
 * Pure offline Web Audio ambient soundscape generator (8 textures, zero external downloads).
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
      const AudioCtor = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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

  private createNoiseBuffer(
    ctx: AudioContext,
    seconds: number,
    kind: 'white' | 'brown' | 'pink' | 'vinyl',
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.1;
      }
      return buffer;
    }

    if (kind === 'pink') {
      // Paul Kellet 7-pole pink noise approximation
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.085;
        b6 = white * 0.115926;
      }
      return buffer;
    }

    if (kind === 'vinyl') {
      for (let i = 0; i < length; i += 1) {
        const hiss = (Math.random() * 2 - 1) * 0.032;
        const r = Math.random();
        let pop = 0;
        if (r > 0.9994) {
          pop = (Math.random() * 2 - 1) * (0.45 + Math.random() * 0.45);
        } else if (r > 0.9984) {
          pop = (Math.random() * 2 - 1) * 0.14;
        }
        data[i] = hiss + pop;
      }
      return buffer;
    }

    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.45;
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
      source.buffer = this.createNoiseBuffer(ctx, 4, 'brown');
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
    } else if (nextMode === 'pink') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 4, 'pink');
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);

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
      source.buffer = this.createNoiseBuffer(ctx, 4, 'white');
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
    } else if (nextMode === 'ocean') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 5, 'pink');
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(540, now);

      const waveGain = ctx.createGain();
      waveGain.gain.setValueAtTime(0.55, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.11, now);

      const freqDepth = ctx.createGain();
      freqDepth.gain.setValueAtTime(360, now);
      const gainDepth = ctx.createGain();
      gainDepth.gain.setValueAtTime(0.32, now);

      lfo.connect(freqDepth);
      freqDepth.connect(filter.frequency);
      lfo.connect(gainDepth);
      gainDepth.connect(waveGain.gain);

      source.connect(filter);
      filter.connect(waveGain);
      waveGain.connect(this.masterGain);

      source.start(now);
      lfo.start(now);
      this.cleanupFns.push(() => {
        source.stop();
        lfo.stop();
        source.disconnect();
        lfo.disconnect();
        filter.disconnect();
        waveGain.disconnect();
        freqDepth.disconnect();
        gainDepth.disconnect();
      });
    } else if (nextMode === 'vinyl') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 5, 'vinyl');
      source.loop = true;

      const shelf = ctx.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.setValueAtTime(3500, now);
      shelf.gain.setValueAtTime(4.0, now);

      const hum60 = ctx.createOscillator();
      hum60.type = 'sine';
      hum60.frequency.setValueAtTime(60, now);
      const hum120 = ctx.createOscillator();
      hum120.type = 'sine';
      hum120.frequency.setValueAtTime(120, now);
      const humGain = ctx.createGain();
      humGain.gain.setValueAtTime(0.025, now);

      hum60.connect(humGain);
      hum120.connect(humGain);
      humGain.connect(this.masterGain);

      source.connect(shelf);
      shelf.connect(this.masterGain);

      source.start(now);
      hum60.start(now);
      hum120.start(now);
      this.cleanupFns.push(() => {
        source.stop();
        hum60.stop();
        hum120.stop();
        source.disconnect();
        hum60.disconnect();
        hum120.disconnect();
        shelf.disconnect();
        humGain.disconnect();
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
    } else if (nextMode === 'binaural') {
      // Stereo 200 Hz left / 210 Hz right => 10 Hz Alpha study beat + soft 100 Hz undertone
      const merger = ctx.createChannelMerger(2);
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      const oscSub = ctx.createOscillator();
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscSub.type = 'sine';
      oscL.frequency.setValueAtTime(200, now);
      oscR.frequency.setValueAtTime(210, now);
      oscSub.frequency.setValueAtTime(100, now);

      const gainTone = ctx.createGain();
      gainTone.gain.setValueAtTime(0.11, now);
      const gainSub = ctx.createGain();
      gainSub.gain.setValueAtTime(0.06, now);

      oscL.connect(gainTone);
      const gainR = ctx.createGain();
      gainR.gain.setValueAtTime(0.11, now);
      oscR.connect(gainR);

      gainTone.connect(merger, 0, 0);
      gainR.connect(merger, 0, 1);

      oscSub.connect(gainSub);
      gainSub.connect(merger, 0, 0);
      gainSub.connect(merger, 0, 1);

      merger.connect(this.masterGain);

      oscL.start(now);
      oscR.start(now);
      oscSub.start(now);
      this.cleanupFns.push(() => {
        oscL.stop();
        oscR.stop();
        oscSub.stop();
        oscL.disconnect();
        oscR.disconnect();
        oscSub.disconnect();
        gainTone.disconnect();
        gainR.disconnect();
        gainSub.disconnect();
        merger.disconnect();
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
