// Sonido: guitarra flamenca con muestras reales (Manuel Rodríguez de «Flamenco Dreams Guitar V2»),
// golpes de la mano derecha -> notas por cuerda, reproducción sincronizada, mezcla, WAV y MIDI.
"use strict";

const STR_MIDI = [40, 45, 50, 55, 59, 64];

// Ajustes de la mano derecha (los mandos del panel)
const STYLE = {
  pick: "dedos",      // dedos | fina | media | gruesa | concha
  strumTime: 1,       // multiplica la duración del barrido
  release: 4,         // segundos que dura como mucho cada nota
  separation: 0,      // ms de imprecisión humana entre cuerdas
  velocity: 1,        // multiplica la fuerza
  swing: 0,           // 0-0.5: retrasa las semicorcheas/corcheas débiles en los patrones
};
const PICK = {         // brillo extra, ataque (clic de la púa), barrido más rápido
  dedos: { bright: 0, click: 0, speed: 1 },
  fina: { bright: 0.18, click: 0.10, speed: 0.75 },
  media: { bright: 0.26, click: 0.16, speed: 0.7 },
  gruesa: { bright: 0.32, click: 0.22, speed: 0.65 },
  concha: { bright: 0.22, click: 0.14, speed: 0.72 },
};

// ---------------------------------------------------------------- instrumento
class FlamencoGuitar {
  constructor(ctx) {
    this.ctx = ctx;
    this.buffers = {};          // midi -> [AudioBuffer, ...] (variantes / round robin)
    this.rr = {};
    this.ready = false;
    this.synthOnly = false;
  }
  async load(onProgress) {
    let map = {};
    try { map = await (await fetch("/api/samples")).json(); } catch (e) { map = {}; }
    const pitches = Object.keys(map).map(Number);
    if (!pitches.length) { this.synthOnly = true; this._synthAll(); this.ready = true; return false; }
    const jobs = [];
    for (const p of pitches) for (let r = 0; r < Math.min(3, map[p]); r++) jobs.push([p, r]);
    let done = 0;
    const one = async ([p, r]) => {
      const ab = await (await fetch(`/samples/${p}/${r}`)).arrayBuffer();
      const buf = await this.ctx.decodeAudioData(ab);
      (this.buffers[p] = this.buffers[p] || [])[r] = buf;
      onProgress && onProgress(++done / jobs.length);
    };
    const queue = jobs.slice();
    await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await one(queue.shift()); }));
    this.ready = true;
    return true;
  }
  // Respaldo si no están las muestras: cuerda de nailon modelada (Karplus-Strong extendido).
  _synthAll() {
    const sr = this.ctx.sampleRate;
    for (let p = 40; p <= 88; p++) {
      const n = Math.floor(sr * 3.2), buf = this.ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
      const f = 440 * Math.pow(2, (p - 69) / 12), N = Math.max(2, Math.round(sr / f));
      const line = new Float32Array(N);
      for (let i = 0; i < N; i++) line[i] = (Math.random() * 2 - 1) * (1 - i / N * 0.4);
      let prev = 0, idx = 0;
      const damp = 0.996 - (p - 40) * 0.00004;
      for (let i = 0; i < n; i++) {
        const cur = line[idx], nxt = line[(idx + 1) % N];
        const v = damp * (0.5 * (cur + nxt) * 0.7 + 0.3 * prev);
        prev = v; line[idx] = v; d[i] = cur * 0.6; idx = (idx + 1) % N;
      }
      this.buffers[p] = [buf];
    }
  }
  pick(p) {
    const keys = Object.keys(this.buffers).map(Number);
    if (!keys.length) return null;
    let best = keys[0];
    for (const k of keys) if (Math.abs(k - p) < Math.abs(best - p)) best = k;
    const list = this.buffers[best].filter(Boolean);
    const i = (this.rr[best] = ((this.rr[best] || 0) + 1) % list.length);
    return { buf: list[i], rate: Math.pow(2, (p - best) / 12) };
  }
}

// ---------------------------------------------------------------- cadena de sonido (tiempo real u offline)
function makeReverbIR(ctx, seconds = 1.3, decay = 3.2) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), ir = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      lp = lp * 0.55 + (Math.random() * 2 - 1) * 0.45;           // sala de madera: cola sin brillo
      d[i] = lp * Math.pow(1 - i / n, decay) * (t < 0.012 ? t / 0.012 : 1);
    }
  }
  return ir;
}

