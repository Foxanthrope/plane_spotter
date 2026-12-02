#!/usr/bin/env python3
"""Makes Plane Spotter's sound: raw PCM, mono, 16-bit little-endian, 44100 Hz (the BUSY Bar's .snd).

python3 tools/make_sounds.py src/sounds

- ding.snd: a soft two-tone chime, like an airport's "ding-dong" (E5 then C5), for a plane passing overhead.
"""
import os
import sys

import numpy as np

SR = 44100


def bell(f: float, dur: float) -> np.ndarray:
    t = np.arange(int(SR * dur)) / SR
    sig = np.zeros_like(t)
    for ratio, amp, decay in [(1.0, 1.0, 2.6), (2.0, 0.22, 4.5), (3.0, 0.06, 7.0), (4.2, 0.03, 10.0)]:
        sig += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t * decay)
    return sig * np.minimum(1, t / 0.006) * np.minimum(1, (dur - t) / 0.12)


def main() -> None:
    out = sys.argv[1] if len(sys.argv) > 1 else "src/sounds"
    os.makedirs(out, exist_ok=True)
    first, second = bell(659.25, 0.62), bell(523.25, 0.9)
    sig = np.zeros(int(SR * 0.42) + len(second))
    sig[: len(first)] += first
    sig[int(SR * 0.42):] += second
    sig = sig / np.max(np.abs(sig)) * 0.6
    (np.clip(sig, -1, 1) * 32767).astype("<i2").tofile(os.path.join(out, "ding.snd"))


main()
