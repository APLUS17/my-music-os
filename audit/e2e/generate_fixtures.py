#!/usr/bin/env python3
"""
Regenerates the synthetic audio fixtures in audit/e2e/fixtures/ so the Playwright
E2E and performance suites can run without checking 48 MB of WAV files into git.
"""
import math
import os
import struct
import subprocess
import wave
from pathlib import Path

OUT = Path(__file__).parent / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)


def write_wav(path: Path, samples, sr=22050):
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        buf = bytearray(len(samples) * 2)
        for i, s in enumerate(samples):
            v = max(-32767, min(32767, int(s * 32767)))
            struct.pack_into("<h", buf, i * 2, v)
        wf.writeframes(buf)


def make_structured_beat(bpm, bars_pattern, sr=22050):
    sec_per_beat = 60.0 / bpm
    sec_per_bar = sec_per_beat * 4.0
    total_bars = sum(b for b, _ in bars_pattern)
    n = int(total_bars * sec_per_bar * sr)
    samples = [0.0] * n
    cur_bar = 0
    for bars, mode in bars_pattern:
        start_s = int(cur_bar * sec_per_bar * sr)
        end_s = min(n, int((cur_bar + bars) * sec_per_bar * sr))
        amp = {"intro": 0.25, "verse": 0.55, "hook": 0.92, "outro": 0.22}[mode]
        freq_base = {"intro": 220.0, "verse": 110.0, "hook": 164.81, "outro": 196.0}[mode]
        for i in range(start_s, end_s):
            t = i / sr
            beat_pos = (t / sec_per_beat) % 4.0
            beat_frac = beat_pos % 1.0
            kick = 0.0
            if beat_pos < 0.15 or (2.0 <= beat_pos < 2.15):
                env = math.exp(-beat_frac * 28.0)
                kick = math.sin(2 * math.pi * (55.0 + 70.0 * env) * beat_frac) * env * 0.7
            snare = 0.0
            if mode in ("verse", "hook") and ((1.0 <= beat_pos < 1.12) or (3.0 <= beat_pos < 3.12)):
                bf = beat_pos % 1.0
                snare = (math.sin(2 * math.pi * 210 * bf) * 0.5 + math.sin(2 * math.pi * 1730 * bf) * 0.3) * math.exp(-bf * 30.0) * 0.6
            pad = math.sin(2 * math.pi * freq_base * t) * 0.25
            if mode == "hook":
                pad += math.sin(2 * math.pi * freq_base * 1.5 * t) * 0.22 + math.sin(2 * math.pi * freq_base * 2.0 * t) * 0.18
            samples[i] = (kick + snare + pad) * amp
        cur_bar += bars
    return samples


def main():
    write_wav(OUT / "beat-120bpm-trap.wav", make_structured_beat(120, [(4, "intro"), (8, "verse"), (8, "hook"), (8, "verse"), (8, "hook"), (4, "outro")]))
    write_wav(OUT / "beat-95bpm-boom.wav", make_structured_beat(95, [(4, "intro"), (8, "verse"), (8, "hook"), (8, "verse"), (4, "outro")]))
    write_wav(OUT / "beat-140bpm-half.wav", make_structured_beat(140, [(8, "intro"), (16, "verse"), (8, "hook"), (16, "verse"), (8, "hook")]))
    write_wav(OUT / "beat-short.wav", make_structured_beat(120, [(4, "verse"), (4, "hook")]))

    for cmd in [
        ["ffmpeg", "-y", "-i", str(OUT / "beat-short.wav"), "-c:a", "libmp3lame", "-b:a", "128k", str(OUT / "beat-sample.mp3")],
        ["ffmpeg", "-y", "-i", str(OUT / "beat-short.wav"), "-c:a", "aac", "-b:a", "128k", str(OUT / "beat-sample.m4a")],
    ]:
        subprocess.run(cmd, capture_output=True)

    sr_v = 16000
    vocal = [
        (math.sin(2 * math.pi * 260 * (i / sr_v)) * 0.4 + math.sin(2 * math.pi * 520 * (i / sr_v)) * 0.25)
        * (1.0 if ((i / sr_v) % 2.0) < 1.3 else 0.05) * 0.6
        for i in range(sr_v * 12)
    ]
    write_wav(OUT / "vocal-fake-mic.wav", vocal, sr_v)

    (OUT / "zero-byte.wav").write_bytes(b"")
    (OUT / "corrupt.mp3").write_bytes(os.urandom(16384))
    (OUT / "fake-text.mp3").write_bytes(b"Not audio data.\n" * 100)

    with wave.open(str(OUT / "oversized-22mb.wav"), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(44100)
        one_sec = bytearray(44100 * 2)
        for i in range(44100):
            struct.pack_into("<h", one_sec, i * 2, int(math.sin(2 * math.pi * 220 * (i / 44100)) * 4000))
        for _ in range(255):
            wf.writeframes(one_sec)

    print("Generated fixtures in", OUT)


if __name__ == "__main__":
    main()