class Chain {
  // guitarra -> (seco + sala) -> bus guitarra ; original -> bus original ; ambos -> master -> limitador
  constructor(ctx, inst, opts = {}) {
    this.ctx = ctx; this.inst = inst;
    this.master = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    Object.assign(this.limiter, {});
    this.limiter.threshold.value = -2; this.limiter.knee.value = 2; this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.002; this.limiter.release.value = 0.12;
    this.master.connect(this.limiter); this.limiter.connect(ctx.destination);
    this.gBus = ctx.createGain(); this.oBus = ctx.createGain();
    this.gBus.connect(this.master); this.oBus.connect(this.master);
    this.gIn = ctx.createGain();
    this.dry = ctx.createGain(); this.wet = ctx.createGain();
    this.verb = ctx.createConvolver(); this.verb.buffer = makeReverbIR(ctx);
    // ecualización suave de cuerpo: graves un poco más definidos, sin «boom»
    this.eq = ctx.createBiquadFilter(); this.eq.type = "peaking"; this.eq.frequency.value = 220; this.eq.Q.value = 0.9; this.eq.gain.value = -1.5;
    this.gIn.connect(this.eq); this.eq.connect(this.dry); this.eq.connect(this.verb); this.verb.connect(this.wet);
    this.dry.connect(this.gBus); this.wet.connect(this.gBus);
    // pista de PUNTEO: misma guitarra y misma sala, pero su propio volumen y sus propias cuerdas
    this.pBus = ctx.createGain(); this.pBus.connect(this.master);
    this.pIn = ctx.createGain();
    this.pEq = ctx.createBiquadFilter(); this.pEq.type = "peaking"; this.pEq.frequency.value = 220; this.pEq.Q.value = 0.9; this.pEq.gain.value = -1.5;
    this.pDry = ctx.createGain(); this.pWet = ctx.createGain();
    this.pVerb = ctx.createConvolver(); this.pVerb.buffer = this.verb.buffer;
    this.pIn.connect(this.pEq); this.pEq.connect(this.pDry); this.pEq.connect(this.pVerb); this.pVerb.connect(this.pWet);
    this.pDry.connect(this.pBus); this.pWet.connect(this.pBus);
    this.setRoom(opts.room ?? 0.12);
    this.voices = Array(6).fill(null);
    this.voicesP = Array(6).fill(null);
  }
  setRoom(v) {
    this.wet.gain.value = v; this.dry.gain.value = 1 - v * 0.3;
    if (this.pWet) { this.pWet.gain.value = v; this.pDry.gain.value = 1 - v * 0.3; }
  }
  choke(s, when, fast, lane = "g") {
    const vs = lane === "p" ? this.voicesP : this.voices;
    const v = vs[s];
    if (!v) return;
    try {
      v.g.gain.cancelScheduledValues(when);
      v.g.gain.setTargetAtTime(0, when, fast ? 0.006 : 0.014);
      v.src.stop(when + 0.12);
    } catch (e) { /* ya parada */ }
    vs[s] = null;
  }
  // una cuerda: muestra real, ganancia y color según la fuerza y dónde se pulsa
  note(when, s, pitch, vel, bright = 0.6, muted = false, dur = null, lane = "g") {
    const ctx = this.ctx, pk = this.inst.pick(pitch);
    if (!pk) return;
    const dest = lane === "p" ? this.pIn : this.gIn;
    this.choke(s, when, true, lane);
    const src = ctx.createBufferSource(); src.buffer = pk.buf; src.playbackRate.value = pk.rate * (1 + (Math.random() - 0.5) * 0.0012);
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.55;
    const v = Math.max(0.03, Math.min(1, vel * STYLE.velocity));
    const pk2 = PICK[STYLE.pick] || PICK.dedos;
    bright = Math.min(1, bright + pk2.bright);
    f.frequency.value = Math.min(19000, 1400 + 17000 * Math.pow(v, 0.8) * (0.35 + 0.65 * bright));
    if (pk2.click && !muted) this.click(when, s, v * pk2.click, dest);
    const g = ctx.createGain();
    const amp = Math.pow(v, 1.5) * 0.55 * (1 + (Math.random() - 0.5) * 0.06);
    g.gain.setValueAtTime(amp, when);
    if (muted) {                                   // apagado: suena el golpe y se corta
      g.gain.setTargetAtTime(0, when + 0.025, 0.018);
      f.frequency.value = Math.min(f.frequency.value, 3200);
    } else if (dur) {
      g.gain.setTargetAtTime(0, when + Math.min(dur, STYLE.release), 0.08);
    } else {
      g.gain.setTargetAtTime(0, when + STYLE.release, 0.25);
      dur = STYLE.release + 1;
    }
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(f); f.connect(g);
    if (pan) { pan.pan.value = (s - 2.5) * 0.05; g.connect(pan); pan.connect(dest); } else g.connect(dest);
    src.start(when);
    src.stop(when + (muted ? 0.25 : Math.min(pk.buf.duration / pk.rate, dur ? dur + 0.6 : 99)));
    (lane === "p" ? this.voicesP : this.voices)[s] = { src, g };
  }
  // el roce de la púa contra la cuerda: ruido corto y agudo
  click(when, s, amt, dest = this.gIn) {
    const ctx = this.ctx, sr = ctx.sampleRate;
    if (!this._clickBuf) {
      const n = Math.floor(sr * 0.012), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.0025));
      this._clickBuf = b;
    }
    const src = ctx.createBufferSource(); src.buffer = this._clickBuf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2500 + s * 500;
    const g = ctx.createGain(); g.gain.value = amt * 0.5;
    src.connect(f); f.connect(g); g.connect(dest); src.start(when);
  }
  // golpe en el golpeador (percusión flamenca): ruido seco + cuerpo grave
  golpe(when, vel) {
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * 0.25);
    const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 55) * 0.8 + Math.sin(2 * Math.PI * (95 - 40 * t) * t) * Math.exp(-t * 22) * 0.9;
    }
    const src = ctx.createBufferSource(); src.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 2400;
    const g = ctx.createGain(); g.gain.value = 0.55 * Math.pow(Math.max(0.1, vel), 1.2);
    src.connect(f); f.connect(g); g.connect(this.gIn); src.start(when);
  }
  silenceAll(when) { for (let s = 0; s < 6; s++) { this.choke(s, when, false); this.choke(s, when, false, "p"); } }
}

