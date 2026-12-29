"""Synthesize an energetic 60s 128 BPM tech-launch soundtrack + SFX + ducked neural VO mix."""

from __future__ import annotations

import json
import math
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48_000
DURATION = 60.0
N = int(SR * DURATION)
BPM = 128.0
BEAT = 60.0 / BPM       # 0.46875 s
SIXTEENTH = BEAT / 4.0  # 0.1171875 s
BAR = BEAT * 4.0        # 1.875 s


def smooth_lowpass(x: np.ndarray, win_samples: int) -> np.ndarray:
    win = max(1, int(win_samples))
    if win <= 1:
        return x
    kernel = np.ones(win, dtype=np.float32) / win
    return np.convolve(x, kernel, mode="same")


def fft_eq_voice(x: np.ndarray, sr: int = SR) -> np.ndarray:
    """Clean zero-phase high-pass (85Hz) + gentle presence lift (3.4kHz) + roll-off (>14kHz)."""
    if len(x) < 16:
        return x
    freqs = np.fft.rfftfreq(len(x), d=1.0 / sr)
    spec = np.fft.rfft(x)
    # Smooth cosine high-pass at 85Hz
    hp = np.clip((freqs - 55.0) / 55.0, 0.0, 1.0)
    hp = 0.5 - 0.5 * np.cos(np.pi * hp)
    # Gentle presence boost around 3.2kHz for crisp intelligibility over synth bed
    presence = 1.0 + 0.24 * np.exp(-((freqs - 3200.0) / 1450.0) ** 2)
    # Slight mud cut at 320Hz
    mud_cut = 1.0 - 0.12 * np.exp(-((freqs - 320.0) / 180.0) ** 2)
    # Smooth top-end air shelf cap
    lp = np.clip((15500.0 - freqs) / 3000.0, 0.0, 1.0)
    out = np.fft.irfft(spec * hp * presence * mud_cut * lp, n=len(x)).astype(np.float32)
    return out


def add_stereo(buf: np.ndarray, start_s: float, mono: np.ndarray, pan: float = 0.0, gain: float = 1.0) -> None:
    i0 = int(round(start_s * SR))
    if i0 >= N or i0 + len(mono) <= 0:
        return
    src_start = max(0, -i0)
    dst_start = max(0, i0)
    length = min(len(mono) - src_start, N - dst_start)
    if length <= 0:
        return
    p = max(-1.0, min(1.0, pan))
    left = gain * math.sqrt(0.5 * (1.0 - p))
    right = gain * math.sqrt(0.5 * (1.0 + p))
    seg = mono[src_start : src_start + length]
    buf[dst_start : dst_start + length, 0] += seg * left
    buf[dst_start : dst_start + length, 1] += seg * right


def make_env(length: int, attack_s: float, decay_s: float, shape: float = 2.5) -> np.ndarray:
    t = np.arange(length, dtype=np.float32) / SR
    att = np.clip(t / max(attack_s, 1e-4), 0.0, 1.0)
    rel = np.clip((t - attack_s) / max(decay_s, 1e-4), 0.0, 1.0)
    return att * np.power(1.0 - rel, shape)


def synth_kick() -> np.ndarray:
    dur = 0.24
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    # Fast pitch sweep 185Hz -> 48Hz
    freq = 48.0 + 137.0 * np.exp(-t * 36.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 14.5)
    # Crisp 4ms beater transient click
    rng = np.random.default_rng(101)
    click_n = int(SR * 0.008)
    click = np.zeros(n, dtype=np.float32)
    click[:click_n] = (rng.standard_normal(click_n).astype(np.float32) * 0.55 + np.sin(2 * np.pi * 2400 * t[:click_n]) * 0.45) * np.exp(-t[:click_n] * 650.0)
    # Sub reinforcement
    sub = np.sin(2.0 * np.pi * 52.0 * t) * np.exp(-t * 10.0) * 0.35
    return np.tanh((body * 1.15 + sub + click * 0.42) * 1.35)


def synth_clap_snare(rng: np.random.Generator, tight: float = 1.0) -> np.ndarray:
    dur = 0.22 if tight >= 1.0 else 0.14
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    # Band-pass crisp clap texture
    bp = smooth_lowpass(noise, 5) - smooth_lowpass(noise, 34)
    # Multi-tap clap micro-bursts (0ms, 9ms, 18ms) + tail
    clap_env = np.zeros(n, dtype=np.float32)
    for offset_ms, amp in [(0.0, 0.9), (9.0, 0.72), (18.0, 0.62)]:
        i0 = int(SR * offset_ms / 1000.0)
        ln = n - i0
        tt = np.arange(ln, dtype=np.float32) / SR
        clap_env[i0:] += amp * np.exp(-tt * (48.0 / tight))
    clap_env += 0.55 * np.exp(-t * (20.0 / tight))
    # Tight 215Hz snare body
    body_f = 215.0 + 130.0 * np.exp(-t * 60.0)
    body_ph = 2.0 * np.pi * np.cumsum(body_f) / SR
    body = np.sin(body_ph) * np.exp(-t * (28.0 / tight))
    return np.tanh((bp * clap_env * 1.05 + body * 0.48) * 1.2)


