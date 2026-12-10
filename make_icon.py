"""Dibuja el icono de la app (icon.png y AppIcon.icns)."""
import math, os, subprocess, shutil
from PIL import Image, ImageDraw, ImageFilter

S = 1024
def icon():
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bg = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(bg)
    for y in range(S):
        k = y / S
        d.line([(0, y), (S, y)], fill=(int(40 - 14 * k), int(42 - 14 * k), int(47 - 14 * k), 255))
    mask = Image.new("L", (S, S), 0); ImageDraw.Draw(mask).rounded_rectangle([40, 40, S - 40, S - 40], 210, fill=255)
    im.paste(bg, (0, 0), mask)
    g = Image.new("RGBA", (S, S), (0, 0, 0, 0)); gd = ImageDraw.Draw(g)
    # cuerpo de guitarra (tapa de abeto), girado
    body = Image.new("RGBA", (S, S), (0, 0, 0, 0)); bd = ImageDraw.Draw(body)
    cx = 600
    bd.ellipse([cx - 250, 470, cx + 250, 900], fill=(226, 188, 128, 255))
    bd.ellipse([cx - 195, 250, cx + 195, 590], fill=(226, 188, 128, 255))
    bd.rectangle([cx - 150, 480, cx + 150, 620], fill=(226, 188, 128, 255))
    for r, col in [(118, (40, 22, 12)), (108, (150, 52, 30)), (98, (235, 220, 190)), (90, (14, 9, 6))]:
        bd.ellipse([cx - r, 560 - r, cx + r, 560 + r], fill=col + (255,))
    bd.rectangle([cx - 85, 755, cx + 85, 800], fill=(52, 28, 16, 255))
    bd.rectangle([cx - 26, 40, cx + 26, 470], fill=(28, 18, 12, 255))
    for i in range(1, 9):
        y = 450 - i * 46
        bd.rectangle([cx - 26, y, cx + 26, y + 5], fill=(200, 200, 205, 255))
    for k in range(6):
        x = cx - 18 + k * 7.2
        bd.line([(x, 60), (x, 778)], fill=(235, 235, 235, 230), width=3)
    shadow = body.split()[3].filter(ImageFilter.GaussianBlur(18))
    sh = Image.new("RGBA", (S, S), (0, 0, 0, 150)); sh.putalpha(shadow.point(lambda a: int(a * 0.6)))
    body = body.rotate(-32, resample=Image.BICUBIC, center=(512, 512))
    sh = sh.rotate(-32, resample=Image.BICUBIC, center=(512, 512))
    im.alpha_composite(sh, (22, 28)); im.alpha_composite(body)
    # púa azul
    p = Image.new("RGBA", (S, S), (0, 0, 0, 0)); pd = ImageDraw.Draw(p)
    # púa: envolvente de tres círculos (dos hombros anchos y la punta)
    circles = [(230, 640, 70), (370, 640, 70), (300, 830, 22)]
    pts = []
    for t in range(0, 360, 2):
        a = math.radians(t); ux, uy = math.cos(a), math.sin(a)
        best = max(circles, key=lambda c: c[0] * ux + c[1] * uy + c[2])
        pts.append((best[0] + best[2] * ux, best[1] + best[2] * uy))
    pd.polygon(pts, fill=(47, 166, 224, 255))
    pd.ellipse([215, 600, 300, 650], fill=(170, 225, 255, 110))
    p = p.rotate(-25, resample=Image.BICUBIC, center=(300, 720))
    im.alpha_composite(p)
    return im

HERE = os.path.dirname(os.path.abspath(__file__))
im = icon()
im.resize((256, 256), Image.LANCZOS).save(os.path.join(HERE, "icon.png"))
iconset = os.path.join(HERE, "AppIcon.iconset"); os.makedirs(iconset, exist_ok=True)
for s in (16, 32, 64, 128, 256, 512):
    im.resize((s, s), Image.LANCZOS).save(os.path.join(iconset, f"icon_{s}x{s}.png"))
    im.resize((2 * s, 2 * s), Image.LANCZOS).save(os.path.join(iconset, f"icon_{s}x{s}@2x.png"))
res = os.path.join(HERE, "Guitarra Rítmica Secuencia.app", "Contents", "Resources"); os.makedirs(res, exist_ok=True)
subprocess.run(["iconutil", "-c", "icns", iconset, "-o", os.path.join(res, "applet.icns")], check=True)
shutil.rmtree(iconset)
print("icono listo")
