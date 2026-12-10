"""Servidor local de «Guitarra Rítmica Secuencia».

Uso:  python server.py [--no-browser]
Usa el primer puerto libre entre 8960 y 8969. No toca los de tus otras apps:
Guitarra Flamenca 8850-8859, Humanizador 8790, Voz a DOCX 8873, Mejorador Stems 8915,
Backtrack 8921-8929, Recording con Backtrack 8941, Vídeos musicales 8008, Audio a MIDI 47821…
"""
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import webbrowser

FROZEN = getattr(sys, "frozen", False)
WIN = sys.platform.startswith("win")
MAC = sys.platform == "darwin"
APP_NAME = "Guitarra Ritmica Secuencia"


def _data_dir():
    """Carpeta para trabajos, caché y ajustes: junto al código en desarrollo, en la del usuario si está instalada."""
    if not FROZEN:
        return os.path.dirname(os.path.abspath(__file__))
    if WIN:
        base = os.environ.get("APPDATA") or os.path.expanduser("~")
    elif MAC:
        base = os.path.expanduser("~/Library/Application Support")
    else:
        base = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
    d = os.path.join(base, APP_NAME)
    os.makedirs(d, exist_ok=True)
    return d


DATA = _data_dir()
os.environ.setdefault("NUMBA_CACHE_DIR", os.path.join(DATA, "cache", "numba"))
if FROZEN:  # sin consola: todo al registro
    os.makedirs(os.path.join(DATA, "logs"), exist_ok=True)
    _log = open(os.path.join(DATA, "logs", "server.log"), "a", encoding="utf-8", buffering=1)
    sys.stdout = sys.stderr = _log

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from flask import Flask, abort, jsonify, request, send_file, send_from_directory

HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))   # código y web
JOBS_DIR = os.path.join(DATA, "trabajos")
CACHE_ROOT = os.path.join(DATA, "cache", "muestras")
CONFIG = os.path.join(DATA, "config.json")
PORTS = range(8960, 8970)
APP_ID = "guitarra-ritmica-secuencia"
MEDIA_EXT = (".mp3", ".wav", ".wave", ".m4a", ".aac", ".flac", ".ogg", ".mp4", ".mov", ".m4v", ".webm", ".mkv")
VIDEO_EXT = (".mp4", ".mov", ".m4v", ".webm", ".mkv")
DEFAULT_SAMPLES = os.path.expanduser("~/Documents/DARESB/MIDI FLAMENCA/Flamenco Dreams Guitar V2")
NO_WINDOW = 0x08000000 if WIN else 0   # CREATE_NO_WINDOW: sin ventanas negras en Windows


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, creationflags=NO_WINDOW, **kw)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 2048 * 1024 * 1024
jobs = {}
work_lock = threading.Lock()


def load_config():
    music = os.path.join(os.path.expanduser("~"), "Music")
    cfg = {"last_folder": music if os.path.isdir(music) else os.path.expanduser("~"), "samples_dir": DEFAULT_SAMPLES}
    if os.path.exists(CONFIG):
        try:
            with open(CONFIG, encoding="utf-8") as f:
                cfg.update(json.load(f))
        except Exception:
            pass
    return cfg


def save_config(**kw):
    cfg = load_config()
    cfg.update(kw)
    with open(CONFIG, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)
    return cfg


def ffmpeg():
    exe = shutil.which("ffmpeg") or ("" if WIN else "/usr/local/bin/ffmpeg")
    if exe and os.path.exists(exe):
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def safe_name(name):
    name = os.path.splitext(os.path.basename(name or "cancion"))[0]
    name = re.sub(r"[^\w\-. ()áéíóúñÁÉÍÓÚÑüÜ]", "_", name).strip() or "cancion"
    return name[:80]


def _unique(path):
    if not os.path.exists(path):
        return path
    base, ext = os.path.splitext(path)
    i = 2
    while os.path.exists(f"{base} ({i}){ext}"):
        i += 1
    return f"{base} ({i}){ext}"


# ------------------------------------------------------------------ páginas

@app.route("/")
def index():
    resp = send_from_directory(HERE, "index.html")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/js/<path:name>")
def js(name):
    resp = send_from_directory(os.path.join(HERE, "js"), name)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/icon.png")
def icon():
    return send_from_directory(HERE, "icon.png")


@app.route("/api/config")
def api_config():
    cfg = load_config()
    return jsonify({"app": APP_ID, "last_folder": cfg["last_folder"], "samples": bool(sample_map())})


