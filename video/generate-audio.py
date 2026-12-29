"""Synthesize a crisp, warm 48s 48kHz stereo launch soundtrack + synced UI SFX."""

from __future__ import annotations

import math
import os
import wave
from pathlib import Path

import numpy as np

SR = 48_000
DURATION = 48.0
N = int(SR * DURATION)
BPM = 104.0
BEAT = 60.0 / BPM


def smooth_lowpass(x: np.ndarray, alpha: float = 0.08) -> np.ndarray:
    """Fast vectorized 1-pole-ish box smoothing filter for warm pads/whooshes."""
    win = max(1, int(round(1.0 / max(alpha, 0.005))))
    if win <= 1:
        return x
    kernel = np.ones(win, dtype=np.float32) / win
    return np.convolve(x, kernel, mode="same")


def add_stereo(buf: np.ndarray, start_s: float, mono: np.ndarray, pan: float = 0.0, gain: float = 1.0) -> None:
    i0 = int(round(start_s * SR))
    if i0 >= N or i0 + len(mono) <= 0:
        return
    src_start = max(0, -i0)
    dst_start = max(0, i0)
    length = min(len(mono) - src_start, N - dst_start)
    if length <= 0:
        return
    left = gain * math.sqrt(0.5 * (1.0 - max(-1.0, min(1.0, pan))))
    right = gain * math.sqrt(0.5 * (1.0 + max(-1.0, min(1.0, pan))))
    seg = mono[src_start : src_start + length]
    buf[dst_start : dst_start + length, 0] += seg * left
    buf[dst_start : dst_start + length, 1] += seg * right


def make_env(length: int, attack_s: float, decay_s: float, shape: float = 2.5) -> np.ndarray:
    t = np.arange(length, dtype=np.float32) / SR
    att = np.clip(t / max(attack_s, 1e-4), 0.0, 1.0)
    rel = np.clip((t - attack_s) / max(decay_s, 1e-4), 0.0, 1.0)
    return att * np.power(1.0 - rel, shape)


def synth_lock_tick(freq: float = 880.0) -> np.ndarray:
    dur = 0.09
    t = np.arange(int(SR * dur), dtype=np.float32) / SR
    env = make_env(len(t), 0.002, dur - 0.002, 4.0)
    return (np.sin(2 * np.pi * freq * t) * 0.7 + np.sin(2 * np.pi * freq * 2.0 * t) * 0.25) * env


def synth_chime(freqs: list[float], stagger: float = 0.14, bell_dur: float = 0.95) -> np.ndarray:
    total = int(SR * (bell_dur + stagger * len(freqs)))
    out = np.zeros(total, dtype=np.float32)
    for idx, f in enumerate(freqs):
        i0 = int(round(idx * stagger * SR))
        bl = int(round(bell_dur * SR))
        t = np.arange(bl, dtype=np.float32) / SR
        env = make_env(bl, 0.012, bell_dur - 0.012, 2.8)
        tone = (
            np.sin(2 * np.pi * f * t) * 0.78
            + np.sin(2 * np.pi * f * 2.0 * t) * 0.16 * np.exp(-t * 5.0)
            + np.sin(2 * np.pi * f * 3.0 * t) * 0.06 * np.exp(-t * 9.0)
        )
        out[i0 : i0 + bl] += tone * env
    return out


def synth_sub_drop(start_f: float = 135.0, end_f: float = 48.0, dur: float = 0.65) -> np.ndarray:
    t = np.arange(int(SR * dur), dtype=np.float32) / SR
    freq = start_f * np.power(end_f / start_f, t / dur)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = make_env(len(t), 0.012, dur - 0.012, 2.2)
    return np.sin(phase) * env