def synth_hat(rng: np.random.Generator, open_hat: bool = False) -> np.ndarray:
    dur = 0.135 if open_hat else 0.045
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    hp = noise - smooth_lowpass(noise, 6)
    decay = 24.0 if open_hat else 95.0
    env = np.clip(t / 0.0012, 0.0, 1.0) * np.exp(-t * decay)
    return hp * env * 0.9


def synth_saw_bass(freq: float, dur: float) -> np.ndarray:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    out = np.zeros(n, dtype=np.float32)
    # Bandlimited additive sawtooth (harmonics 1..9)
    for k in range(1, 10):
        # Simple filter envelope via harmonic decay
        filt = math.exp(-0.18 * (k - 1)) * (0.42 + 0.58 * np.exp(-t * (9.0 + k * 2.2)))
        out += (np.sin(2.0 * np.pi * freq * k * t) / k) * filt
    env = make_env(n, 0.005, dur - 0.005, 1.9)
    return np.tanh(out * env * 1.3)


def synth_fm_pluck(freq: float, dur: float = 0.24, bright: float = 1.0) -> np.ndarray:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    mod_idx = 1.8 * bright * np.exp(-t * 16.0)
    carrier = np.sin(2.0 * np.pi * freq * t + mod_idx * np.sin(2.0 * np.pi * freq * 2.0 * t))
    env = np.clip(t / 0.003, 0.0, 1.0) * np.exp(-t * 11.5)
    return carrier * env


def synth_chord_stab(freqs: list[float], dur: float = 0.34, bright: float = 1.0) -> tuple[np.ndarray, np.ndarray]:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    l = np.zeros(n, dtype=np.float32)
    r = np.zeros(n, dtype=np.float32)
    env = np.clip(t / 0.004, 0.0, 1.0) * np.exp(-t * 7.8)
    for idx, f in enumerate(freqs):
        det = 1.2 if idx % 2 == 0 else -1.2
        w1 = np.sin(2 * np.pi * (f + det) * t) + 0.35 * bright * np.sin(2 * np.pi * (f + det) * 2 * t) * np.exp(-t * 11.0)
        w2 = np.sin(2 * np.pi * (f - det) * t) + 0.35 * bright * np.sin(2 * np.pi * (f - det) * 2 * t) * np.exp(-t * 11.0)
        l += w1 * 0.26
        r += w2 * 0.26
    return l * env, r * env


def synth_riser(rng: np.random.Generator, dur: float = 0.78) -> tuple[np.ndarray, np.ndarray]:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    u = np.clip(t / dur, 0.0, 1.0)
    noise = rng.standard_normal(n).astype(np.float32)
    low = smooth_lowpass(noise, 18)
    high = noise - smooth_lowpass(noise, 5)
    # Crossfade low->high to simulate opening filter sweep
    swept = low * (1.0 - u) + high * u
    # Rising pitch sine tensioner
    f = 220.0 * (4.0 ** (u ** 1.4))
    tone = np.sin(2.0 * np.pi * np.cumsum(f) / SR) * 0.16 * (u ** 1.8)
    env = (u ** 2.1) * np.clip((dur - t) / 0.025, 0.0, 1.0)
    pan_l = np.sqrt(0.55 + 0.4 * (1.0 - u))
    pan_r = np.sqrt(0.55 + 0.4 * u)
    sig = (swept * 0.75 + tone) * env
    return sig * pan_l, sig * pan_r


def synth_whip_whoosh(rng: np.random.Generator, dur: float = 0.18, pan_dir: float = 1.0) -> tuple[np.ndarray, np.ndarray]:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    u = np.clip(t / dur, 0.0, 1.0)
    noise = rng.standard_normal(n).astype(np.float32)
    bp = smooth_lowpass(noise, 4) - smooth_lowpass(noise, 26)
    env = np.sin(np.pi * u) ** 1.25
    thump = np.sin(2.0 * np.pi * (140.0 * np.power(48.0 / 140.0, u)) * t) * np.exp(-t * 18.0) * 0.45
    pan = u if pan_dir >= 0 else (1.0 - u)
    sig = bp * env * 1.1 + thump
    return sig * np.sqrt(1.0 - pan * 0.65), sig * np.sqrt(0.35 + pan * 0.65)


def synth_lock_tick(freq: float = 920.0, dur: float = 0.075) -> np.ndarray:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    env = make_env(n, 0.002, dur - 0.002, 4.2)
    return (np.sin(2 * np.pi * freq * t) * 0.7 + np.sin(2 * np.pi * freq * 2.0 * t) * 0.28) * env