// ---------------------------------------------------------------- mezcla rápida para exportar
// Mismo sonido que Chain.note (muestra, filtro, envolvente, apagado entre cuerdas, paneo), pero
// sumado directamente en memoria: una canción entera se genera en segundos y no en minutos.
async function mixHits(hits, inst, sr, length, onProgress) {
  const L = new Float32Array(length), R = new Float32Array(length);
  const sorted = hits.slice().sort((a, b) => a.t - b.t);
  const nextOn = new Map(), choke = new Array(sorted.length).fill(Infinity);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const h = sorted[i]; if (h.golpe) continue;
    if (nextOn.has(h.s)) choke[i] = nextOn.get(h.s);
    nextOn.set(h.s, h.t);
  }
  const pk2 = PICK[STYLE.pick] || PICK.dedos;
  for (let i = 0; i < sorted.length; i++) {
    const h = sorted[i], st = Math.round(h.t * sr);
    if (st >= length) continue;
    if (h.golpe) { mixGolpe(L, R, st, h.vel, sr); continue; }
    const p = inst.pick(h.pitch); if (!p) continue;
    const rate = p.rate * (1 + (Math.random() - 0.5) * 0.0012);
    const v = Math.max(0.03, Math.min(1, h.vel * STYLE.velocity));
    const bright = Math.min(1, (h.bright ?? 0.6) + pk2.bright);
    let fc = Math.min(19000, 1400 + 17000 * Math.pow(v, 0.8) * (0.35 + 0.65 * bright));
    if (h.muted) fc = Math.min(fc, 3200);
    const amp = Math.pow(v, 1.5) * 0.55 * (1 + (Math.random() - 0.5) * 0.06);
    const dur = h.kind === "N" || h.kind === "P" ? h.dur : null;
    // envolvente: [inicio de la caída, constante de tiempo]
    const relAt = h.muted ? 0.025 : dur ? Math.min(dur, STYLE.release) : STYLE.release;
    const relTau = h.muted ? 0.018 : dur ? 0.08 : 0.25;
    const chokeAt = choke[i] - h.t;
    let endT = Math.min(p.buf.duration / rate, h.muted ? 0.25 : relAt + relTau * 7, chokeAt + 0.06);
    const n = Math.min(Math.floor(endT * sr), length - st);
    if (n <= 0) continue;
    // filtro paso bajo (RBJ, Q 0.55) por nota
    const w0 = 2 * Math.PI * fc / sr, al = Math.sin(w0) / (2 * 0.55), cw = Math.cos(w0), a0 = 1 + al;
    const b0 = (1 - cw) / 2 / a0, b1 = (1 - cw) / a0, b2 = b0, a1 = -2 * cw / a0, a2 = (1 - al) / a0;
    const pan = (h.s - 2.5) * 0.05, pl = pan > 0 ? Math.cos(pan * Math.PI / 2) : 1, pr = pan < 0 ? Math.cos(-pan * Math.PI / 2) : 1;
    const xl = pan > 0 ? Math.sin(pan * Math.PI / 2) : 0, xr = pan < 0 ? Math.sin(-pan * Math.PI / 2) : 0;
    const d0 = p.buf.getChannelData(0), d1 = p.buf.numberOfChannels > 1 ? p.buf.getChannelData(1) : d0, bl = d0.length - 1;
    let x1l = 0, x2l = 0, y1l = 0, y2l = 0, x1r = 0, x2r = 0, y1r = 0, y2r = 0;
    const kRel = Math.exp(-1 / (relTau * sr)), kCh = Math.exp(-1 / (0.006 * sr));
    const relS = Math.floor(relAt * sr), chS = chokeAt === Infinity ? Infinity : Math.floor(chokeAt * sr);
    let env = amp;
    for (let k = 0; k < n; k++) {
      const pos = k * rate, j = pos | 0;
      if (j >= bl) break;
      const fr = pos - j;
      const il = d0[j] + (d0[j + 1] - d0[j]) * fr, ir = d1[j] + (d1[j + 1] - d1[j]) * fr;
      const yl = b0 * il + b1 * x1l + b2 * x2l - a1 * y1l - a2 * y2l; x2l = x1l; x1l = il; y2l = y1l; y1l = yl;
      const yr = b0 * ir + b1 * x1r + b2 * x2r - a1 * y1r - a2 * y2r; x2r = x1r; x1r = ir; y2r = y1r; y1r = yr;
      if (k >= relS) env *= kRel;
      if (k >= chS) env *= kCh;
      const o = st + k;
      L[o] += (yl * pl + yr * xr) * env;
      R[o] += (yr * pr + yl * xl) * env;
    }
    if (pk2.click && !h.muted) mixClick(L, R, st, h.s, v * pk2.click * 0.5, sr);
    if (i % 150 === 0) { onProgress && onProgress(i / sorted.length); await new Promise(r => setTimeout(r, 0)); }
  }
  return [L, R];
}
function mixClick(L, R, st, s, amt, sr) {
  const n = Math.floor(sr * 0.012), a = Math.exp(-2 * Math.PI * (2500 + s * 500) / sr);
  let prevX = 0, y = 0;
  for (let k = 0; k < n && st + k < L.length; k++) {
    const x = (Math.random() * 2 - 1) * Math.exp(-k / (sr * 0.0025));
    y = a * (y + x - prevX); prevX = x;                      // paso alto de un polo
    L[st + k] += y * amt; R[st + k] += y * amt;
  }
}
function mixGolpe(L, R, st, vel, sr) {
  const n = Math.floor(sr * 0.25), g = 0.55 * Math.pow(Math.max(0.1, vel), 1.2), a = Math.exp(-2 * Math.PI * 2400 / sr);
  let y = 0;
  for (let k = 0; k < n && st + k < L.length; k++) {
    const t = k / sr;
    const x = (Math.random() * 2 - 1) * Math.exp(-t * 55) * 0.8 + Math.sin(2 * Math.PI * (95 - 40 * t) * t) * Math.exp(-t * 22) * 0.9;
    y = (1 - a) * x + a * y;                                  // paso bajo de un polo
    L[st + k] += y * g; R[st + k] += y * g;
  }
}

