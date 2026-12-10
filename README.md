# Guitarra Rítmica Secuencia

Carga un **MP4, MOV, WAV o MP3** de guitarra (mejor un stem). La app detecta los **acordes**, las **notas** y cada
**golpe de la mano derecha**, los muestra en una **guitarra flamenca** (digitación en el mástil, secuencia de acordes
encima) y los **clona**: misma armonía, ritmo, dinámica y rasgueo. También puedes tocar tú el ritmo con el ratón o el
teclado, grabarlo y exportarlo a **MIDI, WAV y MP3**.

**Novedad 1.1 · Punteo**: la app separa los tramos en los que no hay guitarra rítmica, sólo notas punteadas
(falsetas, melodías, picados, bajos de pulgar), y los clona nota a nota en una **pista de punteo** con su propio
volumen. Cada nota se verifica en el espectro (nada de armónicos, colas ni bajos fantasma) y suena en su instante
real, con su fuerza y su duración. Se exporta a **MIDI, WAV y MP3**: la pista entera, con la misma duración que el
original y alineada con él, o un archivo por tramo. Un selector **Rítmica · Punteo · Las dos** elige qué suena.

## Descargar

Ve a **[Releases](../../releases/latest)** y descarga el instalable de tu sistema:

| Sistema | Archivo |
|---|---|
| Windows 10/11 (64 bits) | `…-Windows-Setup.exe` (o `…-Windows-portable.zip`) |
| Mac Apple Silicon (M1–M4) | `…-Mac-AppleSilicon.dmg` |
| Mac Intel | `…-Mac-Intel.dmg` |

- **Windows**: si aparece «Windows protegió su PC» → *Más información → Ejecutar de todas formas*.
- **Mac**: arrastra la app a *Aplicaciones*; la primera vez *clic derecho → Abrir → Abrir* (o *Ajustes del Sistema →
  Privacidad y seguridad → Abrir igualmente*). La app no está firmada por Apple.

La app arranca un pequeño servidor local (puertos 8960‑8969) y se abre en el navegador. Para cerrarla: **⏻ Salir**.
Tus análisis y ajustes se guardan en `%APPDATA%\Guitarra Ritmica Secuencia` (Windows) o
`~/Library/Application Support/Guitarra Ritmica Secuencia` (Mac).

## Manual
📘 **[Manual de instrucciones y tutorial (PDF)](docs/Manual%20de%20Guitarra%20Ritmica%20Secuencia.pdf)**: instalación, primeros pasos, la guitarra, modo automático y manual, acordes, secuenciador, grabación, bucles, punteo, exportación, atajos y problemas frecuentes. También está en la página de descargas.

## Cómo se usa
1. **⤒ Cargar** (o arrastra el archivo). El análisis tarda de unos segundos a un par de minutos.
2. **Automático**: la guitarra clona el original, con los acordes cambiando al mismo tempo.
3. **Manual**: rasguea pasando el ratón por la boca de la guitarra o con **↓ ↑** (Q rasgueado, W apagado,
   E golpe, Mayús = suave). Elige la púa: dedos, fina, media, gruesa o carey.
4. **Grabar** (reemplazar o añadir), secuenciador por casillas, bucles, patrones, cuantizar y deshacer.
5. **Punteo**: en la tarjeta «Punteo» pulsa un tramo para ir a él; elige **Rítmica / Punteo / Las dos** en la barra
   de transporte y exporta el punteo (pista entera sincronizada o trozos, del clon o del original).
6. **Moverte**: arrastra el cursor rojo de la línea de tiempo (o la regla) adelante y atrás; **espacio** = Play/Pausa.
7. **Deshacer**: ⌘/Ctrl+Z deshace cualquier cambio (acordes, borrados, grabación); ⌘⇧Z / Ctrl+Y rehace.
8. **Limpiar**: clic derecho (o Supr) sobre una marca de la línea de tiempo → *Eliminar* (golpes y notas, con o
   sin acorde); con una zona seleccionada, borra todas las de esa pista. ⌘/Ctrl+Z deshace.
9. **Exportar**: MIDI, guitarra (WAV 24 bits / MP3 320k), punteo, original y mezcla final, en la carpeta que elijas.
   Todos los audios duran exactamente lo mismo que el original.
10. **⌂ Inicio** vuelve a la pantalla inicial para empezar con otro archivo; lo analizado queda en «Recientes».

Si un acorde no es correcto, haz clic en él (tabla o línea de tiempo) para cambiarlo.

## Qué hay dentro
- **Acordes**: basic-pitch (Spotify) + CQT afinado con NNLS, croma de bajos y agudos, HMM con tonalidad (mayor, menor,
  modos flamencos). 17 tipos: mayor, menor, 7, maj7, m7, 6, m6, 9, 7♭9, add9, m(add9), sus2, sus4, aug, dim, m7♭5, dim7.
- **Sin inventar**: cada acorde se verifica con el espectro y con la red neuronal; lo que no se confirma queda como
  dudoso y no suena. Las posturas no añaden notas que no estén en el original.
- **Mano derecha**: instante de cada golpe (±3 ms), acento, brillo y cuerdas que entran; dirección por el péndulo de la
  mano sobre la subdivisión real.
- **Sonido**: guitarra sintetizada incluida. Con **♫ Muestras** puedes usar cualquier instrumento de guitarra en formato
  DecentSampler (`.dspreset`).

## Desde el código
Requiere Python 3.10.
```bash
python3.10 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python server.py
```
Los instalables se compilan con GitHub Actions (`.github/workflows/build.yml`, PyInstaller + Inno Setup + DMG) al
publicar una etiqueta `v*`.

## Créditos
Detección de notas: [basic-pitch](https://github.com/spotify/basic-pitch) © Spotify (Apache 2.0).
Audio: librosa, ffmpeg (vía imageio-ffmpeg), ONNX Runtime.

## Licencia
[MIT](LICENSE): software libre. Puedes usarlo, copiarlo, modificarlo y redistribuirlo (también con fines comerciales)
manteniendo el aviso de copyright. Las bibliotecas incluidas conservan sus propias licencias (basic-pitch: Apache 2.0;
ffmpeg: LGPL/GPL).
