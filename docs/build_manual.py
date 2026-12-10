"""Genera «Manual de Guitarra Rítmica Secuencia.pdf» con ReportLab.

Uso:  python docs/build_manual.py      (necesita reportlab y las capturas de docs/img)
Las fuentes son las Arial de macOS; en otro sistema cambia FONT_DIR.
"""
import os

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, Frame, Image, KeepTogether, NextPageTemplate, PageBreak,
                                PageTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, "img")
OUT = os.path.join(HERE, "Manual de Guitarra Ritmica Secuencia.pdf")
VERSION = "1.0"
REPO = "github.com/javixxins/guitarra-ritmica-secuencia"

FONT_DIR = "/System/Library/Fonts/Supplemental"
pdfmetrics.registerFont(TTFont("Body", os.path.join(FONT_DIR, "Arial.ttf")))
pdfmetrics.registerFont(TTFont("Bold", os.path.join(FONT_DIR, "Arial Bold.ttf")))
pdfmetrics.registerFont(TTFont("Ital", os.path.join(FONT_DIR, "Arial Italic.ttf")))
pdfmetrics.registerFont(TTFont("Sym", os.path.join(FONT_DIR, "Arial Unicode.ttf")))
pdfmetrics.registerFontFamily("Body", normal="Body", bold="Bold", italic="Ital", boldItalic="Bold")

INK = colors.HexColor("#1d1f24")
MUTED = colors.HexColor("#5d6470")
BLUE = colors.HexColor("#2b8fd6")
ORANGE = colors.HexColor("#e8962c")
DARK = colors.HexColor("#1b1c20")
LIGHT = colors.HexColor("#f3f5f8")
LINE = colors.HexColor("#d9dde3")

W, H = A4
M = 20 * mm
CW = W - 2 * M

st = {
    "body": ParagraphStyle("body", fontName="Body", fontSize=10.2, leading=14.6, textColor=INK, spaceAfter=6),
    "h1": ParagraphStyle("h1", fontName="Bold", fontSize=20, leading=24, textColor=INK, spaceBefore=4, spaceAfter=10),
    "h2": ParagraphStyle("h2", fontName="Bold", fontSize=13, leading=17, textColor=BLUE, spaceBefore=10, spaceAfter=5),
    "cap": ParagraphStyle("cap", fontName="Ital", fontSize=8.6, leading=11, textColor=MUTED, alignment=TA_CENTER,
                          spaceBefore=3, spaceAfter=10),
    "cell": ParagraphStyle("cell", fontName="Body", fontSize=9.2, leading=12.4, textColor=INK),
    "cellb": ParagraphStyle("cellb", fontName="Bold", fontSize=9.2, leading=12.4, textColor=INK),
    "tip": ParagraphStyle("tip", fontName="Body", fontSize=9.6, leading=13.6, textColor=INK),
    "bul": ParagraphStyle("bul", fontName="Body", fontSize=10.2, leading=14.6, textColor=INK, leftIndent=12,
                          bulletIndent=2, spaceAfter=3),
    "num": ParagraphStyle("num", fontName="Body", fontSize=10.2, leading=14.6, textColor=INK, leftIndent=16,
                          bulletIndent=0, spaceAfter=4),
}


pdfmetrics.registerFont(TTFont("Sym2", "/System/Library/Fonts/Apple Symbols.ttf"))
try:
    from fontTools.ttLib import TTFont as _FT
    _CM = {n: set(_FT(f).getBestCmap()) for n, f in
           [("Body", os.path.join(FONT_DIR, "Arial.ttf")), ("Sym", os.path.join(FONT_DIR, "Arial Unicode.ttf")),
            ("Sym2", "/System/Library/Fonts/Apple Symbols.ttf")]}
except ImportError:
    _CM = None


def fix(txt):
    """Cada símbolo que Arial no tiene, con una fuente que sí lo tenga."""
    if not _CM:
        return txt
    out = []
    for ch in txt:
        o = ord(ch)
        if o < 128 or o in _CM["Body"]:
            out.append(ch)
        elif o in _CM["Sym"]:
            out.append(f'<font name="Sym">{ch}</font>')
        elif o in _CM["Sym2"]:
            out.append(f'<font name="Sym2">{ch}</font>')
        else:
            raise ValueError(f"sin fuente para {ch!r}")
    return "".join(out)


def S(txt):
    return txt


def K(txt):
    """Tecla."""
    return f'<font backColor="#e6e9ee">&nbsp;{txt}&nbsp;</font>'


class Doc(BaseDocTemplate):
    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and f.style.name in ("h1", "h2") and f.getPlainText() != "Contenido":
            level = 0 if f.style.name == "h1" else 1
            text = f.getPlainText()
            key = f"h{self.seq.nextf('heading')}"
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, level=level, closed=level > 0)
            if level == 0:
                self.notify("TOCEntry", (level, text, self.page, key))