# ------------------------------------------------------------------ análisis

def job_dir(jid):
    if not re.fullmatch(r"[0-9a-f]{16}", jid or ""):
        abort(404)
    return os.path.join(JOBS_DIR, jid)


@app.route("/api/upload", methods=["POST"])
def api_upload():
    f = request.files.get("file")
    if not f or not f.filename:
        return jsonify({"error": "No se ha recibido ningún archivo."}), 400
    ext = os.path.splitext(f.filename)[1].lower()
    if ext not in MEDIA_EXT:
        return jsonify({"error": "Formato no admitido. Usa MP4, MOV, WAV, MP3, M4A, FLAC…"}), 400
    os.makedirs(JOBS_DIR, exist_ok=True)
    tmp = os.path.join(JOBS_DIR, f"subida_{time.time_ns()}{ext}")
    f.save(tmp)
    h = hashlib.sha1()
    with open(tmp, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    jid = h.hexdigest()[:16]
    d = os.path.join(JOBS_DIR, jid)
    os.makedirs(d, exist_ok=True)
    orig = os.path.join(d, "original" + ext)
    if os.path.exists(orig):
        os.remove(tmp)
    else:
        shutil.move(tmp, orig)
    meta = {"id": jid, "name": safe_name(f.filename), "ext": ext, "video": ext in VIDEO_EXT, "created": time.time()}
    with open(os.path.join(d, "meta.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False)
    if os.path.exists(os.path.join(d, "result.json")) and request.form.get("reanalyze") != "1":
        jobs[jid] = {"status": "done", "progress": 100, "message": "Ya estaba analizada"}
    else:
        jobs[jid] = {"status": "queued", "progress": 0, "message": "En cola…"}
        threading.Thread(target=run_analysis, args=(jid,), daemon=True).start()
    return jsonify({"id": jid, **meta})


def run_analysis(jid):
    d = os.path.join(JOBS_DIR, jid)
    job = jobs[jid]

    def progress(p, msg):
        job["progress"] = round(float(p), 1)
        job["message"] = msg

    with work_lock:
        try:
            job["status"] = "running"
            import deteccion
            orig = next(os.path.join(d, x) for x in os.listdir(d) if x.startswith("original"))
            wav = os.path.join(d, "audio.wav")
            progress(1, "Extrayendo el audio del archivo…")
            r = run([ffmpeg(), "-y", "-v", "error", "-i", orig, "-vn", "-ac", "2", "-ar", "44100",
                     "-c:a", "pcm_s16le", wav], encoding="utf-8", errors="ignore")
            if r.returncode != 0 or not os.path.exists(wav):
                raise ValueError("No se pudo leer el audio del archivo: " + (r.stderr or "")[-300:])
            res = deteccion.analyze(wav, lambda p, m: progress(p * 0.93, m))
            res["punteo"] = compute_punteo(wav, res, lambda p, m: progress(93 + p * 0.07, "Punteo: " + m))
            with open(os.path.join(d, "result.json"), "w", encoding="utf-8") as fh:
                json.dump(res, fh, ensure_ascii=False)
            job.update(status="done", progress=100, message="Análisis terminado")
        except Exception as e:
            traceback.print_exc()
            job.update(status="error", message=str(e))


def compute_punteo(wav, res, progress=lambda p, m: None):
    import librosa
    import deteccion
    import punteo
    y, _ = librosa.load(wav, sr=deteccion.SR, mono=True)
    y = y / (np.abs(y).max() + 1e-9) * 0.9
    return punteo.detect(y, res, progress)


@app.route("/api/punteo/<jid>", methods=["GET", "POST"])
def api_punteo(jid):
    """Tramos de sólo punteo y sus notas. Se calcula una vez y se guarda con el análisis."""
    d = job_dir(jid)
    rp = os.path.join(d, "result.json")
    if not os.path.exists(rp):
        abort(404)
    with open(rp, encoding="utf-8") as fh:
        res = json.load(fh)
    import punteo
    cur = res.get("punteo")
    if cur and cur.get("version") == punteo.VERSION and request.method == "GET":
        return jsonify(cur)
    with work_lock:
        try:
            res["punteo"] = compute_punteo(os.path.join(d, "audio.wav"), res)
        except Exception as e:
            traceback.print_exc()
            return jsonify({"error": f"No se pudo detectar el punteo: {e}"}), 500
        with open(rp, "w", encoding="utf-8") as fh:
            json.dump(res, fh, ensure_ascii=False)
    return jsonify(res["punteo"])


@app.route("/api/job/<jid>")
def api_job(jid):
    d = job_dir(jid)
    job = jobs.get(jid)
    if job is None:
        if os.path.exists(os.path.join(d, "result.json")):
            job = {"status": "done", "progress": 100, "message": "Listo"}
        else:
            abort(404)
    out = dict(job)
    if job["status"] == "done":
        with open(os.path.join(d, "result.json"), encoding="utf-8") as fh:
            out["result"] = json.load(fh)
        with open(os.path.join(d, "meta.json"), encoding="utf-8") as fh:
            out["meta"] = json.load(fh)
    return jsonify(out)


@app.route("/api/sessions")
def api_sessions():
    items = []
    if os.path.isdir(JOBS_DIR):
        for jid in os.listdir(JOBS_DIR):
            mp = os.path.join(JOBS_DIR, jid, "meta.json")
            if os.path.exists(mp) and os.path.exists(os.path.join(JOBS_DIR, jid, "result.json")):
                with open(mp, encoding="utf-8") as fh:
                    items.append(json.load(fh))
    items.sort(key=lambda m: -m.get("created", 0))
    return jsonify(items[:30])


@app.route("/media/<jid>/<kind>")
def media(jid, kind):
    d = job_dir(jid)
    if kind == "audio":
        p = os.path.join(d, "audio.wav")
        return send_file(p, mimetype="audio/wav", conditional=True) if os.path.exists(p) else abort(404)
    if kind == "original":
        for x in os.listdir(d):
            if x.startswith("original"):
                return send_file(os.path.join(d, x), conditional=True)
    abort(404)


# ------------------------------------------------------------------ posturas

@app.route("/api/voicings", methods=["POST"])
def api_voicings():
    """Posturas para la secuencia (cejilla + conducción de voces), sin notas que no suenan."""
    import guitarra_ritmica
    import deteccion
    data = request.json or {}
    segs = data.get("segments") or [{"label": l} for l in data.get("labels", [])]
    labels = [s.get("label") or "N" for s in segs]
    durs = [max(0.01, float(s.get("end", 1)) - float(s.get("start", 0))) for s in segs]
    try:
        capo = guitarra_ritmica.choose_capo([(l, d) for l, d in zip(labels, durs) if l != "N"],
                                            data.get("capo", "auto"), data.get("flavor", "flamenco"))
        vo = guitarra_ritmica.voice_lead(labels, capo, data.get("flavor", "flamenco"))
        prev, out = None, []
        for s, v in zip(segs, vo):
            v = deteccion.clean_voicing(s, v, capo, prev) if s.get("root") is not None else v
            out.append(v)
            prev = v or prev
    except Exception as e:
        return jsonify({"error": f"Acorde no válido: {e}"}), 400
    return jsonify({"capo": capo, "voicings": out})


@app.route("/api/chordnames", methods=["POST"])
def api_chordnames():
    import acordes
    d = request.json or {}
    en, es = acordes.chord_names(int(d["root"]), d["quality"], bool(d.get("flats")))
    return jsonify({"en": en, "es": es})


# ------------------------------------------------------------------ muestras de guitarra flamenca

_smap = None


def _find_preset(base):
    if not base or not os.path.isdir(base):
        return None
    named = os.path.join(base, "Flamenco Dreams Guitar V2.dspreset")
    if os.path.exists(named):
        return named
    for root, _dirs, files in os.walk(base):
        for f in sorted(files):
            if f.lower().endswith(".dspreset"):
                return os.path.join(root, f)
        if root.count(os.sep) - base.count(os.sep) >= 2:
            break
    return None


def _attr(tag, name):
    m = re.search(r'\b' + name + r'="([^"]*)"', tag)
    return m.group(1) if m else None


def sample_map():
    """{midi: [archivo rr1, rr2, rr3]} de un instrumento DecentSampler (.dspreset).
    Con «Flamenco Dreams Guitar V2» usa el grupo StudioGuitar; con otro, todos sus grupos."""
    global _smap
    if _smap is not None:
        return _smap
    _smap = {}
    base = load_config().get("samples_dir") or DEFAULT_SAMPLES
    preset = _find_preset(base)
    if not preset:
        return _smap
    root = os.path.dirname(preset)
    txt = open(preset, encoding="utf-8", errors="ignore").read()
    m = re.search(r'name="StudioGuitar".*?</group>', txt, re.S)
    body = m.group(0) if m else txt
    for tag in re.findall(r"<sample\b[^>]*>", body):
        rn, path = _attr(tag, "rootNote"), _attr(tag, "path")
        if not rn or not path:
            continue
        p, full = int(rn), os.path.join(root, path.replace("\\", "/"))
        if os.path.exists(full) and full not in _smap.setdefault(p, []) and len(_smap[p]) < 3:
            _smap[p].append(full)
    _smap = {k: v for k, v in _smap.items() if v}
    return _smap


def cache_dir():
    base = load_config().get("samples_dir") or DEFAULT_SAMPLES
    return os.path.join(CACHE_ROOT, hashlib.sha1(base.encode("utf-8")).hexdigest()[:10])


_sample_lock = threading.Lock()


def cached_sample(pitch, rr):
    """Muestra recortada (4 s, arranque exacto, final con fundido) en FLAC sin pérdidas."""
    out = os.path.join(cache_dir(), f"{pitch}_{rr}.flac")
    if os.path.exists(out):
        return out
    src = sample_map().get(pitch, [])
    if rr >= len(src):
        return None
    with _sample_lock:
        if os.path.exists(out):
            return out
        os.makedirs(cache_dir(), exist_ok=True)
        y, sr = sf.read(src[rr], dtype="float32", always_2d=True)
        mono = np.abs(y).max(axis=1)
        pk = mono.max() or 1.0
        st = int(np.argmax(mono > 0.02 * pk))
        st = max(0, st - int(0.002 * sr))            # 2 ms antes del ataque
        y = y[st: st + int(4.0 * sr)]
        n = len(y)
        fade = int(0.9 * sr)
        if n > fade:
            y[-fade:] *= (np.cos(np.linspace(0, np.pi / 2, fade)) ** 2)[:, None]
        y[: int(0.0015 * sr)] *= np.linspace(0, 1, int(0.0015 * sr))[:, None]
        sf.write(out, y, sr, format="FLAC", subtype="PCM_16")
    return out


@app.route("/api/samples")
def api_samples():
    m = sample_map()
    return jsonify({str(p): len(v) for p, v in sorted(m.items())})


@app.route("/samples/<int:pitch>/<int:rr>")
def samples(pitch, rr):
    p = cached_sample(pitch, rr)
    if not p:
        abort(404)
    resp = send_file(p, mimetype="audio/flac")
    resp.headers["Cache-Control"] = "max-age=31536000"
    return resp


def warm_samples():
    for p, v in sample_map().items():
        for rr in range(len(v)):
            try:
                cached_sample(p, rr)
            except Exception:
                pass


# ------------------------------------------------------------------ carpeta y exportación

def _ps_quote(x):
    return "'" + x.replace("'", "''") + "'"


def pick_folder(start, prompt="Elige la carpeta donde guardar"):
    """Diálogo nativo para elegir carpeta (Finder en Mac, Explorador en Windows)."""
    start = start if os.path.isdir(start) else os.path.expanduser("~")
    try:
        if WIN:
            ps = ("[Console]::OutputEncoding=[Text.Encoding]::UTF8;"
                  "Add-Type -AssemblyName System.Windows.Forms;"
                  "$f=New-Object System.Windows.Forms.FolderBrowserDialog;"
                  f"$f.Description={_ps_quote(prompt)};$f.SelectedPath={_ps_quote(start)};$f.ShowNewFolderButton=$true;"
                  "$t=New-Object System.Windows.Forms.Form -Property @{TopMost=$true};"
                  "if($f.ShowDialog($t) -eq 'OK'){Write-Output $f.SelectedPath}")
            r = run(["powershell", "-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-Command", ps],
                    timeout=600, encoding="utf-8", errors="ignore")
            return r.stdout.strip().rstrip("\\") if r.returncode == 0 else ""
        if MAC:
            script = (f'set f to choose folder with prompt "{prompt}" '
                      f'default location (POSIX file "{start}")\nPOSIX path of f')
            r = run(["osascript", "-e", 'tell application "System Events" to activate', "-e", script], timeout=600)
            if r.returncode != 0:
                r = run(["osascript", "-e", script], timeout=600)
            return r.stdout.strip().rstrip("/") if r.returncode == 0 else ""
        r = run(["zenity", "--file-selection", "--directory", f"--title={prompt}", f"--filename={start}/"], timeout=600)
        return r.stdout.strip() if r.returncode == 0 else ""
    except (subprocess.TimeoutExpired, OSError):
        return ""


@app.route("/api/pick_folder", methods=["POST"])
def api_pick_folder():
    folder = pick_folder(load_config()["last_folder"])
    if folder:
        save_config(last_folder=folder)
    return jsonify({"folder": folder})


@app.route("/api/save", methods=["POST"])
def api_save():
    """Guarda en la carpeta elegida los archivos que genera el navegador (MIDI, WAV) y crea los MP3."""
    folder = os.path.expanduser((request.form.get("folder") or "").strip())
    if not folder or not os.path.isdir(folder):
        return jsonify({"error": "Elige una carpeta válida."}), 400
    save_config(last_folder=folder)
    mp3 = request.form.get("mp3", "")
    mp3_set = set(x for x in mp3.split(",") if x)
    saved = []
    for key, f in request.files.items():
        name = safe_name(f.filename) + os.path.splitext(f.filename)[1].lower()
        dst = _unique(os.path.join(folder, name))
        f.save(dst)
        keep_wav = request.form.get(f"keep_{key}", "1") == "1"
        if key in mp3_set and dst.endswith(".wav"):
            m = _unique(dst[:-4] + ".mp3")
            r = run([ffmpeg(), "-y", "-v", "error", "-i", dst, "-c:a", "libmp3lame", "-b:a", "320k", "-ar", "44100", m])
            if r.returncode == 0:
                saved.append(m)
            if not keep_wav:
                os.remove(dst)
                continue
        saved.append(dst)
    return jsonify({"saved": saved})


@app.route("/api/reveal", methods=["POST"])
def api_reveal():
    p = (request.json or {}).get("path", "")
    if p and os.path.exists(p):
        if WIN:
            subprocess.Popen(["explorer", "/select,", os.path.normpath(p)], creationflags=NO_WINDOW)
        elif MAC:
            run(["open", "-R", p])
        else:
            run(["xdg-open", os.path.dirname(p)])
    return jsonify({"ok": True})


@app.route("/api/samples_folder", methods=["POST"])
def api_samples_folder():
    """Elegir la carpeta de un instrumento DecentSampler (.dspreset) para el sonido de la guitarra."""
    global _smap
    cfg = load_config()
    folder = pick_folder(cfg.get("samples_dir") or os.path.expanduser("~"),
                         "Elige la carpeta del instrumento de guitarra (.dspreset)")
    if not folder:
        return jsonify({"folder": ""})
    if not _find_preset(folder):
        return jsonify({"error": "En esa carpeta no hay ningún archivo .dspreset (DecentSampler)."})
    old = cfg.get("samples_dir")
    save_config(samples_dir=folder)
    _smap = None
    if not sample_map():
        save_config(samples_dir=old)
        _smap = None
        return jsonify({"error": "El .dspreset no tiene muestras utilizables."})
    threading.Thread(target=warm_samples, daemon=True).start()
    return jsonify({"folder": folder, "notes": len(_smap)})


@app.route("/api/quit", methods=["POST"])
def api_quit():
    threading.Timer(0.4, lambda: os._exit(0)).start()
    return jsonify({"ok": True})


# ------------------------------------------------------------------ arranque

def free_port():
    for p in PORTS:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    raise SystemExit("No hay puertos libres entre 8960 y 8969.")


def running_instance():
    """Puerto de una copia ya abierta de esta app (para no arrancar dos)."""
    import urllib.request
    for p in PORTS:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{p}/api/config", timeout=0.4) as r:
                if json.load(r).get("app") == APP_ID:
                    return p
        except Exception:
            continue
    return None


def main():
    if FROZEN:
        p = running_instance()
        if p:
            webbrowser.open(f"http://127.0.0.1:{p}")
            return
    port = free_port()
    with open(os.path.join(DATA, ".port"), "w") as f:
        f.write(str(port))
    with open(os.path.join(DATA, ".pid"), "w") as f:
        f.write(str(os.getpid()))
    threading.Thread(target=warm_samples, daemon=True).start()

    def warm_model():
        try:
            import analisis
            analisis.get_model()
        except Exception:
            traceback.print_exc()
    threading.Thread(target=warm_model, daemon=True).start()
    if "--no-browser" not in sys.argv:
        threading.Timer(1.2, lambda: webbrowser.open(f"http://127.0.0.1:{port}")).start()
    print(f"Guitarra Rítmica Secuencia en http://127.0.0.1:{port}", flush=True)
    app.run(host="127.0.0.1", port=port, threaded=True)


if __name__ == "__main__":
    import multiprocessing
    multiprocessing.freeze_support()
    main()
