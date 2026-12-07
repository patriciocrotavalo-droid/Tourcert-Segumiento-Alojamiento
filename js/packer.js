/* Optimizador de cortes (guillotina) — distribuye piezas rectangulares en planchas.
 * Todo en milímetros. Determinista: mismas piezas => mismo plano.
 * Sin dependencias: funciona en el navegador y en Node (para pruebas). */
(function (root) {
  'use strict';

  const EPS = 1e-6;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Una pasada de empaquetado con un orden y reglas dadas. */
  function packOnce(units, cfg, fit, split) {
    const k = cfg.kerf, trim = cfg.trim;
    const uL = cfg.L - 2 * trim + k;   // el último corte de la plancha no pierde sierra
    const uW = cfg.W - 2 * trim + k;
    const sheets = [];
    const unplaced = [];

    const newSheet = () => {
      const s = { free: [{ x: 0, y: 0, w: uL, h: uW }], placed: [] };
      sheets.push(s);
      return s;
    };

    const scoreOf = (f, pw, ph) => {
      const lw = f.w - pw, lh = f.h - ph;
      if (fit === 'baf') return f.w * f.h - pw * ph + Math.min(lw, lh) * 1e-3;
      if (fit === 'bssf') return Math.min(lw, lh) * 1e6 + Math.max(lw, lh);
      return Math.max(lw, lh) * 1e6 + Math.min(lw, lh); // blsf
    };

    const findBest = (sheetList) => {
      let best = null;
      for (let si = 0; si < sheetList.length; si++) {
        const free = sheetList[si].free;
        for (let fi = 0; fi < free.length; fi++) {
          const f = free[fi];
          for (const o of u.orients) {
            const pw = o[0] + k, ph = o[1] + k;
            if (pw <= f.w + EPS && ph <= f.h + EPS) {
              const sc = scoreOf(f, pw, ph);
              if (!best || sc < best.sc) best = { s: sheetList[si], fi, o, pw, ph, sc };
            }
          }
        }
      }
      return best;
    };

    let u;
    for (u of units) {
      u.orients = u.noRot || Math.abs(u.l - u.a) < EPS ? [[u.l, u.a, false]] : [[u.l, u.a, false], [u.a, u.l, true]];
      let best = findBest(sheets);
      if (!best) {
        const s = newSheet();
        best = findBest([s]);
        if (!best) { sheets.pop(); unplaced.push(u); continue; }
      }
      const { s, fi, o, pw, ph } = best;
      const f = s.free[fi];
      s.placed.push({ x: trim + f.x, y: trim + f.y, w: o[0], h: o[1], rot: o[2], u });
      s.free.splice(fi, 1);
      const lw = f.w - pw, lh = f.h - ph;
      let horiz;
      switch (split) {
        case 'sas': horiz = lw < lh; break;
        case 'las': horiz = lw >= lh; break;
        case 'minarea': horiz = pw * lh > lw * ph; break;
        case 'maxarea': horiz = !(pw * lh > lw * ph); break;
        case 'h': horiz = true; break;
        default: horiz = false;
      }
      let right, bottom;
      if (horiz) {
        right = { x: f.x + pw, y: f.y, w: lw, h: ph };
        bottom = { x: f.x, y: f.y + ph, w: f.w, h: lh };
      } else {
        right = { x: f.x + pw, y: f.y, w: lw, h: f.h };
        bottom = { x: f.x, y: f.y + ph, w: pw, h: lh };
      }
      if (right.w > EPS && right.h > EPS) s.free.push(right);
      if (bottom.w > EPS && bottom.h > EPS) s.free.push(bottom);
    }
    return { sheets, unplaced };
  }

  function scorePlan(r) {
    if (r.unplaced.length) return Infinity;
    let minUsed = Infinity;
    for (const s of r.sheets) {
      const used = s.placed.reduce((a, p) => a + p.w * p.h, 0);
      if (used < minUsed) minUsed = used;
    }
    // menos planchas primero; luego, concentrar el desperdicio en una sola plancha
    return r.sheets.length * 1e12 + (r.sheets.length ? minUsed : 0);
  }

  const SORTS = {
    area: (a, b) => b.l * b.a - a.l * a.a,
    long: (a, b) => Math.max(b.l, b.a) - Math.max(a.l, a.a) || b.l * b.a - a.l * a.a,
    short: (a, b) => Math.min(b.l, b.a) - Math.min(a.l, a.a) || b.l * b.a - a.l * a.a,
    perim: (a, b) => (b.l + b.a) - (a.l + a.a),
    width: (a, b) => b.a - a.a || b.l - a.l,
  };

  /** units: [{l,a,noRot,no,...}]  cfg: {L,W,kerf,trim,iters}
   *  Devuelve {sheets:[{placed,free}], unplaced, stats} */
  function pack(units, cfg) {
    cfg = Object.assign({ kerf: 3, trim: 0, iters: 160 }, cfg);
    if (cfg.L < cfg.W) { const t = cfg.L; cfg.L = cfg.W; cfg.W = t; }
    const usable = (cfg.L - 2 * cfg.trim) * (cfg.W - 2 * cfg.trim);
    // piezas que no caben nunca
    const ok = [], tooBig = [];
    for (const u of units) {
      const fitsA = u.l <= cfg.L - 2 * cfg.trim + EPS && u.a <= cfg.W - 2 * cfg.trim + EPS;
      const fitsB = !u.noRot && u.a <= cfg.L - 2 * cfg.trim + EPS && u.l <= cfg.W - 2 * cfg.trim + EPS;
      (fitsA || fitsB ? ok : tooBig).push(u);
    }
    let best = null, bestScore = Infinity;
    const consider = (list, fit, split) => {
      const r = packOnce(list, cfg, fit, split);
      const sc = scorePlan(r);
      if (sc < bestScore) { best = r; bestScore = sc; }
    };
    if (ok.length) {
      const fits = ['baf', 'bssf', 'blsf'];
      const splits = ['sas', 'las', 'minarea', 'maxarea', 'h', 'v'];
      for (const sn of Object.keys(SORTS)) {
        const list = ok.slice().sort(SORTS[sn]);
        for (const f of fits) for (const s of splits) consider(list, f, s);
      }
      const rnd = mulberry32(12345 + ok.length);
      const base = ok.slice().sort(SORTS.area);
      for (let i = 0; i < cfg.iters; i++) {
        const list = base.slice();
        // mezcla parcial: intercambia algunas posiciones cercanas
        const swaps = 2 + Math.floor(rnd() * Math.max(2, list.length / 3));
        for (let j = 0; j < swaps; j++) {
          const a = Math.floor(rnd() * list.length);
          const b = Math.min(list.length - 1, a + 1 + Math.floor(rnd() * 4));
          const t = list[a]; list[a] = list[b]; list[b] = t;
        }
        const fit = fits[Math.floor(rnd() * 3)];
        const split = splits[Math.floor(rnd() * splits.length)];
        consider(list, fit, split);
      }
    } else {
      best = { sheets: [], unplaced: [] };
    }
    // sobrantes reales (descontando el ancho de sierra) y aprovechamiento
    let usedArea = 0;
    for (const s of best.sheets) {
      s.used = s.placed.reduce((a, p) => a + p.w * p.h, 0);
      usedArea += s.used;
      s.leftovers = s.free
        .map(f => ({ x: cfg.trim + f.x, y: cfg.trim + f.y, w: f.w - cfg.kerf, h: f.h - cfg.kerf }))
        .filter(f => f.w >= 150 && f.h >= 150)
        .sort((a, b) => b.w * b.h - a.w * a.h);
    }
    const n = best.sheets.length;
    return {
      sheets: best.sheets,
      unplaced: best.unplaced.concat(tooBig),
      cfg,
      stats: {
        sheets: n,
        usedArea,
        sheetArea: cfg.L * cfg.W,
        efficiency: n ? usedArea / (n * cfg.L * cfg.W) : 0,
        wasteArea: n ? n * cfg.L * cfg.W - usedArea : 0,
        usableArea: usable,
      },
    };
  }

  root.Packer = { pack };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Packer;
})(typeof window !== 'undefined' ? window : globalThis);