// ---------------------------------------------------------------- golpe -> notas
// chordAt(t) -> {frets:[6] (desde la cejilla, -1 = no suena), capo, ok}
function placePitch(p, ch) {
  const capo = ch ? ch.capo || 0 : 0;
  if (ch && ch.frets) for (let s = 0; s < 6; s++) if (ch.frets[s] >= 0 && STR_MIDI[s] + capo + ch.frets[s] === p) return { s, fret: ch.frets[s] };
  const used = ch && ch.frets ? ch.frets.filter(f => f > 0) : [];
  const centre = used.length ? used.reduce((a, b) => a + b, 0) / used.length : 2;
  let best = null;
  for (let s = 0; s < 6; s++) {
    const f = p - STR_MIDI[s] - capo;
    if (f < 0 || f > 14) continue;
    const cost = Math.abs(f - centre) + (f === 0 ? -0.5 : 0);
    if (!best || cost < best.cost) best = { s, fret: f, cost };
  }
  return best;
}

// PUNTEO: notas del original -> golpes por cuerda, con la digitación que haría un guitarrista:
// la mano se mueve lo menos posible, las notas a la vez van en cuerdas distintas y no se pisa una
// cuerda que todavía tiene que sonar. Cada nota conserva su instante, su duración y su fuerza reales.
function fingerLine(notes) {
  const sorted = notes.slice().sort((a, b) => a.start - b.start || b.pitch - a.pitch);
  const out = [], ringing = Array(6).fill(null);
  let hand = null;
  for (let i = 0; i < sorted.length;) {
    let j = i; while (j + 1 < sorted.length && sorted[j + 1].start - sorted[i].start < 0.03) j++;
    const group = sorted.slice(i, j + 1).sort((a, b) => b.pitch - a.pitch);
    const used = new Set();
    for (const n of group) {
      let best = null;
      for (let s = 0; s < 6; s++) {
        const fret = n.pitch - STR_MIDI[s];
        if (fret < 0 || fret > 17 || used.has(s)) continue;
        let cost = hand == null ? (fret === 0 ? 0 : 0.4 + fret * 0.12) : (fret === 0 ? 0.35 : Math.abs(fret - hand));
        if (fret > 12) cost += 0.6;
        const r = ringing[s];
        if (r && r.end > n.start + 0.04 && r.pitch !== n.pitch) cost += 2.5;     // cortaría una nota que suena
        if (!best || cost < best.cost) best = { s, fret, cost };
      }
      if (!best) continue;                           // no cabe en la guitarra: no se inventa
      used.add(best.s);
      if (best.fret > 0) hand = hand == null ? best.fret : 0.4 * hand + 0.6 * best.fret;
      ringing[best.s] = n;
      const x = Math.max(0, Math.min(1, ((n.vel ?? 80) - 40) / 85));
      out.push({ t: n.start, s: best.s, pitch: n.pitch, fret: best.fret, vel: 0.3 + 0.7 * x, bright: 0.45 + 0.35 * x,
        dur: Math.max(0.06, n.end - n.start), kind: "N", punteo: true, src: n });
    }
    i = j + 1;
  }
  return out.sort((a, b) => a.t - b.t);
}

