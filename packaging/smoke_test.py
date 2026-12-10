"""Comprueba en la compilación que el motor detecta acordes con ONNX (sin abrir la app)."""
import os
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path[:0] = [ROOT, os.path.dirname(__file__)]
import synth_audio  # noqa: E402
import deteccion  # noqa: E402

wav = synth_audio.make(os.path.join(tempfile.mkdtemp(), "prueba.wav"))
res = deteccion.analyze(wav, lambda p, m: None)
names = [s["label"] for s in res["segments"]]
print("acordes:", names)
roots = {str(s["label"]).split(":")[0] for s in res["segments"]}
assert {"E", "A"} <= roots, f"no se detectaron Mi y La: {names}"
print("OK")
