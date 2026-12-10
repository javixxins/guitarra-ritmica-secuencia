"""Análisis completo de la canción de referencia para «Guitarra Rítmica Secuencia».

Motor de acordes de «Backtrack Acordes» (basic-pitch + CQT/NNLS + croma de bajos y agudos +
HMM/Viterbi + tonalidad flamenca) y, encima, una capa de VERIFICACIÓN para no inventar nada:

  1. Cada acorde detectado se contrasta con lo que suena de verdad en su tramo, con dos
     «oídos» independientes: el espectro CQT afinado y blanqueado (sin armónicos, NNLS) y las
     notas de la red basic-pitch.
       - Si una alternativa explica claramente mejor lo que suena, se cambia.
       - Las extensiones (7ª, maj7) que no se oyen se quitan: Mi7 sin Re -> Mi.
       - Si la fundamental no suena o las notas del acorde no dominan, el tramo se marca como
         dudoso (no se toca en modo automático: no se inventan acordes).
     Los tramos-artefacto (más cortos que medio pulso y poco fiables) se funden con el vecino.
  2. Notas (punteos, bajos con el pulgar): basic-pitch con umbrales prudentes + tres filtros:
     energía real en el espectro a esa altura, quitar armónicos (8ª, 12ª, 15ª de una nota más
     fuerte) y quitar re-ataques duplicados.
  3. Golpes de la mano derecha (ritmo_original, de «Guitarra Flamenca»): dirección (abajo,
     arriba, rasgueado, apagado, pulgar, punteo), acento y brillo; cada golpe se ajusta a su
     ataque real con una resolución de 3 ms.
"""
import types

import numpy as np
import librosa
from scipy.optimize import nnls

from basic_pitch import note_creation as infer
from basic_pitch.constants import AUDIO_SAMPLE_RATE, FFT_HOP

import analisis
import acordes
import guitarra_ritmica
import ritmo_original

SR = 22050
LO, HI = acordes.LO, acordes.HI


# ---------------------------------------------------------------- «oído» espectral

