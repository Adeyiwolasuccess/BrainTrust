"""Generate neural voiceover narration clips for BrainTrust v0 v2 launch video."""

from __future__ import annotations

import asyncio
import json
import subprocess
import wave
from pathlib import Path

import edge_tts
import imageio_ffmpeg
import numpy as np

SR = 48_000
DURATION = 60.0
BPM = 128.0
BAR_S = 60.0 / BPM * 4.0  # 1.875s

VOICES = [
    "en-US-AndrewMultilingualNeural",
    "en-US-BrianNeural",
    "en-US-GuyNeural",
]

CHAPTERS: list[dict] = [
    {
        "id": "s1",
        "scene_start": 0.000,
        "scene_end": 5.625,
        "lead_in": 0.18,
        "tail_pad": 0.25,
        "text": "CS, Data Science, and writing — meet BrainTrust v0, built for 2027.",
    },
    {
        "id": "s2",
        "scene_start": 5.625,
        "scene_end": 13.125,
        "lead_in": 0.16,
        "tail_pad": 0.28,
        "text": "Start on Today with 3 AM rollover. Log Floor to Target, check daily notes, plan tomorrow fast.",
    },
    {
        "id": "s3",
        "scene_start": 13.125,
        "scene_end": 18.750,
        "lead_in": 0.16,
        "tail_pad": 0.26,
        "text": "Balance four tracks with weekly quotas, instant steppers, and 2027 milestones.",
    },
    {
        "id": "s4",
        "scene_start": 18.750,
        "scene_end": 24.375,
        "lead_in": 0.16,
        "tail_pad": 0.26,
        "text": "Focus Studio brings presets, Zen mode, offline soundscapes, and Flow Overtime.",
    },
    {
        "id": "s5",
        "scene_start": 24.375,
        "scene_end": 30.000,
        "lead_in": 0.16,
        "tail_pad": 0.26,
        "text": "Float the mini timer over VS Code and park distractions in one tap.",
    },
    {
        "id": "s6",
        "scene_start": 30.000,
        "scene_end": 35.625,
        "lead_in": 0.16,
        "tail_pad": 0.26,
        "text": "Press Alt-T for Studio White Mode and toggle your seven-day habit matrix.",
    },
    {
        "id": "s7",
        "scene_start": 35.625,
        "scene_end": 41.250,
        "lead_in": 0.16,
        "tail_pad": 0.26,
        "text": "Review track balance, miss tags, and export Pandas-ready CSV and JSON.",
    },
    {
        "id": "s8",
        "scene_start": 41.250,
        "scene_end": 48.750,
        "lead_in": 0.16,
        "tail_pad": 0.28,
        "text": "Capture with Control-K. Search via SQLite FTS5, slash commands, wikilinks, callouts, pins, saved searches, and backlinks.",
    },
    {
        "id": "s9",
        "scene_start": 48.750,
        "scene_end": 54.375,
        "lead_in": 0.16,
        "tail_pad": 0.26,
        "text": "Write across five stages that credit words, synced two-way with your Markdown vault.",
    },
    {
        "id": "s10",
        "scene_start": 54.375,
        "scene_end": 60.000,
        "lead_in": 0.16,
        "tail_pad": 0.72,
        "text": "Native Windows app, global hotkeys, local SQLite. BrainTrust v0.",
    },
]


