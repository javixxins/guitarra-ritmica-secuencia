# -*- mode: python ; coding: utf-8 -*-
# PyInstaller: genera «Guitarra Ritmica Secuencia» (carpeta en Windows, .app en Mac).
#   pyinstaller --noconfirm packaging/guitarra.spec
import os, sys
from PyInstaller.utils.hooks import collect_all, collect_data_files

ROOT = os.path.abspath(os.path.join(SPECPATH, ".."))
NAME = "Guitarra Ritmica Secuencia"
VERSION = os.environ.get("APP_VERSION", "1.0.0")

datas = [(os.path.join(ROOT, "index.html"), "."), (os.path.join(ROOT, "icon.png"), "."),
         (os.path.join(ROOT, "js"), "js")]
binaries, hidden = [], ["deteccion", "analisis", "acordes", "guitarra_ritmica", "ritmo_original", "punteo",
                        "sklearn.utils._typedefs", "sklearn.neighbors._partition_nodes"]
for pkg in ("basic_pitch", "librosa", "resampy", "imageio_ffmpeg", "onnxruntime", "soxr", "soundfile",
            "pretty_midi", "mir_eval"):
    d, b, h = collect_all(pkg)
    datas += d; binaries += b; hidden += h
datas += collect_data_files("_soundfile_data")

a = Analysis([os.path.join(ROOT, "server.py")], pathex=[ROOT], binaries=binaries, datas=datas,
             hiddenimports=hidden,
             excludes=["tensorflow", "coremltools", "torch", "matplotlib", "tkinter", "IPython", "jupyter",
                       "pytest", "PyQt5", "PySide6", "tflite_runtime"],
             noarchive=False)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name=NAME, console=False,
          icon=os.path.join(SPECPATH, "icon.ico" if sys.platform.startswith("win") else "icon.icns"),
          upx=False, argv_emulation=False)
coll = COLLECT(exe, a.binaries, a.datas, name=NAME, upx=False)
if sys.platform == "darwin":
    app = BUNDLE(coll, name=NAME + ".app", icon=os.path.join(SPECPATH, "icon.icns"),
                 bundle_identifier="io.github.guitarra-ritmica-secuencia",
                 info_plist={"CFBundleDisplayName": "Guitarra Rítmica Secuencia",
                             "CFBundleShortVersionString": VERSION, "CFBundleVersion": VERSION,
                             "LSUIElement": True, "NSHighResolutionCapable": True,
                             "NSAppleEventsUsageDescription": "Para abrir el selector de carpetas al exportar."})
