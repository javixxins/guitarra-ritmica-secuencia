// Panel tipo plugin: mandos giratorios, púas y secuenciador de rasgueo por casillas.
"use strict";
(() => {
  const STYLE = window.AudioEngine.STYLE;

  // ---------------------------------------------------------------- mando giratorio
  function knob(parent, o) {
    const el = document.createElement("div"); el.className = "knob"; el.title = o.title || "";
    el.innerHTML = `<div class="kl">${o.label}</div><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="17" fill="#17181b" stroke="#0c0c0d" stroke-width="2"/>
      <path class="trk" fill="none" stroke="#33353b" stroke-width="3.5" stroke-linecap="round"/><path class="arc" fill="none" stroke="#2fa6e0" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="26" cy="26" r="12.5" fill="url(#kg)"/><line class="ptr" x1="26" y1="26" x2="26" y2="15" stroke="#e6e8ec" stroke-width="2.4" stroke-linecap="round"/>
      <defs><radialGradient id="kg" cx="40%" cy="35%"><stop offset="0" stop-color="#4a4d55"/><stop offset="1" stop-color="#1f2024"/></radialGradient></defs></svg><div class="kv"></div>`;
    parent.appendChild(el);
    const R = 21, A0 = -135, A1 = 135;
    const pt = a => { const r = (a - 90) * Math.PI / 180; return [26 + R * Math.cos(r), 26 + R * Math.sin(r)]; };
    const arc = (a, b) => { const [x0, y0] = pt(a), [x1, y1] = pt(b); return `M${x0},${y0} A${R},${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x1},${y1}`; };
    el.querySelector(".trk").setAttribute("d", arc(A0, A1));
    let v = o.value;
    const set = (nv, fire = true) => {
      v = Math.min(o.max, Math.max(o.min, nv));
      if (o.step) v = Math.round(v / o.step) * o.step;
      const u = (v - o.min) / (o.max - o.min), a = A0 + u * (A1 - A0);
      el.querySelector(".arc").setAttribute("d", u > 0.001 ? arc(A0, a) : "");
      el.querySelector(".ptr").setAttribute("transform", `rotate(${a} 26 26)`);
      el.querySelector(".kv").textContent = o.fmt ? o.fmt(v) : v;
      if (fire && o.onChange) o.onChange(v);
    };
    let drag = null;
    el.addEventListener("pointerdown", e => { drag = { y: e.clientY, v }; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", e => { if (!drag) return; const k = e.shiftKey ? 0.2 : 1; set(drag.v + (drag.y - e.clientY) / 150 * (o.max - o.min) * k); });
    el.addEventListener("pointerup", () => drag = null);
    el.addEventListener("dblclick", () => set(o.value));
    el.addEventListener("wheel", e => { e.preventDefault(); set(v - Math.sign(e.deltaY) * (o.step || (o.max - o.min) / 100)); }, { passive: false });
    set(v, false);
    return { set, get: () => v };
  }

  const K = document.getElementById("knobs"), K2 = document.getElementById("knobs2");
  knob(K, { label: "Tiempo rasgueo", min: 0.3, max: 3, value: 1, step: 0.05, fmt: v => Math.round(v * 100) + " %", title: "Duración del barrido de las cuerdas (100 % = la del original)", onChange: v => STYLE.strumTime = v });
  knob(K, { label: "Release", min: 0.3, max: 8, value: 4, step: 0.1, fmt: v => v.toFixed(1) + " s", title: "Cuánto deja sonar cada nota como mucho", onChange: v => STYLE.release = v });
  const kVol = knob(K, { label: "Volumen rasgueo", min: 0, max: 1.5, value: 1, step: 0.01, fmt: v => v.toFixed(2), title: "Volumen de la guitarra", onChange: v => { S.vol.g = v; $("volG").value = v; applyGains(); } });
  $("volG").addEventListener("input", () => kVol.set(+$("volG").value, false));
  knob(K, { label: "Separación", min: 0, max: 30, value: 0, step: 1, fmt: v => v + " ms", title: "Imprecisión humana entre cuerdas", onChange: v => STYLE.separation = v });
  knob(K, { label: "Velocidad", min: 0.5, max: 1.5, value: 1, step: 0.01, fmt: v => Math.round(v * 100) + " %", title: "Fuerza de la mano derecha", onChange: v => STYLE.velocity = v });
  knob(K, { label: "Sala", min: 0, max: 0.5, value: 0.12, step: 0.01, fmt: v => Math.round(v * 200) + " %", title: "Reverberación de sala de madera", onChange: v => { S.room = v; chain && chain.setRoom(v); } });

  knob(K2, { label: "Swing", min: 0, max: 0.5, value: 0, step: 0.01, fmt: v => Math.round(v * 100) + " %", title: "Retrasa las subdivisiones débiles al crear golpes y patrones", onChange: v => STYLE.swing = v });
  const SUBS = [2, 3, 4], SUBN = { 2: "1/8", 3: "1/12", 4: "1/16" };
  knob(K2, { label: "Cuantizar", min: 0, max: 2, value: 2, step: 1, fmt: v => SUBN[SUBS[v]], title: "Rejilla del secuenciador, de los patrones y de la cuantización", onChange: v => { $("patSub").value = SUBS[v]; } });
  const METERS = [2, 3, 4, 6, 12];
  const kMeter = knob(K2, { label: "Compás", min: 0, max: 4, value: 2, step: 1, fmt: v => METERS[v] + "/4", title: "Tiempos por compás (12 = bulería / soleá)", onChange: v => setMeter(METERS[v]) });
  const kTempo = knob(K2, { label: "Tempo", min: 0, max: 1, value: 0, fmt: () => S.data ? Math.round(S.data.tempo) + " BPM" : "—", title: "Tempo del original (los acordes cambian a los mismos BPM)" });

  function setMeter(m) {
    if (!S.data) return;
    const first = S.downbeats.length ? Math.round(timeToBeat(S.downbeats[0])) : 0;
    S.data.meter = m;
    S.downbeats = S.beats.filter((_, k) => k >= first && (k - first) % m === 0);
    renderSequence(); renderChips();
  }
  // al abrir una canción, el mando de compás se pone en el que ha oído la app
  setInterval(() => { if (S.data && METERS[kMeter.get()] !== S.data.meter && METERS.includes(S.data.meter)) kMeter.set(METERS.indexOf(S.data.meter), false); kTempo.set(S.data ? 0.5 : 0, false); }, 800);

  // ---------------------------------------------------------------- púas
  document.querySelectorAll(".pick").forEach(p => p.onclick = () => {
    document.querySelectorAll(".pick").forEach(x => x.classList.toggle("on", x === p));
    STYLE.pick = p.dataset.p; guitar.state.pick = p.dataset.p;
    $("pickName").textContent = p.title;
  });

  // ---------------------------------------------------------------- secuenciador de rasgueo
  const ROWS = [["D", "↓ abajo"], ["U", "↑ arriba"], ["R", "rasgueado"], ["X", "apagado"], ["P", "pulgar"], ["N", "punteo"], ["G", "golpe"]];
  const COL = { D: "#d0328f", U: "#9a4fe0", R: "#ff6a3d", X: "#9aa0aa", P: "#8cc63f", N: "#2fa6e0", G: "#f0c040" };
  const cv = $("seq"), c = cv.getContext("2d");
  const SQ = { bar0: 0, follow: true, nBars: 2 };
  const sub = () => +$("patSub").value;
  function barStartBeat(k) {
    if (!S.downbeats.length) return k * (S.data ? S.data.meter : 4);
    if (k < S.downbeats.length) return Math.round(timeToBeat(S.downbeats[k]));
    return Math.round(timeToBeat(S.downbeats[S.downbeats.length - 1])) + (k - S.downbeats.length + 1) * S.data.meter;
  }
  function layout() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const meter = S.data ? S.data.meter : 4, steps = SQ.nBars * meter * sub();
    const lx = 74, w = r.width - lx - 4, h = r.height - 18, rh = h / ROWS.length;
    return { r, dpr, meter, steps, lx, w, h, rh, cw: w / steps };
  }
  function draw() {
    requestAnimationFrame(draw);
    const L = layout(); if (!L.r.width) return;
    c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    c.fillStyle = "#16171a"; c.fillRect(0, 0, L.r.width, L.r.height);
    if (!S.data) { c.fillStyle = "#6b707a"; c.font = "12px system-ui"; c.fillText("Carga una canción", 12, 24); return; }
    const t = now();
    const curBar = Math.max(0, S.downbeats.filter(d => d <= t + 1e-3).length - 1);
    if (SQ.follow && S.playing) SQ.bar0 = Math.floor(curBar / SQ.nBars) * SQ.nBars;
    const b0 = barStartBeat(SQ.bar0), sb = sub();
    $("seqBars").textContent = `compás ${SQ.bar0 + 1}–${SQ.bar0 + SQ.nBars}`;
    // rejilla
    for (let ri = 0; ri < ROWS.length; ri++) {
      const y = ri * L.rh;
      c.fillStyle = "#c9ccd3"; c.font = "11px system-ui"; c.fillText(ROWS[ri][1], 6, y + L.rh / 2 + 4);
      for (let k = 0; k < L.steps; k++) {
        const x = L.lx + k * L.cw;
        const beatIdx = Math.floor(k / sb);
        c.fillStyle = Math.floor(beatIdx) % 2 ? "#26272c" : "#2d2e34";
        c.fillRect(x + 1, y + 1, L.cw - 2, L.rh - 2);
      }
    }
    for (let k = 0; k <= L.steps; k++) {
      const x = L.lx + k * L.cw, strong = k % (L.meter * sb) === 0, beat = k % sb === 0;
      c.fillStyle = strong ? "#7d828c" : beat ? "#4a4d55" : "transparent"; c.fillRect(x - 0.5, 0, strong ? 1.5 : 1, L.h);
    }
    // números de pulso
    c.fillStyle = "#6b707a"; c.font = "10px system-ui";
    for (let b = 0; b < SQ.nBars * L.meter; b++) c.fillText(String(b % L.meter + 1), L.lx + b * sb * L.cw + 3, L.h + 13);
    // golpes
    const tA = beatToTime(b0), tB = beatToTime(b0 + SQ.nBars * L.meter);
    const evs = activeEvents().concat(S.take || []);
    for (const e of evs) {
      if (e.t < tA - 0.05 || e.t >= tB) continue;
      const ri = ROWS.findIndex(r => r[0] === e.kind); if (ri < 0) continue;
      const pos = (timeToBeat(e.t) - b0) * sb, k = Math.round(pos);
      if (k < 0 || k >= L.steps) continue;
      const x = L.lx + pos * L.cw, y = ri * L.rh;
      const a = 0.35 + 0.65 * (e.acc ?? 0.7);
      c.globalAlpha = e.chord_ok === false && "DURX".includes(e.kind) ? 0.3 : a;
      c.fillStyle = COL[e.kind]; c.fillRect(x + 1.5, y + 3, Math.max(4, L.cw - 3), L.rh - 6);
      c.globalAlpha = 1;
    }
    // cursor
    if (t >= tA && t < tB) { const x = L.lx + (timeToBeat(t) - b0) * sb * L.cw; c.fillStyle = "#2fa6e0"; c.fillRect(x - 1, 0, 2, L.h); }
    $("seqSrc").innerHTML = S.mode === "auto"
      ? "Muestra el <b>ritmo sugerido</b> (clon). Clic en una casilla para editarlo: se copia a «Mi grabación» y pasa a Manual."
      : "Muestra <b>Mi grabación</b>. Clic: añade/quita un golpe · ⇧+clic: golpe suave.";
  }
  requestAnimationFrame(draw);

  cv.addEventListener("pointerdown", e => {
    if (!S.data) return;
    const L = layout(), x = e.clientX - L.r.left, y = e.clientY - L.r.top;
    if (x < L.lx || y > L.h) return;
    const ri = Math.floor(y / L.rh), k = Math.floor((x - L.lx) / L.cw);
    if (ri < 0 || ri >= ROWS.length || k < 0 || k >= L.steps) return;
    const kind = ROWS[ri][0], sb = sub(), b0 = barStartBeat(SQ.bar0);
    pushUndo("cambio en el secuenciador");
    if (S.mode !== "manual") {
      setMode("manual");
      if (!S.rec.length) { S.rec = JSON.parse(JSON.stringify(S.sug)); toast("El ritmo sugerido se ha copiado a «Mi grabación» para editarlo"); }
    }
    const stepBeat = b0 + k / sb, t0 = beatToTime(stepBeat), t1 = beatToTime(stepBeat + 1 / sb);
    const hit = S.rec.findIndex(ev => ev.kind === kind && ev.t >= t0 - 0.25 * (t1 - t0) && ev.t < t1 - 0.25 * (t1 - t0));
    if (hit >= 0) S.rec.splice(hit, 1);
    else {
      const swing = k % 2 === 1 && sb !== 3 ? STYLE.swing * (t1 - t0) : 0;
      const onBeat = k % sb === 0, down = k % (L.meter * sb) === 0;
      const ev = { t: +(t0 + swing).toFixed(4), kind, acc: e.shiftKey ? 0.4 : down ? 1 : onBeat ? 0.85 : 0.62, bright: 0.6, span: kind === "U" ? "top4" : "all", manual: true };
      if (kind === "N" || kind === "P") {
        const ch = chordAt(ev.t);
        if (!ch.ok) { toast("No hay acorde confirmado aquí: no se inventa la nota"); S.undo.pop(); return; }
        const strs = [0, 1, 2, 3, 4, 5].filter(s2 => ch.frets[s2] >= 0);
        const s2 = kind === "P" ? strs[0] : strs[strs.length - 1];
        ev.pitches = [window.AudioEngine.STR_MIDI[s2] + ch.capo + ch.frets[s2]];
      }
      S.rec.push(ev); S.rec.sort((a, b) => a.t - b.t);
      ensureAudio(); playEvent(ev, ctx.currentTime - ev.t);
    }
    saveLocal();
  });
  $("seqPrev").onclick = () => { SQ.follow = false; $("seqFollow").classList.remove("on"); SQ.bar0 = Math.max(0, SQ.bar0 - SQ.nBars); };
  $("seqNext").onclick = () => { SQ.follow = false; $("seqFollow").classList.remove("on"); SQ.bar0 += SQ.nBars; };
  $("seqFollow").onclick = () => { SQ.follow = !SQ.follow; $("seqFollow").classList.toggle("on", SQ.follow); };
})();
