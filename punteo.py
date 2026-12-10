"""Detección de PUNTEO para «Guitarra Rítmica Secuencia».

Busca los tramos del original en los que no hay guitarra rítmica (rasgueos) sino sólo notas
punteadas (falsetas, melodías, picados, con o sin bajos de pulgar) y saca sus notas tal y como
suenan, sin inventar ninguna:

  1. Por cada fotograma (~46 ms) se mide lo «ancho» que suena la guitarra con el espectro CQT
     afinado y sin armónicos (NNLS): cuántas notas suenan a la vez, cuánto domina la más fuerte
     y cuántas notas nuevas arranca cada ataque. Un rasgueo enciende 4-6 cuerdas de golpe; un
     punteo, una (y a veces un bajo).
  2. Un Viterbi de dos estados (rasgueo / punteo) con cambio caro decide los tramos: así no
     salta de uno a otro por una nota suelta. Los tramos de menos de 1,5 s o con menos de 3
     notas no cuentan.
  3. Notas del punteo: las de basic-pitch dentro del tramo, VERIFICADAS contra el espectro:
     la nota tiene que estar entre las que más suenan y tiene que ARRANCAR en ese momento
     (las colas de un rasgueo anterior, los armónicos y los bajos fantasma se quitan). Si un
     ataque claro no tiene nota, se recupera sólo cuando una única altura domina sin duda.
     El arranque se lleva al ataque real (3 ms), la duración a lo que dura de verdad la nota
     en el espectro y la fuerza al volumen real del ataque.
"""
import numpy as np
import librosa
from scipy.optimize import nnls

import acordes
import deteccion

VERSION = 1
SR = deteccion.SR
LO = acordes.LO
HOP = 512
STEP = 2                                  # NNLS cada 2 fotogramas CQT (~46 ms)

# centros/escala de cada rasgo (rasgueo > 0, punteo < 0), medidos en guitarra flamenca
CFG = {"poly": (8.5, 2.0), "width": (6.0, 2.0), "top1": (0.15, 0.025),
       "switch": 9.0, "single_w": 4, "min_len": 1.5, "min_notes": 4, "min_density": 1.0, "silence_db": -42.0}


def _nnls_frames(S):
    idx = np.arange(0, S.shape[1], STEP)
    N = np.empty((acordes._D.shape[1], len(idx)), np.float32)
    for k, j in enumerate(idx):
        N[:, k] = nnls(acordes._D, S[:, j])[0]
    return N, idx


def _mean(M, t, a, b):
    m = (t >= a) & (t < b)
    if not m.any():
        j = int(np.clip(np.searchsorted(t, a), 0, len(t) - 1))
        return M[:, j]
    return M[:, m].mean(axis=1)


def _onset_rise(N, tN, t):
    aft = _mean(N, tN, t + 0.015, t + 0.11)
    bef = _mean(N, tN, t - 0.09, t - 0.012)
    return aft, np.maximum(0.0, aft - 0.75 * bef)


def _band_jump(Y, fy, ty, pitch, t):
    """dB que sube la fundamental de una nota en su ataque."""
    f = librosa.midi_to_hz(pitch)
    b = (fy >= f * 0.97) & (fy <= f * 1.03)
    a = (ty >= t + 0.02) & (ty < t + 0.09)
    p = (ty >= t - 0.09) & (ty < t - 0.012)
    if not b.any() or not a.any() or not p.any():
        return 99.0
    e1 = Y[b][:, a].sum(axis=0).max()
    e0 = Y[b][:, p].sum(axis=0).mean()
    return float(20 * np.log10((e1 + 1e-9) / (e0 + 1e-9)))


def _viterbi(score, switch):
    """score > 0 -> rasgueo, < 0 -> punteo. Devuelve 1 = punteo."""
    n = len(score)
    e = np.stack([-np.logaddexp(0, -score), -np.logaddexp(0, score)])   # log p(rasgueo), log p(punteo)
    D = np.zeros((2, n))
    B = np.zeros((2, n), int)
    D[:, 0] = e[:, 0]
    for i in range(1, n):
        for s in (0, 1):
            stay, move = D[s, i - 1], D[1 - s, i - 1] - switch
            B[s, i] = s if stay >= move else 1 - s
            D[s, i] = max(stay, move) + e[s, i]
    path = np.zeros(n, int)
    path[-1] = int(np.argmax(D[:, -1]))
    for i in range(n - 1, 0, -1):
        path[i - 1] = B[path[i], i]
    return path


