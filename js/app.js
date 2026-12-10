// Guitarra Rítmica Secuencia: interfaz, reproducción, modo automático/manual, grabación y exportación.
"use strict";
const $ = id => document.getElementById(id);

const NOTE_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOTE_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const ES_SHARP = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
const ES_FLAT = ["Do", "Reb", "Re", "Mib", "Mi", "Fa", "Solb", "Sol", "Lab", "La", "Sib", "Si"];
const SUFFIX = { maj: "", min: "m", "7": "7", maj7: "maj7", min7: "m7", dim: "dim", sus4: "sus4", maj6: "6", min6: "m6", "9": "9",
  "7(b9)": "7♭9", "maj(9)": "add9", "min(9)": "m(add9)", sus2: "sus2", aug: "aug", hdim7: "m7♭5", dim7: "dim7" };
const QUAL_ES = { maj: "mayor", min: "menor", "7": "séptima", maj7: "maj7", min7: "m7", dim: "disminuido", sus4: "sus4", maj6: "sexta", min6: "m6",
  "9": "novena", "7(b9)": "7♭9 (flamenco)", "maj(9)": "add9", "min(9)": "m(add9)", sus2: "sus2", aug: "aumentado", hdim7: "semidisminuido", dim7: "dim7" };

const S = {
  id: null, meta: null, data: null, segs: [], beats: [], downbeats: [], sug: [], rec: [], take: null,
  capo: 0, capoMode: "auto", redo: [], mode: "auto", touch: "hover", recMode: "replace",
  playing: false, pos: 0, songStart: 0, nextSched: 0, recording: false, recStart: 0,
  loop: false, sel: null, undo: [], folder: "", vol: { g: 1, o: 0.8, m: 0.9, p: 1 }, mute: { g: false, o: false, p: false }, solo: { g: false, o: false, p: false },
  punteo: null, punteoRaw: null, pHits: [], sugF: null, sugAll: [], del: { sug: new Set(), p: new Set() }, hover: null, part: localStorage.getItem("grs:part") || "ambas", pQuiet: true,
  tlStart: 0, pps: 90, mouseT: null, peaks: null, origBuffer: null, video: false, room: 0.12,
};
let ctx, inst, chain, src = null, visQ = [];
const guitar = new G.Guitar($("guitar"));

// ---------------------------------------------------------------- utilidades
const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function toast(msg, ms = 3200) { const t = $("toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = "none", ms); }
function chordName(root, q, flats) {
  if (root == null) return { en: "N.C.", es: "Sin acorde" };
  return { en: (flats ? NOTE_FLAT : NOTE_SHARP)[root] + SUFFIX[q], es: (flats ? ES_FLAT : ES_SHARP)[root] + SUFFIX[q] };
}
function lowerBound(arr, t, key = "t") { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m][key] < t) lo = m + 1; else hi = m; } return lo; }
function segIndexAt(t) { const a = S.segs; let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].start <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function chordAt(t) {
  const i = segIndexAt(t), s = S.segs[i];
  if (!s || s.root == null || !s.voicing) return { ok: false, capo: S.capo, frets: null, seg: s };
  return { ok: !!s.verified, capo: s.voicing.capo ?? S.capo, frets: s.voicing.frets, seg: s };
}
function timeToBeat(t) {
  const b = S.beats; if (b.length < 2) return t * 2;
  const ibi = (b[b.length - 1] - b[0]) / (b.length - 1);
  if (t <= b[0]) return (t - b[0]) / ibi;
  if (t >= b[b.length - 1]) return b.length - 1 + (t - b[b.length - 1]) / ibi;
  const k = clamp(lowerBound(b.map(x => ({ t: x })), t) - 1, 0, b.length - 2);
  return k + (t - b[k]) / (b[k + 1] - b[k]);
}
function beatToTime(x) {
  const b = S.beats; if (b.length < 2) return x / 2;
  const ibi = (b[b.length - 1] - b[0]) / (b.length - 1);
  if (x <= 0) return b[0] + x * ibi;
  if (x >= b.length - 1) return b[b.length - 1] + (x - (b.length - 1)) * ibi;
  const k = Math.floor(x); return b[k] + (x - k) * (b[k + 1] - b[k]);
}
const duration = () => S.data ? S.data.duration : 0;
const activeEvents = () => S.mode === "auto" ? (S.pQuiet && S.sugF ? S.sugF : S.sug) : S.rec;
// Rítmica / Punteo / Las dos: qué guitarra suena y se exporta
const partOn = k => k === "g" ? S.part !== "punteo" : k === "p" ? S.part !== "ritmica" : true;
const inPunteo = t => !!(S.punteo && S.punteo.regions.some(r => t >= r.start - 0.02 && t < r.end));

// ---------------------------------------------------------------- audio
function ensureAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 44100, latencyHint: "interactive" });
    inst = new FlamencoGuitar(ctx);
    chain = new Chain(ctx, inst, { room: S.room });
    applyGains();
    chipInst("cargando…");
    inst.load(p => chipInst(Math.round(p * 100) + " %")).then(ok => chipInst(ok ? "muestras reales ✓" : "sintetizada (no encuentro las muestras)"));
  }
  if (ctx.state !== "running") ctx.resume();
}
let instStatus = "";
function chipInst(s) { instStatus = s; renderChips(); }
function applyGains() {
  if (!chain) return;
  const anySolo = S.solo.g || S.solo.o || S.solo.p;
  const on = k => !S.mute[k] && (!anySolo || S.solo[k]) && partOn(k);
  chain.gBus.gain.setTargetAtTime(on("g") ? S.vol.g : 0, ctx.currentTime, 0.02);
  chain.pBus.gain.setTargetAtTime(on("p") ? S.vol.p : 0, ctx.currentTime, 0.02);
  chain.oBus.gain.setTargetAtTime(on("o") ? S.vol.o : 0, ctx.currentTime, 0.02);
  chain.master.gain.setTargetAtTime(S.vol.m, ctx.currentTime, 0.02);
}
const now = () => S.playing ? ctx.currentTime - S.songStart : S.pos;

function play() {
  if (!S.origBuffer) return;
  ensureAudio();
  if (S.playing) return;
  if (S.pos >= duration() - 0.05) S.pos = 0;
  src = ctx.createBufferSource(); src.buffer = S.origBuffer; src.connect(chain.oBus);
  const at = ctx.currentTime + 0.06;
  src.start(at, S.pos);
  S.songStart = at - S.pos; S.nextSched = S.pos; S.playing = true;
  if (S.video) { const v = $("video"); v.currentTime = S.pos; v.play().catch(() => {}); }
  $("btnPlay").textContent = "⏸ Pausa"; $("btnPlay").classList.add("on");
}
function pause() {
  if (!S.playing) return;
  S.pos = now(); S.playing = false;
  try { src.stop(); } catch (e) {}
  chain.silenceAll(ctx.currentTime);
  visQ = [];
  if (S.video) $("video").pause();
  if (S.recording) stopRecording();
  $("btnPlay").textContent = "▶ Play"; $("btnPlay").classList.remove("on");
}
function seek(t) { const was = S.playing; if (was) pause(); S.pos = clamp(t, 0, duration()); if (was) play(); else if (S.video) $("video").currentTime = S.pos; }

// planificador: programa con antelación los golpes del clon (o de tu pista) con precisión de muestra
function schedule() {
  if (!S.playing) return;
  const t = now(), horizon = t + 0.2;
  if (S.loop && S.sel && t >= S.sel.b) { seek(S.sel.a); return; }
  if (t >= duration()) { pause(); S.pos = 0; return; }
  const evs = S.part === "punteo" && S.mode === "auto" ? [] : activeEvents();
  for (let i = lowerBound(evs, S.nextSched); i < evs.length && evs[i].t < horizon; i++) {
    const e = evs[i];
    if (S.recording && S.recMode === "replace" && S.mode === "manual" && e.t >= S.recStart) continue;
    playEvent(e, S.songStart);
  }
  if (partOn("p")) {
    const ph = S.pHits;
    for (let i = lowerBound(ph, S.nextSched); i < ph.length && ph[i].t < horizon; i++) playPHit(ph[i], S.songStart);
  }
  S.nextSched = horizon;
}
function playEvent(e, songStart, live = false) {
  const hits = expandEvent(e, chordAt);
  const first = songStart + e.t;
  for (const h of hits) {
    const at = songStart + h.t;
    if (at < ctx.currentTime - 0.02) continue;
    const when = Math.max(at, ctx.currentTime);
    if (h.golpe) chain.golpe(when, h.vel); else chain.note(when, h.s, h.pitch, h.vel, h.bright, h.muted, h.kind === "N" || h.kind === "P" ? h.dur : null);
    visQ.push({ at: when, h });
  }
  const dir = e.kind === "U" ? -1 : 1;
  const len = hits.length ? hits[hits.length - 1].t - e.t : 0.05;
  visQ.push({ at: Math.max(first, ctx.currentTime), fx: { kind: e.kind, dir, acc: e.acc ?? 0.7, len: Math.max(0.03, len) } });
  return hits;
}

// una nota del punteo clonado: su instante, su fuerza y su duración reales, por su propio bus
function playPHit(h, songStart) {
  const at = songStart + h.t;
  if (at < ctx.currentTime - 0.02) return;
  const when = Math.max(at, ctx.currentTime);
  chain.note(when, h.s, h.pitch, h.vel, h.bright, false, h.dur, "p");
  visQ.push({ at: when, h });
}