def spectral_salience(y, tuning, hop=512):
    """Fuerza de cada semitono (Do1-Do7) por fotograma: CQT afinado, 3 bandas por semitono,
    blanqueado (deja los picos de las notas y quita el color del instrumento)."""
    C = np.abs(librosa.cqt(y, sr=SR, hop_length=hop, fmin=librosa.midi_to_hz(LO), n_bins=(HI - LO + 1) * 3,
                           bins_per_octave=36, tuning=float(tuning)))
    k = 36
    pad = np.pad(C, ((k // 2, k // 2), (0, 0)), mode="reflect")
    cs = np.cumsum(pad, axis=0)
    mean = (cs[k:] - cs[:-k])[: C.shape[0]] / k
    cs2 = np.cumsum(pad ** 2, axis=0)
    var = np.maximum((cs2[k:] - cs2[:-k])[: C.shape[0]] / k - mean ** 2, 1e-12)
    W = np.maximum(0.0, (C - mean) / np.sqrt(var))
    S = W.reshape(HI - LO + 1, 3, -1).max(axis=1)
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0][: S.shape[1]]
    t = librosa.frames_to_time(np.arange(S.shape[1]), sr=SR, hop_length=hop)
    return S, t, rms


def _mean_cols(M, t, a, b):
    a2 = a + 0.12 * (b - a)                        # sin el golpe del ataque
    m = (t >= a2) & (t < b)
    if not m.any():
        m = (t >= a) & (t < b)
    if not m.any():
        j = int(np.clip(np.searchsorted(t, (a + b) / 2), 0, len(t) - 1))
        return M[:, j]
    return M[:, m].mean(axis=1)


def _pc_profiles(sem):
    """Semitonos (LO..HI) -> croma de agudos y de bajos (normalizados a máx. 1)."""
    p = np.arange(LO, HI + 1)
    wt = np.clip(np.minimum((p - 40) / 10, (96 - p) / 12), 0, 1)
    wb = np.clip(np.minimum((p - 23) / 5, (57 - p) / 10), 0, 1)
    tr, ba = np.zeros(12), np.zeros(12)
    for i, pp in enumerate(p):
        tr[pp % 12] += wt[i] * sem[i]
        ba[pp % 12] += wb[i] * sem[i] ** 2
    return tr / (tr.max() + 1e-9), ba / (ba.max() + 1e-9)


def segment_evidence(seg, S, tS, act, tB):
    """Lo que suena en un tramo, según los dos oídos (croma de agudos y de bajos combinados)."""
    a, b = seg["start"], seg["end"]
    sem = _mean_cols(S, tS, a, b)
    sem = nnls(acordes._D, sem)[0]                 # sin armónicos
    bp = _mean_cols(act, tB, a, b)[LO - 21:HI - 21 + 1]
    t1, b1 = _pc_profiles(sem / (sem.max() + 1e-9))
    t2, b2 = _pc_profiles(bp / (bp.max() + 1e-9))
    return 0.5 * (t1 + t2), 0.5 * (b1 + b2), (t1, t2)


def chord_fit(root, q, tr, ba):
    """Cuánto explica el acorde lo que suena: correlación con la plantilla + bajo en la fundamental
    - notas que suenan fuerte y no son del acorde."""
    ivs, w, _ = acordes.QUALITIES[q]
    tpl = np.zeros(12)
    for iv, ww in zip(ivs, w):
        tpl[(root + iv) % 12] = ww
    cos = float(tr @ tpl / (np.linalg.norm(tr) * np.linalg.norm(tpl) + 1e-9))
    tones = {(root + iv) % 12 for iv in ivs}
    outside = sum(tr[k] for k in range(12) if k not in tones and tr[k] > 0.45)
    bass_ok = ba[root] + 0.6 * max(ba[(root + ivs[1]) % 12], ba[(root + 7) % 12])  # inversiones
    return cos + 0.25 * min(bass_ok, 1.0) - 0.12 * outside


P = {"ext": 0.55, "swap": 0.15, "seventh": 0.12, "merge": 0.55, "doubt_frac": 0.3, "doubt_root": 0.15}

EXT_TONE = {"maj6": (9, "maj"), "min6": (9, "min"), "9": (2, "7"), "7(b9)": (1, "7"), "maj(9)": (2, "maj"), "min(9)": (2, "min")}
QUAL_THIRD = {"maj": 4, "min": 3, "7": 4, "maj7": 4, "min7": 3, "dim": 3, "sus4": 5}
SEVENTH = {"7": 10, "maj7": 11, "min7": 10}
TRIAD_OF = {"7": "maj", "maj7": "maj", "min7": "min"}


def verify_segments(segs, S, tS, act, tB, flats, ibi):
    """Comprueba cada acorde contra el audio y corrige o marca lo que no se oye."""
    # 1) tramos-artefacto: muy cortos y poco fiables -> se funden con el anterior
    out = []
    for s in segs:
        short = (s["end"] - s["start"]) < P["merge"] * ibi
        if out and short and s["conf"] < 0.6:
            out[-1]["end"] = s["end"]
            continue
        out.append(dict(s))
    # dos tramos seguidos con el mismo acorde -> uno
    merged = []
    for s in out:
        if merged and merged[-1]["label"] == s["label"]:
            merged[-1]["end"] = s["end"]
        else:
            merged.append(s)

    for s in merged:
        s["verified"] = s["root"] is not None
        s["checks"] = []
        if s["root"] is None:
            continue
        tr, ba, (t1, t2) = segment_evidence(s, S, tS, act, tB)
        r, q = s["root"], s["quality"]
        cur = chord_fit(r, q, tr, ba)
        # ¿alguna alternativa (de las que ha oído el HMM) lo explica claramente mejor?
        best = (cur, r, q)
        for alt in s.get("alts", []):
            ar, aq = guitarra_ritmica.parse(alt["label"])
            f = chord_fit(ar, aq, tr, ba)
            if f > best[0] + P["swap"] and alt["p"] >= 0.5 * s["conf"]:
                best = (f, ar, aq)
        if best[1:] != (r, q):
            s["checks"].append(f"cambiado: {s['en']} → el audio encaja mejor con otro acorde")
            r, q = best[1], best[2]
        # extensiones que no suenan
        if q in SEVENTH and tr[(r + SEVENTH[q]) % 12] < P["seventh"]:
            s["checks"].append("7ª no se oye: se quita")
            q = TRIAD_OF[q]
        # tensiones (6ª, 9ª, ♭9): sólo si las confirman los dos oídos (si no, suele ser la melodía)
        if q in EXT_TONE:
            e_pc = (r + EXT_TONE[q][0]) % 12
            if min(t1[e_pc], t2[e_pc]) < P["ext"]:
                s["checks"].append("la tensión no se confirma en el acorde: se deja el acorde básico")
                q = EXT_TONE[q][1]
        tones = [(r + iv) % 12 for iv in acordes.QUALITIES[q][0]]
        frac = float(sum(tr[k] for k in tones) / (tr.sum() + 1e-9))
        root_ok = tr[r] >= 0.3 or ba[r] >= 0.6
        third = tr[(r + acordes.QUALITIES[q][0][1]) % 12]
        both = float(min(t1[r] + t1[(r + 7) % 12], t2[r] + t2[(r + 7) % 12]))   # los dos oídos
        s["evidence"] = {"tone_frac": round(frac, 3), "root": round(float(max(tr[r], ba[r])), 3),
                         "third": round(float(third), 3), "agree": round(both, 3)}
        if third < 0.15 and q in ("maj", "min"):
            s["checks"].append("3ª casi no se oye (acorde abierto / quinta)")
        if (tr[r] < P["doubt_root"] and ba[r] < 2 * P["doubt_root"]) or frac < P["doubt_frac"]:
            s["verified"] = False
            s["checks"].append("dudoso: el audio no confirma este acorde")
        s["heard_pcs"] = [round(float(x), 3) for x in tr]
        s["root"], s["quality"] = r, q
        s["label"] = f"{acordes.NOTE_SHARP[r]}:{q}"
        s["en"], s["es"] = acordes.chord_names(r, q, flats)
        s["conf"] = round(float(np.clip(0.5 * s["conf"] + 0.5 * np.clip((frac - 0.3) / 0.5, 0, 1), 0, 1)), 3)
    # tras corregir pueden quedar vecinos iguales
    final = []
    for s in merged:
        if final and final[-1]["label"] == s["label"] and final[-1]["verified"] == s["verified"]:
            final[-1]["end"] = s["end"]
        else:
            final.append(s)
    return final


# ---------------------------------------------------------------- notas sin inventar

def clean_notes(prep, S, tS):
    """Notas que suenan de verdad (para punteos, bajos y el MIDI de referencia)."""
    _, events = infer.model_output_to_notes(
        prep.output, onset_thresh=0.55, frame_thresh=0.32,
        min_note_len=max(1, int(round(0.058 * AUDIO_SAMPLE_RATE / FFT_HOP))),
        min_freq=None, max_freq=None, multiple_pitch_bends=False, melodia_trick=True, midi_tempo=prep.tempo)
    notes = [{"start": float(a), "end": float(max(b, a + 0.04)), "pitch": int(p), "amp": float(am)}
             for a, b, p, am, _ in events if 36 <= p <= 90]
    notes.sort(key=lambda n: (n["start"], n["pitch"]))
    frame_max = S.max(axis=0) + 1e-9
    keep = []
    for n in notes:
        # 1) energía real a esa altura en el espectro
        m = (tS >= n["start"] + 0.015) & (tS < min(n["end"], n["start"] + 0.3))
        if not m.any():
            m = (tS >= n["start"]) & (tS < n["end"] + 0.03)
        row = n["pitch"] - LO
        rel = float((S[row, m] / frame_max[m]).mean()) if m.any() and 0 <= row < S.shape[0] else 0.0
        n["spec"] = round(rel, 3)
        if rel < 0.22 and n["amp"] < 0.62:
            continue
        keep.append(n)
    # 2) armónicos de una nota más fuerte que empieza a la vez
    out = []
    for n in keep:
        harm = False
        for o in keep:
            if o is n or abs(o["start"] - n["start"]) > 0.05:
                continue
            if n["pitch"] - o["pitch"] in (12, 19, 24, 28) and o["amp"] >= 1.35 * n["amp"]:
                harm = True
                break
        if not harm:
            out.append(n)
    # 3) re-ataques duplicados (misma nota en < 60 ms)
    final = []
    last = {}
    for n in out:
        p = n["pitch"]
        if p in last and n["start"] - last[p]["start"] < 0.06:
            last[p]["end"] = max(last[p]["end"], n["end"])
            last[p]["amp"] = max(last[p]["amp"], n["amp"])
            continue
        last[p] = n
        final.append(n)
    if final:
        amps = np.array([n["amp"] for n in final])
        lo, hi = np.percentile(amps, 5), np.percentile(amps, 98)
        for n in final:
            n["vel"] = int(np.clip(round(35 + 90 * np.clip((n["amp"] - lo) / max(hi - lo, 1e-3), 0, 1)), 1, 127))
    return final


# ---------------------------------------------------------------- golpes de la mano derecha

def refine_onsets(y_orig, events):
    """Lleva cada golpe a su ataque real (flujo espectral con saltos de 3 ms)."""
    hop = 64
    env = librosa.onset.onset_strength(y=y_orig, sr=SR, hop_length=hop, n_fft=1024, lag=2, max_size=3)
    t = librosa.frames_to_time(np.arange(len(env)), sr=SR, hop_length=hop)
    prev = -1.0
    for e in events:
        m = np.nonzero((t >= e["t"] - 0.03) & (t <= e["t"] + 0.03))[0]
        if len(m):
            k = m[int(np.argmax(env[m]))]
            if env[k] > 0.3 * (env[m].mean() + 1e-9) and t[k] > prev + 0.02:
                e["t"] = round(float(t[k]), 4)
        prev = e["t"]
    return events


def _beat_pos(t, beats):
    """Posición en pulsos (fraccionaria) de un instante, con la rejilla real del original."""
    if len(beats) < 2:
        return t / 0.5
    k = int(np.clip(np.searchsorted(beats, t) - 1, 0, len(beats) - 2))
    return k + (t - beats[k]) / max(1e-6, beats[k + 1] - beats[k])


def pendulum(events, beats):
    """Dirección de la mano derecha como la toca un guitarrista: la mano va y viene sin parar al
    ritmo de la subdivisión (corcheas, tresillos o semicorcheas): en las partes fuertes de esa
    rejilla baja y en las débiles sube. Se elige la subdivisión que mejor explica los golpes."""
    strum = [e for e in events if e["kind"] in ("D", "U")]
    if not strum:
        return events
    pos = np.array([_beat_pos(e["t"], beats) for e in strum])
    best = None
    for sub in (2, 3, 4):
        err = np.abs(pos * sub - np.round(pos * sub)) / sub        # en pulsos
        score = float(np.mean(err)) + 0.006 * sub + (0.025 if sub == 3 else 0.0)
        if best is None or score < best[0]:
            best = (score, sub)
    sub = best[1]
    for e, p in zip(strum, pos):
        n = int(round(p * sub))
        off = abs(p * sub - n) / sub
        down = (n % 2 == 0) if sub in (2, 4) else (n % 3 != 1)    # tresillo: abajo-arriba-abajo
        new = "D" if down else "U"
        # muy fuera de la rejilla: se deja lo que dice el sonido (bajo, acento)
        if off < 0.12:
            e["kind"] = new
        e["grid"] = sub
    return events


def strokes(y_orig, prep, beats, notes):
    rp = types.SimpleNamespace(audio=y_orig, tuning=prep.tuning, output=prep.output, duration=prep.duration)
    ev = ritmo_original.extract(rp, beats, notes)
    ev = refine_onsets(y_orig, ev)
    ev = pendulum(ev, np.asarray(beats, float))
    out = []
    for e in ev:
        jl, jh = float(e.get("jl", 0)), float(e.get("jh", 0))
        # qué cuerdas toca el golpe: sin subida de graves no se tocan los bordones
        if e["kind"] == "D":
            span = "all" if jl >= 2.5 else "top5" if jl >= 1.0 else "top4"
        elif e["kind"] == "U":
            span = "top5" if jl >= 4 else "top4" if jh >= 3 else "top3"
        else:
            span = "all"
        out.append({"t": e["t"], "kind": e["kind"], "acc": round(float(e["acc"]), 3),
                    "pitches": [int(p) for p in e.get("pitches", [])],
                    "dur": round(float(e.get("dur", 0.2)), 3), "decay": round(float(e.get("decay", 0.3)), 3),
                    "span": span, "grid": e.get("grid"),
                    "bright": round(float(np.clip(0.5 + jh / 18, 0.15, 1.0)), 3)})
    return out


def clean_voicing(seg, v, capo, prev):
    """La postura no puede añadir notas que no suenan: las cuerdas al aire de color flamenco
    (p. ej. Si y Mi en el Fa «flamenco») sólo se quedan si se oyen en el original."""
    if not v or seg.get("root") is None:
        return v
    r, q = seg["root"], seg["quality"]
    tones = {(r + i) % 12 for i in guitarra_ritmica.QUAL[q]}
    heard = seg.get("heard_pcs") or [0] * 12
    ok_pcs = tones | {k for k in range(12) if heard[k] >= 0.45}

    def clean(fr):
        return all((guitarra_ritmica.STRINGS[i] + f + capo) % 12 in ok_pcs for i, f in enumerate(fr) if f >= 0)
    if clean(v["frets"]):
        return v
    best = None
    for nm, fr, cost in guitarra_ritmica.candidates(seg["label"], capo, "flamenco"):
        if not clean(fr):
            continue
        c = cost + (0.35 * guitarra_ritmica._distance(prev["frets"], fr) if prev else 0)
        if best is None or c < best[0]:
            best = (c, nm, fr)
    if best is None:
        return v
    _, nm, fr = best
    label = nm if not capo else f"forma de {nm} (cejilla {capo})"
    return {"name": label, "shape": nm, "frets": list(fr), "capo": capo, "notes": guitarra_ritmica.notes_of(fr, capo)}


# ---------------------------------------------------------------- todo junto

def analyze(path, progress=lambda p, m: None):
    prep = analisis.prepare(path, progress, 0.0, 0.5, remove_percussion=True)
    res = acordes.detect(path, prep, lambda p, m: progress(50 + p * 0.2, m))

    progress(72, "Verificando cada acorde contra el audio (dos oídos)…")
    S, tS, _ = spectral_salience(prep.audio, prep.tuning)
    act = prep.output["note"].T
    tB = infer.model_frames_to_time(act.shape[1])
    beats = np.asarray(res["beats"], float)
    ibi = float(np.median(np.diff(beats))) if len(beats) > 1 else 0.5
    res["segments"] = verify_segments(res["segments"], S, tS, act, tB, res["key"]["flats"], ibi)

    progress(80, "Notas que suenan de verdad (sin armónicos ni fantasmas)…")
    notes = clean_notes(prep, S, tS)

    progress(86, "Golpes de la mano derecha: dirección, acento y brillo…")
    y_orig, _ = librosa.load(path, sr=SR, mono=True)
    y_orig = y_orig / (np.abs(y_orig).max() + 1e-9) * 0.9
    ev = strokes(y_orig, prep, beats, notes)
    # no inventar: los rasgueos en tramos sin acorde fiable se quedan sin tocar
    def seg_at(t):
        for s in res["segments"]:
            if s["start"] <= t < s["end"]:
                return s
        return None
    for e in ev:
        s = seg_at(e["t"])
        e["chord_ok"] = bool(s and s["root"] is not None and s["verified"])

    progress(94, "Posturas en el mástil y cejilla…")
    labels = [s["label"] for s in res["segments"]]
    durs = [s["end"] - s["start"] for s in res["segments"]]
    capo = guitarra_ritmica.choose_capo([(l, d) for l, d in zip(labels, durs) if l != "N"], "auto", "flamenco")
    vo = guitarra_ritmica.voice_lead(labels, capo, "flamenco")
    prev = None
    for s, v in zip(res["segments"], vo):
        s["voicing"] = clean_voicing(s, v, capo, prev)
        prev = s["voicing"] or prev
    res["capo"] = capo
    res["notes"] = [{k: (round(v, 4) if isinstance(v, float) else v) for k, v in n.items()} for n in notes]
    res["strokes"] = ev
    res["verified_ratio"] = round(sum((s["end"] - s["start"]) for s in res["segments"] if s.get("verified"))
                                  / max(1e-6, sum((s["end"] - s["start"]) for s in res["segments"] if s["root"] is not None)), 3)
    progress(100, "Análisis terminado")
    return res