def detect(y, res, progress=lambda p, m: None):
    """y: audio mono a 22050 Hz (original, normalizado). res: resultado de deteccion.analyze.
    Devuelve {"regions": [{start, end, notes}], "notes": [...], "cfg": ...}."""
    tuning = float(res.get("tuning_cents", 0) or 0) / 100
    progress(10, "Midiendo cuántas cuerdas suenan a la vez…")
    S, tS, rms = deteccion.spectral_salience(y, tuning, hop=HOP)
    N, idx = _nnls_frames(S)
    tN = tS[idx]
    mx = N.max(axis=0) + 1e-9
    poly = (N > 0.25 * mx).sum(axis=0).astype(float)
    top1 = N.max(axis=0) / (N.sum(axis=0) + 1e-9)
    rms_db = 20 * np.log10(rms[idx] + 1e-9)
    loud = rms_db > max(CFG["silence_db"], np.percentile(rms_db, 95) - 38)

    progress(35, "Cuántas notas arranca cada ataque…")
    strokes = res.get("strokes", [])
    st_t = np.array([e["t"] for e in strokes], float)
    widths = []
    for t in st_t:
        _, rise = _onset_rise(N, tN, t)
        widths.append(int((rise > 0.3 * rise.max()).sum()) if rise.max() > 0 else 0)
    widths = np.array(widths, float)

    def wmed(arr, t, half):
        m = np.abs(tN - t) < half
        return np.median(arr[m & loud]) if (m & loud).any() else np.nan
    sm_poly = np.array([wmed(poly, t, 0.5) for t in tN])
    sm_top = np.array([wmed(top1, t, 0.5) for t in tN])
    sm_w = np.array([np.median(widths[np.abs(st_t - t) < 0.75]) if (np.abs(st_t - t) < 0.75).any() else np.nan
                     for t in tN])
    z = []
    for v, (c, s), sign in ((sm_poly, CFG["poly"], 1), (sm_w, CFG["width"], 1), (sm_top, CFG["top1"], -1)):
        z.append(np.clip(sign * (v - c) / s, -3, 3))
    Z = np.array(z)
    score = np.nanmean(np.where(np.isnan(Z), np.nan, Z), axis=0)
    score = np.where(np.isnan(score), 0.0, score) * 1.6
    score[~loud] = 0.0                                        # silencio: no decide

    progress(55, "Separando tramos de rasgueo y de punteo…")
    path = _viterbi(score, CFG["switch"])
    regions = []
    i = 0
    while i < len(path):
        if path[i] == 1:
            j = i
            while j + 1 < len(path) and path[j + 1] == 1:
                j += 1
            a, b = float(tN[i]), float(tN[j] + (tN[1] - tN[0]))
            # recortar silencios de los bordes
            lm = np.nonzero(loud[i:j + 1])[0]
            if len(lm):
                a, b = float(tN[i + lm[0]]), float(tN[i + lm[-1]] + (tN[1] - tN[0]))
                regions.append([a, b])
            i = j + 1
        else:
            i += 1

    # los bordes: el suavizado llega tarde; se estiran ataque a ataque mientras sean de una nota
    for rg in regions:
        before = [(t, w) for t, w in zip(st_t, widths) if rg[0] - 1.2 < t < rg[0]]
        for t, w in reversed(before):
            if w > CFG["single_w"] or rg[0] - t > 1.2:
                break
            rg[0] = float(t) - 0.03
        after = [(t, w) for t, w in zip(st_t, widths) if rg[1] <= t < rg[1] + 1.2]
        for t, w in after:
            if w > CFG["single_w"] or t - rg[1] > 1.2:
                break
            rg[1] = float(t) + 0.1

    progress(70, "Notas del punteo, verificadas contra el audio…")
    notes = verified_notes(res.get("notes", []), regions, N, tN, st_t, y)
    # tramos que se tocan o se pisan -> uno
    regions.sort()
    joined = []
    for a, b in regions:
        if joined and a <= joined[-1][1] + 0.6:
            joined[-1][1] = max(joined[-1][1], b)
        else:
            joined.append([a, b])
    out = []
    for a, b in joined:
        ns = [n for n in notes if a - 0.03 <= n["start"] < b]
        if not ns:
            continue
        a2 = ns[0]["start"] - 0.03
        b2 = max(n["end"] for n in ns) + 0.05
        dens = len(ns) / max(0.5, ns[-1]["start"] - ns[0]["start"])
        if b2 - a2 >= CFG["min_len"] and len(ns) >= CFG["min_notes"] and dens >= CFG["min_density"]:
            if out and a2 <= out[-1]["end"] + 0.3:
                out[-1]["end"] = round(max(out[-1]["end"], b2), 3)
                out[-1]["notes"] += len(ns)
            else:
                out.append({"start": round(max(0.0, a2), 3), "end": round(b2, 3), "notes": len(ns)})
    keep = [n for n in notes if any(r["start"] <= n["start"] < r["end"] for r in out)]
    progress(100, "Punteo listo")
    return {"version": VERSION, "regions": out, "notes": keep,
            "curve": {"t0": float(tN[0]), "dt": float(tN[1] - tN[0]),
                      "score": [round(float(x), 2) for x in score[::2]]}}