def synth_pop(base_f: float = 420.0, top_f: float = 840.0, dur: float = 0.08) -> np.ndarray:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    freq = base_f + (top_f - base_f) * np.clip(t / 0.03, 0.0, 1.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    return np.sin(phase) * make_env(n, 0.002, dur - 0.002, 3.8)


def synth_chime(freqs: list[float], stagger: float = 0.065, bell_dur: float = 0.72) -> np.ndarray:
    total = int(SR * (bell_dur + stagger * len(freqs)))
    out = np.zeros(total, dtype=np.float32)
    for idx, f in enumerate(freqs):
        i0 = int(round(idx * stagger * SR))
        bl = int(round(bell_dur * SR))
        t = np.arange(bl, dtype=np.float32) / SR
        env = make_env(bl, 0.008, bell_dur - 0.008, 3.0)
        tone = (
            np.sin(2 * np.pi * f * t) * 0.76
            + np.sin(2 * np.pi * f * 2.0 * t) * 0.18 * np.exp(-t * 6.0)
            + np.sin(2 * np.pi * f * 3.0 * t) * 0.06 * np.exp(-t * 11.0)
        )
        out[i0 : i0 + bl] += tone * env
    return out


def synth_keycap(seed: int = 1) -> np.ndarray:
    rng = np.random.default_rng(seed)
    dur = 0.062
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    click = smooth_lowpass(rng.standard_normal(n).astype(np.float32), 4) * make_env(n, 0.001, 0.022, 5.2)
    thump = np.sin(2 * np.pi * (175.0 + (seed % 7) * 14.0) * t) * make_env(n, 0.002, 0.048, 4.2)
    return click * 0.62 + thump * 0.56


def synth_blade_slash(rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    dur = 0.24
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    hp = noise - smooth_lowpass(noise, 5)
    sweep_f = 1800.0 + 3600.0 * np.exp(-t * 18.0)
    shimmer = np.sin(2.0 * np.pi * np.cumsum(sweep_f) / SR) * np.exp(-t * 16.0) * 0.35
    env = np.clip(t / 0.006, 0.0, 1.0) * np.exp(-t * 14.0)
    pan = np.linspace(0.0, 1.0, n, dtype=np.float32)
    sig = hp * env * 0.85 + shimmer
    return sig * np.sqrt(1.0 - pan * 0.7), sig * np.sqrt(0.3 + pan * 0.7)


def synth_shutter_snap(rng: np.random.Generator) -> np.ndarray:
    dur = 0.14
    n = int(SR * dur)
    out = np.zeros(n, dtype=np.float32)
    for offset, f in [(0.0, 420.0), (0.068, 280.0)]:
        i0 = int(offset * SR)
        ln = int(0.05 * SR)
        t = np.arange(ln, dtype=np.float32) / SR
        c = smooth_lowpass(rng.standard_normal(ln).astype(np.float32), 4) * np.exp(-t * 95.0)
        b = np.sin(2 * np.pi * f * t) * np.exp(-t * 55.0)
        out[i0 : i0 + ln] += c * 0.7 + b * 0.5
    return out


def synth_lead(freq: float, dur: float) -> np.ndarray:
    """Bright plucky saw lead with fast filter envelope + light vibrato (instrumental hook)."""
    n = int(SR * (dur + 0.12))
    t = np.arange(n, dtype=np.float32) / SR
    vib = 1.0 + 0.0035 * np.sin(2.0 * np.pi * 5.5 * t) * np.clip((t - 0.08) / 0.1, 0.0, 1.0)
    phase = 2.0 * np.pi * np.cumsum(freq * vib) / SR
    out = np.zeros(n, dtype=np.float32)
    for k in range(1, 8):
        filt = math.exp(-0.32 * (k - 1)) * (0.35 + 0.65 * np.exp(-t * (14.0 + k * 3.0)))
        out += (np.sin(k * phase) / k) * filt
    gate = np.clip((dur - t) / 0.03, 0.0, 1.0)
    env = np.clip(t / 0.004, 0.0, 1.0) * (0.55 + 0.45 * np.exp(-t * 9.0)) * gate
    return np.tanh(out * env * 1.4)


def synth_crash(rng: np.random.Generator, dur: float = 1.6) -> tuple[np.ndarray, np.ndarray]:
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    nl = rng.standard_normal(n).astype(np.float32)
    nr = rng.standard_normal(n).astype(np.float32)
    hl = nl - smooth_lowpass(nl, 4)
    hr = nr - smooth_lowpass(nr, 4)
    metal = sum(np.sin(2.0 * np.pi * f * t) for f in (3150.0, 4470.0, 5830.0, 7210.0)) * 0.08
    env = np.clip(t / 0.002, 0.0, 1.0) * np.exp(-t * 2.6)
    return (hl + metal) * env, (hr + metal) * env


def load_wav_mono(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wf:
        assert wf.getnchannels() == 1 and wf.getsampwidth() == 2 and wf.getframerate() == SR
        raw = wf.readframes(wf.getnframes())
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def build_soundtrack(root: Path, no_vo: bool = False) -> None:
    manifest_path = root / "temp" / "vo_manifest.json"
    out_path = root / "temp" / ("soundtrack-novo.wav" if no_vo else "soundtrack.wav")
    if no_vo:
        manifest = {"clips": []}
    else:
        if not manifest_path.exists():
            raise FileNotFoundError(f"Missing voiceover manifest: {manifest_path}")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    music_bus = np.zeros((N, 2), dtype=np.float32)
    sfx_bus = np.zeros((N, 2), dtype=np.float32)
    vo_bus = np.zeros((N, 2), dtype=np.float32)
    t_all = np.arange(N, dtype=np.float32) / SR
    rng = np.random.default_rng(202702)

    # Chord progression table indexed per bar (32 bars total, 1.875s each)
    # Dark drive: Am -> F -> C -> G; White Mode lift (bars 16..21): C -> G -> Am -> F -> G -> C
    # Outro triumph (bars 29..31): F -> G -> C
    BAR_CHORDS = [
        # Bars 0-2: Intro build -> Drop (Am) -> F
        (55.00, [220.00, 261.63, 329.63, 493.88], [440.00, 523.25, 659.25, 783.99]),
        (55.00, [220.00, 261.63, 329.63, 493.88], [440.00, 523.25, 659.25, 783.99]),
        (43.65, [174.61, 220.00, 261.63, 329.63], [349.23, 440.00, 523.25, 659.25]),
        # Bars 3-6: Today Command Center
        (55.00, [220.00, 261.63, 329.63, 392.00], [440.00, 523.25, 659.25, 783.99]),
        (43.65, [174.61, 220.00, 261.63, 329.63], [349.23, 440.00, 523.25, 659.25]),
        (65.41, [261.63, 329.63, 392.00, 493.88], [523.25, 659.25, 783.99, 987.77]),
        (49.00, [196.00, 246.94, 293.66, 392.00], [392.00, 493.88, 587.33, 783.99]),
        # Bars 7-9: Tracks & Goals
        (55.00, [220.00, 261.63, 329.63, 493.88], [440.00, 523.25, 659.25, 783.99]),
        (43.65, [174.61, 220.00, 261.63, 329.63], [349.23, 440.00, 523.25, 659.25]),
        (49.00, [196.00, 246.94, 293.66, 440.00], [392.00, 493.88, 587.33, 783.99]),
        # Bars 10-12: Focus Studio
        (65.41, [261.63, 329.63, 392.00, 493.88], [523.25, 659.25, 783.99, 987.77]),
        (49.00, [196.00, 246.94, 293.66, 392.00], [392.00, 493.88, 587.33, 783.99]),
        (55.00, [220.00, 261.63, 329.63, 493.88], [440.00, 523.25, 659.25, 783.99]),
        # Bars 13-15: Mini Timer over VS Code
        (43.65, [174.61, 220.00, 261.63, 329.63], [349.23, 440.00, 523.25, 659.25]),
        (49.00, [196.00, 246.94, 293.66, 392.00], [392.00, 493.88, 587.33, 783.99]),
        (41.20, [164.81, 196.00, 246.94, 329.63], [329.63, 392.00, 493.88, 659.25]),
        # Bars 16-18: Daylight White Mode Lift!
        (65.41, [261.63, 329.63, 392.00, 523.25], [523.25, 659.25, 783.99, 1046.5]),
        (49.00, [196.00, 246.94, 293.66, 493.88], [392.00, 493.88, 587.33, 987.77]),
        (55.00, [220.00, 261.63, 329.63, 523.25], [440.00, 523.25, 659.25, 1046.5]),
        # Bars 19-21: Weekly Review + Exports
        (43.65, [174.61, 220.00, 261.63, 392.00], [349.23, 440.00, 523.25, 783.99]),
        (49.00, [196.00, 246.94, 293.66, 493.88], [392.00, 493.88, 587.33, 783.99]),
        (65.41, [261.63, 329.63, 392.00, 523.25], [523.25, 659.25, 783.99, 1046.5]),
        # Bars 22-25: Digital Brain Dark Shutter Drop
        (55.00, [220.00, 261.63, 329.63, 493.88], [440.00, 523.25, 659.25, 783.99]),
        (43.65, [174.61, 220.00, 261.63, 329.63], [349.23, 440.00, 523.25, 659.25]),
        (65.41, [261.63, 329.63, 392.00, 493.88], [523.25, 659.25, 783.99, 987.77]),
        (49.00, [196.00, 246.94, 293.66, 392.00], [392.00, 493.88, 587.33, 783.99]),
        # Bars 26-28: Writing Studio + Vault Sync
        (43.65, [174.61, 220.00, 261.63, 392.00], [349.23, 440.00, 523.25, 783.99]),
        (49.00, [196.00, 246.94, 293.66, 493.88], [392.00, 493.88, 587.33, 783.99]),
        (55.00, [220.00, 261.63, 329.63, 493.88], [440.00, 523.25, 659.25, 783.99]),
        # Bars 29-31: Desktop + Outro Finale
        (43.65, [174.61, 220.00, 261.63, 392.00], [349.23, 440.00, 523.25, 783.99]),
        (49.00, [196.00, 246.94, 293.66, 493.88], [392.00, 493.88, 587.33, 783.99]),
        (65.41, [261.63, 329.63, 392.00, 523.25], [523.25, 659.25, 783.99, 1046.5]),
    ]

    kick_wave = synth_kick()
    clap_main = synth_clap_snare(rng, tight=1.0)
    snare_roll_hit = synth_clap_snare(rng, tight=0.65)
    hat_closed = synth_hat(rng, open_hat=False)
    hat_open = synth_hat(rng, open_hat=True)
    hat_vel = [0.68, 0.28, 0.92, 0.34]

    # Breakdown silence windows right before major drops (kick pulls out for impact)
    def in_breakdown(t: float) -> bool:
        return (29.0625 <= t < 30.0) or (40.3125 <= t < 41.25) or (53.4375 <= t < 54.375)

    # ---- Per-Bar Synth Bass, Chord Stabs, 16th Arpeggios & Wide Pad ----
    for bar_idx, (bass_f, chord_notes, arp_notes) in enumerate(BAR_CHORDS):
        t0 = bar_idx * BAR
        bright = 1.35 if (16 <= bar_idx <= 21) else 1.0

        # Subtle warm stereo pad holding harmony behind the groove
        i0 = int(round(t0 * SR))
        i1 = min(N, int(round((t0 + BAR + 0.05) * SR)))
        ln = i1 - i0
        tp = np.arange(ln, dtype=np.float32) / SR
        p_env = np.clip(tp / 0.04, 0.0, 1.0) * np.clip((BAR + 0.05 - tp) / 0.14, 0.0, 1.0)
        if bar_idx == 31:
            p_env = np.clip(tp / 0.015, 0.0, 1.0) * np.exp(-tp * 1.45)
        pad_l = np.zeros(ln, dtype=np.float32)
        pad_r = np.zeros(ln, dtype=np.float32)
        for ni, cf in enumerate(chord_notes):
            det = 0.7 if ni % 2 == 0 else -0.7
            pad_l += (np.sin(2 * np.pi * (cf + det) * tp) + 0.15 * bright * np.sin(4 * np.pi * cf * tp)) * 0.042
            pad_r += (np.sin(2 * np.pi * (cf - det) * tp) + 0.15 * bright * np.sin(4 * np.pi * cf * tp)) * 0.042
        # Rhythmic beat pump on pad
        if bar_idx >= 1 and bar_idx < 31:
            bp = np.mod(tp, BEAT) / BEAT
            p_env *= 0.62 + 0.38 * np.clip(bp / 0.42, 0.0, 1.0)
        music_bus[i0:i1, 0] += pad_l * p_env
        music_bus[i0:i1, 1] += pad_r * p_env

        if bar_idx == 0:
            # Intro driving filtered 16th-note synth pulse building into Bar 1 drop
            for s in range(16):
                ts = t0 + s * SIXTEENTH
                u = s / 15.0
                pulse = synth_fm_pluck(bass_f * 2.0, 0.10, bright=0.6 + u * 1.2)
                add_stereo(music_bus, ts, pulse, pan=(-0.22 if s % 2 == 0 else 0.22), gain=0.14 + u * 0.20)
            continue

        if bar_idx == 31:
            # Final bar: crisp resonant hit at 58.125s and warm ring-out to 60.0s
            sl, sr_w = synth_chord_stab(chord_notes, dur=1.75, bright=1.35)
            music_bus[i0 : i0 + len(sl), 0] += sl * 0.38
            music_bus[i0 : i0 + len(sr_w), 1] += sr_w * 0.38
            bass_hit = synth_saw_bass(bass_f, 1.55)
            add_stereo(music_bus, t0, bass_hit, pan=0.0, gain=0.28)
            add_stereo(music_bus, t0, kick_wave, pan=0.0, gain=0.42)
            continue

        # Driving syncopated bassline (8th-note bounce with octave pops on offbeats!)
        bass_pattern = [
            (0.0, 1.0, 0.18, 0.20),
            (0.5, 1.0, 0.20, 0.30),
            (1.0, 1.0, 0.18, 0.22),
            (1.5, 2.0, 0.16, 0.25),
            (2.0, 1.0, 0.18, 0.22),
            (2.5, 1.0, 0.20, 0.30),
            (3.0, 1.0, 0.18, 0.22),
            (3.5, 2.0, 0.16, 0.26),
        ]
        for beat_off, mult, dur, gain in bass_pattern:
            ts = t0 + beat_off * BEAT
            if in_breakdown(ts):
                continue
            b_wave = synth_saw_bass(bass_f * mult, dur)
            add_stereo(music_bus, ts, b_wave, pan=0.0, gain=gain)

        # Crisp syncopated FM chord stabs (1, 1.75, 3.0)
        for stab_beat, stab_gain in [(0.0, 0.22), (1.75, 0.16), (2.75, 0.15)]:
            ts = t0 + stab_beat * BEAT
            if in_breakdown(ts):
                continue
            si0 = int(round(ts * SR))
            sl, sr_w = synth_chord_stab(chord_notes, dur=0.28, bright=bright)
            s_ln = min(len(sl), N - si0)
            if s_ln > 0:
                music_bus[si0 : si0 + s_ln, 0] += sl[:s_ln] * stab_gain
                music_bus[si0 : si0 + s_ln, 1] += sr_w[:s_ln] * stab_gain

        # Shimmering stereo 16th-note arpeggios (energy without crowding VO 300-2kHz)
        arp_pattern = [0, 1, 2, 3, 2, 1, 3, 2]
        for step in range(16):
            ts = t0 + step * SIXTEENTH
            if in_breakdown(ts):
                continue
            # Play on energetic steps so groove breathes cleanly
            if step % 2 == 0 or (bar_idx >= 16 and step % 4 == 3):
                note_idx = arp_pattern[(step // 2) % len(arp_pattern)]
                f = arp_notes[note_idx] * (2.0 if (step == 14) else 1.0)
                pan = -0.34 if (step % 4 == 0) else (0.34 if step % 4 == 2 else 0.0)
                arp = synth_fm_pluck(f, 0.17, bright=bright)
                g = 0.072 if bar_idx < 16 else 0.088
                add_stereo(music_bus, ts, arp, pan=pan, gain=g)

        # ---- Drums: Punchy Kick, Layered Clap/Snare, Groovy 16th Hats ----
        for b in range(4):
            tb = t0 + b * BEAT
            if not in_breakdown(tb):
                add_stereo(music_bus, tb, kick_wave, pan=0.0, gain=0.38)
            if b in (1, 3) and not in_breakdown(tb):
                add_stereo(music_bus, tb, clap_main, pan=0.0, gain=0.25)

        for s in range(16):
            ts = t0 + s * SIXTEENTH
            if in_breakdown(ts):
                continue
            vel = hat_vel[s % 4]
            is_open = s == 14
            add_stereo(
                music_bus,
                ts,
                hat_open if is_open else hat_closed,
                pan=(-0.20 if s % 2 == 0 else 0.22),
                gain=(0.13 if is_open else 0.085 * vel),
            )

    # ---- Crash cymbals on every major drop ----
    for ct in [1.875, 13.125, 30.000, 41.250, 54.375]:
        cl, cr = synth_crash(rng, 1.6)
        ci0 = int(round(ct * SR))
        cln = min(len(cl), N - ci0)
        music_bus[ci0 : ci0 + cln, 0] += cl[:cln] * 0.15
        music_bus[ci0 : ci0 + cln, 1] += cr[:cln] * 0.15

    # ---- Instrumental-only: catchy lead hook with dotted-8th stereo delay ----
    if no_vo:
        motif_a = [(0, 3, 2), (3, 2, 1), (4, 1, 2), (6, 2, 2), (8, 3, 3), (11, 2, 1), (12, 0, 2), (14, 1, 2)]
        motif_b = [(0, 2, 2), (2, 3, 2), (4, 2, 1), (6, 1, 2), (8, 0, 4), (12, 1, 1), (13, 2, 1), (14, 3, 2)]
        delay_s = SIXTEENTH * 3.0
        for bar_idx in range(1, 31):
            _, _, arp_notes = BAR_CHORDS[bar_idx]
            motif = motif_a if bar_idx % 2 == 1 else motif_b
            lift = 1.25 if 16 <= bar_idx <= 21 else 1.0
            for step, note_idx, length in motif:
                ts = bar_idx * BAR + step * SIXTEENTH
                if in_breakdown(ts):
                    continue
                note = synth_lead(arp_notes[note_idx], length * SIXTEENTH * 0.92)
                add_stereo(music_bus, ts, note, pan=0.0, gain=0.10 * lift)
                add_stereo(music_bus, ts + delay_s, note, pan=-0.55, gain=0.035 * lift)
                add_stereo(music_bus, ts + delay_s * 2.0, note, pan=0.55, gain=0.014 * lift)
        # Final sustained resolving note on the outro hit
        add_stereo(music_bus, 31 * BAR, synth_lead(1046.5, 1.4), pan=0.0, gain=0.09)
        add_stereo(music_bus, 31 * BAR + delay_s, synth_lead(1046.5, 1.0), pan=-0.5, gain=0.03)

    # ---- Energetic 16th-Note Snare Build Rolls & Rising Sweeps Before Drops ----
    roll_windows = [
        (1.40625, 1.875),    # Into Bar 1 Brand Drop
        (29.0625, 30.000),   # Into Bar 16 White Mode Blade Wipe
        (40.3125, 41.250),   # Into Bar 22 Dark Shutter Split
        (53.4375, 54.375),   # Into Bar 29 Desktop Finale
    ]
    for r_start, r_end in roll_windows:
        t_cur = r_start
        idx_r = 0
        steps = max(1, int(round((r_end - r_start) / SIXTEENTH)))
        while t_cur < r_end - 0.01:
            u = idx_r / max(1, steps - 1)
            add_stereo(music_bus, t_cur, snare_roll_hit, pan=(-0.12 if idx_r % 2 == 0 else 0.12), gain=0.10 + u * 0.24)
            t_cur += SIXTEENTH
            idx_r += 1

    riser_hits = [1.875, 5.625, 18.750, 30.000, 41.250, 54.375]
    for rt in riser_hits:
        rl, rr = synth_riser(rng, dur=0.72)
        ri0 = int(round((rt - 0.72) * SR))
        if ri0 >= 0:
            music_bus[ri0 : ri0 + len(rl), 0] += rl * 0.19
            music_bus[ri0 : ri0 + len(rr), 1] += rr * 0.19

    # ---- Crisp Kinetic Transition SFX (Matched 1:1 with scene.html!) ----
    def add_whip(ts: float, pan_dir: float = 1.0, gain: float = 0.28) -> None:
        wl, wr = synth_whip_whoosh(rng, dur=0.18, pan_dir=pan_dir)
        i0 = int(round((ts - 0.07) * SR))
        ln = min(len(wl), N - i0)
        if i0 >= 0 and ln > 0:
            sfx_bus[i0 : i0 + ln, 0] += wl[:ln] * gain
            sfx_bus[i0 : i0 + ln, 1] += wr[:ln] * gain

    # Scene 1: 4 orbiting pills rocketing in + massive Bar 2 beat drop slam
    for i, ts in enumerate([0.42, 0.78, 1.12, 1.46]):
        add_stereo(sfx_bus, ts, synth_lock_tick(560.0 + i * 115.0), pan=-0.42 + i * 0.28, gain=0.22)
    add_stereo(sfx_bus, 1.875, synth_kick(), pan=0.0, gain=0.44)
    add_stereo(sfx_bus, 1.88, synth_chime([523.25, 659.25, 783.99, 1046.5], stagger=0.045, bell_dur=0.95), pan=0.0, gain=0.18)

    # Scene 2 cut (5.625s): Horizontal Whip-Pan + UI SFX
    add_whip(5.625, pan_dir=1.0, gain=0.30)
    add_stereo(sfx_bus, 8.45, synth_pop(360.0, 760.0, 0.08), pan=-0.1, gain=0.24)
    add_stereo(sfx_bus, 8.75, synth_chime([659.25, 880.0, 1046.5], stagger=0.045, bell_dur=0.68), pan=0.15, gain=0.15)
    for i, ts in enumerate([10.35, 10.75, 11.15]):
        add_stereo(sfx_bus, ts, synth_lock_tick(780.0 + i * 90.0), pan=0.22, gain=0.12)

    # Scene 3 cut (13.125s): Hard Zoom-Punch Cut + Steppers + Milestone Complete
    add_whip(13.125, pan_dir=-1.0, gain=0.30)
    add_stereo(sfx_bus, 13.125, synth_kick(), pan=0.0, gain=0.28)
    add_stereo(sfx_bus, 15.10, synth_keycap(2), pan=-0.12, gain=0.19)
    add_stereo(sfx_bus, 15.55, synth_keycap(5), pan=-0.12, gain=0.19)
    add_stereo(sfx_bus, 16.85, synth_chime([587.33, 783.99, 1174.66], stagger=0.05, bell_dur=0.75), pan=0.18, gain=0.16)

    # Scene 4 cut (18.750s): Circular Iris Snap-Spin + Focus Chime + Overtime
    add_whip(18.750, pan_dir=1.0, gain=0.26)
    add_stereo(sfx_bus, 20.65, synth_chime([523.25, 659.25, 783.99, 1046.5], stagger=0.075, bell_dur=0.85), pan=0.0, gain=0.20)
    add_stereo(sfx_bus, 22.95, synth_pop(460.0, 920.0, 0.08), pan=0.18, gain=0.18)

    # Scene 5 cut (24.375s): Snap-Shrink Whip + Typing + Parked!
    add_whip(24.375, pan_dir=1.0, gain=0.28)
    for k_i in range(6):
        add_stereo(sfx_bus, 26.05 + k_i * 0.21, synth_keycap(20 + k_i), pan=0.28, gain=0.08)
    add_stereo(sfx_bus, 27.95, synth_pop(520.0, 980.0, 0.08), pan=0.28, gain=0.22)

    # Scene 6 cut (30.000s): Razor Diagonal Daylight Blade Wipe + 16th-note Matrix flips
    bl, br = synth_blade_slash(rng)
    bi0 = int(round(29.93 * SR))
    sfx_bus[bi0 : bi0 + len(bl), 0] += bl * 0.34
    sfx_bus[bi0 : bi0 + len(br), 1] += br * 0.34
    add_stereo(sfx_bus, 30.08, synth_keycap(9), pan=-0.22, gain=0.22)
    for i in range(12):
        add_stereo(sfx_bus, 31.6 + i * SIXTEENTH * 1.5, synth_lock_tick(690.0 + (i % 6) * 80.0, 0.06), pan=-0.38 + (i % 6) * 0.15, gain=0.10)

    # Scene 7 cut (35.625s): Vertical Whip-Slide + Pandas Export chime
    add_whip(35.625, pan_dir=-1.0, gain=0.28)
    add_stereo(sfx_bus, 38.85, synth_pop(440.0, 880.0, 0.08), pan=0.25, gain=0.20)
    add_stereo(sfx_bus, 39.05, synth_chime([523.25, 783.99, 1046.5], stagger=0.04, bell_dur=0.6), pan=0.25, gain=0.14)

    # Scene 8 cut (41.250s): Mechanical Dark Shutter Split + Ctrl+K + / + [[
    add_stereo(sfx_bus, 41.18, synth_shutter_snap(rng), pan=0.0, gain=0.34)
    add_stereo(sfx_bus, 41.48, synth_keycap(3), pan=-0.25, gain=0.20)
    add_stereo(sfx_bus, 43.05, synth_lock_tick(960.0), pan=-0.18, gain=0.13)
    add_stereo(sfx_bus, 44.55, synth_keycap(7), pan=-0.1, gain=0.20)
    add_stereo(sfx_bus, 46.15, synth_keycap(11), pan=0.05, gain=0.20)

    # Scene 9 cut (48.750s): Card-Deck Push Slide + Stage ticks + Published + Vault Sync
    add_whip(48.750, pan_dir=1.0, gain=0.28)
    for i in range(4):
        add_stereo(sfx_bus, 49.9 + i * 0.52, synth_lock_tick(660.0 + i * 110.0, 0.06), pan=-0.30 + i * 0.20, gain=0.11)
    add_stereo(sfx_bus, 52.05, synth_chime([523.25, 659.25, 987.77, 1318.5], stagger=0.045, bell_dur=0.78), pan=0.15, gain=0.17)
    add_stereo(sfx_bus, 52.90, synth_pop(500.0, 960.0, 0.075), pan=0.3, gain=0.18)

    # Scene 10 cut (54.375s): Staccato Smash Cut + Global Hotkeys + Outro Hit
    add_stereo(sfx_bus, 54.375, synth_kick(), pan=0.0, gain=0.40)
    add_stereo(sfx_bus, 54.375, synth_clap_snare(rng, tight=0.8), pan=0.0, gain=0.26)
    add_stereo(sfx_bus, 54.72, synth_keycap(13), pan=-0.20, gain=0.26)
    add_stereo(sfx_bus, 55.35, synth_keycap(17), pan=0.20, gain=0.26)
    add_stereo(sfx_bus, 58.125, synth_chime([523.25, 659.25, 783.99, 1046.5], stagger=0.04, bell_dur=1.45), pan=0.0, gain=0.18)

    # ---- Load, EQ, Compress & Place Neural Voiceover Clips ----
    vo_mono = np.zeros(N, dtype=np.float32)
    for clip in manifest["clips"]:  # empty in --no-vo mode -> no ducking applied
        wav_path = Path(clip["wav"])
        samples = load_wav_mono(wav_path)
        samples = fft_eq_voice(samples, SR)
        # Gentle leveling & warm broadcast compression
        peak_c = float(np.max(np.abs(samples)))
        if peak_c > 1e-4:
            samples = samples / peak_c
        samples = np.tanh(samples * 1.48) / math.tanh(1.48)
        samples *= 0.68  # front-and-center level relative to music

        i0 = int(round(float(clip["vo_start"]) * SR))
        ln = min(len(samples), N - i0)
        if i0 >= 0 and ln > 0:
            vo_mono[i0 : i0 + ln] += samples[:ln]

    vo_bus[:, 0] = vo_mono
    vo_bus[:, 1] = vo_mono

    # ---- Smooth Sidechain Ducking Envelope Driven by Voiceover ----
    abs_vo = np.abs(vo_mono)
    # Fast ~25ms RMS-ish detection smoothed with ~220ms release tail
    env_fast = smooth_lowpass(abs_vo, int(SR * 0.035))
    # Peak-hold envelope using downsampled forward/decay pass (ultra fast!)
    step = 240  # 5ms blocks
    blocks = (N + step - 1) // step
    padded = np.pad(env_fast, (0, blocks * step - N))
    block_max = np.max(padded.reshape(blocks, step), axis=1)
    active = np.clip((block_max - 0.015) / 0.06, 0.0, 1.0)
    duck_b = np.zeros(blocks, dtype=np.float32)
    cur = 0.0
    for idx in range(blocks):
        target = float(active[idx])
        if target > cur:
            cur += (target - cur) * 0.42   # ~12ms attack
        else:
            cur += (target - cur) * 0.055  # ~220ms release
        duck_b[idx] = cur
    vo_env = np.repeat(duck_b, step)[:N]
    # Duck music ~-6.2 dB when VO speaks; snaps straight back to 100% between chapters!
    music_duck = (1.0 - 0.51 * vo_env)[:, None]

    # Master mix
    mix = music_bus * music_duck + sfx_bus * 0.85 + vo_bus * 1.15

    # Clean master fade-in (0.08s) and ring-out fade (0.45s)
    fade_in = np.clip(t_all / 0.08, 0.0, 1.0)
    fade_out = np.clip((DURATION - t_all) / 0.45, 0.0, 1.0)
    mix *= (fade_in * fade_out)[:, None]

    # Gentle soft limiter & peak normalize to -0.9 dBFS (0.90)
    if no_vo:
        # Instrumental cut: no voice to protect, so drive the soft limiter harder for a loud, punchy master
        mix /= max(1e-6, float(np.max(np.abs(mix))))
        mix = np.tanh(mix * 2.6)
    else:
        mix = np.tanh(mix * 1.12)
    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= 0.90 / peak

    rms_music = float(np.sqrt(np.mean(music_bus ** 2)))
    rms_vo = float(np.sqrt(np.mean(vo_bus ** 2)))
    rms_mix = float(np.sqrt(np.mean(mix ** 2)))

    pcm = (mix * 32767.0).astype(np.int16)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    print(
        f"[audio] Generated {out_path} ({DURATION:.1f}s, {BPM:.0f} BPM, {SR}Hz stereo, "
        f"rms_music={rms_music:.3f}, rms_vo={rms_vo:.3f}, rms_mix={rms_mix:.3f}, norm_peak=0.90)"
    )


if __name__ == "__main__":
    build_soundtrack(Path(__file__).resolve().parent, no_vo="--no-vo" in sys.argv)
