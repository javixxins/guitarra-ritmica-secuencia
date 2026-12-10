## Novedades de la 1.1 (1.1.6)

- **Punteo**: detecta los tramos sin guitarra rítmica (falsetas, melodías, picados) y los clona nota a nota en una
  pista aparte con volumen, M y S. Cada nota se verifica en el espectro y suena en su instante, fuerza y duración reales.
- **Moverse por la línea de tiempo**: arrastra el cursor rojo (o la regla) adelante y atrás para elegir desde
  dónde suena; una línea guía con el tiempo sigue al ratón. La **barra espaciadora** hace Play / Pausa siempre.
- **Deshacer y rehacer todo**: ⌘/Ctrl+Z deshace el último cambio (acordes corregidos, cejilla, marcas
  borradas, grabación, patrones, secuenciador); ⌘+Mayús+Z o Ctrl+Y lo rehace.
- **Maquetación estable**: «Pistas y exportación» es una columna fija bajo la línea de tiempo, alineada a su margen derecho; las
  posturas y los compases van en filas de tamaño fijo con barra vertical propia, y la página ya no da
  saltos al cambiar de acorde mientras suena.
- **Limpiar la línea de tiempo**: clic derecho (o Supr) sobre cualquier golpe o nota → *Eliminar*; también todas las
  marcas de una selección, con deshacer. Lo borrado deja de sonar y de exportarse, y se guarda con la canción.
- **Rítmica · Punteo · Las dos**: elige qué guitarra suena y qué guarda «Exportar todo».
- **Exportar el punteo** a MIDI, WAV y MP3: la pista entera (misma duración que el original, alineada con él) o un
  archivo por tramo, del clon o del audio original recortado.
- Todos los audios exportados duran ahora exactamente lo mismo que el original.
- Manual actualizado (capítulo 14, «Punteo») con portada nueva.

## Descargas

| Sistema | Archivo |
|---|---|
| **Windows 10/11** (64 bits) | `GuitarraRitmicaSecuencia-…-Windows-Setup.exe` (instalador) · o el `…-Windows-portable.zip` sin instalar |
| **Mac con Apple Silicon** (M1, M2, M3, M4…) | `GuitarraRitmicaSecuencia-…-Mac-AppleSilicon.dmg` |
| **Mac con Intel** | `GuitarraRitmicaSecuencia-…-Mac-Intel.dmg` |

📘 **Manual**: `Manual.de.Guitarra.Ritmica.Secuencia.pdf` (tutorial completo con capturas).

**Primera apertura**
- **Windows**: si aparece «Windows protegió su PC», pulsa *Más información → Ejecutar de todas formas* (la app no está firmada).
- **Mac**: arrastra la app a *Aplicaciones*. La primera vez haz *clic derecho → Abrir → Abrir*; si no aparece, ve a
  *Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente*.

La app se abre en tu navegador. Para cerrarla pulsa **⏻ Salir**.

**Sonido**: trae una guitarra sintetizada. Si tienes un instrumento de guitarra para DecentSampler (`.dspreset`),
pulsa **♫ Muestras** y elige su carpeta para que suene con muestras reales.