// ---------------------------------------------------------------- punteo
function setPunteo(p) {
  S.punteoRaw = p && !p.error ? p : null;
  if (S.punteoRaw) {
    const notes = S.punteoRaw.notes.filter(n => !S.del.p.has(nKey(n)));
    const regions = S.punteoRaw.regions.map(r => ({ ...r, notes: notes.filter(n => n.start >= r.start - 0.03 && n.start < r.end).length })).filter(r => r.notes > 0);
    S.punteo = { ...S.punteoRaw, notes, regions };
  } else S.punteo = null;
  S.pHits = S.punteo ? fingerLine(S.punteo.notes) : [];
  S.pRange = S.pHits.length ? [Math.min(...S.pHits.map(h => h.pitch)), Math.max(...S.pHits.map(h => h.pitch))] : [40, 88];
  S.sugF = S.punteo && S.punteo.regions.length ? S.sug.filter(e => !inPunteo(e.t)) : null;
  renderPunteoUI(); renderChips();
}
async function loadPunteo(force = false) {
  const id = S.id; if (!id) return;
  $("pStatus").textContent = force ? "Volviendo a buscar los punteos…" : "Buscando los tramos de punteo…";
  $("pRedo").disabled = true;
  try {
    const r = await (await fetch(`/api/punteo/${id}`, { method: force ? "POST" : "GET" })).json();
    if (S.id !== id) return;
    if (r.error) { $("pStatus").textContent = r.error; return; }
    setPunteo(r);
    if (force) toast(S.punteo.regions.length ? `Punteo: ${S.punteo.regions.length} tramos, ${S.pHits.length} notas` : "No hay tramos de sólo punteo");
  } catch (e) { $("pStatus").textContent = "No se pudo detectar el punteo: " + e.message; }
  finally { $("pRedo").disabled = false; }
}
const fmtFile = t => { const m = Math.floor(t / 60), s = Math.floor(t - m * 60); return `${m}m${String(s).padStart(2, "0")}s`; };
function renderPunteoUI() {
  const p = S.punteo, regs = p ? p.regions : [];
  if (!p) { $("pRegs").innerHTML = ""; $("pInfo").textContent = "Tramos sin guitarra rítmica: sólo las notas que suenan"; return; }
  const secs = regs.reduce((a, r) => a + r.end - r.start, 0);
  $("pStatus").innerHTML = regs.length
    ? `<b>${regs.length}</b> ${regs.length === 1 ? "tramo" : "tramos"} de sólo punteo · <b>${S.pHits.length}</b> notas · ${secs.toFixed(1)} s. Cada nota está comprobada en el espectro (sin armónicos, colas ni bajos fantasma) y suena en su instante exacto, con su fuerza y su duración. Pulsa un tramo para ir a él y seleccionarlo.`
    : "No hay tramos de sólo punteo: en esta canción la guitarra rasguea (o acompaña con acordes) todo el rato.";
  $("pInfo").textContent = regs.length ? `${regs.length} tramos · ${S.pHits.length} notas sin guitarra rítmica` : "Sin tramos de sólo punteo en esta canción";
  $("pRegs").innerHTML = regs.map((r, i) => `<button data-i="${i}" title="Ir al tramo y seleccionarlo">▶ ${fmt(r.start)} – ${fmt(r.end)} · ${r.notes} notas</button>`).join("");
}
$("pRegs").onclick = e => {
  const b = e.target.closest("button"); if (!b || !S.punteo) return;
  const r = S.punteo.regions[+b.dataset.i];
  S.sel = { a: r.start, b: r.end }; updateSelInfo();
  const vd = tl.getBoundingClientRect().width / S.pps; S.tlStart = Math.max(0, r.start - vd * 0.1);
  seek(r.start);
};
$("pRedo").onclick = () => loadPunteo(true);
$("pQuiet").onchange = () => { S.pQuiet = $("pQuiet").checked; };
function setPart(p) {
  S.part = p; localStorage.setItem("grs:part", p);
  document.querySelectorAll("#partSeg button").forEach(b => b.classList.toggle("on", b.dataset.p === p));
  applyGains();
}
document.querySelectorAll("#partSeg button").forEach(b => b.onclick = () => setPart(b.dataset.p));

// ---------------------------------------------------------------- tocar a mano
let last = null, openStroke = null;
const brightAt = x => clamp(0.25 + 0.75 * (x - (G.FB_END - 70)) / (G.BRIDGE.x0 - (G.FB_END - 70)), 0.2, 1);

function liveString(s, vel, dir, x) {
  ensureAudio();
  const t = now(), ch = chordAt(t), when = ctx.currentTime;
  const bright = brightAt(x);
  const ok = ch.ok && ch.frets && ch.frets[s] >= 0;
  const pitch = ok ? STR_MIDI[s] + ch.capo + ch.frets[s] : STR_MIDI[s] + (ch.capo || 0);
  chain.note(when, s, pitch, ok ? vel : vel * 0.5, ok ? bright : 0.3, !ok);
  guitar.pluck(s, vel, performance.now() / 1000, !ok);
  // la mano: agrupa las cuerdas de un mismo barrido en un golpe
  const pt = performance.now() / 1000;
  if (openStroke && openStroke.dir === dir && pt - openStroke.lastPt < 0.09 && !openStroke.hits.some(h => h.s === s)) {
    openStroke.hits.push({ dt: +(t - openStroke.t).toFixed(4), s, v: +vel.toFixed(3) });
    openStroke.acc = Math.max(openStroke.acc, vel); openStroke.lastPt = pt;
  } else {
    openStroke = { t: +t.toFixed(4), kind: dir > 0 ? "D" : "U", dir, acc: +vel.toFixed(3), bright: +bright.toFixed(2), hits: [{ dt: 0, s, v: +vel.toFixed(3) }], lastPt: pt, manual: true };
    guitar.strokeFx(openStroke.kind, dir, vel, pt, 0.05);
    if (S.recording) S.take.push(openStroke);
  }
}
function keyStroke(kind, acc) {
  ensureAudio();
  const t = now();
  const e = { t: +t.toFixed(4), kind, acc, bright: 0.65, span: kind === "U" ? "top4" : "all", manual: true };
  if (kind === "G") { chain.golpe(ctx.currentTime, acc); guitar.strokeFx("G", 1, acc, performance.now() / 1000, 0.05); if (S.recording) S.take.push(e); return; }
  const ch = chordAt(t);
  if (!ch.ok) { toast("Aquí no hay un acorde confirmado: la guitarra no inventa notas."); }
  const hits = playEvent({ ...e, chord_ok: ch.ok }, ctx.currentTime - t, true);
  if (S.recording && hits.length) {
    S.take.push({ ...e, hits: hits.filter(h => !h.golpe).map(h => ({ dt: +(h.t - t).toFixed(4), s: h.s, v: +h.vel.toFixed(3) })) });
  }
}

const cv = $("guitar");
cv.addEventListener("pointermove", ev => {
  const p = guitar.toDesign(ev);
  const inZone = guitar.inStrumZone(p.x, p.y);
  guitar.state.hover = inZone ? p : null;
  const active = S.touch === "hover" || ev.buttons & 1;
  if (last && active && (inZone || guitar.inStrumZone(last.x, last.y))) {
    const dt = Math.max(0.001, (ev.timeStamp - last.ts) / 1000);
    const crossed = guitar.stringsCrossed(last, p);
    if (crossed.length) {
      const speed = Math.abs(p.y - last.y) / dt;            // px de diseño por segundo
      const vel = clamp(0.18 + speed / 2600, 0.12, 1);
      const dir = p.y > last.y ? 1 : -1;
      for (const c of crossed) liveString(c.s, vel, dir, last.x + (p.x - last.x) * c.u);
    }
  }
  last = { x: p.x, y: p.y, ts: ev.timeStamp };
});
cv.addEventListener("pointerleave", () => { last = null; guitar.state.hover = null; });
cv.addEventListener("pointerdown", ev => {
  ensureAudio();
  const p = guitar.toDesign(ev);
  if (guitar.inTapPlate(p.x, p.y) && !guitar.inStrumZone(p.x, p.y) || (guitar.inTapPlate(p.x, p.y) && Math.abs(p.y - G.Y0) > 90)) keyStroke("G", 0.9);
  last = { x: p.x, y: p.y, ts: ev.timeStamp };
});

// barra espaciadora: Play / Pausa siempre (menos al escribir texto); si había un botón con el foco,
// se le quita para que el espacio no lo «pulse» también
document.addEventListener("keydown", ev => {
  if (ev.code !== "Space" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const a = document.activeElement;
  if (a && (a.tagName === "TEXTAREA" || a.isContentEditable || (a.tagName === "INPUT" && !["range", "checkbox", "radio", "button", "file"].includes(a.type)))) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (a && a !== document.body && a.blur) a.blur();
  if (ev.repeat || !S.data) return;
  if (S.playing) pause();
  else if (!S.origBuffer && S.pendingOpen) S.pendingOpen().then(() => play());
  else play();
}, true);
document.addEventListener("keyup", ev => { if (ev.code === "Space") ev.preventDefault(); }, true);
document.addEventListener("keydown", ev => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName) && document.activeElement.type !== "range") return;
  if (ev.metaKey || ev.ctrlKey) {
    const k = ev.key.toLowerCase();
    if (k === "z" && !ev.shiftKey) { doUndo(); ev.preventDefault(); }
    else if ((k === "z" && ev.shiftKey) || (k === "y" && ev.ctrlKey)) { doRedo(); ev.preventDefault(); }
    return;
  }
  const soft = ev.shiftKey ? 0.5 : 0.85;
  switch (ev.code) {
    case "Space": ev.preventDefault(); S.playing ? pause() : play(); break;
    case "ArrowDown": ev.preventDefault(); if (!ev.repeat) keyStroke("D", soft); break;
    case "ArrowUp": ev.preventDefault(); if (!ev.repeat) keyStroke("U", soft * 0.85); break;
    case "KeyQ": if (!ev.repeat) keyStroke("R", soft); break;
    case "KeyW": if (!ev.repeat) keyStroke("X", soft); break;
    case "KeyE": if (!ev.repeat) keyStroke("G", soft); break;
    case "KeyR": toggleRec(); break;
    case "Home": seek(0); break;
  }
});

// ---------------------------------------------------------------- grabación
// ---- deshacer / rehacer: una foto de todo lo que se puede cambiar a mano (grabación, borrados,
// acordes, posturas y cejilla) antes de cada cambio. ⌘/Ctrl+Z deshace, ⌘/Ctrl+Mayús+Z (o Ctrl+Y) rehace.
function snapshot(label) {
  return JSON.stringify({
    label, rec: S.rec, dS: [...S.del.sug], dP: [...S.del.p], capo: S.capo, capoMode: S.capoMode,
    segs: S.segs.map(x => ({ label: x.label, root: x.root, quality: x.quality, verified: x.verified, es: x.es, en: x.en,
      checks: x.checks, voicing: x.voicing })),
  });
}
function restore(json) {
  const st = JSON.parse(json);
  if (Array.isArray(st)) { S.rec = st; return "cambio"; }
  S.rec = st.rec; S.del = { sug: new Set(st.dS), p: new Set(st.dP) };
  if (st.segs && st.segs.length === S.segs.length) {
    st.segs.forEach((x, i) => Object.assign(S.segs[i], x));
    S.capo = st.capo; S.capoMode = st.capoMode;
  }
  applyDeletions(); fillCapo(); renderChips(); renderSequence(); updateSelInfo();
  return st.label || "cambio";
}
function pushUndo(label = "cambio en mi grabación") {
  S.undo.push(snapshot(label)); if (S.undo.length > 80) S.undo.shift();
  S.redo = [];
}
function doUndo() {
  if (!S.undo.length) return toast("Nada que deshacer");
  const prev = S.undo.pop(), label = JSON.parse(prev).label || "cambio";
  S.redo.push(snapshot(label));
  restore(prev); saveLocal(); toast(`Deshecho: ${label}  ·  ⌘/Ctrl+Mayús+Z para rehacer`);
}
function doRedo() {
  if (!S.redo.length) return toast("Nada que rehacer");
  const next = S.redo.pop(), label = JSON.parse(next).label || "cambio";
  S.undo.push(snapshot(label));
  restore(next); saveLocal(); toast(`Rehecho: ${label}`);
}
// ---- marcas borradas a mano (golpes del ritmo sugerido y notas del punteo): se guardan con la canción
const sKey = e => e.t.toFixed(3) + e.kind;
const nKey = n => n.start.toFixed(3) + ":" + n.pitch;
function applyDeletions() {
  S.sug = S.sugAll.filter(e => !S.del.sug.has(sKey(e)));
  if (S.punteoRaw) setPunteo(S.punteoRaw); else S.sugF = null;
}
function toggleRec() {
  if (!S.data) return;
  if (S.recording) { stopRecording(); return; }
  if (S.mode !== "manual") setMode("manual");
  pushUndo("grabación");
  S.take = []; S.recording = true; S.recStart = now();
  $("btnRec").classList.add("on"); $("btnRec").textContent = "● Grabando";
  if (!S.playing) play();
}
function stopRecording() {
  if (!S.recording) return;
  const end = now();
  S.recording = false;
  const take = S.take.map(e => { const c = { ...e }; delete c.lastPt; return c; });
  if (S.recMode === "replace") S.rec = S.rec.filter(e => e.t < S.recStart || e.t > end);
  S.rec = S.rec.concat(take).sort((a, b) => a.t - b.t);
  S.take = null;
  $("btnRec").classList.remove("on"); $("btnRec").textContent = "● Grabar";
  saveLocal();
  toast(`Grabados ${take.length} golpes (${fmt(S.recStart)} – ${fmt(end)})`);
}