def synth_pop(base_f: float = 420.0, top_f: float = 760.0, dur: float = 0.085) -> np.ndarray:
    t = np.arange(int(SR * dur), dtype=np.float32) / SR
    freq = base_f + (top_f - base_f) * np.clip(t / 0.035, 0.0, 1.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = make_env(len(t), 0.002, dur - 0.002, 3.6)
    return np.sin(phase) * env


def synth_keycap(seed: int = 1) -> np.ndarray:
    rng = np.random.default_rng(seed)
    dur = 0.065
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    click = rng.standard_normal(n).astype(np.float32)
    click = smooth_lowpass(click, 0.25) * make_env(n, 0.001, 0.025, 5.0)
    thump = np.sin(2 * np.pi * (165.0 + seed * 12.0) * t) * make_env(n, 0.002, 0.05, 4.0)
    return click * 0.55 + thump * 0.5


def synth_whoosh(dur: float = 0.72, seed: int = 9) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    low = smooth_lowpass(noise, 0.04)
    high = smooth_lowpass(noise - low, 0.22)
    env = np.sin(np.pi * np.clip(t / dur, 0.0, 1.0)) ** 1.7
    pan = np.linspace(0.0, 1.0, n, dtype=np.float32)
    left = (low * 0.65 + high * 0.45) * env * np.sqrt(1.0 - pan * 0.65)
    right = (low * 0.65 + high * 0.45) * env * np.sqrt(0.35 + pan * 0.65)
    return left, right


def build_soundtrack(out_path: Path) -> None:
    buf = np.zeros((N, 2), dtype=np.float32)
    t_all = np.arange(N, dtype=np.float32) / SR

    # Chord progression: Am9 -> Fmaj7 -> Cmaj7 -> G6 (4 bars per cycle)
    chords = [
        (0.0, 5.2, [110.0, 164.81, 196.0, 246.94, 261.63], 55.0),
        (5.2, 11.0, [87.31, 130.81, 164.81, 220.0, 261.63], 43.65),
        (11.0, 16.5, [130.81, 196.0, 246.94, 293.66, 329.63], 65.41),
        (16.5, 22.0, [98.0, 146.83, 196.0, 246.94, 329.63], 49.0),
        (22.0, 27.0, [110.0, 164.81, 196.0, 246.94, 329.63], 55.0),
        # Daylight White Mode brighter lift
        (27.0, 33.0, [130.81, 196.0, 246.94, 329.63, 392.0], 65.41),
        (33.0, 38.5, [87.31, 130.81, 164.81, 220.0, 329.63], 43.65),
        (38.5, 43.0, [98.0, 146.83, 196.0, 246.94, 329.63], 49.0),
        # Warm resolved Cadd9 outro
        (43.0, 48.0, [130.81, 196.0, 261.63, 293.66, 329.63], 65.41),
    ]

    # Ambient warm pad + gentle bass
    for t0, t1, notes, bass_f in chords:
        i0 = int(t0 * SR)
        i1 = min(N, int(t1 * SR))
        ln = i1 - i0
        tc = np.arange(ln, dtype=np.float32) / SR
        fade_in = np.clip(tc / 0.45, 0.0, 1.0)
        fade_out = np.clip((t1 - t0 - tc) / 0.65, 0.0, 1.0)
        env = fade_in * fade_out

        # Slight sidechain-like rhythmic breath at 104 BPM
        beat_phase = np.mod((t0 + tc), BEAT) / BEAT
        duck = 0.78 + 0.22 * np.clip(beat_phase / 0.45, 0.0, 1.0)
        if t0 >= 43.0:
            duck = np.ones_like(duck)

        bright = 1.35 if (27.0 <= t0 < 33.0) else 1.0
        pad_l = np.zeros(ln, dtype=np.float32)
        pad_r = np.zeros(ln, dtype=np.float32)
        for ni, f in enumerate(notes):
            detune = 0.45 if ni % 2 == 0 else -0.45
            wave_l = np.sin(2 * np.pi * (f + detune) * tc) + 0.14 * bright * np.sin(2 * np.pi * 2 * f * tc)
            wave_r = np.sin(2 * np.pi * (f - detune) * tc) + 0.14 * bright * np.sin(2 * np.pi * 2 * f * tc)
            weight = 0.055 if ni < 3 else 0.036
            pad_l += wave_l * weight
            pad_r += wave_r * weight

        bass = np.sin(2 * np.pi * bass_f * tc) * 0.11 + np.sin(2 * np.pi * bass_f * 2 * tc) * 0.025
        buf[i0:i1, 0] += (pad_l + bass) * env * duck
        buf[i0:i1, 1] += (pad_r + bass) * env * duck

    # Soft muted electronic kick + brushed pulse ticks (5.2s -> 42.8s)
    beat_t = 5.2
    idx_b = 0
    rng = np.random.default_rng(2027)
    while beat_t < 42.8:
        # Soft kick on every beat
        kick = synth_sub_drop(108.0, 44.0, 0.21)
        add_stereo(buf, beat_t, kick, pan=0.0, gain=0.14)
        # Delicate brushed tick on off-beat
        if beat_t + BEAT * 0.5 < 42.8:
            ht_n = int(SR * 0.045)
            ht = rng.standard_normal(ht_n).astype(np.float32)
            ht = smooth_lowpass(ht - smooth_lowpass(ht, 0.18), 0.35) * make_env(ht_n, 0.002, 0.042, 4.5)
            add_stereo(buf, beat_t + BEAT * 0.5, ht, pan=-0.18 if idx_b % 2 == 0 else 0.18, gain=0.048)
        # Soft warm pluck arpeggio every 2 beats inside energetic middle scenes
        if 11.0 <= beat_t < 40.8 and idx_b % 2 == 0:
            arp_notes = [523.25, 659.25, 587.33, 783.99]
            f = arp_notes[(idx_b // 2) % len(arp_notes)]
            al = int(SR * 0.32)
            ta = np.arange(al, dtype=np.float32) / SR
            arp = np.sin(2 * np.pi * f * ta) * make_env(al, 0.008, 0.31, 3.2)
            add_stereo(buf, beat_t, arp, pan=-0.25 if (idx_b // 2) % 2 == 0 else 0.25, gain=0.04)
        beat_t += BEAT
        idx_b += 1

    # ---- Frame-Accurate Synced UI SFX ----
    # Scene 1: 4 orbiting track pills locking into center
    for i, ts in enumerate([1.0, 1.55, 2.1, 2.65]):
        add_stereo(buf, ts, synth_lock_tick(560.0 + i * 95.0), pan=-0.35 + i * 0.23, gain=0.14)

    # Scene 2: Brand Reveal sub-drop + crystalline triad shimmer
    add_stereo(buf, 5.2, synth_sub_drop(130.0, 46.0, 0.8), pan=0.0, gain=0.28)
    add_stereo(buf, 5.25, synth_chime([523.25, 659.25, 783.99], stagger=0.075, bell_dur=1.25), pan=0.0, gain=0.16)

    # Scene 3: +25m quick-log tap + Floor->Target emerald sparkle
    add_stereo(buf, 14.2, synth_pop(360.0, 720.0, 0.09), pan=-0.1, gain=0.22)
    add_stereo(buf, 14.65, synth_chime([659.25, 880.0, 1046.5], stagger=0.055, bell_dur=0.85), pan=0.12, gain=0.15)

    # Scene 4: Authentic BrainTrust Pomodoro chime (00:00 -> Flow Overtime) + Parked pop
    add_stereo(buf, 22.0, synth_chime([523.25, 659.25, 783.99, 1046.5], stagger=0.12, bell_dur=1.1), pan=0.0, gain=0.22)
    add_stereo(buf, 25.2, synth_pop(480.0, 860.0, 0.08), pan=0.22, gain=0.18)

    # Scene 5: Daylight White Mode diagonal whip-whoosh + Habit Matrix flips
    wl, wr = synth_whoosh(0.75, seed=19)
    i0 = int(26.82 * SR)
    ln = len(wl)
    buf[i0 : i0 + ln, 0] += wl * 0.28
    buf[i0 : i0 + ln, 1] += wr * 0.28
    for i in range(10):
        add_stereo(buf, 29.15 + i * 0.23, synth_lock_tick(660.0 + (i % 5) * 85.0), pan=-0.35 + (i % 5) * 0.17, gain=0.085)

    # Scene 6: Slash palette tick, wikilink tick, Writing Studio Published chime
    add_stereo(buf, 34.25, synth_keycap(3), pan=-0.25, gain=0.2)
    add_stereo(buf, 36.4, synth_keycap(7), pan=-0.2, gain=0.2)
    add_stereo(buf, 38.6, synth_chime([523.25, 659.25, 987.77, 1318.5], stagger=0.06, bell_dur=1.0), pan=0.25, gain=0.16)

    # Scene 7: Global shortcut keycaps + warm outro shimmer
    add_stereo(buf, 42.2, synth_keycap(11), pan=-0.18, gain=0.24)
    add_stereo(buf, 43.0, synth_keycap(15), pan=0.18, gain=0.24)
    add_stereo(buf, 44.3, synth_chime([523.25, 783.99, 1046.5], stagger=0.1, bell_dur=1.6), pan=0.0, gain=0.14)

    # Master fade-in (0.3s) and smooth fade-out (1.8s)
    fade_in = np.clip(t_all / 0.30, 0.0, 1.0)
    fade_out = np.clip((DURATION - t_all) / 1.80, 0.0, 1.0)
    buf *= (fade_in * fade_out)[:, None]

    # Soft limiter & normalize peak to ~-1.5 dBFS
    buf = np.tanh(buf * 1.15)
    peak = float(np.max(np.abs(buf)))
    if peak > 0:
        buf *= 0.84 / peak

    pcm = (buf * 32767.0).astype(np.int16)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    print(f"[audio] Generated {out_path} ({DURATION:.1f}s, {SR}Hz stereo, peak={peak:.3f})")


if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    build_soundtrack(root / "temp" / "soundtrack.wav")