def load_wav_mono(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wf:
        assert wf.getnchannels() == 1 and wf.getsampwidth() == 2 and wf.getframerate() == SR
        raw = wf.readframes(wf.getnframes())
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def save_wav_mono(path: Path, audio: np.ndarray) -> None:
    clipped = np.clip(audio, -0.999, 0.999)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def trim_silence(audio: np.ndarray, thresh_db: float = -42.0, lead_ms: float = 20.0, tail_ms: float = 35.0) -> np.ndarray:
    if len(audio) == 0:
        return audio
    thresh = 10.0 ** (thresh_db / 20.0)
    idx = np.where(np.abs(audio) >= thresh)[0]
    if len(idx) == 0:
        return audio
    i0 = max(0, int(idx[0]) - int(SR * lead_ms / 1000.0))
    i1 = min(len(audio), int(idx[-1]) + int(SR * tail_ms / 1000.0))
    return audio[i0:i1]


def decode_to_wav(ffmpeg_exe: str, src: Path, dst: Path, atempo: float | None = None) -> None:
    cmd = [ffmpeg_exe, "-y", "-i", str(src)]
    if atempo is not None and abs(atempo - 1.0) > 0.005:
        cmd += ["-filter:a", f"atempo={atempo:.4f}"]
    cmd += ["-ac", "1", "-ar", str(SR), "-sample_fmt", "s16", str(dst)]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg decode failed for {src}: {proc.stderr[-600:]}")


async def synthesize_mp3(text: str, voice: str, rate: str, out_mp3: Path) -> None:
    last_err: Exception | None = None
    for attempt in range(6):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
            await comm.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 1000:
                return
        except Exception as exc:
            last_err = exc
            wait_s = min(10.0, 2.2 * (attempt + 1))
            print(f"[vo] Retry {attempt + 1}/6 for {out_mp3.name} ({voice}, {rate}), waiting {wait_s:.1f}s: {exc}")
            await asyncio.sleep(wait_s)
    raise RuntimeError(f"Failed synthesizing {out_mp3.name} after 6 attempts: {last_err}")


async def pick_working_voice(out_dir: Path) -> str:
    probe = out_dir / "_probe.mp3"
    last_err: Exception | None = None
    for v in VOICES:
        try:
            await synthesize_mp3("Ready.", v, "+10%", probe)
            if probe.exists() and probe.stat().st_size > 500:
                probe.unlink(missing_ok=True)
                return v
        except Exception as exc:
            last_err = exc
            print(f"[vo] Voice {v} failed probe: {exc}")
    probe.unlink(missing_ok=True)
    raise RuntimeError(f"No edge-tts voice succeeded: {last_err}")


async def main() -> None:
    root = Path(__file__).resolve().parent
    vo_dir = root / "temp" / "vo"
    vo_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()

    # Keep consistent voice with already-cached clips if present
    voice = VOICES[0] if (vo_dir / "s1.wav").exists() else await pick_working_voice(vo_dir)
    print(f"[vo] Selected neural voice: {voice}")

    clips_meta: list[dict] = []
    for ch in CHAPTERS:
        cid = ch["id"]
        scene_start = ch["scene_start"]
        scene_end = ch["scene_end"]
        lead_in = ch["lead_in"]
        tail_pad = ch["tail_pad"]
        max_dur = (scene_end - scene_start) - lead_in - tail_pad
        text = ch["text"]

        mp3_path = vo_dir / f"{cid}.mp3"
        wav_path = vo_dir / f"{cid}.wav"
        rate = "+12%"

        if wav_path.exists() and wav_path.stat().st_size > 20_000:
            samples = load_wav_mono(wav_path)
            dur = len(samples) / SR
            if dur <= max_dur + 0.05:
                rms = float(np.sqrt(np.mean(samples ** 2)))
                vo_start = round(scene_start + lead_in, 4)
                vo_end = round(vo_start + dur, 4)
                margin = round(scene_end - vo_end, 3)
                print(f"[vo] {cid} (cached): {vo_start:.2f}s -> {vo_end:.2f}s (dur={dur:.2f}s, margin={margin:.2f}s, rms={rms:.3f})")
                clips_meta.append(
                    {
                        "id": cid,
                        "scene_start": scene_start,
                        "scene_end": scene_end,
                        "vo_start": vo_start,
                        "vo_end": vo_end,
                        "dur": round(dur, 4),
                        "rate": "cached",
                        "rms": round(rms, 4),
                        "wav": str(wav_path),
                        "text": text,
                    }
                )
                continue

        await synthesize_mp3(text, voice, rate, mp3_path)
        await asyncio.sleep(1.8)
        decode_to_wav(ffmpeg_exe, mp3_path, wav_path)
        samples = trim_silence(load_wav_mono(wav_path))
        dur = len(samples) / SR

        if dur > max_dur:
            print(f"[vo] {cid}: {dur:.2f}s > {max_dur:.2f}s at {rate}, retrying at +20%")
            retry_mp3 = vo_dir / f"{cid}_fast.mp3"
            try:
                await synthesize_mp3(text, voice, "+20%", retry_mp3)
                await asyncio.sleep(0.45)
                decode_to_wav(ffmpeg_exe, retry_mp3, wav_path)
                retry_mp3.replace(mp3_path)
                rate = "+20%"
                samples = trim_silence(load_wav_mono(wav_path))
                dur = len(samples) / SR
            except Exception as exc:
                retry_mp3.unlink(missing_ok=True)
                print(f"[vo] {cid}: retry at +20% failed ({exc}); keeping {rate} clip for atempo fit")

        if dur > max_dur:
            tempo = min(1.24, dur / (max_dur - 0.04))
            print(f"[vo] {cid}: {dur:.2f}s still > {max_dur:.2f}s, applying atempo={tempo:.3f}")
            tmp_wav = vo_dir / f"{cid}_raw.wav"
            save_wav_mono(tmp_wav, samples)
            decode_to_wav(ffmpeg_exe, tmp_wav, wav_path, atempo=tempo)
            tmp_wav.unlink(missing_ok=True)
            samples = trim_silence(load_wav_mono(wav_path))
            dur = len(samples) / SR

        save_wav_mono(wav_path, samples)
        rms = float(np.sqrt(np.mean(samples ** 2)))
        vo_start = round(scene_start + lead_in, 4)
        vo_end = round(vo_start + dur, 4)
        margin = round(scene_end - vo_end, 3)

        print(f"[vo] {cid}: {vo_start:.2f}s -> {vo_end:.2f}s (dur={dur:.2f}s, max={max_dur:.2f}s, margin={margin:.2f}s, rate={rate}, rms={rms:.3f})")
        if margin < 0.10:
            raise RuntimeError(f"Clip {cid} margin too tight ({margin:.2f}s)!")

        clips_meta.append(
            {
                "id": cid,
                "scene_start": scene_start,
                "scene_end": scene_end,
                "vo_start": vo_start,
                "vo_end": vo_end,
                "dur": round(dur, 4),
                "rate": rate,
                "rms": round(rms, 4),
                "wav": str(wav_path),
                "text": text,
            }
        )

    manifest = {
        "duration": DURATION,
        "bpm": BPM,
        "bar_s": BAR_S,
        "voice": voice,
        "clips": clips_meta,
    }
    manifest_path = root / "temp" / "vo_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[vo] Wrote manifest: {manifest_path} ({len(clips_meta)} clips)")


if __name__ == "__main__":
    asyncio.run(main())