// ---------------------------------------------------------------- bucles y patrones
function selRange() { if (!S.sel) { toast("Primero selecciona una zona en la línea de tiempo"); return null; } return S.sel; }
function cloneEv(e, t) { const c = JSON.parse(JSON.stringify(e)); c.t = +t.toFixed(4); delete c.lastPt; return c; }
function loopRepeat(times) {
  const r = selRange(); if (!r) return;
  const srcList = $("loopSrc").value === "sug" ? S.sug : S.rec;
  const bA = Math.round(timeToBeat(r.a) * 4) / 4, bB = Math.round(timeToBeat(r.b) * 4) / 4;
  const Lb = Math.max(1, Math.round(bB - bA));
  const tpl = srcList.filter(e => e.t >= r.a && e.t < r.b).map(e => ({ rb: timeToBeat(e.t) - bA, e }));
  if (!tpl.length) return toast("La selección no tiene golpes en esa pista");
  pushUndo("bucle");
  const out = [];
  const startK = $("loopSrc").value === "sug" ? 0 : 1;
  for (let k = startK; times == null || k < startK + times; k++) {
    const base = bA + k * Lb;
    if (beatToTime(base) >= duration()) break;
    for (const { rb, e } of tpl) { const t = beatToTime(base + rb); if (t < duration()) out.push(cloneEv(e, t)); }
    if (k > 2000) break;
  }
  const a = beatToTime(bA + startK * Lb), b = out.length ? out[out.length - 1].t + 0.001 : a;
  S.rec = S.rec.filter(e => e.t < a || e.t > b).concat(out).sort((x, y) => x.t - y.t);
  saveLocal(); toast(`Bucle de ${Lb} pulsos repetido: ${out.length} golpes en «Mi grabación»`);
}
function applyPattern(whole) {
  const txt = $("pattern").value.replace(/\s+/g, "");
  const map = { "↓": "D", D: "D", d: "D", "↑": "U", U: "U", u: "U", R: "R", r: "R", X: "X", x: "X", G: "G", g: "G", P: "P", p: "P", "-": null, "·": null, ".": null, _: null };
  const toks = [...txt].filter(c => c in map).map(c => map[c]);
  if (!toks.length) return toast("Escribe un patrón, p. ej. ↓-↓↑-↑↓↑");
  let a, b;
  if (whole) { a = S.downbeats.length ? S.downbeats[0] : 0; b = duration(); }
  else { const r = selRange(); if (!r) return; a = r.a; b = r.b; }
  const sub = +$("patSub").value;
  const b0 = Math.round(timeToBeat(a));
  pushUndo("patrón");
  const out = [];
  for (let i = 0; ; i++) {
    const beat = b0 + i / sub, t = beatToTime(beat);
    if (t >= b) break;
    const k = toks[i % toks.length];
    if (!k) continue;
    const onBeat = i % sub === 0, down = S.downbeats.some(d => Math.abs(d - t) < 0.03);
    const sw = i % 2 === 1 && sub !== 3 ? window.AudioEngine.STYLE.swing * (beatToTime(beat + 1 / sub) - t) : 0;
    out.push({ t: +(t + sw).toFixed(4), kind: k, acc: down ? 1 : onBeat ? 0.85 : 0.62, bright: 0.6, span: k === "U" ? "top4" : "all", manual: true });
  }
  S.rec = S.rec.filter(e => e.t < a || e.t >= b).concat(out).sort((x, y) => x.t - y.t);
  saveLocal(); toast(`Patrón aplicado: ${out.length} golpes`);
}
function quantize() {
  if (!S.rec.length) return toast("Tu pista está vacía");
  pushUndo("cuantizar");
  const sub = +$("patSub").value;
  for (const e of S.rec) e.t = +beatToTime(Math.round(timeToBeat(e.t) * sub) / sub).toFixed(4);
  S.rec.sort((a, b) => a.t - b.t); saveLocal(); toast("Pista cuantizada a la rejilla del original");
}

// ---------------------------------------------------------------- carga y análisis
$("btnLoad").onclick = $("btnLoad2").onclick = () => $("file").click();
$("file").onchange = () => { if ($("file").files[0]) upload($("file").files[0]); };
const drop = $("drop");
["dragenter", "dragover"].forEach(n => document.addEventListener(n, e => { e.preventDefault(); drop.classList.add("hot"); }));
["dragleave", "drop"].forEach(n => document.addEventListener(n, e => { e.preventDefault(); if (n === "drop" || e.target === drop) drop.classList.remove("hot"); }));
document.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) upload(f); });

function setProgress(p, msg) { $("prog").classList.remove("hidden"); $("prog").firstElementChild.style.width = p + "%"; $("progMsg").textContent = msg || ""; }
function upload(file) {
  ensureAudio(); pause();
  const fd = new FormData(); fd.append("file", file);
  const xhr = new XMLHttpRequest();
  xhr.open("POST", "/api/upload");
  xhr.upload.onprogress = e => e.lengthComputable && setProgress(e.loaded / e.total * 8, `Subiendo ${file.name}…`);
  xhr.onload = () => {
    const r = JSON.parse(xhr.responseText || "{}");
    if (xhr.status !== 200) return setProgress(0, r.error || "Error al subir");
    poll(r.id);
  };
  xhr.onerror = () => setProgress(0, "No se pudo subir el archivo");
  xhr.send(fd);
}
async function poll(id) {
  const r = await (await fetch(`/api/job/${id}`)).json();
  if (r.status === "error") return setProgress(0, "Error: " + r.message);
  if (r.status !== "done") { setProgress(8 + r.progress * 0.92, r.message); return setTimeout(() => poll(id), 500); }
  setProgress(100, "Cargando el audio…");
  await openSession(id, r.result, r.meta);
}
async function openSession(id, data, meta) {
  pause();
  S.id = id; S.meta = meta; S.data = data;
  S.segs = data.segments; S.beats = data.beats; S.downbeats = data.downbeats;
  S.sug = data.strokes.slice().sort((a, b) => a.t - b.t);
  S.capo = data.capo; S.rec = []; S.undo = []; S.redo = []; S.sel = null; S.pos = 0; S.tlStart = 0;
  loadLocal();
  ensureAudio();
  const ab = await (await fetch(`/media/${id}/audio`)).arrayBuffer();
  S.origBuffer = await ctx.decodeAudioData(ab);
  computePeaks();
  S.video = !!meta.video;
  $("vidBox").style.display = S.video ? "block" : "none";
  if (S.video) { $("video").src = `/media/${id}/original`; }
  drop.classList.add("hidden");
  $("origInfo").textContent = `${meta.name}${meta.ext} · ${fmt(data.duration)}`;
  $("songName").textContent = meta.name;
  fillCapo(); renderChips(); renderSequence(); refreshRecent();
  localStorage.setItem("grs:last", id);
  if (data.punteo) setPunteo(data.punteo); else setPunteo(null);
  loadPunteo();
  toast(`Listo: ${S.segs.filter(s => s.root != null).length} tramos de acordes, ${S.sug.length} golpes de mano derecha`);
}
async function refreshRecent() {
  try {
    const list = await (await fetch("/api/sessions")).json();
    const sel = $("recent");
    sel.innerHTML = '<option value="">Recientes…</option>' + list.map(m => `<option value="${m.id}">${m.name}</option>`).join("");
  } catch (e) {}
}
$("recent").onchange = async () => {
  const id = $("recent").value; if (!id) return;
  const r = await (await fetch(`/api/job/${id}`)).json();
  if (r.status === "done") openSession(id, r.result, r.meta);
  $("recent").value = "";
};

function computePeaks() {
  const b = S.origBuffer, d0 = b.getChannelData(0), d1 = b.numberOfChannels > 1 ? b.getChannelData(1) : d0;
  const step = Math.floor(b.sampleRate / 200), n = Math.floor(b.length / step), pk = new Float32Array(n);
  let mx = 0;
  for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step; j += 4) { const v = Math.abs(d0[j] + d1[j]) * 0.5; if (v > m) m = v; } pk[i] = m; if (m > mx) mx = m; }
  for (let i = 0; i < n; i++) pk[i] /= mx || 1;
  S.peaks = pk;
}

// ---------------------------------------------------------------- estado guardado
function saveLocal() {
  if (!S.id) return;
  clearTimeout(saveLocal._t);
  saveLocal._t = setTimeout(() => {
    const segEdits = S.segs.map(s => [s.label, s.verified, s.voicing ? s.voicing.frets : null]);
    try { localStorage.setItem("grs:" + S.id, JSON.stringify({ rec: S.rec, segEdits, capo: S.capo, capoMode: S.capoMode, dS: [...S.del.sug], dP: [...S.del.p] })); } catch (e) {}
  }, 300);
}
function loadLocal() {
  S.sugAll = S.sug; S.del = { sug: new Set(), p: new Set() }; S.punteoRaw = null; S.hover = null;
  try {
    const st = JSON.parse(localStorage.getItem("grs:" + S.id) || "null");
    if (!st) return;
    S.del = { sug: new Set(st.dS || []), p: new Set(st.dP || []) };
    S.sug = S.sugAll.filter(e => !S.del.sug.has(sKey(e)));
    S.rec = st.rec || [];
    S.capoMode = st.capoMode || "auto";
    if (st.segEdits && st.segEdits.length === S.segs.length) {
      st.segEdits.forEach(([lab, ver, fr], i) => {
        const s = S.segs[i];
        if (lab !== s.label) {
          if (lab === "N") Object.assign(s, { label: "N", root: null, quality: null, voicing: null });
          else { const [r, q] = lab.split(":"); Object.assign(s, { label: lab, root: NOTE_SHARP.indexOf(r), quality: q }); }
          Object.assign(s, chordName(s.root, s.quality, S.data.key.flats));
        }
        s.verified = ver;
        if (fr && s.voicing) s.voicing.frets = fr;
      });
      S.capo = st.capo ?? S.capo;
      if (S.segs[0] && S.segs.find(s => s.voicing)) S.segs.forEach(s => s.voicing && (s.voicing.capo = S.capo));
    }
  } catch (e) {}
}