// Devuelve [{t, s, pitch, vel, bright, muted, golpe, fret, kind, ev}] ordenados por tiempo.
function expandEvent(e, chordAt) {
  const out = [];
  const ch = chordAt(e.t);
  const capo = ch ? ch.capo || 0 : 0;
  const acc = e.acc ?? 0.7, bright = e.bright ?? 0.6;
  const sounding = ch && ch.ok && ch.frets ? [0, 1, 2, 3, 4, 5].filter(s => ch.frets[s] >= 0) : [];
  const pitchOf = s => STR_MIDI[s] + capo + ch.frets[s];
  const push = (t, s, vel, muted = false) => out.push({ t, s, pitch: pitchOf(s), vel, bright, muted, fret: ch.frets[s], kind: e.kind, ev: e });

  if (e.kind === "G") { out.push({ t: e.t, golpe: true, vel: acc, kind: "G", ev: e }); return out; }

  // golpes grabados a mano: ya traen cada cuerda con su instante y fuerza
  if (e.hits) {
    for (const h of e.hits) {
      if (h.pitch) { const pl = placePitch(h.pitch, ch); out.push({ t: e.t + h.dt, s: pl ? pl.s : h.s, pitch: h.pitch, vel: h.v, bright: e.bright ?? 0.6, fret: pl ? pl.fret : 0, kind: e.kind, ev: e }); continue; }
      if (!(ch && ch.ok && ch.frets && ch.frets[h.s] >= 0)) {
        // sin acorde fiable o cuerda que no suena en la postura: sólo el roce apagado
        out.push({ t: e.t + h.dt, s: h.s, pitch: STR_MIDI[h.s] + capo, vel: h.v * 0.5, bright: 0.3, muted: true, fret: 0, kind: e.kind, ev: e });
        continue;
      }
      out.push({ t: e.t + h.dt, s: h.s, pitch: pitchOf(h.s), vel: h.v, bright: e.bright ?? 0.6, muted: e.kind === "X", fret: ch.frets[h.s], kind: e.kind, ev: e });
    }
    return out;
  }

  if (e.kind === "N" || e.kind === "P") {          // notas que se oyen en el original
    let ps = e.pitches && e.pitches.length ? e.pitches : [];
    if (!ps.length && e.kind === "P" && sounding.length) ps = [pitchOf(sounding[0])];
    for (const p of ps) {
      const pl = placePitch(p, ch);
      if (!pl) continue;                            // no cabe en la guitarra: no se inventa
      out.push({ t: e.t, s: pl.s, pitch: p, vel: acc * (e.kind === "P" ? 0.95 : 0.85), bright, fret: pl.fret, kind: e.kind, ev: e, dur: e.dur });
    }
    return out;
  }
  if (!sounding.length || e.chord_ok === false) return out;   // sin acorde confirmado: silencio

  let strings = sounding;
  if (e.kind === "U" || e.span === "top4" || e.span === "top3" || e.span === "top5") {
    const n = e.span === "top3" ? 3 : e.span === "top5" ? 5 : 4;
    strings = sounding.filter(s => s >= 6 - n);
    if (strings.length < 2) strings = sounding.slice(-2);
  }
  const pk = PICK[STYLE.pick] || PICK.dedos;
  const spread = (e.spread ?? (0.012 + 0.032 * (1 - acc))) * STYLE.strumTime * pk.speed;   // golpe fuerte = barrido rápido
  const jit = () => STYLE.separation ? (Math.random() - 0.5) * STYLE.separation / 1000 : 0;
  if (e.kind === "R") {                            // rasgueado de 4 dedos (meñique, anular, medio, índice)
    const total = Math.min(0.24, Math.max(0.1, (e.dur || 0.16)));
    for (let k = 0; k < 4; k++) {
      const t0 = e.t + total * k / 4, v = acc * (0.62 + 0.13 * k);
      strings.forEach((s, i) => push(t0 + 0.009 * i / Math.max(1, strings.length - 1) * 5 / 5 + 0.0016 * i, s, v * (0.95 + 0.05 * Math.random())));
    }
    return out;
  }
  const order = e.kind === "U" ? strings.slice().reverse() : strings;
  const n = order.length;
  order.forEach((s, i) => {
    const t = e.t + spread * i / Math.max(1, n - 1) + (i ? jit() : 0);
    // la fuerza cae un poco a lo largo del barrido; bajos con algo más de peso al bajar
    const v = acc * (e.kind === "U" ? 0.82 : 1) * (1 - 0.12 * i / Math.max(1, n - 1));
    push(t, s, v, e.kind === "X");
  });
  return out;
}

