/* Generador de muebles a medida.
 * A partir de unas pocas medidas calcula todas las piezas, los herrajes y las cajas 3D.
 * Milímetros. "l" = largo (sentido de la veta), "a" = ancho.
 * Ejes 3D: x derecha, y arriba, z hacia el frente (z=0 es el fondo del mueble). */
(function (root) {
  'use strict';

  const GAP = 3;                 // holgura entre puertas/frentes
  const SLIDE_RAIL = 13;         // espacio por lado para la corredera
  const DRAWER_T = 15;           // grosor del cajón (MDF 15)
  const SLIDES = [250, 300, 350, 400, 450, 500, 550, 600];

  const TYPES = {
    closet:      { name: 'Closet / Ropero',   icon: '🧥', kind: 'modulo' },
    cajonera:    { name: 'Cajonera',          icon: '🗄️', kind: 'modulo' },
    cocina_bajo: { name: 'Cocina · mueble bajo', icon: '🍳', kind: 'modulo' },
    cocina_alto: { name: 'Cocina · mueble alto', icon: '🥣', kind: 'modulo' },
    librero:     { name: 'Librero / Repisero', icon: '📚', kind: 'modulo' },
    mesa_noche:  { name: 'Mesa de noche',     icon: '🛏️', kind: 'modulo' },
    mueble_tv:   { name: 'Mueble de TV',      icon: '📺', kind: 'modulo' },
    escritorio:  { name: 'Escritorio',        icon: '🖥️', kind: 'escritorio' },
    puerta:      { name: 'Puerta de MDF',     icon: '🚪', kind: 'puerta' },
    piso:        { name: 'Piso (por m²)',     icon: '🟫', kind: 'piso' },
  };

  let uid = 0;
  const newId = () => 'i' + Date.now().toString(36) + (uid++).toString(36);

  const col = (o) => Object.assign({ w: 0, shelves: 0, drawers: 0, df: 180, doors: 0, bar: false }, o);

  const PRESETS = {
    closet: {
      params: { W: 1800, H: 2400, D: 580, T: 18, backT: 3, P: 80 },
      cols: [col({ shelves: 3, doors: 2 }), col({ doors: 2, bar: true }), col({ shelves: 2, drawers: 3, df: 200, doors: 2 })],
    },
    cajonera: {
      params: { W: 500, H: 800, D: 450, T: 18, backT: 3, P: 0 },
      cols: [col({ drawers: 4, df: 180 })],
    },
    cocina_bajo: {
      params: { W: 800, H: 870, D: 560, T: 18, backT: 3, P: 100 },
      cols: [col({ shelves: 1, doors: 2 })],
    },
    cocina_alto: {
      params: { W: 800, H: 700, D: 330, T: 18, backT: 3, P: 0 },
      cols: [col({ shelves: 1, doors: 2 })],
    },
    librero: {
      params: { W: 900, H: 1800, D: 300, T: 18, backT: 3, P: 0 },
      cols: [col({ shelves: 4 }), col({ shelves: 4 })],
    },
    mesa_noche: {
      params: { W: 450, H: 500, D: 400, T: 18, backT: 3, P: 60 },
      cols: [col({ drawers: 2, df: 150 })],
    },
    mueble_tv: {
      params: { W: 1600, H: 500, D: 400, T: 18, backT: 3, P: 60 },
      cols: [col({ drawers: 2, df: 180 }), col({ shelves: 1 }), col({ shelves: 1, doors: 2 })],
    },
    escritorio: {
      params: { W: 1200, H: 750, D: 600, T: 18, skirt: 150, shelf: 0 },
      cols: [],
    },
    puerta: {
      params: { W: 900, H: 2100, T: 18, n: 1, double: 0 },
      cols: [],
    },
    piso: {
      params: { W: 4000, D: 3000, waste: 8, price: 0 },
      cols: [],
    },
  };

  function defaultItem(type) {
    const pr = PRESETS[type];
    return {
      id: newId(), type, name: TYPES[type].name.replace(/ ·.*$/, ''),
      params: Object.assign({}, pr.params),
      cols: pr.cols.map(c => Object.assign({}, c)),
      ov: {},   // piezas editadas a mano: { clave: {l,a,qty} }
      area: null, incl: true, labor: 0, finish: 0,
    };
  }

  const r1 = (n) => Math.round(n * 10) / 10;
  const hingeFor = (hd) => (hd <= 900 ? 2 : hd <= 1600 ? 3 : hd <= 2000 ? 4 : 5);

  /* ---------- generador de módulos (closet, cajonera, cocina...) ---------- */
  function genModulo(item) {
    const p = item.params, T = p.T, bt = p.backT || 0;
    const W = p.W, H = p.H, D = p.D, P = p.P || 0;
    const Dc = D - bt;                 // profundidad del cuerpo sin el fondo
    const Hint = H - P - 2 * T;        // alto interior
    const n = Math.max(1, item.cols.length);
    const pieces = [], boxes = [], hw = [], warn = [];

    const add = (key, name, t, l, a, qty, o) => {
      if (qty <= 0 || l <= 0 || a <= 0) return;
      pieces.push(Object.assign({ key, name, t, l: r1(l), a: r1(a), qty, eL: 0, eA: 0, visible: false }, o));
    };
    const hwAdd = (id, name, qty) => { if (qty > 0) hw.push({ id, name, qty }); };
    const box = (x, y, z, w, h, d, kind, extra) => boxes.push(Object.assign({ x, y, z, w, h, d, kind }, extra));

    // ancho interior de cada cuerpo
    const totalInner = W - 2 * T - (n - 1) * T;
    let fixedSum = 0, autos = 0;
    item.cols.forEach(c => { if (c.w > 0) fixedSum += c.w; else autos++; });
    const autoW = autos ? (totalInner - fixedSum) / autos : 0;
    const widths = item.cols.map(c => (c.w > 0 ? c.w : autoW));
    const sumW = widths.reduce((a, b) => a + b, 0);
    if (Math.abs(sumW - totalInner) > 1) warn.push('Los anchos de los cuerpos no suman el ancho total: faltan o sobran ' + r1(Math.abs(totalInner - sumW) / 10) + ' cm. Deja un cuerpo en "auto".');
    if (autos && autoW < 100) warn.push('Un cuerpo en automático quedó muy angosto (' + r1(autoW / 10) + ' cm). Revisa los anchos.');

    // estructura
    add('lat', 'Lateral', T, H, Dc, 2, { eL: 1, visible: true });
    add('top', 'Tapa superior', T, W - 2 * T, Dc, 1, { eL: 1, visible: true });
    add('base', 'Base', T, W - 2 * T, Dc, 1, { eL: 1 });
    if (n > 1) add('div', 'Divisor vertical', T, Hint, Dc, n - 1, { eL: 1 });
    if (P > 0) add('plinth', 'Zócalo', T, W - 2 * T, P, 1, { visible: true });
    if (bt > 0) add('back', 'Fondo', bt, H - P - 4, W - 4, 1, { fondo: true });

    box(0, 0, bt, T, H, Dc, 'body');
    box(W - T, 0, bt, T, H, Dc, 'body');
    box(T, H - T, bt, W - 2 * T, T, Dc, 'body');
    box(T, P, bt, W - 2 * T, T, Dc, 'body');
    if (P > 0) box(T, 0, D - 50 - T, W - 2 * T, P, T, 'body');
    if (bt > 0) box(0, P, 0, W, H - P, bt, 'back');

    let x = T;

    item.cols.forEach((c, ci) => {
      const wi = widths[ci];
      const tag = n > 1 ? ' C' + (ci + 1) : '';
      const xi = x;
      if (ci < n - 1) box(xi + wi, P + T, bt, T, Hint, Dc, 'body');

      // cajones: se apilan desde abajo; el frente cubre el canto de los costados
      const nd = c.drawers | 0;
      const df = c.df > 0 ? c.df : 180;
      const drawerZone = nd * (df + GAP);
      if (nd > 0) {
        const L = (() => { let s = SLIDES[0]; for (const v of SLIDES) if (v <= Dc - 30) s = v; return s; })();
        const Bw = wi - 2 * SLIDE_RAIL, Bh = Math.max(60, df - 40);
        add('dfr' + ci, 'Frente de cajón' + tag, T, Bw + 2 * SLIDE_RAIL + T - GAP, df, nd, { eL: 2, eA: 2, visible: true });
        add('dsd' + ci, 'Lateral de cajón' + tag, DRAWER_T, L, Bh, nd * 2);
        add('dfb' + ci, 'Frente/trasera interior de cajón' + tag, DRAWER_T, Bw - 2 * DRAWER_T, Bh, nd * 2);
        add('dbt' + ci, 'Fondo de cajón' + tag, Math.max(3, bt || 3), Bw - 2 * DRAWER_T + 12, L - 2 * DRAWER_T + 12, nd, { fondo: true });
        hwAdd('slide', 'Correderas telescópicas ' + L + ' mm (par)', nd);
        hwAdd('handle', 'Tiradores', nd);
        if (drawerZone > Hint) warn.push('Cuerpo ' + (ci + 1) + ': los cajones no caben en el alto interior (' + r1(Hint / 10) + ' cm). Reduce el alto de frente o la cantidad.');
        for (let i = 0; i < nd; i++) {
          const yf = P + GAP / 2 + i * (df + GAP);
          box(xi - T / 2 + GAP / 2, yf, D, wi + T - GAP, df, T, 'drawer');
          box(xi + SLIDE_RAIL, P + T + 2 + i * (df + GAP), D - L, Bw, Bh, L, 'drawerbox');
        }
      }

      // puertas: cubren desde arriba del último cajón hasta la tapa superior
      const nds = c.doors | 0;
      if (nds > 0) {
        const hd = H - P - drawerZone - GAP;
        const pitch = wi + T;
        const wd = (pitch - GAP * nds) / nds;
        if (hd < 150) warn.push('Cuerpo ' + (ci + 1) + ': casi no queda espacio para la puerta sobre los cajones.');
        else {
          add('door' + ci, 'Puerta' + tag, T, hd, wd, nds, { eL: 2, eA: 2, visible: true });
          hwAdd('hinge', 'Bisagras de cazoleta 35 mm', nds * hingeFor(hd));
          hwAdd('handle', 'Tiradores', nds);
          if (wd > 600) warn.push('Cuerpo ' + (ci + 1) + ': las puertas quedan de ' + r1(wd / 10) + ' cm de ancho. Con más de 60 cm conviene poner 2 puertas.');
          for (let i = 0; i < nds; i++) {
            box(xi - T / 2 + GAP / 2 + i * (wd + GAP), P + drawerZone + GAP / 2, D, wd, hd, T, 'door');
          }
        }
      }

      // repisas: reparten el espacio libre sobre los cajones
      const ns = c.shelves | 0;
      const yBase = P + T + Math.max(0, drawerZone);
      const yTop = H - T;
      if (ns > 0) {
        const dsh = Dc - (nds > 0 ? 20 : 5);
        add('sh' + ci, 'Repisa' + tag, T, wi - 2, dsh, ns, { eL: 1, visible: false });
        hwAdd('pin', 'Soportes de repisa', ns * 4);
        const span = wi - 2;
        const maxSpan = T >= 18 ? 800 : 650;
        if (span > maxSpan) warn.push('Cuerpo ' + (ci + 1) + ': la repisa mide ' + r1(span / 10) + ' cm y se puede doblar con peso. Añade un divisor o un refuerzo.');
        for (let i = 1; i <= ns; i++) {
          const y = yBase + (i * (yTop - yBase)) / (ns + 1) - T / 2;
          box(xi + 1, y, bt, wi - 2, T, dsh, 'shelf');
        }
      }
      if (c.bar) {
        hwAdd('bar', 'Barra para colgar (ancho interior ' + r1(wi / 10) + ' cm)', 1);
        hwAdd('barsup', 'Soportes de barra', 2);
        box(xi, yTop - 90, bt + Dc / 2 - 12, wi, 24, 24, 'bar');
      }
      x += wi + T;
    });

    if (P > 0) hwAdd('leveler', 'Niveladores / patas regulables', 4 + 2 * (n - 1));
    return { pieces, boxes, hw, warn, dims: { W, H, D: D + T } };
  }

  /* ---------- escritorio ---------- */
  function genEscritorio(item) {
    const p = item.params, T = p.T, W = p.W, H = p.H, D = p.D, S = p.skirt || 150;
    const pieces = [], boxes = [], hw = [], warn = [];
    const add = (key, name, t, l, a, qty, o) => {
      if (qty <= 0 || l <= 0 || a <= 0) return;
      pieces.push(Object.assign({ key, name, t, l: r1(l), a: r1(a), qty, eL: 0, eA: 0, visible: true }, o));
    };
    const box = (x, y, z, w, h, d, kind) => boxes.push({ x, y, z, w, h, d, kind });
    add('tapa', 'Tapa', T, W, D, 1, { eL: 2, eA: 2 });
    add('lat', 'Panel lateral', T, H - T, D - 60, 2, { eL: 1 });
    add('faldon', 'Faldón trasero', T, W - 2 * T, S, 1, { eL: 1 });
    if (p.shelf) add('repisa', 'Repisa inferior', T, W - 2 * T, D - 100, 1, { eL: 1 });
    box(0, H - T, 0, W, T, D, 'body');
    box(0, 0, 30, T, H - T, D - 60, 'body');
    box(W - T, 0, 30, T, H - T, D - 60, 'body');
    box(T, H - T - S, 30, W - 2 * T, S, T, 'body');
    if (p.shelf) box(T, 120, 60, W - 2 * T, T, D - 100, 'shelf');
    if (W - 2 * T > 1000) warn.push('La tapa mide más de 1 m entre apoyos. Considera un refuerzo central bajo la tapa.');
    hw.push({ id: 'leveler', name: 'Niveladores / patas regulables', qty: 4 });
    return { pieces, boxes, hw, warn, dims: { W, H, D } };
  }

  /* ---------- puerta de MDF ---------- */
  function genPuerta(item) {
    const p = item.params, n = Math.max(1, p.n | 0);
    const pieces = [{ key: 'hoja', name: 'Hoja de puerta' + (p.double ? ' (2 capas pegadas)' : ''), t: p.T, l: p.H, a: p.W, qty: n * (p.double ? 2 : 1), eL: 2, eA: 2, visible: true }];
    const hw = [
      { id: 'hinge', name: 'Bisagras', qty: n * hingeFor(p.H) },
      { id: 'handle', name: 'Manija o cerradura', qty: n },
    ];
    const warn = [];
    if (p.W > 1000) warn.push('La hoja mide más de 1 m de ancho: puede torcerse. Considera 2 hojas.');
    return { pieces, boxes: [{ x: 0, y: 0, z: 0, w: p.W, h: p.H, d: p.T * (p.double ? 2 : 1), kind: 'body' }], hw, warn, dims: { W: p.W, H: p.H, D: 300 }, extra: [] };
  }

  /* ---------- piso (se vende por m²) ---------- */
  function genPiso(item) {
    const p = item.params, area = (p.W * p.D) / 1e6, need = area * (1 + (p.waste || 0) / 100);
    return {
      pieces: [], hw: [], warn: [],
      boxes: [{ x: 0, y: 0, z: 0, w: p.W, h: 25, d: p.D, kind: 'shelf' }],
      dims: { W: p.W, H: Math.max(200, p.D / 6), D: p.D },
      extra: [{ name: 'Piso (' + r1(area) + ' m² + ' + (p.waste || 0) + '% de desperdicio)', qty: Math.ceil(need * 100) / 100, unit: 'm²', unitPrice: p.price || 0 }],
      area, need,
    };
  }

  /** Devuelve piezas (con ediciones aplicadas), cajas 3D, herrajes y avisos. */
  function generate(item) {
    const kind = TYPES[item.type].kind;
    const g = kind === 'escritorio' ? genEscritorio(item) : kind === 'puerta' ? genPuerta(item) : kind === 'piso' ? genPiso(item) : genModulo(item);
    if (!g.extra) g.extra = [];
    g.pieces.forEach(pc => {
      const o = item.ov && item.ov[pc.key];
      pc.orig = { l: pc.l, a: pc.a, qty: pc.qty };
      if (o) {
        pc.l = o.l; pc.a = o.a; pc.qty = o.qty; pc.edited = true;
      }
    });
    // consolidar herrajes iguales
    const byName = {};
    g.hw.forEach(h => { const k = h.id + '|' + h.name; if (byName[k]) byName[k].qty += h.qty; else byName[k] = Object.assign({}, h); });
    g.hw = Object.values(byName);
    return g;
  }

  root.Furniture = { TYPES, PRESETS, defaultItem, generate, GAP, newId };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Furniture;
})(typeof window !== 'undefined' ? window : globalThis);