// ---------------------------------------------------------------- acordes: edición y cejilla
async function revoice() {
  const body = { segments: S.segs.map(s => ({ label: s.label, root: s.root, quality: s.quality, heard_pcs: s.heard_pcs, start: s.start, end: s.end })), capo: S.capoMode };
  const r = await (await fetch("/api/voicings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  if (r.error) return toast(r.error);
  S.capo = r.capo;
  r.voicings.forEach((v, i) => { S.segs[i].voicing = v; });
  renderChips(); renderSequence(); saveLocal();
}
function fillCapo() {
  const sel = $("capoSel");
  sel.innerHTML = '<option value="auto">auto</option>' + Array.from({ length: 8 }, (_, i) => `<option value="${i}">${i === 0 ? "sin cejilla" : "traste " + i}</option>`).join("");
  sel.value = S.capoMode;
}
$("capoSel").onchange = () => { pushUndo("cejilla"); S.capoMode = $("capoSel").value; revoice(); };

let popSeg = -1;
function openPop(i, x, y) {
  const s = S.segs[i]; popSeg = i;
  const pop = $("pop");
  $("popTitle").textContent = s.root == null ? "Sin acorde" : `${s.es}  (${s.en})`;
  $("popTime").textContent = `${fmt(s.start)} – ${fmt(s.end)} · fiabilidad ${Math.round((s.conf || 0) * 100)} %` + (s.voicing ? ` · ${s.voicing.name}` : "");
  const ch = (s.checks || []).slice();
  if (s.evidence) ch.push(`notas del acorde en lo que suena: ${Math.round(s.evidence.tone_frac * 100)} %`);
  $("popChecks").innerHTML = (s.verified ? "✓ Confirmado por el audio" : "⚠ Dudoso: no se toca en modo automático") + (ch.length ? "<br>" + ch.join("<br>") : "");
  $("popAlts").innerHTML = (s.alts || []).map(a => `<button class="small" data-l="${a.label}">${a.es} <span class="lbl">${Math.round(a.p * 100)}%</span></button>`).join("") || '<span class="lbl">ninguna</span>';
  $("popRoot").innerHTML = (S.data.key.flats ? ES_FLAT : ES_SHARP).map((n, k) => `<option value="${k}">${n}</option>`).join("");
  $("popQual").innerHTML = Object.keys(SUFFIX).map(q => `<option value="${q}">${QUAL_ES[q]}</option>`).join("");
  if (s.root != null) { $("popRoot").value = s.root; $("popQual").value = s.quality; }
  pop.style.display = "block";
  pop.style.left = clamp(x - 150, 8, innerWidth - 310) + "px"; pop.style.top = clamp(y + 12, 8, innerHeight - 280) + "px";
}
function setSegChord(root, q) {
  const s = S.segs[popSeg]; if (!s) return;
  pushUndo(`acorde ${s.es} (${fmt(s.start)})`);
  if (root == null) Object.assign(s, { root: null, quality: null, label: "N", voicing: null, verified: false });
  else Object.assign(s, { root, quality: q, label: `${NOTE_SHARP[root]}:${q}`, verified: true, checks: ["corregido a mano"] });
  Object.assign(s, chordName(s.root, s.quality, S.data.key.flats));
  $("pop").style.display = "none"; revoice();
}
$("popAlts").onclick = e => { const b = e.target.closest("button"); if (!b) return; const [r, q] = b.dataset.l.split(":"); setSegChord(NOTE_SHARP.indexOf(r), q); };
$("popApply").onclick = () => setSegChord(+$("popRoot").value, $("popQual").value);
$("popNC").onclick = () => setSegChord(null);
$("popOk").onclick = () => { const s = S.segs[popSeg]; if (s && s.root != null) { pushUndo(`confirmar ${s.es}`); s.verified = true; saveLocal(); renderSequence(); } $("pop").style.display = "none"; };
$("popClose").onclick = () => $("pop").style.display = "none";

// ---------------------------------------------------------------- vistas: chips, secuencia, compases
function renderChips() {
  const d = S.data, c = [];
  if (d) {
    c.push(`Tono <b>${d.key.name}</b>`, `Tempo <b>${Math.round(d.tempo)} BPM</b>`, `Compás <b>${d.meter}/4</b>`, `Cejilla <b>${S.capo || "no"}</b>`,
      `Acordes verificados <b>${Math.round((d.verified_ratio ?? 1) * 100)} %</b>`);
  }
  if (S.punteo) c.push(`Punteo <b>${S.punteo.regions.length ? S.punteo.regions.length + " tramos" : "no hay"}</b>`);
  if (instStatus) c.push(`Guitarra <b>${instStatus}</b>`);
  $("chips").innerHTML = c.map(x => `<span class="chip">${x}</span>`).join("");
}
function drawDiagram(cv, v, capo) {
  const c = cv.getContext("2d"), w = cv.width, h = cv.height;
  c.clearRect(0, 0, w, h);
  if (!v || !v.frets) return;
  const fr = v.frets, used = fr.filter(f => f > 0), lo = used.length ? Math.min(...used) : 1, base = Math.max(...used, 0) > 4 ? lo : 1;
  const x0 = 16, x1 = w - 10, y0 = 18, y1 = h - 6, nF = 4, dx = (x1 - x0) / 5, dy = (y1 - y0) / nF;
  c.strokeStyle = "#8a7258"; c.lineWidth = 1;
  for (let i = 0; i <= nF; i++) { c.beginPath(); c.moveTo(x0, y0 + i * dy); c.lineTo(x1, y0 + i * dy); c.stroke(); }
  for (let s = 0; s < 6; s++) { c.beginPath(); c.moveTo(x0 + s * dx, y0); c.lineTo(x0 + s * dx, y1); c.stroke(); }
  if (base === 1) { c.fillStyle = "#e9dcc4"; c.fillRect(x0 - 1, y0 - 3, x1 - x0 + 2, 3); }
  c.font = "10px system-ui"; c.fillStyle = "#b39c80";
  if (base > 1) c.fillText(String(base + capo), 1, y0 + dy * 0.7);
  else if (capo) c.fillText("C" + capo, 0, y0 + dy * 0.7);
  const fing = G.assignFingers(fr);
  for (let s = 0; s < 6; s++) {
    const x = x0 + s * dx, f = fr[s];
    if (f < 0) { c.fillStyle = "#e06a50"; c.fillText("×", x - 3, 12); }
    else if (f === 0) { c.beginPath(); c.arc(x, 9, 3.2, 0, 7); c.strokeStyle = "#e9dcc4"; c.stroke(); }
    else { const y = y0 + (f - base + 0.5) * dy; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fillStyle = "#e8a33d"; c.fill(); c.fillStyle = "#2a1505"; c.font = "bold 9px system-ui"; c.fillText(fing[s] || "", x - 2.6, y + 3.2); c.font = "10px system-ui"; }
  }
}
// Lleva un elemento a la vista desplazando SOLO su caja con scroll y SOLO en vertical, con suavidad.
// (scrollIntoView movía también la página entera: eran los «saltos» al cambiar de acorde.)
function keepVisible(el) {
  const box = el.closest(".chordcards, .bars, .ctable");
  if (!box || box.scrollHeight <= box.clientHeight) return;
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop, pad = 6;
  if (top < box.scrollTop + pad) box.scrollTo({ top: Math.max(0, top - pad), behavior: "smooth" });
  else if (top + el.offsetHeight > box.scrollTop + box.clientHeight - pad)
    box.scrollTo({ top: top + el.offsetHeight - box.clientHeight + pad, behavior: "smooth" });
}
function renderSequence() {
  const cards = $("chordCards"); cards.innerHTML = "";
  const seen = new Map();
  S.segs.forEach((s, i) => {
    if (s.root == null || !s.voicing) return;
    const key = s.label + "|" + s.voicing.frets.join(",");
    if (seen.has(key)) return;
    seen.set(key, i);
    const d = document.createElement("div"); d.className = "cc"; d.dataset.key = key;
    d.innerHTML = `<b>${s.es}</b><span>${s.en}</span><canvas width="96" height="92"></canvas><span title="${s.voicing.name}">${s.voicing.shape || s.voicing.name}</span>`;
    drawDiagram(d.querySelector("canvas"), s.voicing, s.voicing.capo || 0);
    d.onclick = () => seek(s.start);
    cards.appendChild(d);
  });
  const bars = $("bars"); bars.innerHTML = "";
  const db = S.downbeats.length ? S.downbeats.concat([duration()]) : [];
  for (let k = 0; k + 1 < db.length; k++) {
    const a = db[k], b = db[k + 1], names = [];
    for (const s of S.segs) {
      const ov = Math.min(b, s.end) - Math.max(a, s.start);
      if (ov > 0.2 * (b - a) || (ov > 0 && s.start >= a && s.end - s.start < b - a)) {
        const n = s.root == null ? "—" : s.verified ? s.es : `<span class="dq">${s.es}?</span>`;
        if (names[names.length - 1] !== n) names.push(n);
      }
    }
    const d = document.createElement("div"); d.className = "bar"; d.dataset.a = a; d.dataset.b = b;
    d.innerHTML = `<small>${k + 1}</small><span>${names.join(" · ")}</span>`;
    d.title = `Compás ${k + 1}: ${names.join(" · ").replace(/<[^>]+>/g, "")}`;
    d.onclick = () => seek(a);
    bars.appendChild(d);
  }
  $("seqInfo").textContent = `${seen.size} posturas · ${Math.max(0, db.length - 1)} compases`;
  const fl = S.data.key.flats;
  $("ctable").innerHTML = S.segs.map((s, i) => {
    if (s.root == null) return "";
    const pos = s.voicing ? (Math.min(...s.voicing.frets.filter(f => f > 0).concat([99])) === 99 ? "aire" : Math.min(...s.voicing.frets.filter(f => f > 0)) + (s.voicing.capo || 0)) : "—";
    return `<tr data-i="${i}"><td class="n">${i + 1}</td><td>${(fl ? ES_FLAT : ES_SHARP)[s.root]}</td><td>${QUAL_ES[s.quality] || s.quality}</td>` +
      `<td class="c">${s.verified ? s.es : `<span class="dq">${s.es}?</span>`}</td><td>${pos}</td><td>${fmt(s.start)}</td><td>${Math.round((s.conf || 0) * 100)}%</td></tr>`;
  }).join("");
}

// ---------------------------------------------------------------- línea de tiempo
const tl = $("timeline"), tctx = tl.getContext("2d");
const LANES = { ruler: [0, 18], chords: [18, 70], sug: [70, 118], rec: [118, 166], punteo: [166, 216], wave: [216, 278] };
function pY(p) {
  const [a, b] = LANES.punteo, lo = S.pRange[0] - 1, span = Math.max(8, S.pRange[1] - S.pRange[0] + 2);
  return b - 5 - (p - lo) / span * (b - a - 10);
}
const KCOL = { D: "#ffbe5a", U: "#7cd3ff", R: "#ff7a55", X: "#cfcfcf", P: "#c5e88a", N: "#9fe0ff", G: "#ffe39a" };
function tlSize() { const r = tl.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); if (tl.width !== Math.round(r.width * dpr)) { tl.width = Math.round(r.width * dpr); tl.height = Math.round(r.height * dpr); } return { w: r.width, h: r.height, dpr }; }
function drawGlyph(c, kind, x, yc, acc, alpha = 1) {
  const col = KCOL[kind] || "#fff", L = 8 + 16 * acc;
  c.globalAlpha = alpha; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.6;
  if (kind === "D" || kind === "U" || kind === "X" || kind === "R") {
    const d = kind === "U" ? -1 : 1, y0 = yc - d * L / 2, y1 = yc + d * L / 2;
    c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke();
    c.beginPath(); c.moveTo(x - 4, y1 - d * 5); c.lineTo(x, y1); c.lineTo(x + 4, y1 - d * 5); c.stroke();
    if (kind === "X") { c.beginPath(); c.moveTo(x - 4, yc - 4); c.lineTo(x + 4, yc + 4); c.moveTo(x + 4, yc - 4); c.lineTo(x - 4, yc + 4); c.stroke(); }
    if (kind === "R") { c.beginPath(); c.moveTo(x + 3, y0); c.lineTo(x + 3, y1); c.moveTo(x + 6, y0); c.lineTo(x + 6, y1); c.stroke(); }
  } else if (kind === "P") { c.font = "bold 13px system-ui"; c.fillText("p", x - 3, yc + 4); }
  else if (kind === "N") { c.beginPath(); c.arc(x, yc, 2 + 3 * acc, 0, 7); c.fill(); }
  else if (kind === "G") { c.font = "bold 12px system-ui"; c.fillText("G", x - 4, yc + 4); }
  c.globalAlpha = 1;
}
function drawTimeline() {
  const { w, h, dpr } = tlSize(), c = tctx;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = "#140e0a"; c.fillRect(0, 0, w, h);
  if (!S.data) { c.fillStyle = "#7d6a55"; c.font = "13px system-ui"; c.fillText("Carga una canción para ver sus acordes y su ritmo", 14, 40); return; }
  const t = now(), viewDur = w / S.pps;
  if (S.playing && (t > S.tlStart + viewDur * 0.82 || t < S.tlStart)) S.tlStart = Math.max(0, t - viewDur * 0.2);
  const X = tt => (tt - S.tlStart) * S.pps, T0 = S.tlStart, T1 = S.tlStart + viewDur;
  // carriles
  const laneNames = { chords: "Acordes", sug: "Ritmo sugerido (clon)", rec: "Mi grabación", punteo: "Punteo (clon)", wave: "Original" };
  for (const [k, [a, b]] of Object.entries(LANES)) {
    if (k === "ruler") continue;
    c.fillStyle = (k === "sug" && S.mode === "auto") || (k === "rec" && S.mode === "manual") ? "#1f1610" : "#18110c"; c.fillRect(0, a, w, b - a - 1);
  }
  // pulsos y compases
  for (let i = lowerBound(S.beats.map(x => ({ t: x })), T0); i < S.beats.length && S.beats[i] <= T1; i++) {
    const x = X(S.beats[i]); c.fillStyle = "rgba(255,230,200,0.06)"; c.fillRect(x, 18, 1, h - 18);
  }
  c.font = "10px system-ui";
  S.downbeats.forEach((d, k) => {
    if (d < T0 - 1 || d > T1) return;
    const x = X(d); c.fillStyle = "rgba(255,200,140,0.22)"; c.fillRect(x, 0, 1, h);
    c.fillStyle = "#a08a70"; c.fillText(String(k + 1), x + 3, 12);
  });
  // acordes
  const [ca, cb] = LANES.chords, ci = segIndexAt(t);
  S.segs.forEach((s, i) => {
    if (s.end < T0 || s.start > T1) return;
    const x0 = X(s.start), x1 = X(s.end);
    if (s.root == null) { c.fillStyle = "#1c1510"; c.fillRect(x0, ca + 4, x1 - x0 - 2, cb - ca - 8); return; }
    c.fillStyle = `hsl(${s.root * 30},${s.verified ? 42 : 12}%,${i === ci ? 36 : 25}%)`;
    c.fillRect(x0, ca + 4, x1 - x0 - 2, cb - ca - 8);
    if (!s.verified) { c.save(); c.setLineDash([4, 3]); c.strokeStyle = "#a08a70"; c.strokeRect(x0 + 0.5, ca + 4.5, x1 - x0 - 3, cb - ca - 9); c.restore(); }
    if (i === ci) { c.strokeStyle = "#ffcf7a"; c.lineWidth = 1.5; c.strokeRect(x0 + 0.5, ca + 4.5, x1 - x0 - 3, cb - ca - 9); }
    c.save(); c.beginPath(); c.rect(x0, ca, x1 - x0 - 4, cb - ca); c.clip();
    c.fillStyle = "#f6ead6"; c.font = "600 15px Georgia,serif"; c.fillText(s.es + (s.verified ? "" : " ?"), x0 + 6, ca + 25);
    c.fillStyle = "rgba(240,220,190,.6)"; c.font = "10px system-ui"; c.fillText(s.en, x0 + 6, ca + 40);
    c.restore();
  });
  // golpes
  const lanesEv = [["sug", S.sug], ["rec", S.take ? S.rec.concat(S.take) : S.rec]];
  for (const [k, evs] of lanesEv) {
    const [a, b] = LANES[k], yc = (a + b) / 2;
    for (let i = lowerBound(evs, T0 - 0.1); i < evs.length && evs[i].t <= T1; i++) {
      const e = evs[i];
      const quiet = k === "sug" && S.pQuiet && S.sugF && inPunteo(e.t);
      drawGlyph(c, e.kind, X(e.t), yc, e.acc ?? 0.7, quiet ? 0.15 : e.chord_ok === false && "DURX".includes(e.kind) ? 0.3 : 1);
    }
  }
  // punteo: tramos y notas (altura = tono, largo = lo que dura, brillo = fuerza)
  if (S.punteo) {
    const [a, b] = LANES.punteo, on = partOn("p") && !S.mute.p;
    for (const r of S.punteo.regions) {
      if (r.end < T0 || r.start > T1) continue;
      c.fillStyle = on ? "rgba(127,196,106,0.13)" : "rgba(127,196,106,0.05)"; c.fillRect(X(r.start), a + 2, X(r.end) - X(r.start), b - a - 4);
      c.fillStyle = "rgba(127,196,106,0.6)"; c.fillRect(X(r.start), a + 2, 1.5, b - a - 4);
    }
    const ph = S.pHits, py = pY;
    for (let i = lowerBound(ph, T0 - 4); i < ph.length && ph[i].t <= T1; i++) {
      const hh = ph[i]; if (hh.t + hh.dur < T0) continue;
      c.fillStyle = `rgba(${on ? "170,235,140" : "120,140,110"},${0.35 + 0.65 * hh.vel})`;
      c.fillRect(X(hh.t), py(hh.pitch) - 1.5, Math.max(2, hh.dur * S.pps), 3);
    }
  }
  // forma de onda
  if (S.peaks) {
    const [a, b] = LANES.wave, mid = (a + b) / 2, amp = (b - a) / 2 - 3;
    c.fillStyle = "rgba(108,198,240,0.55)";
    for (let x = 0; x < w; x++) {
      const i0 = Math.floor((T0 + x / S.pps) * 200), i1 = Math.max(i0 + 1, Math.floor((T0 + (x + 1) / S.pps) * 200));
      let m = 0; for (let i = i0; i < i1 && i < S.peaks.length; i++) if (i >= 0 && S.peaks[i] > m) m = S.peaks[i];
      c.fillRect(x, mid - m * amp, 1, Math.max(1, 2 * m * amp));
    }
  }
  c.font = "11px system-ui"; c.fillStyle = "rgba(255,235,210,0.45)";
  for (const [k, n] of Object.entries(laneNames)) c.fillText(n, w - c.measureText(n).width - 8, LANES[k][1] - 6);
  // marca bajo el ratón (clic derecho para eliminarla)
  if (S.hover) {
    const hv = S.hover, x = X(hv.t);
    c.save(); c.strokeStyle = "#ff6b5a"; c.lineWidth = 1.5; c.setLineDash([3, 2]);
    if (hv.lane === "punteo") c.strokeRect(x - 3, pY(hv.item.pitch) - 5, Math.max(8, hv.item.dur * S.pps) + 6, 10);
    else { const [a, b] = LANES[hv.lane]; c.strokeRect(x - 9, a + 4, 18, b - a - 8); }
    c.restore();
  }
  // selección y cursor
  if (S.sel) { c.fillStyle = S.loop ? "rgba(232,163,61,0.22)" : "rgba(232,163,61,0.13)"; c.fillRect(X(S.sel.a), 18, X(S.sel.b) - X(S.sel.a), h); c.fillStyle = "#e8a33d"; c.fillRect(X(S.sel.a), 18, 1.5, h); c.fillRect(X(S.sel.b), 18, 1.5, h); }
  if (S.recording) { c.fillStyle = "rgba(200,67,43,0.15)"; c.fillRect(X(S.recStart), LANES.rec[0], X(t) - X(S.recStart), LANES.rec[1] - LANES.rec[0]); }
  // línea guía bajo el ratón, con su tiempo
  if (S.mouseT != null && !(tlDrag && tlDrag.scrub)) {
    const gx = X(S.mouseT);
    c.save(); c.strokeStyle = "rgba(255,255,255,0.45)"; c.lineWidth = 1; c.setLineDash([4, 3]);
    c.beginPath(); c.moveTo(gx + 0.5, 18); c.lineTo(gx + 0.5, h); c.stroke(); c.restore();
    const lbl = fmt(S.mouseT), lw = c.measureText(lbl).width + 10, lx = Math.min(Math.max(0, gx - lw / 2), w - lw);
    c.fillStyle = "rgba(240,240,240,0.92)"; c.fillRect(lx, 2, lw, 14);
    c.fillStyle = "#15161a"; c.font = "10px system-ui"; c.fillText(lbl, lx + 5, 12.5);
  }
  // cursor de reproducción con asa arrastrable
  const px = X(t);
  c.fillStyle = "#ff5a3c"; c.fillRect(px - 1, 0, 2, h);
  c.beginPath(); c.moveTo(px - 7, 0); c.lineTo(px + 7, 0); c.lineTo(px + 7, 9); c.lineTo(px, 16); c.lineTo(px - 7, 9); c.closePath(); c.fill();
  if (tlDrag && tlDrag.scrub) {
    const lbl = fmt(t), lw = c.measureText(lbl).width + 10, lx = Math.min(Math.max(0, px + 10), w - lw);
    c.fillStyle = "#ff5a3c"; c.fillRect(lx, 2, lw, 14); c.fillStyle = "#fff"; c.font = "bold 10px system-ui"; c.fillText(lbl, lx + 5, 12.5);
  }
}
let tlDrag = null;
// ---------------------------------------------------------------- borrar marcas de la línea de tiempo
const KNAME = { D: "golpe abajo", U: "golpe arriba", R: "rasgueado", X: "apagado", P: "pulgar", N: "punteo", G: "golpe" };
function hitTest(x, y) {
  const t = S.tlStart + x / S.pps, tol = 7 / S.pps;
  const lane = ["sug", "rec", "punteo"].find(k => y >= LANES[k][0] && y < LANES[k][1]);
  if (!lane) return null;
  if (lane === "punteo") {
    let best = null;
    for (let i = Math.max(0, lowerBound(S.pHits, t - 4)); i < S.pHits.length && S.pHits[i].t <= t + tol; i++) {
      const h = S.pHits[i], dy = Math.abs(pY(h.pitch) - y);
      if (dy > 7 || t < h.t - tol || t > h.t + Math.max(h.dur, tol)) continue;
      const d = dy + Math.abs(t - h.t) * S.pps * 0.3;
      if (!best || d < best.d) best = { d, lane, t: h.t, item: h };
    }
    return best;
  }
  const evs = lane === "sug" ? S.sug : S.rec;
  let best = null;
  for (let i = lowerBound(evs, t - tol); i < evs.length && evs[i].t <= t + tol; i++) {
    const d = Math.abs(evs[i].t - t);
    if (!best || d < best.d) best = { d, lane, t: evs[i].t, item: evs[i] };
  }
  return best;
}
function deleteMarks(lane, items) {
  if (!items.length) return;
  pushUndo(items.length === 1 ? "borrar una marca" : `borrar ${items.length} marcas`);
  if (lane === "rec") { const set = new Set(items); S.rec = S.rec.filter(e => !set.has(e)); }
  else if (lane === "sug") { items.forEach(e => S.del.sug.add(sKey(e))); }
  else items.forEach(h => S.del.p.add(nKey(h.src)));
  applyDeletions(); S.hover = null; saveLocal(); updateSelInfo();
  toast(items.length === 1 ? "Marca eliminada (⌘/Ctrl+Z para deshacer)" : `${items.length} marcas eliminadas (⌘/Ctrl+Z para deshacer)`);
}
const ctxMenu = document.createElement("div"); ctxMenu.className = "ctxmenu"; document.body.appendChild(ctxMenu);
const closeCtx = () => ctxMenu.style.display = "none";
document.addEventListener("pointerdown", e => { if (!ctxMenu.contains(e.target)) closeCtx(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeCtx(); });
window.addEventListener("scroll", closeCtx, true);
tl.addEventListener("contextmenu", e => {
  e.preventDefault();
  if (!S.data) return;
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, t = S.tlStart + x / S.pps;
  const hit = hitTest(x, y);
  const lane = hit ? hit.lane : ["sug", "rec", "punteo"].find(k => y >= LANES[k][0] && y < LANES[k][1]);
  const laneName = { sug: "del ritmo sugerido", rec: "de mi grabación", punteo: "del punteo" }[lane];
  const opts = [];
  if (hit) {
    const what = hit.lane === "punteo" ? `nota ${(S.data.key.flats ? ES_FLAT : ES_SHARP)[hit.item.pitch % 12]}${Math.floor(hit.item.pitch / 12) - 1}` : KNAME[hit.item.kind] || "marca";
    opts.push([`✕ Eliminar ${what} · ${fmt(hit.t)}`, () => deleteMarks(hit.lane, [hit.item])]);
  }
  if (lane && S.sel && t >= S.sel.a && t <= S.sel.b) {
    const inSel = lane === "punteo" ? S.pHits.filter(h => h.t >= S.sel.a && h.t < S.sel.b)
      : (lane === "sug" ? S.sug : S.rec).filter(ev => ev.t >= S.sel.a && ev.t < S.sel.b);
    if (inSel.length) opts.push([`✕ Eliminar las ${inSel.length} marcas ${laneName} en la selección`, () => deleteMarks(lane, inSel)]);
  }
  if (lane && lane !== "rec" && (lane === "sug" ? S.del.sug.size : S.del.p.size)) {
    opts.push([`↺ Recuperar todas las marcas borradas ${laneName}`, () => { pushUndo("recuperar marcas"); if (lane === "sug") S.del.sug.clear(); else S.del.p.clear(); applyDeletions(); saveLocal(); toast("Marcas recuperadas"); }]);
  }
  if (!opts.length) { closeCtx(); return; }
  ctxMenu.innerHTML = opts.map(([l], i) => `<button data-i="${i}">${l}</button>`).join("");
  ctxMenu.querySelectorAll("button").forEach(b => b.onclick = () => { closeCtx(); opts[+b.dataset.i][1](); });
  ctxMenu.style.display = "block";
  const mw = ctxMenu.offsetWidth, mh = ctxMenu.offsetHeight;
  ctxMenu.style.left = Math.min(e.clientX, innerWidth - mw - 8) + "px";
  ctxMenu.style.top = Math.min(e.clientY, innerHeight - mh - 8) + "px";
});
// zona para arrastrar el cursor de reproducción: la regla de arriba o el propio cursor rojo
const scrubZone = (x, y) => y < LANES.chords[0] + 2 || Math.abs(x - (now() - S.tlStart) * S.pps) <= 6;
tl.addEventListener("pointermove", e => {
  if (!S.data) return;
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  S.mouseT = clamp(S.tlStart + x / S.pps, 0, duration());
  if (tlDrag) return;
  S.hover = hitTest(x, y);
  const chords = y >= LANES.chords[0] && y < LANES.chords[1];
  tl.style.cursor = S.hover || chords ? "pointer" : "ew-resize";
  tl.title = S.hover ? "Clic derecho (o Supr) para eliminar esta marca"
    : scrubZone(x, y) ? "Arrastra para mover el cursor de reproducción" : "Clic: reproducir desde aquí · arrastrar: seleccionar";
});
tl.addEventListener("pointerleave", () => { S.hover = null; if (!tlDrag) S.mouseT = null; });
function scrubTo(t) {
  S.pos = clamp(t, 0, duration());
  if (S.video) $("video").currentTime = S.pos;
}
document.addEventListener("keydown", e => {
  if ((e.key === "Delete" || e.key === "Backspace") && S.hover && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    e.preventDefault(); deleteMarks(S.hover.lane, [S.hover.item]);
  }
});
tl.addEventListener("pointerdown", e => {
  if (!S.data || e.button !== 0) return;
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, t = S.tlStart + x / S.pps;
  if (scrubZone(x, y)) {                       // arrastrar el cursor: adelante y atrás
    tlDrag = { scrub: true, was: S.playing };
    if (S.playing) pause();
    scrubTo(t);
    tl.setPointerCapture(e.pointerId);
    return;
  }
  if (y >= LANES.chords[0] && y < LANES.chords[1]) { const i = segIndexAt(t); seek(Math.max(0, S.segs[i] ? S.segs[i].start : t)); if (i >= 0) openPop(i, e.clientX, e.clientY); return; }
  tlDrag = { x, t };
  tl.setPointerCapture(e.pointerId);
});
tl.addEventListener("pointermove", e => {
  if (!tlDrag) return;
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left, t = S.tlStart + x / S.pps;
  if (tlDrag.scrub) {
    // al llegar al borde, la vista se desplaza sola
    if (x > r.width - 24) S.tlStart += 6 / S.pps * (1 + (x - r.width + 24) / 4);
    else if (x < 24) S.tlStart = Math.max(0, S.tlStart - 6 / S.pps * (1 + (24 - x) / 4));
    scrubTo(S.tlStart + clamp(x, 0, r.width) / S.pps);
    return;
  }
  if (Math.abs(x - tlDrag.x) > 4) S.sel = { a: Math.min(tlDrag.t, t), b: Math.max(tlDrag.t, t) };
});
tl.addEventListener("pointerup", e => {
  if (!tlDrag) return;
  if (tlDrag.scrub) { const was = tlDrag.was; tlDrag = null; if (was) play(); return; }
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left;
  if (Math.abs(x - tlDrag.x) <= 4) seek(tlDrag.t);
  else updateSelInfo();
  tlDrag = null;
});
tl.addEventListener("wheel", e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) { const r = tl.getBoundingClientRect(), tx = S.tlStart + (e.clientX - r.left) / S.pps; S.pps = clamp(S.pps * Math.exp(-e.deltaY * 0.003), 20, 400); S.tlStart = Math.max(0, tx - (e.clientX - r.left) / S.pps); $("zoom").value = S.pps; }
  else S.tlStart = Math.max(0, S.tlStart + (e.deltaX + e.deltaY) / S.pps);
}, { passive: false });
$("zoom").oninput = () => S.pps = +$("zoom").value;
function updateSelInfo() {
  if (!S.sel) return;
  const nb = timeToBeat(S.sel.b) - timeToBeat(S.sel.a);
  const ns = S.sug.filter(e => e.t >= S.sel.a && e.t < S.sel.b).length, nr = S.rec.filter(e => e.t >= S.sel.a && e.t < S.sel.b).length;
  $("selInfo").innerHTML = `Selección <b>${fmt(S.sel.a)} – ${fmt(S.sel.b)}</b> · ${nb.toFixed(1)} pulsos · ${ns} golpes sugeridos, ${nr} grabados`;
}