// ---------------------------------------------------------------- WAV y MIDI
function encodeWav(buffer, bits = 24, normalize = false) {
  const ch = buffer.numberOfChannels, n = buffer.length, sr = buffer.sampleRate, bps = bits / 8;
  const data = new DataView(new ArrayBuffer(44 + n * ch * bps));
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, "RIFF"); data.setUint32(4, 36 + n * ch * bps, true); ws(8, "WAVE"); ws(12, "fmt ");
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * bps, true); data.setUint16(32, ch * bps, true);
  data.setUint16(34, bits, true); ws(36, "data"); data.setUint32(40, n * ch * bps, true);
  const chans = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let peak = 0;
  for (const d of chans) for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  const k = normalize && peak > 0 ? 0.891 / peak : peak > 0.989 ? 0.989 / peak : 1;   // -1 dBFS / nunca satura
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, chans[c][i] * k));
    if (bits === 16) { data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
    else { const x = Math.round(v < 0 ? v * 0x800000 : v * 0x7fffff); data.setUint8(o, x & 255); data.setUint8(o + 1, (x >> 8) & 255); data.setUint8(o + 2, (x >> 16) & 255); o += 3; }
  }
  return new Blob([data], { type: "audio/wav" });
}

function midiFile(tracks, ppq = 480) {
  const bytes = [];
  const str = s => [...s].map(c => c.charCodeAt(0));
  const u32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  const vlq = v => { const b = [v & 127]; while ((v >>= 7)) b.unshift((v & 127) | 128); return b; };
  bytes.push(...str("MThd"), ...u32(6), 0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (ppq >> 8) & 255, ppq & 255);
  for (const evs of tracks) {
    evs.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const tb = []; let last = 0;
    for (const e of evs) { tb.push(...vlq(Math.max(0, e.tick - last)), ...e.data); last = Math.max(last, e.tick); }
    tb.push(0, 0xff, 0x2f, 0);
    bytes.push(...str("MTrk"), ...u32(tb.length), ...tb);
  }
  return new Blob([new Uint8Array(bytes)], { type: "audio/midi" });
}

