/* Carpintería · app principal (celular primero, sin servidor, guarda en el teléfono). */
(function () {
  'use strict';
  const F = window.Furniture, PK = window.Packer;

  /* ---------------- utilidades ---------------- */
  const KEY = 'carpintero.v1';
  const mem = {};
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] || null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (n) => Math.round(n * 10) / 10;
  const cm = (mm) => String(r1(mm / 10));
  const parseNum = (s) => { const n = parseFloat(String(s).replace(',', '.').replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; };
  const money = (n) => '$' + (Math.round(n * 100) / 100).toFixed(2);
  const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const $ = (s, el) => (el || document).querySelector(s);

  /* ---------------- datos ---------------- */
  let DB = { projects: [] };
  try { const raw = LS.get(KEY); if (raw) DB = JSON.parse(raw); } catch (e) { DB = { projects: [] }; }
  if (!DB.projects) DB.projects = [];
  const persist = () => LS.set(KEY, JSON.stringify(DB));

  const SHEET_PRESETS = [[2440, 1220], [2440, 1830], [2750, 1830]];
  const defaultSheet = (t) => (t <= 6 ? { L: 2440, W: 1220, price: 0 } : { L: 2440, W: 1830, price: 0 });

  function newProject(name) {
    return {
      id: uid(), name: name || 'Trabajo nuevo', created: Date.now(), items: [], free: [],
      settings: { kerf: 3, trim: 0, grain: false }, sheets: {}, prices: {}, labor: 0, margin: 30, iva: 0,
    };
  }
  const getProject = (id) => DB.projects.find((p) => p.id === id);
  const sheetCfg = (pr, t) => { if (!pr.sheets[t]) pr.sheets[t] = defaultSheet(+t); return pr.sheets[t]; };

  /* ---------------- cálculo de piezas y cortes ---------------- */
  function collect(pr) {
    const rows = [];
    pr.items.forEach((it) => {
      const g = F.generate(it);
      g.pieces.forEach((p) => rows.push(Object.assign({}, p, { group: it.name, itemId: it.id })));
    });
    pr.free.forEach((f) => rows.push({
      key: f.id, name: f.name, group: 'Piezas sueltas', t: f.t, l: f.l, a: f.a, qty: f.qty,
      eL: f.edge ? 2 : 0, eA: f.edge ? 2 : 0, noRotUser: !!f.noRot, visible: true, free: true,
    }));
    rows.forEach((r) => {
      r.noRot = !!(r.noRotUser || (pr.settings.grain && r.visible && !r.fondo));
      // el fondo delgado se corta en partes iguales si no cabe entero en la plancha
      if (r.key === 'back' && r.fondo) {
        const sh = sheetCfg(pr, r.t), big = Math.max(sh.L, sh.W) - 2 * pr.settings.trim, small = Math.min(sh.L, sh.W) - 2 * pr.settings.trim;
        const fits = (l, a) => (l <= big && a <= small) || (a <= big && l <= small);
        let n = 1;
        while (n < 6 && !fits(r.l, r.a / n)) n++;
        if (n > 1 && fits(r.l, r.a / n)) { r.a = Math.ceil(r.a / n); r.qty *= n; r.name += ' (en ' + n + ' partes)'; }
      }
    });
    return rows;
  }

  function hardwareOf(pr) {
    const m = {};
    pr.items.forEach((it) => F.generate(it).hw.forEach((h) => {
      const k = h.name; if (m[k]) m[k].qty += h.qty; else m[k] = { name: h.name, qty: h.qty };
    }));
    return Object.values(m);
  }

  const memo = { key: '', val: null };
  function computePlan(pr) {
    const rows = collect(pr);
    const key = JSON.stringify([rows.map((r) => [r.group, r.name, r.t, r.l, r.a, r.qty, r.noRot]), pr.settings, pr.sheets]);
    if (memo.key === key && memo.val) return memo.val;
    const ts = [...new Set(rows.map((r) => r.t))].sort((a, b) => a - b);
    const mats = ts.map((t) => {
      const list = rows.filter((r) => r.t === t);
      list.forEach((r, i) => { r.no = i + 1; });
      const units = [];
      list.forEach((r) => { for (let i = 0; i < r.qty; i++) units.push({ l: r.l, a: r.a, noRot: r.noRot, no: r.no, row: r }); });
      const sh = sheetCfg(pr, t);
      const res = PK.pack(units, { L: sh.L, W: sh.W, kerf: pr.settings.kerf, trim: pr.settings.trim });
      return { t, rows: list, units, sh, res };
    });
    memo.key = key; memo.val = { rows, mats };
    return memo.val;
  }

  function edgeMeters(rows) { return rows.reduce((a, r) => a + r.qty * (r.eL * r.l + r.eA * r.a), 0) / 1000; }

  /* ---------------- estado de interfaz ---------------- */
  const ui = { modal: null, pick: null, zoom: {}, compare: {}, view: { yaw: -0.55, pitch: 0.28, zoom: 1 }, show: { door: true, drawer: true }, pieces: false };
  let viewer = null;
  let route = { screen: 'home' };

  const normHash = (h) => (h === '#' || !h ? '' : h);
  let cur = normHash(location.hash);
  function parseHash() {
    const m = cur.replace(/^#\/?/, '').split('/');
    if (m[0] === 'p' && m[1]) {
      if (m[2] === 'i' && m[3]) return { screen: 'item', pid: m[1], iid: m[3] };
      return { screen: 'project', pid: m[1], tab: m[2] || 'muebles' };
    }
    return { screen: 'home' };
  }
  const go = (h) => {
    cur = normHash(h);
    try { if (normHash(location.hash) !== cur) location.hash = h; } catch (e) { /* sin dirección */ }
    render();
  };

  /* ---------------- componentes ---------------- */
  function dataAttrs(o) { return Object.keys(o).filter((k) => o[k] !== undefined).map((k) => ' data-' + k + '="' + esc(o[k]) + '"').join(''); }

  /** Campo de medida (cm) o número */
  function field(label, a) {
    // a: {set,k,ci,t,val,unit('cm'|'n'|'mm'|'$'),ph,hint,min,max}
    const attrs = dataAttrs({ set: a.set, k: a.k, ci: a.ci, t: a.t, unit: a.unit, min: a.min, max: a.max });
    let v = a.val;
    if (a.unit === 'cm') v = v ? cm(v) : '';
    if (v === 0 && a.ph) v = '';
    const unitLabel = a.unit === 'cm' ? 'cm' : a.unit === 'mm' ? 'mm' : a.unit === '$' ? '$' : '';
    return '<label class="field"><span class="lbl">' + label + '</span><span class="inp">' +
      '<input type="text" inputmode="decimal" autocomplete="off" value="' + esc(v) + '" placeholder="' + esc(a.ph || '') + '"' + attrs + '>' +
      (unitLabel ? '<em>' + unitLabel + '</em>' : '') + '</span>' + (a.hint ? '<small>' + a.hint + '</small>' : '') + '</label>';
  }

  function stepper(label, a) {
    const attrs = dataAttrs({ set: a.set, k: a.k, ci: a.ci, unit: 'n', min: a.min || 0, max: a.max || 20 });
    return '<div class="field stepper"><span class="lbl">' + label + '</span><span class="num">' +
      '<button class="sb" data-act="step" data-d="-1" type="button" aria-label="menos">−</button>' +
      '<input type="text" inputmode="numeric" value="' + (a.val | 0) + '"' + attrs + '>' +
      '<button class="sb" data-act="step" data-d="1" type="button" aria-label="más">+</button></span></div>';
  }

  function chips(label, a, opts) {
    return '<div class="field"><span class="lbl">' + label + '</span><span class="chips">' +
      opts.map((o) => '<button type="button" class="chip' + (String(a.val) === String(o[0]) ? ' on' : '') + '" data-act="choose"' +
        dataAttrs({ set: a.set, k: a.k, ci: a.ci, v: o[0] }) + '>' + o[1] + '</button>').join('') + '</span></div>';
  }

  function toggle(label, a) {
    return '<div class="field"><button type="button" class="tog' + (a.val ? ' on' : '') + '" data-act="toggle"' + dataAttrs({ set: a.set, k: a.k, ci: a.ci }) +
      '><span class="knob"></span><span>' + label + '</span></button></div>';
  }

  const header = (title, back, extra) =>
    '<header class="top">' + (back ? '<button class="back" data-act="go" data-to="' + back + '" aria-label="Volver">‹</button>' : '') +
    '<h1>' + title + '</h1>' + (extra || '') + '</header>';

  /* ---------------- pantalla: inicio ---------------- */
  function screenHome() {
    const list = DB.projects.slice().sort((a, b) => b.created - a.created);
    let h = header('🪚 Mis trabajos');
    h += '<main>';
    if (!list.length) {
      h += '<section class="card hero"><h2>Bienvenido</h2><p>Aquí diseñas cada mueble a la medida, ves cuánto material necesitas y cómo cortar las planchas para <b>desperdiciar lo menos posible</b>.</p>' +
        '<button class="btn big" data-act="newProject">＋ Crear mi primer trabajo</button>' +
        '<button class="btn ghost" data-act="example">Ver un ejemplo ya armado</button></section>';
    } else {
      list.forEach((p) => {
        const n = p.items.length;
        h += '<div class="card row link" data-act="go" data-to="#/p/' + p.id + '/muebles"><div class="grow"><b>' + esc(p.name) + '</b><small>' +
          n + (n === 1 ? ' mueble' : ' muebles') + ' · ' + new Date(p.created).toLocaleDateString('es-EC') + '</small></div>' +
          '<button class="icon" data-act="confirmDelProject" data-id="' + p.id + '" aria-label="Borrar">🗑</button><span class="chev">›</span></div>';
      });
      h += '<button class="btn big" data-act="newProject">＋ Nuevo trabajo</button>';
      h += '<button class="btn ghost" data-act="example">Agregar el ejemplo</button>';
    }
    h += '<section class="card soft"><b>¿Qué te parece la app?</b><small>Tus comentarios nos ayudan a mejorarla.</small><div class="btns"><button class="btn small" data-act="feedback">💬 Enviar comentarios</button></div></section>';
    h += '<section class="card soft"><b>Copia de seguridad</b><small>Tus trabajos se guardan en este teléfono. Guarda una copia para no perderlos si cambias de celular.</small>' +
      '<div class="btns"><button class="btn small" data-act="exportBackup">Guardar copia</button>' +
      '<label class="btn small file">Cargar copia<input type="file" accept="application/json" id="importFile" hidden></label></div></section>';
    h += '</main>';
    return h;
  }

  /* ---------------- pantalla: trabajo ---------------- */
  function tabsBar(pid, tab) {
    const t = [['muebles', '🪑', 'Muebles'], ['cortes', '✂️', 'Cortes'], ['resumen', '🧾', 'Resumen']];
    return '<nav class="tabs">' + t.map((x) => '<button class="' + (tab === x[0] ? 'on' : '') + '" data-act="go" data-to="#/p/' + pid + '/' + x[0] + '"><span>' + x[1] + '</span>' + x[2] + '</button>').join('') + '</nav>';
  }

  function screenProject(pr, tab) {
    let h = header(esc(pr.name), '#', '<button class="icon light" data-act="renameProject" aria-label="Cambiar nombre">✎</button>');
    h += '<main>';
    if (tab === 'muebles') h += tabMuebles(pr);
    else if (tab === 'cortes') h += tabCortes(pr);
    else h += tabResumen(pr);
    h += '</main>' + tabsBar(pr.id, tab);
    return h;
  }

  function tabMuebles(pr) {
    let h = '';
    if (!pr.items.length && !pr.free.length) {
      h += '<section class="card hero"><h2>Agrega el primer mueble</h2><p>Elige un tipo, escribe las medidas del cliente y la app calcula todas las piezas.</p></section>';
    }
    pr.items.forEach((it) => {
      const g = F.generate(it), T = F.TYPES[it.type];
      const n = g.pieces.reduce((a, p) => a + p.qty, 0);
      h += '<div class="card row link" data-act="go" data-to="#/p/' + pr.id + '/i/' + it.id + '"><span class="ico">' + T.icon + '</span><div class="grow"><b>' + esc(it.name) + '</b><small>' +
        cm(it.params.W) + ' × ' + cm(it.params.H) + ' × ' + cm(it.params.D) + ' cm · ' + n + ' piezas' + (g.warn.length ? ' · ⚠️' : '') + '</small></div>' +
        '<button class="icon" data-act="dupItem" data-id="' + it.id + '" aria-label="Duplicar">⧉</button><span class="chev">›</span></div>';
    });
    h += '<button class="btn big" data-act="catalog">＋ Agregar mueble</button>';
    h += '<section class="card"><div class="row"><b class="grow">Piezas sueltas</b><button class="btn small" data-act="addFree">＋ Pieza</button></div>';
    if (!pr.free.length) h += '<small>Para cualquier tabla que no sea parte de un mueble (un repisón, una tapa, un arreglo).</small>';
    pr.free.forEach((f) => {
      h += '<div class="row part"><div class="grow"><b>' + esc(f.name) + '</b><small>' + cm(f.l) + ' × ' + cm(f.a) + ' cm · MDF ' + f.t + ' mm · ' + f.qty + ' u.</small></div>' +
        '<button class="icon" data-act="editFree" data-id="' + f.id + '">✎</button><button class="icon" data-act="delFree" data-id="' + f.id + '">🗑</button></div>';
    });
    h += '</section>';
    return h;
  }

  /* ---------------- pantalla: editor de mueble ---------------- */
  function screenItem(pr, it) {
    const T = F.TYPES[it.type], g = F.generate(it), kind = T.kind;
    let h = header(esc(it.name), '#/p/' + pr.id + '/muebles');
    h += '<main>';
    h += '<section class="card view"><canvas id="v3d"></canvas><div class="viewbar">' +
      '<button class="chip' + (ui.show.door ? ' on' : '') + '" data-act="showToggle" data-k="door">Puertas</button>' +
      '<button class="chip' + (ui.show.drawer ? ' on' : '') + '" data-act="showToggle" data-k="drawer">Frentes de cajón</button>' +
      '<button class="chip" data-act="savePng">📷 Imagen</button></div><small class="center">Desliza el dedo sobre el dibujo para girar el mueble</small></section>';

    if (g.warn.length) h += '<section class="card warn">' + g.warn.map((w) => '<p>⚠️ ' + esc(w) + '</p>').join('') + '</section>';

    h += '<section class="card"><h3>Nombre y medidas</h3>' +
      '<label class="field"><span class="lbl">Nombre (ej. Closet de la Sra. María)</span><span class="inp"><input type="text" value="' + esc(it.name) + '" data-set="itemName"></span></label>' +
      '<div class="grid3">' +
      field('Ancho', { set: 'param', k: 'W', val: it.params.W, unit: 'cm', min: 20, max: 600 }) +
      field('Alto', { set: 'param', k: 'H', val: it.params.H, unit: 'cm', min: 10, max: 320 }) +
      field(kind === 'escritorio' ? 'Fondo' : 'Fondo total', { set: 'param', k: 'D', val: it.params.D, unit: 'cm', min: 10, max: 200 }) +
      '</div>';
    if (kind === 'modulo') {
      h += chips('Grosor del MDF', { set: 'param', k: 'T', val: it.params.T }, [[15, '15 mm'], [18, '18 mm']]) +
        chips('Fondo (trasera)', { set: 'param', k: 'backT', val: it.params.backT }, [[0, 'Sin fondo'], [3, '3 mm'], [6, '6 mm']]) +
        field('Zócalo (alto)', { set: 'param', k: 'P', val: it.params.P, unit: 'cm', ph: '0', min: 0, max: 30, hint: '0 si el mueble va directo al piso o a la pared' });
    } else {
      h += chips('Grosor del MDF', { set: 'param', k: 'T', val: it.params.T }, [[15, '15 mm'], [18, '18 mm']]) +
        field('Alto del faldón trasero', { set: 'param', k: 'skirt', val: it.params.skirt, unit: 'cm', min: 5, max: 60 }) +
        toggle('Repisa inferior', { set: 'param', k: 'shelf', val: it.params.shelf });
    }
    h += '</section>';

    if (kind === 'modulo') {
      const n = it.cols.length, T18 = it.params.T;
      const totalInner = it.params.W - 2 * T18 - (n - 1) * T18;
      const fixed = it.cols.reduce((a, c) => a + (c.w > 0 ? c.w : 0), 0), autos = it.cols.filter((c) => !(c.w > 0)).length;
      const autoW = autos ? (totalInner - fixed) / autos : 0;
      h += '<section class="card"><div class="row"><h3 class="grow">Cuerpos (columnas)</h3><button class="btn small" data-act="addCol">＋ Cuerpo</button></div>' +
        '<small>Cada cuerpo es una columna: puede llevar repisas, cajones, puertas o barra para colgar.</small>';
      it.cols.forEach((c, ci) => {
        const wi = c.w > 0 ? c.w : autoW;
        h += '<div class="colcard"><div class="row"><b class="grow">Cuerpo ' + (ci + 1) + '</b>' +
          '<button class="icon" data-act="dupCol" data-ci="' + ci + '" aria-label="Duplicar">⧉</button>' +
          (n > 1 ? '<button class="icon" data-act="delCol" data-ci="' + ci + '" aria-label="Quitar">🗑</button>' : '') + '</div>' +
          field('Ancho interior', { set: 'col', k: 'w', ci, val: c.w, unit: 'cm', ph: 'auto (' + cm(autoW) + ')', min: 10, max: 400, hint: 'Ancho útil: ' + cm(wi) + ' cm' }) +
          stepper('Repisas', { set: 'col', k: 'shelves', ci, val: c.shelves, max: 15 }) +
          stepper('Cajones', { set: 'col', k: 'drawers', ci, val: c.drawers, max: 10 }) +
          (c.drawers > 0 ? field('Alto de cada frente de cajón', { set: 'col', k: 'df', ci, val: c.df, unit: 'cm', min: 8, max: 60 }) : '') +
          chips('Puertas', { set: 'col', k: 'doors', ci, val: c.doors }, [[0, 'Sin puertas'], [1, '1 puerta'], [2, '2 puertas']]) +
          toggle('Barra para colgar ropa', { set: 'col', k: 'bar', ci, val: c.bar }) + '</div>';
      });
      h += '</section>';
    }

    // piezas
    const total = g.pieces.reduce((a, p) => a + p.qty, 0);
    h += '<section class="card"><div class="row" data-act="togglePieces"><h3 class="grow">Piezas de este mueble (' + total + ')</h3><span class="chev">' + (ui.pieces ? '⌃' : '⌄') + '</span></div>';
    if (ui.pieces) {
      h += '<small>Toca ✎ para cambiar la medida de una pieza si el cliente pide algo especial.</small><div class="plist">';
      g.pieces.forEach((p) => {
        h += '<div class="row part' + (p.edited ? ' edited' : '') + '"><div class="grow"><b>' + esc(p.name) + '</b><small>' + cm(p.l) + ' × ' + cm(p.a) + ' cm · MDF ' + p.t + ' mm</small></div>' +
          '<span class="qty">×' + p.qty + '</span><button class="icon" data-act="editPiece" data-key="' + esc(p.key) + '">✎</button></div>';
      });
      h += '</div>';
    }
    h += '</section>';
    h += '<section class="btns"><button class="btn ghost" data-act="dupItem" data-id="' + it.id + '">⧉ Duplicar mueble</button>' +
      '<button class="btn danger" data-act="confirmDelItem" data-id="' + it.id + '">🗑 Eliminar mueble</button></section>';
    h += '</main>';
    return h;
  }

  /* ---------------- pestaña: cortes ---------------- */
  const hue = (no) => (no * 47) % 360;

  function sheetSvg(res, si, pickNo, mat) {
    const s = res.sheets[si], { L, W } = res.cfg;
    const base = L / 30;
    let g = '<svg viewBox="0 0 ' + L + ' ' + W + '" xmlns="http://www.w3.org/2000/svg" class="sheet"><defs><pattern id="hatch" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="60" height="60" fill="#efe2c8"/><line x1="0" y1="0" x2="0" y2="60" stroke="#d6c29b" stroke-width="14"/></pattern></defs>';
    g += '<rect x="0" y="0" width="' + L + '" height="' + W + '" fill="#f4e8d0" stroke="#5b3a1a" stroke-width="' + base / 6 + '"/>';
    s.leftovers.forEach((f) => {
      g += '<rect x="' + f.x + '" y="' + f.y + '" width="' + f.w + '" height="' + f.h + '" fill="url(#hatch)" stroke="#bfa57a" stroke-width="' + base / 12 + '"/>';
      if (f.w > 420 && f.h > 200) g += '<text x="' + (f.x + f.w / 2) + '" y="' + (f.y + f.h / 2 + base * 0.3) + '" class="lo" font-size="' + base * 0.8 + '" text-anchor="middle">Sobrante ' + cm(f.w) + '×' + cm(f.h) + '</text>';
    });
    s.placed.forEach((p) => {
      const no = p.u.no, m = Math.min(p.w, p.h);
      const on = pickNo === no;
      g += '<g data-act="pick" data-t="' + mat.t + '" data-no="' + no + '"><rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" fill="hsl(' + hue(no) + ',55%,' + (on ? '62%' : '80%') + ')" stroke="' + (on ? '#c0392b' : '#5b3a1a') + '" stroke-width="' + (on ? base / 5 : base / 12) + '"/>';
      const fs = Math.max(26, Math.min(m * 0.42, base * 1.5));
      const hasDims = m >= 140 && Math.max(p.w, p.h) >= 330;
      g += '<text x="' + (p.x + p.w / 2) + '" y="' + (p.y + p.h / 2 + (hasDims ? -fs * 0.05 : fs * 0.35)) + '" font-size="' + fs + '" class="pn" text-anchor="middle">' + no + '</text>';
      if (hasDims) {
        const ds = Math.max(22, Math.min(m * 0.17, base * 0.7));
        g += '<text x="' + (p.x + p.w / 2) + '" y="' + (p.y + p.h / 2 + fs * 0.1 + ds * 1.1) + '" font-size="' + ds + '" class="pd" text-anchor="middle">' + cm(p.w) + '×' + cm(p.h) + '</text>';
      }
      g += '</g>';
    });
    return g + '</svg>';
  }

  function tabCortes(pr) {
    const plan = computePlan(pr);
    if (!plan.rows.length) return '<section class="card hero"><h2>Aún no hay piezas</h2><p>Agrega un mueble en la pestaña “Muebles” y aquí verás cómo cortar las planchas.</p></section>';
    let h = '<section class="card"><h3>Ajustes de corte</h3><div class="grid3">' +
      field('Grosor de sierra', { set: 'pset', k: 'kerf', val: pr.settings.kerf, unit: 'mm', min: 0, max: 10 }) +
      field('Refilado del borde', { set: 'pset', k: 'trim', val: pr.settings.trim, unit: 'mm', min: 0, max: 30 }) + '</div>' +
      toggle('El material tiene veta (no girar las piezas visibles)', { set: 'pset', k: 'grain', val: pr.settings.grain }) + '</section>';

    plan.mats.forEach((m) => {
      const { res, sh } = m, st = res.stats;
      const eff = Math.round(st.efficiency * 100);
      h += '<section class="card mat"><div class="row"><h2 class="grow">MDF ' + m.t + ' mm</h2></div>';
      h += '<div class="kpis"><div><b>' + st.sheets + '</b><small>' + (st.sheets === 1 ? 'plancha' : 'planchas') + '</small></div>' +
        '<div><b>' + eff + '%</b><small>aprovechado</small></div><div><b>' + r1(st.wasteArea / 1e6) + ' m²</b><small>desperdicio</small></div>' +
        (sh.price ? '<div><b>' + money(st.sheets * sh.price) + '</b><small>en planchas</small></div>' : '') + '</div>';
      h += '<div class="field"><span class="lbl">Tamaño de la plancha</span><span class="chips">' +
        SHEET_PRESETS.map((s) => '<button class="chip' + (sh.L === s[0] && sh.W === s[1] ? ' on' : '') + '" data-act="sheetSize" data-t="' + m.t + '" data-L="' + s[0] + '" data-W="' + s[1] + '">' + s[0] / 10 + ' × ' + s[1] / 10 + '</button>').join('') + '</span></div>';
      h += '<div class="grid3">' + field('Largo plancha', { set: 'sheet', t: m.t, k: 'L', val: sh.L, unit: 'cm', min: 50, max: 400 }) +
        field('Ancho plancha', { set: 'sheet', t: m.t, k: 'W', val: sh.W, unit: 'cm', min: 50, max: 300 }) +
        field('Precio plancha', { set: 'sheet', t: m.t, k: 'price', val: sh.price, unit: '$', ph: '0' }) + '</div>';
      if (res.unplaced.length) {
        const names = [...new Set(res.unplaced.map((u) => u.row.group + ' · ' + u.row.name + ' (' + cm(u.l) + '×' + cm(u.a) + ')'))];
        h += '<div class="warn card"><p>⚠️ No caben en la plancha: ' + esc(names.join('; ')) + '. Cambia el tamaño de plancha o la medida.</p></div>';
      }
      const lastUsed = res.sheets.length ? Math.min.apply(null, res.sheets.map((s) => s.used)) / st.sheetArea : 1;
      if (res.sheets.length > 1 && lastUsed < 0.25) h += '<p class="tip">💡 Una plancha se usa solo al ' + Math.round(lastUsed * 100) + '%: el resto queda como sobrante grande para otro trabajo.</p>';

      const z = ui.zoom[m.t] || 1;
      h += '<div class="zoombar"><span>Acercar:</span>' + [1, 2, 3].map((n) => '<button class="chip' + (z === n ? ' on' : '') + '" data-act="zoom" data-t="' + m.t + '" data-z="' + n + '">×' + n + '</button>').join('') + '</div>';
      res.sheets.forEach((s, si) => {
        h += '<div class="shtitle">Plancha ' + (si + 1) + ' de ' + st.sheets + ' · ' + Math.round((s.used / st.sheetArea) * 100) + '% usada</div>' +
          '<div class="sheetwrap"><div style="width:' + z * 100 + '%">' + sheetSvg(res, si, ui.pick && ui.pick.t === m.t ? ui.pick.no : null, m) + '</div></div>';
      });
      // lista de piezas
      h += '<div class="legend"><div class="row lh"><span class="n">#</span><span class="grow">Pieza</span><span class="dim">Medida (cm)</span><span class="qty">Cant.</span></div>';
      m.rows.forEach((r) => {
        const on = ui.pick && ui.pick.t === m.t && ui.pick.no === r.no;
        h += '<div class="row lr' + (on ? ' on' : '') + '" data-act="pick" data-t="' + m.t + '" data-no="' + r.no + '"><span class="n" style="background:hsl(' + hue(r.no) + ',55%,80%)">' + r.no + '</span>' +
          '<span class="grow">' + esc(r.group) + ' · ' + esc(r.name) + (r.noRot ? ' <i title="no se gira">⟂</i>' : '') + '</span><span class="dim">' + cm(r.l) + ' × ' + cm(r.a) + '</span><span class="qty">×' + r.qty + '</span></div>';
      });
      h += '</div>';
      // comparar tamaños
      h += '<button class="btn ghost" data-act="compare" data-t="' + m.t + '">' + (ui.compare[m.t] ? 'Ocultar comparación' : '🔎 Probar otros tamaños de plancha') + '</button>';
      if (ui.compare[m.t]) {
        h += '<table class="cmp"><tr><th>Plancha</th><th>Cant.</th><th>Aprovechado</th></tr>';
        const opts = SHEET_PRESETS.map((s) => {
          const r = PK.pack(m.units.map((u) => ({ l: u.l, a: u.a, noRot: u.noRot, no: u.no, row: u.row })), { L: s[0], W: s[1], kerf: pr.settings.kerf, trim: pr.settings.trim });
          return { s, r };
        });
        const ok = opts.filter((o) => !o.r.unplaced.length);
        const bestN = ok.length ? Math.min.apply(null, ok.map((o) => o.r.stats.sheets)) : 0;
        const bestA = ok.length ? Math.min.apply(null, ok.filter((o) => o.r.stats.sheets === bestN).map((o) => o.r.stats.sheets * o.s[0] * o.s[1])) : 0;
        opts.forEach((o) => {
          const bad = o.r.unplaced.length;
          const best = !bad && o.r.stats.sheets === bestN && o.r.stats.sheets * o.s[0] * o.s[1] === bestA;
          h += '<tr class="' + (best ? 'best' : '') + '"><td>' + o.s[0] / 10 + ' × ' + o.s[1] / 10 + '</td><td>' + (bad ? 'no caben piezas' : o.r.stats.sheets) + '</td><td>' + (bad ? '—' : Math.round(o.r.stats.efficiency * 100) + '%' + (best ? ' ⭐ menos material' : '')) + '</td></tr>';
        });
        h += '</table><small>Compara solo el material necesario; revisa qué medidas vende tu proveedor.</small>';
      }
      h += '</section>';
    });
    h += '<div class="btns"><button class="btn" data-act="shareCuts">💬 Enviar lista por WhatsApp</button><button class="btn ghost" data-act="print">🖨 Imprimir / guardar PDF</button></div>';
    return h;
  }

  /* ---------------- pestaña: resumen ---------------- */
  function tabResumen(pr) {
    const plan = computePlan(pr);
    if (!plan.rows.length) return '<section class="card hero"><h2>Sin datos todavía</h2><p>Agrega muebles para ver el resumen de materiales y costos.</p></section>';
    let matCost = 0;
    let h = '<section class="card"><h3>Materiales</h3>';
    plan.mats.forEach((m) => {
      const c = m.res.stats.sheets * (m.sh.price || 0); matCost += c;
      h += '<div class="row part"><div class="grow"><b>MDF ' + m.t + ' mm</b><small>' + m.res.stats.sheets + (m.res.stats.sheets === 1 ? ' plancha de ' : ' planchas de ') + m.sh.L / 10 + '×' + m.sh.W / 10 + ' cm' + (m.sh.price ? ' × ' + money(m.sh.price) : ' · sin precio') + '</small></div><b>' + (m.sh.price ? money(c) : '—') + '</b></div>';
    });
    const em = edgeMeters(plan.rows);
    const edgeCost = em * (pr.prices.canto || 0);
    h += '<div class="row part"><div class="grow"><b>Tapacanto</b><small>' + r1(em) + ' metros</small></div><b>' + (pr.prices.canto ? money(edgeCost) : '—') + '</b></div>';
    h += field('Precio del tapacanto por metro', { set: 'price', k: 'canto', val: pr.prices.canto || 0, unit: '$', ph: '0' }) + '</section>';

    const hw = hardwareOf(pr);
    let hwCost = 0;
    h += '<section class="card"><h3>Herrajes</h3>';
    if (!hw.length) h += '<small>Este trabajo no lleva herrajes calculados.</small>';
    hw.forEach((x) => {
      const pk = 'hw:' + x.name, price = pr.prices[pk] || 0, c = price * x.qty; hwCost += c;
      h += '<div class="hwrow"><div class="grow"><b>' + x.qty + ' ×</b> ' + esc(x.name) + '</div>' +
        '<span class="inp"><input type="text" inputmode="decimal" value="' + (price || '') + '" placeholder="0" data-set="priceHw" data-k="' + esc(pk) + '"><em>$ c/u</em></span></div>';
    });
    h += '</section>';

    const sub = matCost + edgeCost + hwCost;
    const base = sub + (pr.labor || 0);
    const withM = base * (1 + (pr.margin || 0) / 100);
    const total = withM * (1 + (pr.iva || 0) / 100);
    h += '<section class="card"><h3>Presupuesto para el cliente</h3>' +
      '<div class="row part"><span class="grow">Materiales + herrajes</span><b>' + money(sub) + '</b></div>' +
      '<div class="grid3">' + field('Mano de obra', { set: 'proj', k: 'labor', val: pr.labor || 0, unit: '$', ph: '0' }) +
      field('Ganancia', { set: 'proj', k: 'margin', val: pr.margin || 0, unit: 'n', ph: '0', hint: '% sobre el costo' }) +
      field('IVA', { set: 'proj', k: 'iva', val: pr.iva || 0, unit: 'n', ph: '0', hint: '% (0 si no aplica)' }) + '</div>' +
      '<div class="total"><span>Precio sugerido</span><b>' + money(total) + '</b></div></section>';
    h += '<div class="btns"><button class="btn" data-act="shareSummary">💬 Enviar resumen por WhatsApp</button><button class="btn ghost" data-act="print">🖨 Imprimir / guardar PDF</button></div>';
    return h;
  }

  /* ---------------- ventanas emergentes ---------------- */
  function modalHtml() {
    const m = ui.modal;
    if (!m) return '';
    let body = '';
    if (m.type === 'newProject' || m.type === 'renameProject') {
      body = '<h3>' + (m.type === 'newProject' ? 'Nuevo trabajo' : 'Cambiar nombre') + '</h3><label class="field"><span class="lbl">Nombre del cliente o del trabajo</span><span class="inp"><input id="mText" type="text" value="' + esc(m.value || '') + '" placeholder="Ej. Closet Sra. María" autocomplete="off"></span></label>' +
        '<div class="btns"><button class="btn" data-act="mSaveName">Guardar</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'catalog') {
      body = '<h3>¿Qué mueble vas a hacer?</h3><div class="catalog">' + Object.keys(F.TYPES).map((k) => '<button class="cat" data-act="addItem" data-type="' + k + '"><span>' + F.TYPES[k].icon + '</span>' + F.TYPES[k].name + '</button>').join('') + '</div>' +
        '<button class="btn ghost" data-act="closeModal">Cancelar</button>';
    } else if (m.type === 'text') {
      body = '<h3>' + esc(m.title) + '</h3><textarea id="mCopy" class="ta" readonly rows="10">' + esc(m.text) + '</textarea>' +
        '<div class="btns"><button class="btn" data-act="mCopy">Copiar texto</button>' + (m.url ? '<a class="btn ghost" href="' + esc(m.url) + '" target="_blank" rel="noopener">Abrir WhatsApp</a>' : '') + '<button class="btn ghost" data-act="closeModal">Cerrar</button></div>';
    } else if (m.type === 'feedback') {
      body = '<h3>Comentarios sobre la app</h3><small>Cuéntanos qué no se entiende, qué falta o qué medidas no salen como en tu taller.</small><textarea id="mFb" class="ta" rows="7" placeholder="Escribe aquí…"></textarea>' +
        '<div class="btns"><button class="btn" data-act="mSendFb">💬 Enviar por WhatsApp</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'confirm') {
      body = '<h3>' + esc(m.text) + '</h3><div class="btns"><button class="btn danger" data-act="mYes">Sí, eliminar</button><button class="btn ghost" data-act="closeModal">No</button></div>';
    } else if (m.type === 'piece') {
      body = '<h3>' + esc(m.name) + '</h3><div class="grid3">' +
        '<label class="field"><span class="lbl">Largo</span><span class="inp"><input id="mL" type="text" inputmode="decimal" value="' + cm(m.l) + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Ancho</span><span class="inp"><input id="mA" type="text" inputmode="decimal" value="' + cm(m.a) + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Cantidad</span><span class="inp"><input id="mQ" type="text" inputmode="numeric" value="' + m.qty + '"></span></label></div>' +
        '<small>Medida calculada: ' + cm(m.orig.l) + ' × ' + cm(m.orig.a) + ' cm × ' + m.orig.qty + '</small>' +
        '<div class="btns"><button class="btn" data-act="mSavePiece">Guardar</button><button class="btn ghost" data-act="mResetPiece">Volver a la medida calculada</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'free') {
      body = '<h3>' + (m.id ? 'Editar pieza' : 'Pieza suelta') + '</h3>' +
        '<label class="field"><span class="lbl">Nombre</span><span class="inp"><input id="mName" type="text" value="' + esc(m.name) + '" placeholder="Ej. Repisón"></span></label>' +
        '<div class="grid3"><label class="field"><span class="lbl">Largo</span><span class="inp"><input id="mL" type="text" inputmode="decimal" value="' + (m.l ? cm(m.l) : '') + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Ancho</span><span class="inp"><input id="mA" type="text" inputmode="decimal" value="' + (m.a ? cm(m.a) : '') + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Cantidad</span><span class="inp"><input id="mQ" type="text" inputmode="numeric" value="' + m.qty + '"></span></label></div>' +
        '<div class="field"><span class="lbl">Grosor del MDF</span><span class="chips" id="mT">' + [3, 6, 9, 12, 15, 18, 25].map((t) => '<button type="button" class="chip' + (m.t === t ? ' on' : '') + '" data-act="mPickT" data-t="' + t + '">' + t + '</button>').join('') + '</span></div>' +
        '<button type="button" class="tog' + (m.noRot ? ' on' : '') + '" data-act="mTogNoRot"><span class="knob"></span><span>No girar (respetar veta)</span></button>' +
        '<button type="button" class="tog' + (m.edge ? ' on' : '') + '" data-act="mTogEdge"><span class="knob"></span><span>Lleva tapacanto en todo el contorno</span></button>' +
        '<div class="btns"><button class="btn" data-act="mSaveFree">Guardar</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    }
    return '<div class="overlay" data-act="closeModal"><div class="sheetm" data-stop="1">' + body + '</div></div>';
  }

  /* ---------------- render ---------------- */
  function render() {
    route = parseHash();
    const y = window.scrollY;
    const app = $('#app');
    let html = '';
    if (route.screen === 'home') html = screenHome();
    else {
      const pr = getProject(route.pid);
      if (!pr) { go('#'); return; }
      if (route.screen === 'project') html = screenProject(pr, route.tab);
      else {
        const it = pr.items.find((i) => i.id === route.iid);
        if (!it) { go('#/p/' + pr.id + '/muebles'); return; }
        html = screenItem(pr, it);
      }
    }
    app.innerHTML = html;
    $('#modal-root').innerHTML = modalHtml();
    const cv = $('#v3d');
    if (cv) {
      const pr = getProject(route.pid), it = pr.items.find((i) => i.id === route.iid), g = F.generate(it);
      viewer = new window.View3D(cv, ui.view);
      viewer.show = ui.show;
      viewer.set(g.boxes, g.dims);
    } else viewer = null;
    const hdr = $('.top h1');
    if (hdr) document.title = hdr.textContent + ' · Carpintería';
    window.scrollTo(0, y);
    const mt = $('#mText'); if (mt) { mt.focus(); mt.select(); }
  }

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400);
  }

  /* ---------------- edición de valores ---------------- */
  function curProject() { return getProject(route.pid); }
  function curItem() { const p = curProject(); return p && p.items.find((i) => i.id === route.iid); }

  let renderTimer = 0;
  function applySet(set, k, ci, t, value, defer) {
    const pr = curProject(), it = curItem();
    if (set === 'param') it.params[k] = value;
    else if (set === 'col') it.cols[+ci][k] = value;
    else if (set === 'pset') pr.settings[k] = value;
    else if (set === 'sheet') sheetCfg(pr, t)[k] = value;
    else if (set === 'price') pr.prices[k] = value;
    else if (set === 'priceHw') pr.prices[k] = value;
    else if (set === 'proj') pr[k] = value;
    else if (set === 'itemName') it.name = value || it.name;
    persist();
    // al salir de un campo se espera un instante para no perder el toque siguiente
    if (defer) { clearTimeout(renderTimer); renderTimer = setTimeout(render, 160); } else render();
  }

  function onField(el, rawOverride, defer) {
    const d = el.dataset;
    if (d.set === 'itemName') return applySet('itemName', '', '', '', el.value.trim(), defer);
    if (d.set === 'priceHw') return applySet('priceHw', d.k, '', '', Math.max(0, parseNum(el.value)), defer);
    let v = parseNum(rawOverride != null ? rawOverride : el.value);
    if (d.unit === 'cm') v = Math.round(v * 10);
    else if (d.unit === 'mm') v = Math.round(v * 10) / 10;
    else if (d.unit === 'n') v = Math.round(v);
    const min = d.min != null ? +d.min : -Infinity, max = d.max != null ? +d.max : Infinity;
    const lo = d.unit === 'cm' ? min * 10 : min, hi = d.unit === 'cm' ? max * 10 : max;
    if (!(d.unit === 'cm' && d.k === 'w' && v === 0)) v = Math.min(hi, Math.max(lo, v));
    applySet(d.set, d.k, d.ci, d.t, v, defer);
  }

  function shareText(text) {
    const url = 'https://wa.me/?text=' + encodeURIComponent(text);
    let w = null;
    try { w = window.open(url, '_blank'); } catch (e) { w = null; }
    if (!w) { ui.modal = { type: 'text', title: 'Copia este texto y pégalo en WhatsApp', text, url }; render(); }
  }

  function cutsText(pr) {
    const plan = computePlan(pr);
    let t = '*' + pr.name + '*\nLista de cortes\n';
    plan.mats.forEach((m) => {
      t += '\n*MDF ' + m.t + ' mm* — ' + m.res.stats.sheets + (m.res.stats.sheets === 1 ? ' plancha de ' : ' planchas de ') + m.sh.L / 10 + '×' + m.sh.W / 10 + ' cm (' + Math.round(m.res.stats.efficiency * 100) + '% aprovechado)\n';
      m.rows.forEach((r) => { t += r.no + ') ' + r.qty + ' × ' + cm(r.l) + ' × ' + cm(r.a) + ' — ' + r.group + ' · ' + r.name + '\n'; });
    });
    return t;
  }

  function summaryText(pr) {
    const plan = computePlan(pr);
    let t = '*' + pr.name + '*\nResumen del trabajo\n';
    pr.items.forEach((it) => { t += '• ' + it.name + ' (' + cm(it.params.W) + '×' + cm(it.params.H) + '×' + cm(it.params.D) + ' cm)\n'; });
    t += '\n*Materiales*\n';
    plan.mats.forEach((m) => { t += '• MDF ' + m.t + ' mm: ' + m.res.stats.sheets + ' planchas\n'; });
    t += '• Tapacanto: ' + r1(edgeMeters(plan.rows)) + ' m\n\n*Herrajes*\n';
    hardwareOf(pr).forEach((x) => { t += '• ' + x.qty + ' × ' + x.name + '\n'; });
    return t;
  }

  /* ---------------- eventos ---------------- */
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'importFile') {
      const f = el.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const d = JSON.parse(rd.result);
          if (!d.projects) throw new Error('x');
          d.projects.forEach((p) => { if (!getProject(p.id)) DB.projects.push(p); });
          persist(); render(); toast('Copia cargada');
        } catch (err) { toast('El archivo no es válido'); }
      };
      rd.readAsText(f); return;
    }
    if (el.dataset && el.dataset.set) onField(el, null, true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      if (e.target.dataset.set) { e.target.blur(); }
      else if (ui.modal && (ui.modal.type === 'newProject' || ui.modal.type === 'renameProject')) act('mSaveName', e.target);
    }
  });

  function act(a, el) {
    const d = el.dataset;
    const pr = curProject();
    switch (a) {
      case 'go': return go(d.to);
      case 'closeModal': ui.modal = null; return render();
      case 'newProject': ui.modal = { type: 'newProject', value: '' }; return render();
      case 'renameProject': ui.modal = { type: 'renameProject', value: pr.name }; return render();
      case 'mSaveName': {
        const v = ($('#mText').value || '').trim() || 'Trabajo nuevo';
        if (ui.modal.type === 'newProject') { const p = newProject(v); DB.projects.push(p); persist(); ui.modal = null; return go('#/p/' + p.id + '/muebles'); }
        pr.name = v; persist(); ui.modal = null; return render();
      }
      case 'example': {
        const p = newProject('Ejemplo: Closet y cocina');
        ['closet', 'cocina_bajo', 'mesa_noche'].forEach((t) => p.items.push(F.defaultItem(t)));
        p.items[0].name = 'Closet principal'; p.items[1].name = 'Mueble bajo de cocina'; p.items[2].name = 'Mesa de noche';
        DB.projects.push(p); persist(); return go('#/p/' + p.id + '/muebles');
      }
      case 'confirmDelProject':
        ui.modal = { type: 'confirm', text: '¿Eliminar este trabajo completo?', onYes: () => { DB.projects = DB.projects.filter((p) => p.id !== d.id); persist(); } };
        return render();
      case 'mYes': { const f = ui.modal.onYes; ui.modal = null; f(); return render(); }
      case 'catalog': ui.modal = { type: 'catalog' }; return render();
      case 'addItem': {
        const it = F.defaultItem(d.type);
        pr.items.push(it); persist(); ui.modal = null; ui.pieces = false; return go('#/p/' + pr.id + '/i/' + it.id);
      }
      case 'dupItem': {
        const src = pr.items.find((i) => i.id === d.id), c = clone(src);
        c.id = F.newId(); c.name = src.name + ' (copia)'; pr.items.push(c); persist(); toast('Mueble duplicado'); return render();
      }
      case 'confirmDelItem':
        ui.modal = { type: 'confirm', text: '¿Eliminar este mueble?', onYes: () => { pr.items = pr.items.filter((i) => i.id !== d.id); persist(); go('#/p/' + pr.id + '/muebles'); } };
        return render();
      case 'choose': {
        const v = parseNum(d.v); return applySet(d.set, d.k, d.ci, d.t, v);
      }
      case 'toggle': {
        const it = curItem(), cur = d.set === 'param' ? it.params[d.k] : d.set === 'col' ? it.cols[+d.ci][d.k] : pr.settings[d.k];
        return applySet(d.set, d.k, d.ci, d.t, !cur);
      }
      case 'step': {
        const inp = $('input', el.parentNode), cur = parseNum(inp.value);
        return onField(inp, cur + (+d.d));
      }
      case 'addCol': { const it = curItem(); it.cols.push(Object.assign({}, F.PRESETS.closet.cols[0], { w: 0, shelves: 2, drawers: 0, doors: 1, bar: false })); persist(); return render(); }
      case 'dupCol': { const it = curItem(); it.cols.splice(+d.ci + 1, 0, clone(it.cols[+d.ci])); persist(); return render(); }
      case 'delCol': { const it = curItem(); it.cols.splice(+d.ci, 1); persist(); return render(); }
      case 'togglePieces': ui.pieces = !ui.pieces; return render();
      case 'editPiece': {
        const it = curItem(), p = F.generate(it).pieces.find((x) => x.key === d.key);
        ui.modal = { type: 'piece', key: p.key, name: p.name, l: p.l, a: p.a, qty: p.qty, orig: p.orig }; return render();
      }
      case 'mSavePiece': {
        const it = curItem(), m = ui.modal;
        it.ov[m.key] = { l: Math.max(1, Math.round(parseNum($('#mL').value) * 10)), a: Math.max(1, Math.round(parseNum($('#mA').value) * 10)), qty: Math.max(0, Math.round(parseNum($('#mQ').value))) };
        persist(); ui.modal = null; return render();
      }
      case 'mResetPiece': { const it = curItem(); delete it.ov[ui.modal.key]; persist(); ui.modal = null; return render(); }
      case 'addFree': ui.modal = { type: 'free', name: '', l: 0, a: 0, qty: 1, t: 18, noRot: false, edge: false }; return render();
      case 'editFree': { const f = pr.free.find((x) => x.id === d.id); ui.modal = Object.assign({ type: 'free' }, clone(f)); return render(); }
      case 'delFree': pr.free = pr.free.filter((x) => x.id !== d.id); persist(); return render();
      case 'mPickT': ui.modal.name = $('#mName').value; ui.modal.l = Math.round(parseNum($('#mL').value) * 10); ui.modal.a = Math.round(parseNum($('#mA').value) * 10); ui.modal.qty = Math.round(parseNum($('#mQ').value)) || 1; ui.modal.t = +d.t; return render();
      case 'mTogNoRot': case 'mTogEdge': {
        ui.modal.name = $('#mName').value; ui.modal.l = Math.round(parseNum($('#mL').value) * 10); ui.modal.a = Math.round(parseNum($('#mA').value) * 10); ui.modal.qty = Math.round(parseNum($('#mQ').value)) || 1;
        if (a === 'mTogNoRot') ui.modal.noRot = !ui.modal.noRot; else ui.modal.edge = !ui.modal.edge; return render();
      }
      case 'mSaveFree': {
        const m = ui.modal;
        const rec = { id: m.id || uid(), name: ($('#mName').value || '').trim() || 'Pieza', l: Math.round(parseNum($('#mL').value) * 10), a: Math.round(parseNum($('#mA').value) * 10), qty: Math.max(1, Math.round(parseNum($('#mQ').value)) || 1), t: m.t, noRot: !!m.noRot, edge: !!m.edge };
        if (rec.l <= 0 || rec.a <= 0) { toast('Escribe el largo y el ancho'); return; }
        const i = pr.free.findIndex((x) => x.id === rec.id);
        if (i >= 0) pr.free[i] = rec; else pr.free.push(rec);
        persist(); ui.modal = null; return render();
      }
      case 'showToggle': ui.show[d.k] = !ui.show[d.k]; return render();
      case 'savePng': {
        if (!viewer) return;
        const a2 = document.createElement('a'); a2.href = viewer.png(); a2.download = (curItem().name || 'mueble') + '.png'; document.body.appendChild(a2); a2.click(); a2.remove(); return;
      }
      case 'sheetSize': { const s = sheetCfg(pr, +d.t); s.L = +d.L; s.W = +d.W; persist(); return render(); }
      case 'zoom': ui.zoom[d.t] = +d.z; return render();
      case 'pick': ui.pick = { t: +d.t, no: +d.no }; return render();
      case 'compare': ui.compare[d.t] = !ui.compare[d.t]; return render();
      case 'shareCuts': return shareText(cutsText(pr));
      case 'shareSummary': return shareText(summaryText(pr));
      case 'print': try { window.print(); } catch (e) { toast('Usa el menú del navegador para imprimir'); } return;
      case 'mCopy': {
        const ta = $('#mCopy'); ta.focus(); ta.select();
        try { navigator.clipboard.writeText(ta.value).then(() => toast('Texto copiado'), () => toast('Mantén presionado el texto para copiar')); } catch (e) { toast('Mantén presionado el texto para copiar'); }
        return;
      }
      case 'feedback': ui.modal = { type: 'feedback' }; return render();
      case 'mSendFb': { const t = ($('#mFb').value || '').trim(); if (!t) { toast('Escribe tu comentario'); return; } ui.modal = null; return shareText('Comentarios sobre la app de carpintería:\n' + t); }
      case 'exportBackup': {
        if (window.__noDownload) { ui.modal = { type: 'text', title: 'Copia de seguridad: guarda este texto en un lugar seguro', text: JSON.stringify(DB) }; return render(); }
        const blob = new Blob([JSON.stringify(DB)], { type: 'application/json' });
        const a2 = document.createElement('a'); a2.href = URL.createObjectURL(blob); a2.download = 'carpinteria-copia.json'; document.body.appendChild(a2); a2.click(); a2.remove(); return;
      }
    }
  }

  document.addEventListener('click', (e) => {
    let el = e.target;
    if (el.closest('[data-stop]') && !el.closest('[data-act]')) return;
    // un botón dentro de una tarjeta clickeable gana
    el = el.closest('[data-act]');
    if (!el) return;
    if (el.classList.contains('overlay') && e.target !== el) return;
    e.preventDefault();
    act(el.dataset.act, el);
  });

  window.addEventListener('hashchange', () => { if (normHash(location.hash) === cur) return; cur = normHash(location.hash); render(); });
  window.addEventListener('resize', () => { if (viewer) viewer.draw(); });
  render();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* sin offline */ }
  }
})();