def cover(c, doc):
    c.saveState()
    c.setFillColor(DARK)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    img = os.path.join(IMG, "03_guitarra.jpg")
    iw = W
    ih = iw * 902 / 2812
    c.drawImage(img, 0, H * 0.40, iw, ih, mask="auto")
    c.setFillColor(colors.white)
    c.setFont("Bold", 30)
    c.drawString(M, H * 0.30, "Guitarra Rítmica")
    c.drawString(M, H * 0.30 - 36, "Secuencia")
    c.setFillColor(ORANGE)
    c.rect(M, H * 0.30 - 56, 60, 3, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#c9ced6"))
    c.setFont("Body", 14)
    c.drawString(M, H * 0.30 - 84, "Manual de instrucciones y tutorial")
    c.setFont("Body", 10.5)
    c.drawString(M, H * 0.30 - 104, "Detecta los acordes, las notas y el rasgueo de una guitarra y los clona")
    c.drawString(M, H * 0.30 - 119, "en una guitarra flamenca que puedes tocar, grabar y exportar.")
    c.setFillColor(colors.HexColor("#8b919b"))
    c.setFont("Body", 9)
    c.drawString(M, 22 * mm, f"Versión {VERSION} · Windows y Mac · {REPO}")
    c.restoreState()


def normal(c, doc):
    c.saveState()
    c.setStrokeColor(LINE)
    c.setLineWidth(0.5)
    c.line(M, H - 13 * mm, W - M, H - 13 * mm)
    c.setFont("Body", 8)
    c.setFillColor(MUTED)
    c.drawString(M, H - 11 * mm, "Guitarra Rítmica Secuencia · Manual")
    c.drawRightString(W - M, 10 * mm, str(doc.page))
    c.restoreState()


def P(t, s="body"):
    return Paragraph(fix(t), st[s])


def bullets(items, numbered=False):
    out = []
    for i, t in enumerate(items, 1):
        out.append(Paragraph(fix(t), st["num" if numbered else "bul"],
                             bulletText=f"{i}." if numbered else "•"))
    return out


def img(name, caption=None, width=CW, max_h=150 * mm):
    path = os.path.join(IMG, name)
    from reportlab.lib.utils import ImageReader
    iw, ih = ImageReader(path).getSize()
    w = width
    h = w * ih / iw
    if h > max_h:
        h = max_h
        w = h * iw / ih
    im = Image(path, w, h)
    im.hAlign = "CENTER"
    parts = [im]
    if caption:
        parts.append(P(caption, "cap"))
    else:
        parts.append(Spacer(1, 8))
    return KeepTogether(parts)


def table(rows, widths, header=True):
    data = []
    for r_i, r in enumerate(rows):
        data.append([P(c, "cellb" if (header and r_i == 0) or c_i == 0 else "cell") if isinstance(c, str) else c
                     for c_i, c in enumerate(r)])
    t = Table(data, colWidths=widths, hAlign="LEFT")
    style = [("VALIGN", (0, 0), (-1, -1), "TOP"),
             ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
             ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
             ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5)]
    if header:
        style += [("BACKGROUND", (0, 0), (-1, 0), LIGHT), ("LINEBELOW", (0, 0), (-1, 0), 0.8, BLUE)]
    t.setStyle(TableStyle(style))
    return t


def tip(text, title="Consejo", color=BLUE):
    t = Table([[P(f'<font name="Bold" color="{color.hexval()}">{title}.</font> {text}', "tip")]], colWidths=[CW])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), LIGHT), ("LINEBEFORE", (0, 0), (0, -1), 3, color),
                           ("LEFTPADDING", (0, 0), (-1, -1), 9), ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                           ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
    return KeepTogether([Spacer(1, 4), t, Spacer(1, 8)])