const ascii = s => String(s).replace(/♭/g, "b").replace(/♯/g, "#").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "");
const utf8 = s => [...new TextEncoder().encode(ascii(s))];
function metaText(type, s) { const b = utf8(s); const v = []; let n = b.length; v.unshift(n & 127); while ((n >>= 7)) v.unshift((n & 127) | 128); return [0xff, type, ...v, ...b]; }

// MIDI de la guitarra: cada cuerda en su nota exacta, con su instante (barrido real) y su fuerza.
// Pista 1: guitarra (canal 1, nailon) · Pista 2: golpes (canal 10) · marcadores: acordes y dirección.
function buildMidi(hits, chords, bpm, meter, name) {
  const ppq = 960, tick = t => Math.max(0, Math.round(t * bpm / 60 * ppq));
  const t0 = [], t1 = [], t2 = [];
  const us = Math.round(60000000 / bpm);
  t0.push({ tick: 0, order: 0, data: metaText(0x03, name || "Guitarra flamenca") });
  t0.push({ tick: 0, order: 1, data: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] });
  t0.push({ tick: 0, order: 2, data: [0xff, 0x58, 4, meter || 4, 2, 24, 8] });
  for (const c of chords) t0.push({ tick: tick(c.start), order: 3, data: metaText(0x06, c.name) });
  t1.push({ tick: 0, order: 0, data: metaText(0x03, "Guitarra flamenca") });
  t1.push({ tick: 0, order: 1, data: [0xc0, 24] });
  t2.push({ tick: 0, order: 0, data: metaText(0x03, "Golpes y percusión") });
  const sorted = hits.slice().sort((a, b) => a.t - b.t);
  const nextSame = new Map();
  for (let i = sorted.length - 1; i >= 0; i--) { const h = sorted[i]; if (h.golpe) continue; h._end = nextSame.get(h.s) ?? h.t + 2.5; nextSame.set(h.s, h.t); }
  let lastEv = null;
  for (const h of sorted) {
    const vel = Math.max(1, Math.min(127, Math.round(18 + 109 * Math.pow(Math.max(0, h.vel), 0.85))));
    if (h.golpe) {
      t2.push({ tick: tick(h.t), order: 2, data: [0x99, 39, vel] }, { tick: tick(h.t + 0.08), order: 1, data: [0x89, 39, 0] });
      continue;
    }
    if (h.ev !== lastEv && h.ev) {
      lastEv = h.ev;
      const lbl = { D: "Abajo", U: "Arriba", R: "Rasgueado", X: "Apagado", P: "Pulgar", N: "Punteo" }[h.kind];
      if (lbl) t1.push({ tick: tick(h.t), order: 0, data: metaText(0x01, lbl) });
    }
    let end = h.muted ? h.t + 0.07 : Math.min(h._end - 0.004, h.t + (h.dur ? Math.max(0.12, h.dur) : 2.5));
    end = Math.max(end, h.t + 0.03);
    t1.push({ tick: tick(h.t), order: 2, data: [0x90, h.pitch, vel] });
    t1.push({ tick: tick(end), order: 1, data: [0x80, h.pitch, 0] });
  }
  return midiFile([t0, t1, t2], ppq);
}

window.AudioEngine = { fingerLine, mixHits, STYLE, PICK, FlamencoGuitar, Chain, expandEvent, placePitch, encodeWav, buildMidi, STR_MIDI };
