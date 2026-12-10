"""Capturas del manual (docs/img/*.jpg) con la app abierta en http://127.0.0.1:8960.

Uso:  python docs/capturas.py        (necesita playwright y pillow; usa el Chrome instalado)
Usa las dos canciones de ejemplo de «Recientes»: «Ejemplo - cadencia andaluza» y «Ejemplo - falseta y rasgueo».
"""
import asyncio
import os
import tempfile

from PIL import Image
from playwright.async_api import async_playwright

URL = "http://127.0.0.1:8960"
HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, "img")
JID = "0f7853917acb0f42"          # Ejemplo - cadencia andaluza
JID_P = "157564cf60b82f99"        # Ejemplo - falseta y rasgueo (punteo)


async def main(out):
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", headless=True, args=["--autoplay-policy=no-user-gesture-required"])
        pg = await b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        await pg.goto(URL); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=f"{out}/01_inicio.png")
        await pg.mouse.click(700, 120)   # gesto para el audio
        await pg.select_option("#recent", JID)
        await pg.wait_for_function("S.origBuffer && inst && inst.ready", timeout=60000)
        await pg.evaluate("seek(4.55)")
        await pg.click("#btnPlay")
        await pg.wait_for_timeout(900)
        await pg.click("#btnPlay"); await pg.wait_for_timeout(250)
        await pg.add_style_tag(content="#toast,.toast{display:none!important}")
        await pg.evaluate("document.getElementById('folder').textContent='~/Música/Guitarra'; document.activeElement.blur(); window.scrollTo(0,0)")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"{out}/02_principal.png")
        await pg.locator(".stage").screenshot(path=f"{out}/03_guitarra.png")
        cols = pg.locator(".panel .col")
        for i, n in enumerate(["04_mano_derecha", "05_acordes", "06_secuenciador"]):
            await cols.nth(i).screenshot(path=f"{out}/{n}.png")
        await pg.locator(".transport").screenshot(path=f"{out}/07_transporte.png")
        cards = pg.locator(".card")
        names = {"Línea de tiempo": "08_linea_tiempo", "Posturas y compases": "09_posturas",
                 "Pistas y exportación": "10_exportar", "Bucles y patrones": "11_bucles", "Cómo escucha": "12_como_escucha"}
        for k in range(await cards.count()):
            h = (await cards.nth(k).locator("h3").text_content()).strip()
            for key, n in names.items():
                if h.startswith(key):
                    await cards.nth(k).scroll_into_view_if_needed()
                    await cards.nth(k).screenshot(path=f"{out}/{n}.png")
        # editor de acorde
        await pg.evaluate("window.scrollTo(0,0)")
        row = pg.locator("#ctable tr").nth(2)
        box = await row.bounding_box()
        await row.click(); await pg.wait_for_timeout(400)
        pb = await pg.locator("#pop").bounding_box()
        x0 = min(box["x"], pb["x"]) - 20; y0 = min(box["y"], pb["y"]) - 20
        x1 = max(box["x"] + box["width"], pb["x"] + pb["width"]) + 20; y1 = max(box["y"] + box["height"], pb["y"] + pb["height"]) + 20
        await pg.screenshot(path=f"{out}/13_editar_acorde.png", clip={"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0})
        await pg.keyboard.press("Escape")
        # modo manual con un rasgueo
        await pg.evaluate("document.getElementById('pop').style.display='none'; setMode('manual')")
        await pg.wait_for_timeout(300)
        await pg.keyboard.press("ArrowDown"); await pg.wait_for_timeout(120)
        await pg.locator(".stage").screenshot(path=f"{out}/14_manual.png")
        # punteo
        await pg.evaluate("setMode('auto'); document.getElementById('pop').style.display='none'")
        await pg.select_option("#recent", JID_P)
        await pg.wait_for_function(f"S.origBuffer && S.id==='{JID_P}' && S.punteo && S.pHits.length", timeout=60000)
        await pg.wait_for_timeout(500)
        await pg.evaluate("S.sel=null; S.pps=40; S.tlStart=6; seek(12.6); document.getElementById('exportMsg').textContent=''; document.activeElement.blur()")
        await pg.wait_for_timeout(400)
        for k in range(await cards.count()):
            h = (await cards.nth(k).locator("h3").text_content()).strip()
            if h.startswith("Línea de tiempo"):
                await cards.nth(k).scroll_into_view_if_needed(); await pg.wait_for_timeout(200)
                await cards.nth(k).screenshot(path=f"{out}/15_punteo_linea.png")
        await pg.locator("#pCard").scroll_into_view_if_needed()
        await pg.locator("#pCard").screenshot(path=f"{out}/16_punteo.png")
        await pg.evaluate("localStorage.clear()")
        await b.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(main(tmp))
        for f in sorted(os.listdir(tmp)):
            Image.open(os.path.join(tmp, f)).convert("RGB").save(os.path.join(IMG, f[:-4] + ".jpg"), quality=88, optimize=True)
            print(f[:-4] + ".jpg")