def verified_notes(cands, regions, N, tN, st_t, y):
    def inside(t):
        return any(a - 0.05 <= t < b for a, b in regions)
    env_hop = 32                                   # ~1,5 ms: ataques al milisegundo
    env = librosa.onset.onset_strength(y=y, sr=SR, hop_length=env_hop, n_fft=256, lag=1, max_size=3)
    te = librosa.frames_to_time(np.arange(len(env)), sr=SR, hop_length=env_hop)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=env_hop)[0]
    Y = np.abs(librosa.stft(y, n_fft=4096, hop_length=256))
    fy = librosa.fft_frequencies(sr=SR, n_fft=4096)
    ty = librosa.frames_to_time(np.arange(Y.shape[1]), sr=SR, hop_length=256)
    out = []
    for n in cands:
        if not inside(n["start"]):
            continue
        p = int(n["pitch"])
        row = p - LO
        if not 0 <= row < N.shape[0]:
            continue
        aft, rise = _onset_rise(N, tN, n["start"])
        m = aft.max() + 1e-9
        # 1) suena entre las fuertes  2) arranca ahora (no es la cola de algo anterior)
        if aft[row] < 0.28 * m or rise[row] < 0.18 * m:
            continue
        # 3) no es un armónico de otra nota más fuerte que arranca a la vez
        if any(0 <= row - d < N.shape[0] and rise[row - d] > 1.6 * rise[row] for d in (12, 19, 24)):
            continue
        # 4) bajos: el pulgar tiene que hacer subir de verdad su fundamental (si no, es la cuerda
        #    al aire que vibra por simpatía o un fantasma de la red)
        jump = _band_jump(Y, fy, ty, p, n["start"])
        if (p < 52 and jump < 12.0) or jump < 2.5:
            continue
        out.append(dict(n))
    # ataques claros sin nota: se recuperan sólo si una altura domina sin duda
    for t in st_t:
        if not inside(t) or any(abs(o["start"] - t) < 0.06 for o in out):
            continue
        aft, rise = _onset_rise(N, tN, t)
        if rise.max() <= 0:
            continue
        k = int(np.argmax(rise))
        second = np.sort(rise)[-2]
        if rise[k] >= 0.6 * aft.max() and second < 0.45 * rise[k]:
            out.append({"start": float(t), "end": float(t + 0.3), "pitch": int(LO + k), "amp": 0.5, "added": True})
    out.sort(key=lambda n: (n["start"], n["pitch"]))
    # ataque real, duración real y fuerza real
    for n in out:
        mm = np.nonzero((te >= n["start"] - 0.035) & (te <= n["start"] + 0.04))[0]
        if len(mm):
            k = mm[int(np.argmax(env[mm]))]
            if env[k] > 0.25 * (env[mm].mean() + 1e-9):
                # el ataque empieza donde arranca la subida (40 % del pico), no en su punto más alto
                j = k
                while j > mm[0] and env[j - 1] > 0.4 * env[k]:
                    j -= 1
                n["start"] = max(0.0, float(te[j]) - 0.002)
        row = n["pitch"] - LO
        seg = (tN >= n["start"]) & (tN < n["start"] + 4.0)
        tr = N[row, seg]
        if len(tr):
            pk = tr[: max(1, int(0.15 / (tN[1] - tN[0])))].max() + 1e-9
            below = np.nonzero(tr < 0.12 * pk)[0]
            spec_end = n["start"] + (below[below > 1][0] if (below > 1).any() else len(tr)) * (tN[1] - tN[0])
            n["end"] = float(max(n["start"] + 0.06, min(max(n["end"], spec_end), n["start"] + 4.0)))
        a = int(n["start"] * SR / env_hop)
        n["peak"] = float(rms[a:a + int(0.06 * SR / env_hop)].max()) if a < len(rms) else 0.0
    # la misma nota dos veces en menos de 80 ms es un solo ataque
    ded = []
    for n in out:
        d = next((o for o in ded[-6:] if o["pitch"] == n["pitch"] and n["start"] - o["start"] < 0.08), None)
        if d:
            d["end"] = max(d["end"], n["end"])
            d["peak"] = max(d["peak"], n["peak"])
            continue
        ded.append(n)
    out = ded
    # misma nota re-atacada: la anterior se corta ahí
    last = {}
    for n in out:
        p = n["pitch"]
        if p in last and last[p]["end"] > n["start"]:
            last[p]["end"] = max(last[p]["start"] + 0.04, n["start"] - 0.005)
        last[p] = n
    if out:
        pk = np.array([n["peak"] for n in out]) + 1e-9
        db = 20 * np.log10(pk)
        lo, hi = np.percentile(db, 5), np.percentile(db, 97)
        for n in out:
            x = np.clip((20 * np.log10(n["peak"] + 1e-9) - lo) / max(hi - lo, 1.0), 0, 1)
            n["vel"] = int(np.clip(round(40 + 85 * x), 1, 127))
    return [{"start": round(n["start"], 4), "end": round(n["end"], 4), "pitch": int(n["pitch"]),
             "vel": int(n.get("vel", 80)), **({"added": True} if n.get("added") else {})} for n in out]