def build():
    doc = Doc(OUT, pagesize=A4, leftMargin=M, rightMargin=M, topMargin=20 * mm, bottomMargin=18 * mm,
              title="Guitarra Rítmica Secuencia — Manual", author="Guitarra Rítmica Secuencia",
              subject="Manual de instrucciones y tutorial")
    frame = Frame(M, 18 * mm, CW, H - 38 * mm, id="f")
    doc.addPageTemplates([PageTemplate("cover", [Frame(0, 0, W, H)], onPage=cover),
                          PageTemplate("normal", [frame], onPage=normal)])
    s = [NextPageTemplate("normal"), PageBreak()]

    # ------------------------------------------------------------------ índice
    toc = TableOfContents()
    toc.levelStyles = [ParagraphStyle("t0", fontName="Body", fontSize=11, leading=19, textColor=INK)]
    s += [P("Contenido", "h1"), toc, PageBreak()]

    # ------------------------------------------------------------------ 1
    s += [P("1. Qué es Guitarra Rítmica Secuencia", "h1"),
          P("Es una aplicación para guitarristas que <b>escucha una grabación de guitarra</b> (vídeo MP4/MOV o audio "
            "WAV/MP3) y averigua tres cosas: <b>qué acordes suenan</b> y cuándo cambian, <b>qué notas</b> se tocan y "
            "<b>cómo es cada golpe de la mano derecha</b> (instante, fuerza, brillo, dirección y tipo de golpe)."),
          P("Con eso hace dos cosas:"),
          *bullets(["<b>Clona</b> la guitarra: la reproduce en una guitarra flamenca con los mismos acordes, el mismo "
                    "tempo, el mismo ritmo y la misma dinámica, mientras el mástil enseña la digitación de cada acorde.",
                    "Te deja <b>tocar tú</b> el ritmo de la mano derecha con el ratón o el teclado sobre esos acordes, "
                    "grabarlo, repetirlo en bucle y exportarlo a <b>MIDI, WAV y MP3</b>."]),
          P("La regla de oro de la app es <b>no inventar</b>: si un acorde o una nota no se confirma en el audio, no "
            "se toca. Lo que tiene dudas se marca para que lo revises tú."),
          tip("los mejores resultados se consiguen con una pista de guitarra sola (un <i>stem</i>). Con una mezcla "
              "completa también funciona, pero la voz y otros instrumentos pueden confundir algún acorde.")]

    # ------------------------------------------------------------------ 2
    s += [PageBreak(), P("2. Instalación", "h1"),
          P(f"Descarga el instalable de tu sistema desde la página de versiones del proyecto: "
            f"<b>{REPO}/releases</b>"),
          table([["Sistema", "Archivo que debes descargar"],
                 ["Windows 10 / 11 (64 bits)", "GuitarraRitmicaSecuencia-…-Windows-Setup.exe (instalador). "
                  "También hay un …-Windows-portable.zip que funciona sin instalar."],
                 ["Mac con Apple Silicon (M1, M2, M3, M4…)", "GuitarraRitmicaSecuencia-…-Mac-AppleSilicon.dmg"],
                 ["Mac con procesador Intel", "GuitarraRitmicaSecuencia-…-Mac-Intel.dmg"]],
                [52 * mm, CW - 52 * mm]),
          P("¿Qué Mac tengo?", "h2"),
          P(f"Menú Apple (la manzana) → <b>Acerca de este Mac</b>. Si pone «Chip Apple M…» es Apple Silicon; si pone "
            "«Procesador Intel…», es Intel."),
          P("Windows", "h2"),
          *bullets(["Abre el archivo <b>…-Windows-Setup.exe</b>.",
                    "Si aparece «Windows protegió su PC», pulsa <b>Más información → Ejecutar de todas formas</b>. "
                    "Sale porque la app es gratuita y no está firmada con un certificado de pago.",
                    "Sigue el asistente (no pide permisos de administrador). Puedes marcar «Crear un icono en el "
                    "escritorio».",
                    "Ábrela desde el menú Inicio o el icono del escritorio."], numbered=True),
          P("Mac", "h2"),
          *bullets(["Abre el <b>.dmg</b> y arrastra «Guitarra Ritmica Secuencia» a la carpeta <b>Aplicaciones</b>.",
                    "La primera vez, haz <b>clic derecho (o Control + clic) sobre la app → Abrir → Abrir</b>.",
                    "Si no aparece el botón Abrir: <b>Ajustes del Sistema → Privacidad y seguridad</b>, baja hasta "
                    "el aviso de «Guitarra Ritmica Secuencia» y pulsa <b>Abrir igualmente</b>.",
                    "Las siguientes veces se abre con doble clic, como cualquier app."], numbered=True),
          P("Cómo funciona al abrirla", "h2"),
          P("La app arranca un pequeño programa en tu ordenador y se abre en tu <b>navegador</b> (Chrome, Edge, "
            "Safari, Firefox…). No necesita Internet ni envía tus archivos a ningún sitio: todo el análisis se hace "
            f"en tu equipo. Para cerrarla del todo, pulsa <b>Salir</b> arriba en la página."),
          table([["", "Dónde se guardan tus análisis y ajustes"],
                 ["Windows", "%APPDATA%\\Guitarra Ritmica Secuencia"],
                 ["Mac", "~/Library/Application Support/Guitarra Ritmica Secuencia"]],
                [30 * mm, CW - 30 * mm]),
          tip("si vuelves a abrir la app mientras ya está abierta, no se arranca dos veces: simplemente se abre otra "
              "pestaña del navegador con la misma app.")]

    # ------------------------------------------------------------------ 3
    s += [PageBreak(), P("3. Primeros pasos: cargar una canción", "h1"),
          img("01_inicio.jpg", "La pantalla inicial: arrastra un archivo o pulsa «Elegir archivo…»."),
          *bullets([f"Pulsa {S('⤒')} <b>Cargar</b> (arriba) o <b>Elegir archivo…</b>, o arrastra el archivo sobre "
                    "la guitarra. Formatos: MP4, MOV, M4V, WEBM, MKV, WAV, MP3, M4A, AAC, FLAC, OGG.",
                    "Espera al análisis. Verás una barra de progreso con lo que está haciendo (leer el audio, buscar "
                    "el pulso, escuchar las notas, decidir los acordes, la mano derecha…). Tarda de unos segundos a "
                    "un par de minutos según la duración.",
                    "Cuando termina aparece «Listo» con el número de tramos de acordes y de golpes detectados, y la "
                    "guitarra ya está preparada.",
                    f"Pulsa {S('▶')} <b>Play</b> (o la barra espaciadora) para escuchar el clon."], numbered=True),
          P("Recientes", "h2"),
          P("Cada canción que analizas queda guardada. En el desplegable <b>Recientes…</b> puedes volver a abrir "
            "cualquiera al instante, sin repetir el análisis, con tus correcciones y grabaciones."),
          P(f"{S('⌂')} Inicio: empezar de cero", "h2"),
          P(f"El botón {S('⌂')} <b>Inicio</b> detiene la reproducción y vuelve a la pantalla inicial para cargar "
            "otro archivo. No se pierde nada: lo que habías hecho sigue en «Recientes»."),
          tip("cuando abres la app, se carga la última canción que usaste. El navegador exige que hagas un clic en "
              "la página antes de que suene nada: es normal.")]

    # ------------------------------------------------------------------ 4
    s += [PageBreak(), P("4. La pantalla principal", "h1"),
          img("02_principal.jpg", "La app con una canción cargada (ejemplo: cadencia andaluza Lam–Sol–Fa–Mi).",
              max_h=118 * mm),
          table([["Zona", "Para qué sirve"],
                 ["Barra superior", f"{S('⌂')} Inicio, {S('⤒')} Cargar, Recientes, {S('♫')} Muestras, "
                  f"Salir, nombre de la canción y fichas con el tono, el tempo, el compás, la cejilla, el "
                  "% de acordes verificados y el tipo de sonido."],
                 ["Guitarra", "Mástil con la digitación del acorde actual, secuencia anterior → ahora → siguiente "
                  "y la boca, donde se rasguea."],
                 ["Mano derecha", "Púa y mandos del sonido del rasgueo (capítulo 7)."],
                 ["Acordes", "Acorde actual, el siguiente y la tabla de todos los cambios (capítulo 8)."],
                 ["Secuenciador", "Rejilla de dos compases con cada golpe; también se edita (capítulo 9)."],
                 ["Transporte", "Modo, reproducción, grabación, bucle, forma de tocar y cejilla (capítulo 10)."],
                 ["Debajo", "Línea de tiempo, posturas, pistas y exportación, bucles y patrones."]],
                [32 * mm, CW - 32 * mm]),
          P("Las fichas de arriba a la derecha resumen el análisis. Por ejemplo, «Tono Mi flamenco (modo frigio, por "
            "arriba)», «Tempo 118 BPM», «Acordes verificados 100 %»."),
          ]

    # ------------------------------------------------------------------ 5
    s += [PageBreak(), P("5. La guitarra", "h1"),
          img("03_guitarra.jpg", "El mástil enseña la digitación; encima, el acorde anterior, el actual y el "
              "siguiente."),
          P("El mástil: la digitación", "h2"),
          *bullets(["Los <b>círculos naranjas</b> son los dedos de la mano izquierda, con su número: 1 índice, "
                    "2 medio, 3 anular, 4 meñique. Varios «1» en el mismo traste indican una <b>cejilla</b>.",
                    "Los <b>círculos discontinuos</b> son la postura del <b>acorde que viene</b>, para que prepares "
                    "la mano.",
                    "Las cuerdas que no se tocan se marcan con una ✕ y las que suenan al aire con un círculo.",
                    "Si la canción va con cejilla (capo), se dibuja sobre el traste correspondiente."]),
          P("La secuencia de acordes", "h2"),
          P("Encima del mástil ves tres fichas: <b>ANTERIOR</b>, <b>AHORA</b> (resaltado en naranja) y el "
            "<b>siguiente</b>, con los pulsos que faltan para el cambio («EN 1.9 PULSOS»). Los acordes cambian "
            "exactamente al mismo tempo que el original."),
          P("La boca: la zona de la mano derecha", "h2"),
          P("La zona de la boca y las cuerdas hasta el puente es donde se rasguea en modo Manual (capítulo 6). En "
            "modo Automático verás la púa o los dedos moverse sobre las cuerdas al ritmo del original y las cuerdas "
            "vibrar.")]

    # ------------------------------------------------------------------ 6
    s += [PageBreak(), P("6. Automático y Manual", "h1"),
          P("Modo Automático (clon)", "h2"),
          P("Es el modo por defecto. La guitarra toca el <b>ritmo sugerido</b>, que es la copia de lo que suena en "
            "el original: cada golpe en su instante, con su fuerza, su brillo, las cuerdas que entran y su dirección. "
            "Úsalo para escuchar el clon, para estudiar la canción o para exportarla."),
          P("Modo Manual: toca tú", "h2"),
          P("En modo Manual la guitarra pone los acordes y <b>tú haces la mano derecha</b>. Pulsa <b>Manual</b> en "
            "la barra de transporte, dale a Play y toca:"),
          table([["Cómo", "Qué hace"],
                 ["Ratón sobre la boca", f"Pasa el ratón por las cuerdas hacia abajo ({S('↓')}) o hacia arriba "
                  f"({S('↑')}). La velocidad del gesto es la fuerza del golpe; la posición horizontal, el brillo "
                  "(cerca del puente suena más brillante)."],
                 [f"{K('↓')} / {K('↑')}", "Rasgueo hacia abajo / hacia arriba."],
                 [f"{K('Q')}", "Rasgueado flamenco (los dedos uno tras otro)."],
                 [f"{K('W')}", "Apagado (golpe cortado con la palma)."],
                 [f"{K('E')} o clic en el golpeador", "Golpe en la tapa."],
                 [f"{K('Mayús')} + tecla", "El mismo golpe, más suave."]],
                [45 * mm, CW - 45 * mm]),
          P("Tocar «al pasar» o «con clic»", "h2"),
          P("En la barra de transporte, <b>Tocar: al pasar</b> hace sonar las cuerdas con solo mover el ratón por "
            "encima; <b>con clic</b> solo suenan mientras mantienes pulsado el botón (útil para no tocar sin "
            "querer)."),
          img("14_manual.jpg", "Modo Manual: la flecha sobre la boca indica el último rasgueo."),
          tip("en modo Manual, lo que suena y lo que se exporta es <b>«Mi grabación»</b>. Si todavía no has grabado "
              "nada, puedes copiar el ritmo sugerido y modificarlo (capítulo 12).")]

    # ------------------------------------------------------------------ 7
    s += [PageBreak(), P("7. Mano derecha: púa y sonido", "h1"),
          img("04_mano_derecha.jpg", "Selector de púa y mandos del rasgueo.", width=82 * mm),
          P("Elige con qué tocas: <b>Dedos</b> (rasgueo flamenco con uñas), púa <b>Fina</b>, <b>Media</b>, "
            "<b>Gruesa</b> o de <b>Carey</b>. Cambia el ataque y el brillo, y el cursor se convierte en esa púa."),
          P("Los mandos se giran arrastrando arriba/abajo o con la rueda del ratón. <b>Doble clic</b> vuelve al "
            "valor inicial."),
          table([["Mando", "Qué cambia"],
                 ["Tiempo rasgueo", "Lo que tarda el barrido por las cuerdas. 100 % = lo mismo que el original."],
                 ["Release", "Cuánto tiempo, como mucho, deja sonar cada nota."],
                 ["Volumen rasgueo", "Volumen de la guitarra generada."],
                 ["Separación", "Imprecisión humana entre cuerdas (0 ms = exacto como el original)."],
                 ["Velocidad", "Fuerza general de la mano derecha."],
                 ["Sala", "Reverberación de una sala de madera."]],
                [38 * mm, CW - 38 * mm])]

    # ------------------------------------------------------------------ 8
    s += [PageBreak(), P("8. Acordes: revisar y corregir", "h1"),
          img("05_acordes.jpg", "El acorde actual, el siguiente y la tabla de cambios.", width=120 * mm),
          P("Cada fila de la tabla es un cambio de acorde: número, raíz, tipo, nombre, compás, instante y "
            "<b>fiabilidad</b> (lo seguro que está el análisis). Haz <b>clic en una fila</b> para ir a ese momento "
            "y abrir el editor."),
          img("13_editar_acorde.jpg", "El editor de un acorde.", width=105 * mm),
          *bullets(["Arriba ves el tramo, la fiabilidad, la postura y si el audio lo <b>confirma</b>.",
                    "<b>Alternativas que ha oído la app</b>: un clic para cambiar a una de ellas.",
                    "O elige tú la raíz y el tipo en los desplegables y pulsa <b>Cambiar</b>.",
                    "<b>Sin acorde</b>: ese tramo no tocará nada.",
                    "<b>Confirmar</b>: das por bueno un acorde marcado como dudoso para que suene."]),
          P("Acordes dudosos", "h2"),
          P("Si el audio no confirma un acorde, aparece con <b>borde discontinuo</b> y <b>no suena</b>. Escúchalo "
            "y corrígelo o confírmalo."),
          KeepTogether([P("Posturas y compases · Cejilla", "h2"),
                        img("09_posturas.jpg", "Las posturas usadas en la canción, con su diagrama.",
                            width=CW * 0.8, max_h=60 * mm)]),
          P("Debajo de la línea de tiempo están las <b>posturas</b> de la canción con su diagrama y los "
            "<b>compases</b>. En la barra de transporte, <b>Cejilla</b> permite dejarla en «auto» (la app elige la "
            "más cómoda, como haría un guitarrista flamenco) o fijar un traste."),
          tip("la app reconoce 17 tipos de acorde: mayor, menor, 7, maj7, m7, 6, m6, 9, 7♭9, add9, m(add9), sus2, "
              "sus4, aug, dim, m7♭5 y dim7, y conoce los modos flamencos (por arriba, por medio, granaína, taranta, "
              "minera, rondeña).")]

    # ------------------------------------------------------------------ 9
    s += [PageBreak(), P("9. El secuenciador de rasgueo", "h1"),
          img("06_secuenciador.jpg", "Dos compases del ritmo, por tipos de golpe.", width=CW),
          P("Muestra dos compases del ritmo en una rejilla. Cada fila es un tipo de golpe: "
            f"{S('↓')} abajo, {S('↑')} arriba, rasgueado, apagado, pulgar, punteo y golpe. La línea azul es el "
            "momento actual; con <b>seguir</b> activado avanza con la reproducción, y con ‹ › cambias de compases."),
          *bullets(["<b>Clic en una casilla</b> para añadir o quitar un golpe.",
                    "Al editar, la app copia el ritmo sugerido a <b>«Mi grabación»</b> (si estaba vacía) y pasa a "
                    "modo Manual, para no estropear el clon.",
                    "Las notas de pulgar y punteo solo usan notas del acorde verificado: no se inventan notas."]),
          P("Mandos del secuenciador", "h2"),
          table([["Mando", "Qué hace"],
                 ["Swing", "Retrasa las subdivisiones débiles al crear golpes y patrones."],
                 ["Cuantizar", "Rejilla del secuenciador, de los patrones y de la cuantización: 1/8, 1/12 "
                  "(tresillos) o 1/16."],
                 ["Compás", "Tiempos por compás: 2, 3, 4, 6 o 12 (bulería, soleá…)."],
                 ["Tempo", "El tempo del original (los acordes cambian a esos BPM)."]],
                [30 * mm, CW - 30 * mm])]

    # ------------------------------------------------------------------ 10
    s += [PageBreak(), P("10. La barra de transporte", "h1"),
          img("07_transporte.jpg", "Modo, reproducción, grabación y opciones de toque."),
          table([["Control", "Qué hace"],
                 ["Automático (clon) / Manual", "Quién toca la mano derecha: el clon o tú (capítulo 6)."],
                 [S("⇤"), "Vuelve al principio (también la tecla Inicio)."],
                 [f"{S('▶')} Play", "Reproduce o pausa (barra espaciadora)."],
                 [S("■"), "Para y vuelve al punto de partida."],
                 [f"{S('●')} Grabar", "Graba lo que tocas en modo Manual (tecla R)."],
                 [f"{S('⟲')} Bucle", "Repite la zona seleccionada en la línea de tiempo."],
                 ["Reloj y puntos", "Tiempo actual / duración y los pulsos del compás."],
                 ["Tocar", "al pasar / con clic (capítulo 6)."],
                 ["Grabación", "<b>reemplazar</b> borra lo grabado mientras grabas encima; <b>añadir</b> lo "
                  "superpone (overdub)."],
                 ["Cejilla", "auto o un traste fijo."]],
                [45 * mm, CW - 45 * mm])]

    # ------------------------------------------------------------------ 11
    s += [P("11. La línea de tiempo", "h1"),
          img("08_linea_tiempo.jpg", "Compases, acordes, ritmo sugerido, tu grabación y la onda del original."),
          P("Tiene cinco pistas: la <b>regla</b> de compases, los <b>acordes</b> (de colores), el <b>ritmo "
            "sugerido (clon)</b>, <b>mi grabación</b> y la onda del <b>original</b>. Los símbolos del ritmo son: "
            f"{S('↓')} abajo, {S('↑')} arriba, R rasgueado, ✕ apagado, p pulgar, • punteo, G golpe."),
          *bullets(["<b>Clic</b> para ir a ese momento. Clic en un acorde para editarlo.",
                    "<b>Arrastra</b> en «Ritmo sugerido» o «Mi grabación» para <b>seleccionar</b> una zona (para "
                    "bucles y patrones).",
                    f"<b>Rueda</b> para desplazarte; <b>{S('⌘')}/Ctrl + rueda</b> o el deslizador para hacer zoom."])]

    # ------------------------------------------------------------------ 12
    s += [PageBreak(), P("12. Grabar, bucles y patrones", "h1"),
          P("Grabar tu ritmo: tutorial", "h2"),
          *bullets(["Pulsa <b>Manual</b>.",
                    "Elige <b>Grabación: reemplazar</b> (o <b>añadir</b> para superponer).",
                    f"Pulsa {S('●')} <b>Grabar</b> (o la tecla R): la canción empieza a sonar.",
                    f"Toca con el ratón sobre la boca o con {K('↓')} {K('↑')} {K('Q')} {K('W')} {K('E')}.",
                    "Pulsa de nuevo Grabar o Play para parar. Tus golpes aparecen en «Mi grabación».",
                    f"Si algo no te gusta: <b>Deshacer</b> ({S('⌘')}/Ctrl + Z) o vuelve a grabar encima."],
                  numbered=True),
          img("11_bucles.jpg", "Bucles y patrones de rasgueo.", width=CW * 0.62, max_h=85 * mm),
          P("Bucles", "h2"),
          P("Selecciona una zona en la línea de tiempo, elige el <b>Origen</b> (Mi grabación o Ritmo sugerido) y "
            "pulsa <b>Repetir la selección hasta el final</b> o un número de <b>veces</b>. Ideal para grabar un "
            "compás bueno y extenderlo a toda la canción."),
          P("Patrones", "h2"),
          P(f"Escribe un patrón con {S('↓')} o D (abajo), {S('↑')} o U (arriba), R (rasgueado), X (apagado), "
            "G (golpe), P (pulgar) y - (silencio). Por ejemplo <b>" + S("↓ ↓↑ ↑↓ ↑") + "</b>. Elige la subdivisión "
            "(corcheas, semicorcheas o tresillos) y aplícalo <b>a la selección</b> o <b>a toda la canción</b>. El "
            "mando Swing se aplica a los patrones."),
          P("Más herramientas", "h2"),
          *bullets(["<b>Copiar el ritmo sugerido a mi pista</b>: parte del clon y modifícalo.",
                    "<b>Cuantizar mi pista</b>: ajusta tus golpes a la rejilla elegida en «Cuantizar».",
                    "<b>Deshacer</b> y <b>Borrar mi pista</b>."]),
          tip("tus grabaciones se guardan solas en el navegador, junto con la canción. Al volver a abrirla desde "
              "«Recientes» siguen ahí.")]

    # ------------------------------------------------------------------ 13
    s += [PageBreak(), P("13. Exportar: MIDI, WAV y MP3", "h1"),
          img("10_exportar.jpg", "Pistas y exportación.", width=CW * 0.9),
          table([["Pista", "Qué contiene", "Formatos"],
                 ["Pista MIDI · guitarra", "Cada cuerda con su nota, instante y fuerza; marcas de acordes y de "
                  "dirección del rasgueo; golpes en un canal de percusión.", ".MID"],
                 ["Audio · guitarra generada", "Solo la guitarra clonada (o tu toque en modo Manual), "
                  "normalizada.", "WAV 24 bits · MP3 320k"],
                 ["Audio · original", "La grabación que cargaste. Sirve para la mezcla.", "—"],
                 ["Mezcla final", "Guitarra + original con los volúmenes de cada pista y el Master.",
                  "WAV 24 bits · MP3 320k"]],
                [40 * mm, CW - 40 * mm - 36 * mm, 36 * mm]),
          Spacer(1, 8),
          *bullets(["<b>M</b> silencia una pista y <b>S</b> la deja sola (también en la mezcla exportada).",
                    "<b>Elegir carpeta…</b> fija dónde se guardan los archivos. Si no has elegido ninguna, la app te "
                    "lo pregunta la primera vez.",
                    "<b>Exportar todo</b> guarda de una vez el MIDI, la guitarra y la mezcla, en WAV y MP3.",
                    "El nombre del archivo indica si es el clon («- clon») o tu toque («- mi toque»)."]),
          P("Mientras exporta, el texto bajo los botones indica el avance: «Generando la guitarra… 45 %», "
            "«Aplicando la sala…», «Codificando el WAV…», «Guardando…» y al final «Guardado: …». Una canción de "
            "3–4 minutos tarda menos de un minuto."),
          tip("el MIDI se puede abrir en cualquier DAW (Logic, Cubase, Ableton, Reaper, FL Studio, GarageBand…) y "
              "asignarlo a tu propia librería de guitarra.")]

    # ------------------------------------------------------------------ 14
    s += [PageBreak(), P("14. Sonido y muestras de guitarra", "h1"),
          P("La app trae una <b>guitarra sintetizada</b> que funciona sin instalar nada más. Para un sonido más "
            "realista puedes usar un <b>instrumento de guitarra en formato DecentSampler</b> (una carpeta con un "
            "archivo <b>.dspreset</b> y sus muestras WAV/FLAC):"),
          *bullets([f"Pulsa {S('♫')} <b>Muestras</b> en la barra superior.",
                    "Elige la carpeta que contiene el archivo .dspreset.",
                    "La app prepara las muestras y recarga la página. La ficha de arriba pasa a «Guitarra muestras "
                    "reales ✓»."], numbered=True),
          P("Las muestras se usan con varias tomas por nota (round-robin) para que el sonido no sea robótico, y "
            "con el apagado natural de cada cuerda cuando se vuelve a tocar."),
          P("15. Cómo escucha la app", "h1"),
          img("12_como_escucha.jpg", None, width=CW * 0.85, max_h=70 * mm),
          *bullets(["<b>Acordes</b>: busca el pulso real, escucha las notas con la red neuronal basic-pitch (de "
                    "Spotify) y con un análisis del espectro afinado que elimina los armónicos, separa bajos y "
                    "agudos, y decide la secuencia más probable teniendo en cuenta la tonalidad (mayor, menor y "
                    "modos flamencos).",
                    "<b>Verificación con dos «oídos»</b>: cada acorde se comprueba con el espectro y con la red. Las "
                    "tensiones (6ª, 9ª, ♭9) solo se aceptan si las confirman los dos. Si no se confirma, queda "
                    "dudoso y no suena.",
                    "<b>Mano derecha</b>: cada golpe con su instante (±3 ms), acento, brillo, cuerdas que entran y "
                    "tipo. La dirección sigue el movimiento de péndulo de la mano sobre la subdivisión real."])]

    # ------------------------------------------------------------------ 16
    s += [PageBreak(), P("16. Atajos de teclado", "h1"),
          table([["Tecla", "Acción"],
                 [K("Espacio"), "Reproducir / pausa"],
                 [K("↓"), "Rasgueo hacia abajo"],
                 [K("↑"), "Rasgueo hacia arriba"],
                 [K("Q"), "Rasgueado"],
                 [K("W"), "Apagado"],
                 [K("E"), "Golpe"],
                 [f"{K('Mayús')} + golpe", "Golpe más suave"],
                 [K("R"), "Grabar / parar la grabación"],
                 [K("Inicio"), "Volver al principio de la canción"],
                 [f"{K('⌘')} / {K('Ctrl')} + {K('Z')}", "Deshacer"]],
                [50 * mm, CW - 50 * mm]),
          P("17. Problemas frecuentes", "h1"),
          table([["Problema", "Solución"],
                 ["No suena nada", "Haz un clic en la página (el navegador necesita un gesto para activar el "
                  "audio) y comprueba el volumen de las pistas y que no estén en M."],
                 ["Un tramo no suena", "Ese acorde es dudoso o está como «Sin acorde». Ábrelo en la tabla y "
                  "corrígelo o pulsa Confirmar."],
                 ["Un acorde está mal", "Clic en él → elige una alternativa o la raíz y el tipo → Cambiar."],
                 ["En Manual no suena mi toque", "Tu pista está vacía: graba, o usa «Copiar el ritmo sugerido a mi "
                  "pista»."],
                 ["Mac: «no se puede abrir porque el desarrollador no se puede verificar»",
                  "Clic derecho → Abrir → Abrir, o Ajustes del Sistema → Privacidad y seguridad → Abrir "
                  "igualmente."],
                 ["Windows: «Windows protegió su PC»", "Más información → Ejecutar de todas formas."],
                 ["Cerré el navegador y la app sigue abierta", "Vuelve a abrir la app (se abre en el navegador) y "
                  f"pulsa Salir."],
                 ["El análisis falla", "Prueba con otro formato (WAV o MP3) o con una pista de guitarra sola."]],
                [55 * mm, CW - 55 * mm]),
          P("18. Créditos y licencia", "h1"),
          P("Guitarra Rítmica Secuencia es <b>software libre</b> con licencia <b>MIT</b>: puedes usarlo, copiarlo, "
            "modificarlo y redistribuirlo manteniendo el aviso de copyright. Código y descargas: "
            f"<b>{REPO}</b>"),
          P("Detección de notas: basic-pitch © Spotify (Apache 2.0). Audio: librosa, ffmpeg (vía imageio-ffmpeg), "
            "ONNX Runtime. Cada biblioteca mantiene su propia licencia.")]

    doc.multiBuild(s)
    print(OUT)


if __name__ == "__main__":
    build()
