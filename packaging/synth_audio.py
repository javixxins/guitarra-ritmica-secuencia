"""Audio de prueba: rasgueos de Mi mayor y La mayor (cuerdas sintéticas), para las pruebas de compilación."""
import numpy as np
import soundfile as sf

SR = 44100
CHORDS = [[40, 47, 52, 56, 59, 64], [45, 52, 57, 61, 64]]   # Mi, La


def string(pitch, n, vel):
    f = 440 * 2 ** ((pitch - 69) / 12)
    t = np.arange(n) / SR
    y = sum(np.sin(2 * np.pi * f * k * t) * (0.6 ** k) for k in range(1, 7))
    return vel * y * np.exp(-t * 2.2)


def make(path, seconds=12.0, bpm=100):
    out = np.zeros(int(SR * (seconds + 2)))
    beat = 60 / bpm
    t, i = 0.3, 0
    while t < seconds:
        chord = CHORDS[int(t // (beat * 8)) % 2]
        down = i % 2 == 0
        for j, p in enumerate(chord if down else chord[::-1]):
            st = int((t + j * 0.008) * SR)
            n = int(SR * 1.5)
            out[st:st + n] += string(p, n, 0.18 if down else 0.12)[: len(out) - st]
        t += beat / 2
        i += 1
    out /= np.abs(out).max() * 1.1
    sf.write(path, np.stack([out, out], 1), SR)
    return path
