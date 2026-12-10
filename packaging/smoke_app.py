"""Arranca el ejecutable compilado, analiza un audio de prueba por la API y lo cierra."""
import glob
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
import synth_audio  # noqa: E402

NAME = "Guitarra Ritmica Secuencia"
if sys.platform.startswith("win"):
    exe = os.path.join(ROOT, "dist", NAME, NAME + ".exe")
else:
    exe = os.path.join(ROOT, "dist", NAME + ".app", "Contents", "MacOS", NAME)
assert os.path.exists(exe), exe
proc = subprocess.Popen([exe, "--no-browser"])


def get(url, data=None, headers=None, timeout=10):
    req = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


base = None
for _ in range(120):
    for p in range(8960, 8970):
        try:
            if get(f"http://127.0.0.1:{p}/api/config", timeout=1).get("app") == "guitarra-ritmica-secuencia":
                base = f"http://127.0.0.1:{p}"
                break
        except Exception:
            pass
    if base:
        break
    time.sleep(1)
assert base, "la app no arrancó"
print("app en", base)
try:
    wav = synth_audio.make(os.path.join(tempfile.mkdtemp(), "prueba.wav"))
    bnd = "----grs"
    body = (f"--{bnd}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"prueba.wav\"\r\n"
            "Content-Type: audio/wav\r\n\r\n").encode() + open(wav, "rb").read() + f"\r\n--{bnd}--\r\n".encode()
    job = get(base + "/api/upload", body, {"Content-Type": f"multipart/form-data; boundary={bnd}"}, timeout=60)
    jid = job["id"]
    for _ in range(600):
        r = get(f"{base}/api/job/{jid}")
        if r["status"] in ("done", "error"):
            break
        time.sleep(1)
    assert r["status"] == "done", r
    print("acordes:", [s.get("label") or s.get("chord") for s in r["result"]["segments"]])
    print("OK")
finally:
    try:
        get(base + "/api/quit", b"{}", {"Content-Type": "application/json"})
    except Exception:
        pass
    time.sleep(1)
    proc.kill()
