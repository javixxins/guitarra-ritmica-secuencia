// Guitarra flamenca dibujada a mano en canvas (sin imágenes): clavijero, mástil y cuerpo.
// Coordenadas de diseño 1600 x 660; se escala al ancho de la pantalla.
"use strict";

const G = (() => {
  const W = 1500, H = 480, Y0 = 240;
  const NUT = 172, SCALE = 1078, SADDLE = NUT + SCALE, FB_END = 872;
  const HOLE = { x: 952, r: 70 };
  const BRIDGE = { x0: 1228, x1: 1306 };
  const TIE = 1288;
  const STR_MIDI = [40, 45, 50, 55, 59, 64];
  const STR_W = [3.4, 3.0, 2.6, 2.5, 2.1, 1.8];
  const N_FRETS = 18;

  const fretX = n => NUT + SCALE * (1 - Math.pow(2, -n / 12));
  const spread = x => 49 + Math.max(0, Math.min(1, (x - NUT) / (SADDLE - NUT))) * 17;
  const strY = (s, x) => Y0 + (-1 + 2 * s / 5) * spread(Math.min(x, SADDLE + 40));
  const neckHW = x => 61 + (Math.min(x, FB_END) - NUT) / (FB_END - NUT) * 12;
  const fingerX = n => n <= 0 ? NUT - 18 : fretX(n - 1) + (fretX(n) - fretX(n - 1)) * 0.62;

  // ---------------------------------------------------------------- utilidades de dibujo
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function mk(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

  function bodyPath(ctx, inset = 0) {
    const k = inset;
    ctx.beginPath();
    ctx.moveTo(700 + k, Y0);
    const half = (sgn) => {
      const y = v => Y0 + sgn * (v - k);
      ctx.bezierCurveTo(700 + k, y(140), 736 + k, y(228), 822, y(233));
      ctx.bezierCurveTo(906, y(237), 962, y(197), 1042, y(195));
      ctx.bezierCurveTo(1122, y(193), 1160, y(297), 1302, y(299));
      ctx.bezierCurveTo(1432, y(301), 1530 - k, y(232), 1530 - k, Y0);
    };
    half(-1);
    // vuelta por abajo (simétrico)
    ctx.bezierCurveTo(1530 - k, Y0 + 232 - k, 1432, Y0 + 301 - k, 1302, Y0 + 299 - k);
    ctx.bezierCurveTo(1160, Y0 + 297 - k, 1122, Y0 + 193 - k, 1042, Y0 + 195 - k);
    ctx.bezierCurveTo(962, Y0 + 197 - k, 906, Y0 + 237 - k, 822, Y0 + 233 - k);
    ctx.bezierCurveTo(736 + k, Y0 + 228 - k, 700 + k, Y0 + 140 - k, 700 + k, Y0);
    ctx.closePath();
  }

  // Tapa de abeto: veta longitudinal, tapa de dos piezas espejada en el centro.
  function spruceTexture() {
    const c = mk(W, H), x = c.getContext("2d"), r = rng(7);
    const half = mk(W, Y0), h = half.getContext("2d");
    const g = h.createLinearGradient(0, 0, 0, Y0);
    g.addColorStop(0, "#e2c08a"); g.addColorStop(0.5, "#ebcd98"); g.addColorStop(1, "#e7c690");
    h.fillStyle = g; h.fillRect(0, 0, W, Y0);
    let y = 0;
    while (y < Y0) {
      const gap = 2.2 + r() * 3.6 * (1 - y / Y0 * 0.45);
      y += gap;
      const a = 0.05 + r() * 0.13;
      h.strokeStyle = `rgba(${150 + r() * 30 | 0},${100 + r() * 25 | 0},${50 + r() * 20 | 0},${a})`;
      h.lineWidth = 0.6 + r() * 1.3;
      h.beginPath();
      const ph = r() * 6, amp = 0.3 + r() * 0.8;
      for (let xx = 0; xx <= W; xx += 40) {
        const yy = y + Math.sin(xx / 260 + ph) * amp;
        xx ? h.lineTo(xx, yy) : h.moveTo(xx, yy);
      }
      h.stroke();
    }
    // «sedosidad» del abeto (radios medulares, finos trazos cruzados)
    for (let i = 0; i < 2600; i++) {
      const xx = r() * W, yy = r() * Y0, l = 4 + r() * 14;
      h.strokeStyle = `rgba(255,245,220,${0.03 + r() * 0.05})`;
      h.lineWidth = 0.8 + r() * 1.5;
      h.beginPath(); h.moveTo(xx, yy); h.lineTo(xx + l * 0.25, yy + l); h.stroke();
    }
    // grano fino
    const id = h.getImageData(0, 0, W, Y0), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8; }
    h.putImageData(id, 0, 0);
    x.drawImage(half, 0, 0);
    x.save(); x.translate(0, H); x.scale(1, -1); x.drawImage(half, 0, 0, W, Y0, 0, 0, W, Y0); x.restore();
    x.fillStyle = "rgba(255,240,210,0.7)"; x.fillRect(0, Y0 - 0.5, W, 1);   // junta central
    return c;
  }

  // Madera oscura (ébano / palosanto) para diapasón, clavijero y puente.
  function darkWood(w, h, base, line, seed, vertical = false) {
    const c = mk(w, h), x = c.getContext("2d"), r = rng(seed);
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const n = vertical ? w : h;
    for (let i = 0; i < n * 0.9; i++) {
      const p = r() * n;
      x.strokeStyle = line.replace("A", (0.05 + r() * 0.18).toFixed(3));
      x.lineWidth = 0.5 + r() * 1.6;
      x.beginPath();
      if (vertical) { x.moveTo(p, 0); x.bezierCurveTo(p + r() * 6 - 3, h / 3, p + r() * 6 - 3, h * 2 / 3, p + r() * 4 - 2, h); }
      else { x.moveTo(0, p); x.bezierCurveTo(w / 3, p + r() * 6 - 3, w * 2 / 3, p + r() * 6 - 3, w, p + r() * 4 - 2); }
      x.stroke();
    }
    const id = x.getImageData(0, 0, w, h), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const k = (r() - 0.5) * 9; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
    x.putImageData(id, 0, 0);
    return c;
  }

  // ---------------------------------------------------------------- capa fija
  function drawStatic(ctx) {
    // fondo: tapizado oscuro de plugin (cuero gris antracita con viñeta)
    const bgc = mk(W, H), b = bgc.getContext("2d"), rb = rng(11);
    b.fillStyle = "#26272a"; b.fillRect(0, 0, W, H);
    const id = b.getImageData(0, 0, W, H), dd = id.data;
    for (let i = 0; i < dd.length; i += 4) { const n = (rb() - 0.5) * 14; dd[i] += n; dd[i + 1] += n; dd[i + 2] += n; }
    b.putImageData(id, 0, 0);
    for (let i = 0; i < 900; i++) { b.strokeStyle = `rgba(0,0,0,${0.08 + rb() * 0.1})`; b.lineWidth = 0.6; b.beginPath(); const x = rb() * W, y = rb() * H; b.moveTo(x, y); b.lineTo(x + rb() * 30 - 15, y + rb() * 30 - 15); b.stroke(); }
    ctx.drawImage(bgc, 0, 0);
    const vg = ctx.createRadialGradient(W * 0.45, H * 0.45, 80, W * 0.5, H * 0.5, W * 0.7);
    vg.addColorStop(0, "rgba(255,255,255,0.05)"); vg.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // sombra del instrumento
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.75)"; ctx.shadowBlur = 50; ctx.shadowOffsetX = 18; ctx.shadowOffsetY = 26;
    bodyPath(ctx); ctx.fillStyle = "#2a1c10"; ctx.fill();
    ctx.restore();

    // aros (lateral de ciprés que asoma) y tapa
    bodyPath(ctx); ctx.fillStyle = "#b07a3e"; ctx.fill();
    ctx.save(); bodyPath(ctx, 3); ctx.clip();
    ctx.drawImage(spruceTexture(), 0, 0);
    // volumen: luz cenital y bordes que caen
    const sh = ctx.createRadialGradient(1080, 250, 40, 1110, 330, 470);
    sh.addColorStop(0, "rgba(255,240,200,0.20)"); sh.addColorStop(0.6, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(60,25,5,0.45)");
    ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);
    // filetes: palosanto, purfil blanco-negro, madera
    const bands = [[22, "#3b2213"], [15, "#f4ead6"], [13, "#151010"], [10, "#c99c5c"], [8, "#151010"], [6.5, "#f4ead6"], [5, "#3b2213"]];
    for (const [lw, col] of bands) { bodyPath(ctx, 3); ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.stroke(); }
    ctx.restore();
    bodyPath(ctx); ctx.lineWidth = 3; ctx.strokeStyle = "rgba(40,20,8,0.9)"; ctx.stroke();

    drawRosette(ctx);
    drawTapPlates(ctx);
    drawBridge(ctx);
    drawNeck(ctx);
    drawHead(ctx);
  }

  function drawRosette(ctx) {
    const { x, r } = HOLE;
    const rings = [[r + 36, "#3a1f10"], [r + 33, "#f2e6cc"], [r + 31, "#1a1210"], [r + 29, "mosaic"], [r + 15, "#1a1210"],
      [r + 13, "#f2e6cc"], [r + 11, "#7a2e1a"], [r + 9, "#f2e6cc"], [r + 7, "#1a1210"], [r + 5, "#d9b27a"]];
    for (let i = 0; i < rings.length; i++) {
      const [rr, col] = rings[i];
      const rin = rings[i + 1] ? rings[i + 1][0] : r;
      ctx.beginPath(); ctx.arc(x, Y0, rr, 0, Math.PI * 2); ctx.arc(x, Y0, rin, 0, Math.PI * 2, true);
      if (col === "mosaic") {
        ctx.save(); ctx.clip();
        const n = 132, rnd = rng(3);
        for (let k = 0; k < n; k++) {
          for (let j = 0; j < 4; j++) {
            const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2;
            const r0 = rin + j * (rr - rin) / 4, r1 = rin + (j + 1) * (rr - rin) / 4;
            const pat = (k + j) % 4;
            ctx.fillStyle = ["#8c2f1c", "#e7d3a8", "#1f3a2b", "#c48b3a"][pat];
            ctx.globalAlpha = 0.85 + rnd() * 0.15;
            ctx.beginPath(); ctx.arc(x, Y0, r1, a0, a1); ctx.arc(x, Y0, r0, a1, a0, true); ctx.fill();
          }
        }
        ctx.globalAlpha = 1; ctx.restore();
      } else { ctx.fillStyle = col; ctx.fill(); }
    }
    // la boca: hueco con el interior oscuro y el varetaje insinuado
    const g = ctx.createRadialGradient(x - 12, Y0 - 14, 8, x, Y0, r);
    g.addColorStop(0, "#2a190e"); g.addColorStop(0.7, "#0f0905"); g.addColorStop(1, "#050302");
    ctx.beginPath(); ctx.arc(x, Y0, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(x, Y0, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "rgba(120,80,40,0.18)";
    ctx.fillRect(x + 22, Y0 - r, 7, 2 * r);           // barra armónica bajo la boca
    ctx.fillStyle = "rgba(255,220,170,0.06)"; ctx.fillRect(x - r, Y0 - r, 2 * r, 20);
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, Y0, r, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.stroke();
  }

  function tapPlatePaths() {
    const lower = new Path2D(), upper = new Path2D();
    lower.moveTo(905, Y0 + 52);
    lower.bezierCurveTo(960, Y0 + 98, 1030, Y0 + 82, 1060, Y0 + 40);
    lower.bezierCurveTo(1120, Y0 + 70, 1190, Y0 + 120, 1212, Y0 + 182);
    lower.bezierCurveTo(1170, Y0 + 238, 1060, Y0 + 226, 990, Y0 + 210);
    lower.bezierCurveTo(930, Y0 + 196, 892, Y0 + 130, 905, Y0 + 52);
    upper.moveTo(905, Y0 - 52);
    upper.bezierCurveTo(950, Y0 - 96, 1010, Y0 - 98, 1046, Y0 - 66);
    upper.bezierCurveTo(1090, Y0 - 100, 1110, Y0 - 160, 1080, Y0 - 190);
    upper.bezierCurveTo(1010, Y0 - 206, 920, Y0 - 190, 892, Y0 - 140);
    upper.bezierCurveTo(880, Y0 - 110, 888, Y0 - 76, 905, Y0 - 52);
    return { lower, upper };
  }

  function drawTapPlates(ctx) {
    const { lower, upper } = tapPlatePaths();
    for (const p of [lower, upper]) {
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.055)"; ctx.fill(p);
      const g = ctx.createLinearGradient(880, Y0 - 200, 1220, Y0 + 230);
      g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(0.5, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,0.08)");
      ctx.fillStyle = g; ctx.fill(p);
      ctx.lineWidth = 1.3; ctx.strokeStyle = "rgba(255,250,235,0.35)"; ctx.stroke(p);
      ctx.restore();
    }
  }

  function drawBridge(ctx) {
    const { x0, x1 } = BRIDGE;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 10; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 6;
    const p = new Path2D();
    p.moveTo(x0, Y0 - 108); p.quadraticCurveTo(x0 + 8, Y0 - 150, x0 + 26, Y0 - 160);
    p.lineTo(x1 - 22, Y0 - 160); p.quadraticCurveTo(x1 - 4, Y0 - 150, x1, Y0 - 108);
    p.lineTo(x1, Y0 + 108); p.quadraticCurveTo(x1 - 4, Y0 + 150, x1 - 22, Y0 + 160);
    p.lineTo(x0 + 26, Y0 + 160); p.quadraticCurveTo(x0 + 8, Y0 + 150, x0, Y0 + 108); p.closePath();
    ctx.fillStyle = ctx.createPattern(darkWood(120, 360, "#3a2014", "rgba(15,6,2,A)", 21, true), "repeat");
    ctx.translate(0, 0); ctx.fill(p);
    ctx.restore();
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(255,200,150,0.15)"; ctx.stroke(p);
    // bloque de atado con su embellecedor
    ctx.fillStyle = "#2b170e"; ctx.fillRect(TIE - 14, Y0 - 86, 30, 172);
    const mos = ctx.createLinearGradient(0, Y0 - 86, 0, Y0 + 86);
    for (let i = 0; i <= 20; i++) mos.addColorStop(i / 20, i % 2 ? "#e9d8b5" : "#7d2b19");
    ctx.fillStyle = mos; ctx.fillRect(TIE + 10, Y0 - 86, 5, 172);
    // cejuela del puente (hueso)
    const s = ctx.createLinearGradient(SADDLE - 4, 0, SADDLE + 4, 0);
    s.addColorStop(0, "#d8ccb0"); s.addColorStop(0.5, "#fffaf0"); s.addColorStop(1, "#bfb294");
    ctx.fillStyle = s; ctx.fillRect(SADDLE - 3, Y0 - 82, 7, 164);
  }

  function drawNeck(ctx) {
    // diapasón de ébano
    const fb = new Path2D();
    fb.moveTo(NUT, Y0 - neckHW(NUT)); fb.lineTo(FB_END, Y0 - neckHW(FB_END));
    fb.lineTo(FB_END, Y0 + neckHW(FB_END)); fb.lineTo(NUT, Y0 + neckHW(NUT)); fb.closePath();
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 16; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#170f0b"; ctx.fill(fb);
    ctx.restore();
    ctx.save(); ctx.clip(fb);
    ctx.drawImage(darkWood(FB_END - NUT, 160, "#1b120d", "rgba(0,0,0,A)", 5), NUT, Y0 - 80);
    const lg = ctx.createLinearGradient(0, Y0 - 75, 0, Y0 + 75);
    lg.addColorStop(0, "rgba(255,255,255,0.10)"); lg.addColorStop(0.15, "rgba(255,255,255,0)");
    lg.addColorStop(0.85, "rgba(0,0,0,0)"); lg.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = lg; ctx.fillRect(NUT, Y0 - 80, FB_END - NUT, 160);
    ctx.restore();
    // trastes de alpaca
    for (let n = 1; n <= N_FRETS; n++) {
      const x = fretX(n), hw = neckHW(x) - 1;
      ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(x + 1.5, Y0 - hw, 2.5, 2 * hw);
      const g = ctx.createLinearGradient(x - 2, 0, x + 2, 0);
      g.addColorStop(0, "#7c7d80"); g.addColorStop(0.45, "#f4f5f6"); g.addColorStop(1, "#8d8f93");
      ctx.fillStyle = g; ctx.fillRect(x - 1.8, Y0 - hw, 3.6, 2 * hw);
    }
    // cejuela de hueso
    const ng = ctx.createLinearGradient(NUT - 8, 0, NUT, 0);
    ng.addColorStop(0, "#cbbd9c"); ng.addColorStop(0.5, "#fbf5e6"); ng.addColorStop(1, "#c4b593");
    ctx.fillStyle = ng; ctx.fillRect(NUT - 8, Y0 - neckHW(NUT), 8, 2 * neckHW(NUT));
    // puntos de posición sobre el canto del mástil y números de traste
    for (const n of [3, 5, 7, 9, 12, 15, 17]) {
      const x = fingerX(n), y = Y0 - neckHW(fretX(n)) - 16;
      for (const dx of n === 12 ? [-6, 6] : [0]) {
        const g = ctx.createRadialGradient(x + dx - 1, y - 1, 0.5, x + dx, y, 4);
        g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#9a9a9a");
        ctx.beginPath(); ctx.arc(x + dx, y, 3.6, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      }
    }
    ctx.font = "600 11px system-ui, sans-serif"; ctx.fillStyle = "rgba(200,205,215,0.45)"; ctx.textAlign = "center";
    for (const n of [1, 3, 5, 7, 9, 12, 15]) ctx.fillText(String(n), fingerX(n), Y0 + neckHW(fretX(n)) + 20);
  }

  function headPath() {
    const p = new Path2D();
    p.moveTo(NUT - 8, Y0 - 63);
    p.lineTo(40, Y0 - 74); p.quadraticCurveTo(18, Y0 - 78, 14, Y0 - 58);
    p.quadraticCurveTo(4, Y0 - 30, 16, Y0); p.quadraticCurveTo(4, Y0 + 30, 14, Y0 + 58);
    p.quadraticCurveTo(18, Y0 + 78, 40, Y0 + 74);
    p.lineTo(NUT - 8, Y0 + 63); p.closePath();
    return p;
  }
  const ROLLERS = [140, 100, 60];          // x de los rodillos (cerca -> lejos de la cejuela)
  const SLOT_Y = [Y0 - 28, Y0 + 28];
  function rollerFor(s) {                 // 6ª,5ª,4ª en la ranura de arriba; 3ª,2ª,1ª abajo
    const top = s <= 2;
    const order = top ? [2, 1, 0] : [3, 4, 5];
    return { x: ROLLERS[order.indexOf(s)] , y: SLOT_Y[top ? 0 : 1] };
  }

  function drawHead(ctx) {
    const p = headPath();
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 18; ctx.shadowOffsetX = 6; ctx.shadowOffsetY = 12;
    ctx.fillStyle = "#2c160c"; ctx.fill(p);
    ctx.restore();
    ctx.save(); ctx.clip(p);
    ctx.drawImage(darkWood(180, 170, "#3b1d10", "rgba(10,3,0,A)", 13), 0, Y0 - 85);
    const g = ctx.createLinearGradient(0, Y0 - 80, 0, Y0 + 80);
    g.addColorStop(0, "rgba(255,210,160,0.12)"); g.addColorStop(0.5, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.3)");
    ctx.fillStyle = g; ctx.fillRect(0, Y0 - 85, 180, 170);
    ctx.restore();
    // ranuras
    for (const sy of SLOT_Y) {
      ctx.save();
      const r = new Path2D(); r.roundRect(36, sy - 11, 118, 22, 11);
      ctx.fillStyle = "#070403"; ctx.fill(r);
      ctx.clip(r); ctx.fillStyle = "rgba(255,255,255,0.05)"; ctx.fillRect(36, sy - 11, 118, 4); ctx.restore();
    }
    // mecánicas: pletinas doradas en los laterales y botones de nácar
    for (const sgn of [-1, 1]) {
      const gy = Y0 + sgn * 74;
      const gg = ctx.createLinearGradient(0, gy - 5, 0, gy + 5);
      gg.addColorStop(0, "#7a5a1e"); gg.addColorStop(0.5, "#f3d58a"); gg.addColorStop(1, "#8a6824");
      ctx.fillStyle = gg; ctx.fillRect(34, gy - 4, 124, 8);
      for (const rx of ROLLERS) {
        ctx.fillStyle = "#b9973f"; ctx.fillRect(rx - 3, gy + sgn * 4, 6, sgn * 14);
        const by = gy + sgn * 30;
        const bg = ctx.createRadialGradient(rx - 4, by - 4, 2, rx, by, 15);
        bg.addColorStop(0, "#fffaf2"); bg.addColorStop(0.5, "#e8dccb"); bg.addColorStop(1, "#a89a86");
        ctx.beginPath(); ctx.ellipse(rx, by, 11, 15, 0, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(90,70,40,0.6)"; ctx.stroke();
      }
    }
    // rodillos de hueso
    for (const sy of SLOT_Y) for (const rx of ROLLERS) {
      const rg = ctx.createLinearGradient(rx - 5, 0, rx + 5, 0);
      rg.addColorStop(0, "#bfb090"); rg.addColorStop(0.5, "#fff9ea"); rg.addColorStop(1, "#a99878");
      ctx.fillStyle = rg; ctx.fillRect(rx - 5, sy - 11, 10, 22);
    }
  }

  // ---------------------------------------------------------------- cuerdas (dinámicas)
  function stringPath(ctx, s, xa, xb, off, phase) {
    // de xa a xb, con desplazamiento sinusoidal (vibración) entre ambos extremos
    ctx.beginPath();
    const n = 28;
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = xa + (xb - xa) * u;
      const y = strY(s, x) + off * Math.sin(Math.PI * u) * phase;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
  }

  function drawStrings(ctx, state, now) {
    for (let s = 0; s < 6; s++) {
      const v = state.vib[s];
      const age = now - v.t0;
      const amp = age >= 0 ? v.a * Math.exp(-age * v.decay) : 0;
      const fret = state.pressed[s];
      const xa = fret > 0 ? fretX(fret) : NUT;
      const wound = s < 3, w = STR_W[s];
      const col = wound ? "#c9cdd2" : "rgba(246,238,220,0.92)";
      // del clavijero a la cejuela
      const rl = rollerFor(s);
      ctx.lineCap = "round";
      ctx.strokeStyle = wound ? "#aeb3b8" : "rgba(240,232,212,0.85)"; ctx.lineWidth = w * 0.9;
      ctx.beginPath(); ctx.moveTo(NUT - 4, strY(s, NUT)); ctx.lineTo(rl.x + (s <= 2 ? 0 : 0), rl.y + (s <= 2 ? 9 : -9)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rl.x - 5, rl.y - 4 + (s % 3)); ctx.lineTo(rl.x + 5, rl.y - 1 + (s % 3)); ctx.lineWidth = w + 1; ctx.stroke();
      // sombra sobre la tapa/diapasón
      ctx.strokeStyle = "rgba(0,0,0,0.32)"; ctx.lineWidth = w + 1.2;
      ctx.beginPath(); ctx.moveTo(NUT, strY(s, NUT) + 4); ctx.lineTo(TIE, strY(s, TIE) + 6); ctx.stroke();
      // tramo muerto (cejuela -> traste pisado)
      if (fret > 0) {
        ctx.strokeStyle = col; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(NUT, strY(s, NUT)); ctx.lineTo(xa, strY(s, xa)); ctx.stroke();
      }
      // tramo que vibra
      if (amp > 0.15) {
        ctx.strokeStyle = wound ? "rgba(210,214,220,0.22)" : "rgba(255,246,225,0.22)"; ctx.lineWidth = w;
        stringPath(ctx, s, xa, SADDLE, amp, 1); ctx.stroke();
        stringPath(ctx, s, xa, SADDLE, amp, -1); ctx.stroke();
        const glow = Math.min(1, amp / 6);
        ctx.strokeStyle = `rgba(255,200,120,${0.25 * glow})`; ctx.lineWidth = w + 6;
        stringPath(ctx, s, xa, SADDLE, 0, 0); ctx.stroke();
      }
      ctx.strokeStyle = col; ctx.lineWidth = w;
      stringPath(ctx, s, xa, SADDLE, amp * 0.6, Math.sin(now * (70 + s * 13))); ctx.stroke();
      if (wound) {                         // entorchado
        ctx.save(); ctx.setLineDash([0.9, 1.3]); ctx.strokeStyle = "rgba(70,74,80,0.55)"; ctx.lineWidth = w;
        stringPath(ctx, s, xa, SADDLE, amp * 0.6, Math.sin(now * (70 + s * 13))); ctx.stroke(); ctx.restore();
      }
      // brillo especular
      ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = Math.max(0.6, w * 0.28);
      ctx.beginPath(); ctx.moveTo(NUT, strY(s, NUT) - w * 0.3); ctx.lineTo(SADDLE, strY(s, SADDLE) - w * 0.3); ctx.stroke();
      // puente -> nudo
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(SADDLE, strY(s, SADDLE)); ctx.lineTo(TIE, strY(s, TIE)); ctx.stroke();
      ctx.beginPath(); ctx.arc(TIE + 4, strY(s, TIE), w + 1.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    }
  }

  // ---------------------------------------------------------------- dedos, cejilla y efectos
  function drawFingers(ctx, state, now) {
    const { voicing, capo, next, notes } = state;
    if (capo > 0) {                      // cejilla (capodastro) de goma negra
      const x = fretX(capo) - 9, hw = neckHW(x) + 10;
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
      const g = ctx.createLinearGradient(x - 8, 0, x + 8, 0);
      g.addColorStop(0, "#151515"); g.addColorStop(0.5, "#3c3c3c"); g.addColorStop(1, "#101010");
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x - 8, Y0 - hw, 16, hw * 2, 7); ctx.fill(); ctx.restore();
      ctx.fillStyle = "#c8a65a"; ctx.font = "700 12px system-ui"; ctx.textAlign = "center";
      ctx.fillText("C" + capo, x, Y0 - hw - 8);
    }
    if (next && next.frets) {            // el siguiente acorde, en fantasma
      for (let s = 0; s < 6; s++) {
        const f = next.frets[s];
        if (f > 0) {
          const x = fingerX(capo + f), y = strY(s, x);
          ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.setLineDash([3, 3]); ctx.lineWidth = 1.6; ctx.strokeStyle = "rgba(150,210,255,0.55)"; ctx.stroke(); ctx.setLineDash([]);
        }
      }
    }
    if (voicing && voicing.frets) {
      const fing = assignFingers(voicing.frets);
      for (let s = 0; s < 6; s++) {
        const f = voicing.frets[s];
        if (f < 0) {
          const x = NUT - 22, y = strY(s, NUT);
          ctx.strokeStyle = "rgba(255,110,90,0.9)"; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.stroke();
        } else if (f === 0) {
          const x = capo > 0 ? fretX(capo) + 12 : NUT - 22, y = strY(s, x);
          ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,225,160,0.9)"; ctx.stroke();
        } else {
          const x = fingerX(capo + f), y = strY(s, x);
          ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
          const g = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, 14);
          g.addColorStop(0, "#ffe2a6"); g.addColorStop(0.55, "#f0a43a"); g.addColorStop(1, "#a35f0e");
          ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.restore();
          ctx.fillStyle = "#2a1505"; ctx.font = "800 14px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText(String(fing[s] || ""), x, y + 1); ctx.textBaseline = "alphabetic";
        }
      }
    }
    // notas punteadas / pulgar (detectadas en el original): brillan y se apagan
    for (const n of notes) {
      const age = now - n.t0;
      if (age < 0 || age > 0.6) continue;
      const a = 1 - age / 0.6;
      const x = n.fret > 0 ? fingerX(capo + n.fret) : (capo > 0 ? fretX(capo) + 12 : NUT - 22), y = strY(n.s, x);
      ctx.beginPath(); ctx.arc(x, y, 12 + 6 * (1 - a), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(110,220,255,${0.55 * a})`; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = `rgba(200,245,255,${a})`; ctx.stroke();
    }
  }

  // dedos (1 índice … 4 meñique) en orden de traste; misma casilla en varias cuerdas = cejilla
  function assignFingers(frets) {
    const used = frets.map((f, s) => [f, s]).filter(([f]) => f > 0).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = Array(6).fill(0);
    const minF = used.length ? used[0][0] : 0;
    const barre = used.filter(([f]) => f === minF).length >= 3 && used.length > 4;
    let finger = barre ? 2 : 1;
    let lastF = -1;
    for (const [f, s] of used) {
      if (barre && f === minF) { out[s] = 1; continue; }
      if (f !== lastF || !barre) { out[s] = Math.min(4, finger++); } else out[s] = Math.min(4, finger - 1);
      lastF = f;
    }
    return out;
  }

  function drawStrokeFx(ctx, fx, now) {
    for (const e of fx) {
      const age = now - e.t0;
      if (age < -0.01 || age > e.len + 0.35) continue;
      const u = Math.max(0, Math.min(1, age / Math.max(0.02, e.len)));
      const fade = age > e.len ? 1 - (age - e.len) / 0.35 : 1;
      const x = e.x || 1090;
      const yTop = strY(0, x) - 22, yBot = strY(5, x) + 22;
      const yc = e.dir >= 0 ? yTop + (yBot - yTop) * u : yBot - (yBot - yTop) * u;
      const col = e.kind === "R" ? "255,120,80" : e.kind === "X" ? "200,200,200" : e.kind === "G" ? "255,230,150" : e.dir >= 0 ? "255,190,90" : "120,210,255";
      const gr = ctx.createRadialGradient(x, yc, 2, x, yc, 46);
      gr.addColorStop(0, `rgba(${col},${0.55 * fade * (0.4 + 0.6 * e.acc)})`); gr.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, yc, 46, 0, Math.PI * 2); ctx.fill();
      // flecha de dirección
      ctx.save(); ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = `rgb(${col})`; ctx.font = "800 34px system-ui"; ctx.textAlign = "center";
      const label = e.kind === "R" ? "R" : e.kind === "X" ? "✕" : e.kind === "G" ? "G" : e.kind === "P" ? "p" : e.kind === "N" ? "•" : e.dir >= 0 ? "↓" : "↑";
      ctx.fillText(label, x + 70, Y0 + 12);
      ctx.restore();
    }
  }

  const PICKS = {
    dedos: null,
    fina: { col: ["#ffe08a", "#d59a1c"], w: 34 },
    media: { col: ["#ff8a7a", "#b3261e"], w: 36 },
    gruesa: { col: ["#9fd8ff", "#1f6fb2"], w: 38 },
    concha: { col: ["#d9a86a", "#5a3212"], w: 38, shell: true },
  };
  function drawPick(ctx, x, y, kind, tilt, alpha = 1) {
    const p = PICKS[kind];
    if (!p) return;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(tilt);
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 10; ctx.shadowOffsetX = 5; ctx.shadowOffsetY = 7;
    const w = p.w, h = w * 1.18;
    const path = new Path2D();
    path.moveTo(0, h * 0.55);                                  // la punta (toca la cuerda)
    path.bezierCurveTo(-w * 0.18, h * 0.38, -w * 0.62, -h * 0.05, -w * 0.5, -h * 0.32);
    path.bezierCurveTo(-w * 0.38, -h * 0.55, w * 0.38, -h * 0.55, w * 0.5, -h * 0.32);
    path.bezierCurveTo(w * 0.62, -h * 0.05, w * 0.18, h * 0.38, 0, h * 0.55);
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, p.col[0]); g.addColorStop(1, p.col[1]);
    ctx.fillStyle = g; ctx.fill(path);
    ctx.shadowColor = "transparent";
    if (p.shell) {                                             // carey
      const r = rng(9);
      ctx.save(); ctx.clip(path);
      for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(40,15,0,${0.2 + r() * 0.35})`; ctx.beginPath(); ctx.ellipse((r() - 0.5) * w, (r() - 0.5) * h, 3 + r() * 7, 2 + r() * 4, r() * 3, 0, 7); ctx.fill(); }
      ctx.restore();
    }
    const hl = ctx.createLinearGradient(-w / 2, -h / 2, 0, 0);
    hl.addColorStop(0, "rgba(255,255,255,0.55)"); hl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hl; ctx.fill(path);
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.stroke(path);
    ctx.restore();
  }

  function drawHover(ctx, st) {
    const hover = st.hover;
    if (!hover) return;
    if (st.pick && st.pick !== "dedos") { drawPick(ctx, hover.x + 4, hover.y - 18, st.pick, (hover.tilt || 0) - 0.35); return; }
    const g = ctx.createRadialGradient(hover.x, hover.y, 2, hover.x, hover.y, 34);
    g.addColorStop(0, "rgba(255,235,200,0.35)"); g.addColorStop(1, "rgba(255,235,200,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hover.x, hover.y, 34, 0, Math.PI * 2); ctx.fill();
  }

  // secuencia sobre el mástil: anterior · actual · siguiente
  function drawSequence(ctx, seq) {
    if (!seq) return;
    const y = 70;
    const items = [
      [seq.prev, 250, 22, "rgba(190,195,205,0.55)", "anterior"],
      [seq.cur, 470, 40, "#ffcf7a", "ahora"],
      [seq.next, 700, 26, "#8fd3ff", seq.nextIn || "siguiente"],
    ];
    ctx.save();
    ctx.textAlign = "center";
    for (const [name, x, size, col, tag] of items) {
      if (!name) continue;
      const isCur = tag === "ahora";
      ctx.font = `600 ${size}px "Iowan Old Style", Georgia, serif`;
      const tw = ctx.measureText(name).width + 34;
      const box = new Path2D(); box.roundRect(x - tw / 2, y - size - 6, tw, size + 22, 10);
      ctx.fillStyle = isCur ? "rgba(40,28,14,0.85)" : "rgba(20,21,24,0.7)"; ctx.fill(box);
      ctx.lineWidth = isCur ? 1.6 : 1; ctx.strokeStyle = isCur ? "rgba(255,190,90,0.8)" : "rgba(255,255,255,0.12)"; ctx.stroke(box);
      ctx.fillStyle = col; ctx.fillText(name, x, y + 4);
      ctx.font = "600 10px system-ui"; ctx.fillStyle = "rgba(200,200,210,0.6)";
      ctx.fillText(tag.toUpperCase(), x, y - size - 12);
    }
    ctx.fillStyle = "rgba(200,200,210,0.35)"; ctx.font = "700 22px system-ui";
    ctx.fillText("›", 360, y - 4); ctx.fillText("›", 590, y - 4);
    ctx.restore();
  }

  // zona donde se rasguea con el ratón: entre el final del diapasón y el puente
  const STRUM_X = [FB_END - 70, BRIDGE.x0 - 6];
  function inStrumZone(x, y) {
    return x >= STRUM_X[0] && x <= STRUM_X[1] && y >= strY(0, x) - 40 && y <= strY(5, x) + 40;
  }
  function inTapPlate(x, y, ctx) {
    const { lower, upper } = tapPlatePaths();
    return ctx.isPointInPath(lower, x, y) || ctx.isPointInPath(upper, x, y);
  }

  // ---------------------------------------------------------------- objeto principal
  class Guitar {
    constructor(canvas) {
      this.cv = canvas; this.ctx = canvas.getContext("2d");
      this.staticCv = null; this.scale = 1;
      this.state = {
        vib: Array.from({ length: 6 }, () => ({ t0: -9, a: 0, decay: 3 })),
        pressed: [0, 0, 0, 0, 0, 0], voicing: null, next: null, capo: 0, notes: [], fx: [], hover: null, pick: "dedos", seq: null,
      };
      this.hitCtx = mk(4, 4).getContext("2d");
      this.resize();
      new ResizeObserver(() => this.resize()).observe(canvas);
    }
    resize() {
      const r = this.cv.getBoundingClientRect();
      if (!r.width) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.scale = r.width / W * dpr;
      this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.width * dpr * H / W);
      const sc = mk(this.cv.width, this.cv.height), c = sc.getContext("2d");
      c.scale(this.scale, this.scale); drawStatic(c);
      this.staticCv = sc;
    }
    toDesign(ev) {
      const r = this.cv.getBoundingClientRect();
      return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * W / r.width };
    }
    setChord(voicing, capo, next) {
      this.state.voicing = voicing; this.state.capo = capo || 0; this.state.next = next;
      this.state.pressed = voicing && voicing.frets ? voicing.frets.map(f => f > 0 ? (capo || 0) + f : (capo || 0)) : [capo, capo, capo, capo, capo, capo].map(c => c || 0);
    }
    pluck(s, vel, at, muted) {
      const v = this.state.vib[s];
      v.t0 = at; v.a = (muted ? 1.5 : 2.5 + 6 * vel); v.decay = muted ? 25 : 2.2 + s * 0.35;
    }
    flashNote(s, fret, at) { this.state.notes.push({ s, fret, t0: at }); if (this.state.notes.length > 40) this.state.notes.shift(); }
    strokeFx(kind, dir, acc, at, len) { this.state.fx.push({ kind, dir, acc, t0: at, len: len || 0.06 }); if (this.state.fx.length > 30) this.state.fx.shift(); }
    draw(now) {
      const c = this.ctx;
      c.setTransform(1, 0, 0, 1, 0, 0);
      if (this.staticCv) c.drawImage(this.staticCv, 0, 0);
      c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      drawStrings(c, this.state, now);
      drawFingers(c, this.state, now);
      drawStrokeFx(c, this.state.fx, now);
      drawSequence(c, this.state.seq);
      // en automático, la púa elegida acompaña cada golpe
      if (this.state.pick && this.state.pick !== "dedos" && !this.state.hover) {
        const e = this.state.fx[this.state.fx.length - 1];
        if (e && now - e.t0 < e.len + 0.25 && "DURX".includes(e.kind)) {
          const u = Math.max(0, Math.min(1, (now - e.t0) / Math.max(0.02, e.len)));
          const x = 1090, yT = strY(0, x) - 26, yB = strY(5, x) + 26, y = e.dir >= 0 ? yT + (yB - yT) * u : yB - (yB - yT) * u;
          drawPick(c, x + 4, y - 16, this.state.pick, e.dir >= 0 ? -0.25 : -0.55, 1 - Math.max(0, now - e.t0 - e.len) / 0.25);
        }
      }
      drawHover(c, this.state);
    }
    stringsCrossed(p0, p1) {
      // cuerdas que cruza el ratón entre dos puntos, en orden
      const out = [];
      for (let s = 0; s < 6; s++) {
        const a = p0.y - strY(s, p0.x), b = p1.y - strY(s, p1.x);
        if ((a < 0 && b >= 0) || (a > 0 && b <= 0)) out.push({ s, u: a / (a - b) });
      }
      out.sort((m, n) => m.u - n.u);
      return out;
    }
    inStrumZone(x, y) { return inStrumZone(x, y); }
    inTapPlate(x, y) { return inTapPlate(x, y, this.hitCtx); }
  }

  return { Guitar, W, H, Y0, STR_MIDI, fretX, strY, NUT, SADDLE, HOLE, BRIDGE, FB_END, assignFingers };
})();