// ---------------------------------------------------------------- exportación
async function pickFolder() {
  const r = await (await fetch("/api/pick_folder", { method: "POST" })).json();
  if (r.folder) { S.folder = r.folder; $("folder").textContent = r.folder; }
  return S.folder;
}
$("pickFolder").onclick = pickFolder;
function exportEvents() {
  const evs = activeEvents();
  if (!evs.length) { toast(S.mode === "manual" ? "Tu pista está vacía: graba o copia el ritmo sugerido" : "No hay golpes"); return null; }
  return evs;
}
function allHits(evs) { const out = []; for (const e of evs) out.push(...expandEvent(e, chordAt)); return out.sort((a, b) => a.t - b.t); }
const baseName = () => (S.meta ? S.meta.name : "guitarra") + (S.mode === "auto" ? " - clon" : " - mi toque");
async function render(withGuitar, withOrig, withPunteo = false) {
  const evs = withGuitar ? exportEvents() : [];
  if (withGuitar && !evs) return null;
  withPunteo = withPunteo && S.pHits.length > 0;
  if (!S.origBuffer && S.pendingOpen) { $("exportMsg").textContent = "Cargando la canción…"; await S.pendingOpen(); }
  if (!S.origBuffer) { toast("La canción aún no está cargada"); return null; }
  while (!inst.ready) { $("exportMsg").textContent = "Cargando las muestras de guitarra…"; await new Promise(r => setTimeout(r, 300)); }
  const len = Math.ceil((duration() + 3) * 44100);
  const oc = new OfflineAudioContext(2, len, 44100);
  const ch = new Chain(oc, inst, { room: S.room });
  const anySolo = S.solo.g || S.solo.o || S.solo.p, on = k => !S.mute[k] && (!anySolo || S.solo[k]);
  ch.gBus.gain.value = withOrig ? (on("g") ? S.vol.g : 0) : 1;
  ch.pBus.gain.value = withOrig ? (on("p") ? S.vol.p : 0) : 1;
  ch.oBus.gain.value = withOrig && on("o") ? S.vol.o : 0;
  ch.master.gain.value = withOrig ? S.vol.m : 0.95;
  if (withOrig) { const s = oc.createBufferSource(); s.buffer = S.origBuffer; s.connect(ch.oBus); s.start(0); }
  if (withGuitar) {
    const msg = $("exportMsg");
    const [L, R] = await mixHits(allHits(evs), inst, 44100, len, p => msg.textContent = `Generando la guitarra… ${Math.round(p * 100)} %`);
    const gb = oc.createBuffer(2, len, 44100); gb.copyToChannel(L, 0); gb.copyToChannel(R, 1);
    const gs = oc.createBufferSource(); gs.buffer = gb; gs.connect(ch.gIn); gs.start(0);
  }
  if (withPunteo) {
    const msg = $("exportMsg");
    const [L, R] = await mixHits(S.pHits, inst, 44100, len, p => msg.textContent = `Generando el punteo… ${Math.round(p * 100)} %`);
    const pb = oc.createBuffer(2, len, 44100); pb.copyToChannel(L, 0); pb.copyToChannel(R, 1);
    const ps = oc.createBufferSource(); ps.buffer = pb; ps.connect(ch.pIn); ps.start(0);
  }
  $("exportMsg").textContent = withOrig ? "Mezclando con el original…" : "Aplicando la sala…";
  const buf = await oc.startRendering();
  $("exportMsg").textContent = "Codificando el WAV…";
  await new Promise(r => setTimeout(r, 0));
  return encodeWav(exactLength(buf), 24, !withOrig);
}
function trimTail(buf) {
  let end = buf.length; const d = buf.getChannelData(0);
  while (end > 44100 * (duration() + 0.2) && Math.abs(d[end - 1]) < 1e-4) end--;
  if (end === buf.length) return buf;
  const out = new AudioBuffer({ length: end, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(0, end), c);
  return out;
}
function midiBlob() {
  const evs = exportEvents(); if (!evs) return null;
  const chords = S.segs.filter(s => s.root != null).map(s => ({ start: s.start, name: `${s.es} (${s.en})` }));
  return buildMidi(allHits(evs), chords, S.data.tempo, S.data.meter, baseName());
}
async function save(files, mp3Keys = [], dropWav = []) {
  if (!S.folder && !(await pickFolder())) return;
  const fd = new FormData(); fd.append("folder", S.folder); fd.append("mp3", mp3Keys.join(","));
  for (const [k, blob, name] of files) { fd.append(k, blob, name); fd.append(`keep_${k}`, dropWav.includes(k) ? "0" : "1"); }
  $("exportMsg").textContent = "Guardando…";
  const r = await (await fetch("/api/save", { method: "POST", body: fd })).json();
  if (r.error) { $("exportMsg").textContent = r.error; return; }
  $("exportMsg").innerHTML = "Guardado: " + r.saved.map(p => `<a href="#" data-p="${p}" style="color:var(--amber2)">${p.split("/").pop()}</a>`).join(", ");
  toast(`Guardado en ${S.folder}`);
}
$("exportMsg").onclick = e => { const a = e.target.closest("a"); if (a) { e.preventDefault(); fetch("/api/reveal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: a.dataset.p }) }); } };
let exporting = false;
const EXP_BTNS = ["expMidi", "expGwav", "expGmp3", "expMwav", "expMmp3", "expAll", "expPmidi", "expPwav", "expPmp3"];
const guard = fn => async () => {
  if (!S.data) return toast("Carga primero una canción");
  if (exporting) return toast("Ya hay una exportación en marcha");
  exporting = true; EXP_BTNS.forEach(id => $(id).disabled = true);
  const t0 = performance.now();
  try { await fn(); } catch (e) { console.error(e); $("exportMsg").textContent = "Error: " + e.message; toast("Error: " + e.message); }
  finally { exporting = false; EXP_BTNS.forEach(id => $(id).disabled = false); console.log("exportación", Math.round(performance.now() - t0), "ms"); }
};
// ---- punteo: la pista entera o un archivo por tramo; del clon (notas limpias) o del original recortado
const pName = () => (S.meta ? S.meta.name : "guitarra") + " - punteo";
function needPunteo() {
  if (!S.punteo) { toast("Todavía se está buscando el punteo…"); return false; }
  if (!S.pHits.length) { toast("En esta canción no hay tramos de sólo punteo"); return false; }
  return true;
}
function sliceBuf(buf, a, b) {
  const sr = buf.sampleRate, i0 = Math.max(0, Math.floor(a * sr)), i1 = Math.min(buf.length, Math.ceil(b * sr)), n = Math.max(1, i1 - i0);
  const out = new AudioBuffer({ length: n, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
  const f = Math.min(Math.floor(0.004 * sr), n >> 1);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c).slice(i0, i1);
    for (let k = 0; k < f; k++) { d[k] *= k / f; d[n - 1 - k] *= k / f; }
    out.copyToChannel(d, c);
  }
  return out;
}
async function punteoBuffer(source) {
  if (!S.origBuffer && S.pendingOpen) { $("exportMsg").textContent = "Cargando la canción…"; await S.pendingOpen(); }
  if (source === "orig") {
    // el original sólo donde hay punteo (fundidos cortos en los bordes)
    const b = S.origBuffer, sr = b.sampleRate, out = new AudioBuffer({ length: b.length, numberOfChannels: b.numberOfChannels, sampleRate: sr });
    const gate = new Float32Array(b.length);
    for (const r of S.punteo.regions) {
      const a = Math.floor((r.start - 0.015) * sr), z = Math.floor(r.end * sr), fi = Math.floor(0.015 * sr), fo = Math.floor(0.12 * sr);
      for (let i = Math.max(0, a); i < Math.min(b.length, z + fo); i++) gate[i] = Math.max(gate[i], i < a + fi ? (i - a) / fi : i < z ? 1 : 1 - (i - z) / fo);
    }
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c).slice(); for (let i = 0; i < d.length; i++) d[i] *= gate[i]; out.copyToChannel(d, c); }
    return out;
  }
  while (!inst.ready) { $("exportMsg").textContent = "Cargando las muestras de guitarra…"; await new Promise(r => setTimeout(r, 300)); }
  const len = Math.ceil((duration() + 3) * 44100), oc = new OfflineAudioContext(2, len, 44100);
  const ch = new Chain(oc, inst, { room: S.room });
  ch.gBus.gain.value = 0; ch.oBus.gain.value = 0; ch.pBus.gain.value = 1; ch.master.gain.value = 0.95;
  const msg = $("exportMsg");
  const [L, R] = await mixHits(S.pHits, inst, 44100, len, p => msg.textContent = `Generando el punteo… ${Math.round(p * 100)} %`);
  const pb = oc.createBuffer(2, len, 44100); pb.copyToChannel(L, 0); pb.copyToChannel(R, 1);
  const ps = oc.createBufferSource(); ps.buffer = pb; ps.connect(ch.pIn); ps.start(0);
  msg.textContent = "Aplicando la sala…";
  return exactLength(await oc.startRendering());
}
// mismo largo que el original, muestra a muestra (si la última nota sigue sonando, fundido de 30 ms)
function exactLength(buf) {
  const n = S.origBuffer.length, sr = buf.sampleRate;
  const out = new AudioBuffer({ length: n, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
  const f = Math.min(n, Math.floor(0.03 * sr));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c).slice(0, n);
    for (let k = 0; k < f; k++) d[n - 1 - k] *= k / f;
    out.copyToChannel(d, c);
  }
  return out;
}
async function punteoAudioFiles() {
  const pieces = $("pPieces").value === "pieces", src = $("pSource").value, clone = src === "clone";
  const buf = await punteoBuffer(src), tag = clone ? "" : " (original)";
  $("exportMsg").textContent = "Codificando…"; await new Promise(r => setTimeout(r, 0));
  if (!pieces) return [["punteo", encodeWav(buf, 24, clone), pName() + tag + ".wav"]];
  return S.punteo.regions.map((r, i) => [`punteo${i + 1}`,
    encodeWav(sliceBuf(buf, Math.max(0, r.start - 0.03), r.end + (clone ? 0.9 : 0.12)), 24, clone),
    `${pName()} ${String(i + 1).padStart(2, "0")} - ${fmtFile(r.start)}${tag}.wav`]);
}
function punteoMidiFiles() {
  const regs = S.punteo.regions, bpm = S.data.tempo, meter = S.data.meter;
  if ($("pPieces").value !== "pieces") {
    const marks = regs.map((r, i) => ({ start: r.start, name: `Punteo ${i + 1}` }));
    marks.push({ start: duration(), name: "Fin" });          // el MIDI dura lo mismo que la canción
    return [["punteomidi", buildMidi(S.pHits.map(h => ({ ...h })), marks, bpm, meter, pName()), pName() + ".mid"]];
  }
  return regs.map((r, i) => {
    const hs = S.pHits.filter(h => h.t >= r.start - 0.03 && h.t < r.end).map(h => ({ ...h, t: h.t - r.start + 0.02 }));
    return [`punteomidi${i + 1}`, buildMidi(hs, [], bpm, meter, `${pName()} ${i + 1}`), `${pName()} ${String(i + 1).padStart(2, "0")} - ${fmtFile(r.start)}.mid`];
  });
}
$("expPmidi").onclick = guard(async () => { if (needPunteo()) await save(punteoMidiFiles()); });
$("expPwav").onclick = guard(async () => { if (!needPunteo()) return; await save(await punteoAudioFiles()); });
$("expPmp3").onclick = guard(async () => { if (!needPunteo()) return; const f = await punteoAudioFiles(), k = f.map(x => x[0]); await save(f, k, k); });

$("expMidi").onclick = guard(async () => { const b = midiBlob(); if (b) await save([["midi", b, baseName() + ".mid"]]); });
$("expGwav").onclick = guard(async () => { const b = await render(true, false); if (b) await save([["guitarra", b, baseName() + " (guitarra).wav"]]); });
$("expGmp3").onclick = guard(async () => { const b = await render(true, false); if (b) await save([["guitarra", b, baseName() + " (guitarra).wav"]], ["guitarra"], ["guitarra"]); });
const mix = () => render(S.part !== "punteo", true, S.part !== "ritmica");
$("expMwav").onclick = guard(async () => { const b = await mix(); if (b) await save([["mezcla", b, baseName() + " (mezcla).wav"]]); });
$("expMmp3").onclick = guard(async () => { const b = await mix(); if (b) await save([["mezcla", b, baseName() + " (mezcla).wav"]], ["mezcla"], ["mezcla"]); });
$("expAll").onclick = guard(async () => {
  const files = [], mp3 = [];
  if (S.part !== "punteo") {
    const m = midiBlob(); if (!m) return;
    files.push(["midi", m, baseName() + ".mid"], ["guitarra", await render(true, false), baseName() + " (guitarra).wav"]); mp3.push("guitarra");
  }
  if (S.part !== "ritmica" && S.pHits.length) {
    files.push(...punteoMidiFiles());
    for (const f of await punteoAudioFiles()) { files.push(f); mp3.push(f[0]); }
  } else if (S.part === "punteo") { needPunteo(); return; }
  const x = await mix(); if (x) { files.push(["mezcla", x, baseName() + " (mezcla).wav"]); mp3.push("mezcla"); }
  await save(files, mp3);
});

// ---------------------------------------------------------------- controles
$("btnPlay").onclick = () => S.playing ? pause() : play();
$("btnStop").onclick = () => { pause(); seek(0); };
$("btnStart").onclick = () => seek(S.sel ? S.sel.a : 0);
$("btnRec").onclick = toggleRec;
$("btnLoop").onclick = () => { if (!S.sel) return toast("Selecciona antes una zona en la línea de tiempo"); S.loop = !S.loop; $("btnLoop").classList.toggle("on", S.loop); };
function setMode(m) {
  const was = S.playing; if (was) pause();
  S.mode = m; document.querySelectorAll("#modeSeg button").forEach(b => b.classList.toggle("on", b.dataset.m === m));
  $("hint").style.opacity = m === "manual" ? 1 : 0.55;
  if (was) play();
}
document.querySelectorAll("#modeSeg button").forEach(b => b.onclick = () => setMode(b.dataset.m));
document.querySelectorAll("#touchSeg button").forEach(b => b.onclick = () => { S.touch = b.dataset.t; document.querySelectorAll("#touchSeg button").forEach(x => x.classList.toggle("on", x === b)); });
document.querySelectorAll("#recSeg button").forEach(b => b.onclick = () => { S.recMode = b.dataset.r; document.querySelectorAll("#recSeg button").forEach(x => x.classList.toggle("on", x === b)); });
[["volG", "g"], ["volO", "o"], ["volM", "m"], ["volP", "p"]].forEach(([id, k]) => $(id).oninput = () => { S.vol[k] = +$(id).value; applyGains(); });
document.querySelectorAll("[data-mute]").forEach(b => b.onclick = () => { const k = b.dataset.mute; S.mute[k] = !S.mute[k]; b.classList.toggle("on", S.mute[k]); applyGains(); });
document.querySelectorAll("[data-solo]").forEach(b => b.onclick = () => { const k = b.dataset.solo; S.solo[k] = !S.solo[k]; b.classList.toggle("on", S.solo[k]); applyGains(); });
$("loopFill").onclick = () => loopRepeat(null);
$("loopTimes").onclick = () => loopRepeat(Math.max(1, +$("loopN").value));
$("patApply").onclick = () => applyPattern(false);
$("patAll").onclick = () => applyPattern(true);
$("copySug").onclick = () => { if (!S.sug.length) return; pushUndo("copiar el ritmo sugerido"); S.rec = JSON.parse(JSON.stringify(S.sug)); saveLocal(); toast("El ritmo sugerido está ahora en tu pista: edítalo, haz bucles o graba encima"); };
$("quant").onclick = quantize;
$("undo").onclick = doUndo;
$("clearRec").onclick = () => { if (!S.rec.length) return; pushUndo("borrar mi pista"); S.rec = []; saveLocal(); toast("Pista borrada (puedes deshacer)"); };

// ---------------------------------------------------------------- bucle de dibujo
let lastSeg = -2, lastBeat = -1, lastBar = -1;
function frame() {
  requestAnimationFrame(frame);
  schedule();
  const pt = performance.now() / 1000;
  if (ctx) {
    const cn = ctx.currentTime;
    while (visQ.length && visQ[0].at <= cn) {
      const q = visQ.shift();
      if (q.fx) guitar.strokeFx(q.fx.kind, q.fx.dir, q.fx.acc, pt, q.fx.len);
      else if (!q.h.golpe) { guitar.pluck(q.h.s, q.h.vel, pt, q.h.muted); if (q.h.kind === "N" || q.h.kind === "P") guitar.flashNote(q.h.s, q.h.fret, pt); }
    }
    visQ.sort((a, b) => a.at - b.at);
  }
  if (S.data) {
    const t = now(), i = segIndexAt(t), s = S.segs[i];
    let nxt = null;
    for (let k = i + 1; k < S.segs.length; k++) if (S.segs[k].root != null) { nxt = S.segs[k]; break; }
    const ibi = S.data.tempo ? 60 / S.data.tempo : 0.5;
    const ghost = nxt && nxt.start - t < 2.2 * ibi ? nxt.voicing : null;
    guitar.setChord(s && s.root != null ? s.voicing : null, s && s.voicing ? s.voicing.capo : S.capo, ghost);
    let prv = null;
    for (let k = i - 1; k >= 0; k--) if (S.segs[k].root != null) { prv = S.segs[k]; break; }
    const nb = nxt ? Math.max(0, timeToBeat(nxt.start) - timeToBeat(t)) : 0;
    guitar.state.seq = { prev: prv && prv.es, cur: s ? (s.root == null ? "—" : s.es + (s.verified ? "" : " ?")) : "—", next: nxt && nxt.es, nextIn: nxt ? `en ${nb.toFixed(nb < 4 ? 1 : 0)} pulsos` : "" };
    if (i !== lastSeg) {
      lastSeg = i;
      const el = $("nowChord");
      el.className = "now" + (s && !s.verified ? " doubt" : "");
      el.innerHTML = s ? `${s.es}${s.root != null && !s.verified ? " ?" : ""}<small>${s.root == null ? "sin acorde" : (s.en + " · " + (s.voicing ? s.voicing.name : "") + (s.verified ? "" : " · dudoso, no suena en automático"))}</small>` : "—";
      document.querySelectorAll("#ctable tr").forEach(tr => { const on = +tr.dataset.i === i; tr.classList.toggle("cur", on); if (on && S.playing) keepVisible(tr); });
      document.querySelectorAll(".cc").forEach(c => { const on = !!(s && s.voicing) && c.dataset.key === s.label + "|" + s.voicing.frets.join(","); c.classList.toggle("cur", on); if (on && S.playing) keepVisible(c); });
    }
    if (nxt) {
      const beatsLeft = Math.max(0, timeToBeat(nxt.start) - timeToBeat(t));
      $("nextChord").innerHTML = `Siguiente <b>${nxt.es}</b> en ${beatsLeft.toFixed(beatsLeft < 4 ? 1 : 0)} pulsos`;
    } else $("nextChord").textContent = "";
    const meter = S.data.meter || 4, bi = Math.floor(timeToBeat(t) + 1e-3);
    if (bi !== lastBeat) {
      lastBeat = bi;
      const d0 = S.downbeats.length ? Math.round(timeToBeat(S.downbeats[0])) : 0;
      const ph = ((bi - d0) % meter + meter) % meter;
      $("beats").innerHTML = Array.from({ length: meter }, (_, k) => `<i class="${k === ph ? "on" : ""}${k === 0 ? " first" : ""}"></i>`).join("");
      const bar = S.downbeats.filter(d => d <= t + 1e-3).length - 1;
      if (bar !== lastBar) { lastBar = bar; document.querySelectorAll(".bar").forEach((b, k) => { b.classList.toggle("cur", k === bar); if (k === bar && S.playing) keepVisible(b); }); }
    }
    $("time").textContent = `${fmt(t)} / ${fmt(duration())}`;
    if (S.video && S.playing) { const v = $("video"); if (Math.abs(v.currentTime - t) > 0.15) v.currentTime = t; }
  }
  guitar.draw(pt);
  drawTimeline();
}

// ---------------------------------------------------------------- arranque
(async function init() {
  try {
    const cfg = await (await fetch("/api/config")).json();
    S.folder = cfg.last_folder || ""; $("folder").textContent = S.folder || "—";
    if (!cfg.samples) instStatus = "sin muestras: sonido sintetizado";
  } catch (e) {}
  renderChips(); refreshRecent(); setPart(S.part);
  document.addEventListener("pointerdown", ensureAudio, { once: true });
  document.addEventListener("keydown", ensureAudio, { once: true });
  const lastId = localStorage.getItem("grs:last");
  if (lastId) {
    try {
      const r = await (await fetch(`/api/job/${lastId}`)).json();
      if (r.status === "done") { await openSessionDeferred(lastId, r.result, r.meta); }
    } catch (e) {}
  }
  requestAnimationFrame(frame);
})();
// el audio no puede arrancar sin un gesto: se prepara la sesión y se decodifica al primer clic
async function openSessionDeferred(id, data, meta) {
  let opening = null;
  const go = () => opening || (opening = openSession(id, data, meta).finally(() => { S.pendingOpen = null; }));
  S.pendingOpen = go;
  S.data = data; S.segs = data.segments; S.beats = data.beats; S.downbeats = data.downbeats; S.sug = data.strokes.slice().sort((a, b) => a.t - b.t); S.capo = data.capo; S.meta = meta; S.id = id;
  loadLocal(); renderChips(); renderSequence(); fillCapo();
  if (data.punteo) setPunteo(data.punteo);
  loadPunteo();
  drop.classList.add("hidden"); $("songName").textContent = meta.name;
  toast("Última canción abierta. Pulsa en cualquier sitio para activar el sonido.", 5000);
  document.addEventListener("pointerdown", () => go(), { once: true });
}
$("ctable").onclick = e => { const tr = e.target.closest("tr"); if (!tr) return; const i = +tr.dataset.i; seek(S.segs[i].start); openPop(i, e.clientX, e.clientY); };

// ---------------------------------------------------------------- inicio, muestras y salir
$("btnHome").onclick = () => {
  if (S.recording && !confirm("Estás grabando. ¿Volver al inicio de todos modos?")) return;
  try { pause(); } catch (e) {}
  localStorage.removeItem("grs:last");
  location.reload();
};
$("btnSamples").onclick = async () => {
  toast("Elige la carpeta que contiene el archivo .dspreset de las muestras…", 4000);
  const r = await (await fetch("/api/samples_folder", { method: "POST" })).json();
  if (r.error) return toast(r.error, 6000);
  if (!r.folder) return;
  toast(`Muestras cargadas: ${r.notes} notas. Recargando…`, 3000);
  setTimeout(() => location.reload(), 1200);
};
$("btnQuit").onclick = async () => {
  if (!confirm("¿Cerrar Guitarra Rítmica Secuencia?")) return;
  try { pause(); } catch (e) {}
  try { await fetch("/api/quit", { method: "POST" }); } catch (e) {}
  document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;color:#9aa;font:16px system-ui">La aplicación se ha cerrado. Ya puedes cerrar esta pestaña.</div>';
};
