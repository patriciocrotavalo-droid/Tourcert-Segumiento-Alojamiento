/* Kafe · Muebles & Pisos — obras, muebles a medida, cortes de MDF y proformas.
 * Celular primero, sin servidor: todo se guarda en el teléfono. */
(function () {
  'use strict';
  const F = window.Furniture, PK = window.Packer;

  /* ================= utilidades ================= */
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
  const money = (n) => '$' + (Math.round((n || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const tint = (hex, t) => {
    const n = parseInt(hex.slice(1), 16), m = (c) => Math.round(c + (255 - c) * t);
    return 'rgb(' + m(n >> 16) + ',' + m((n >> 8) & 255) + ',' + m(n & 255) + ')';
  };
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  /* ================= marca y catálogos ================= */
  const AREA_COLORS = ['#a0522d', '#6b8e4e', '#4f7a94', '#8e5a7a', '#c79a2e', '#3f7f6e', '#b5655c', '#6f6a62'];
  const AREA_SUGG = ['Cocina', 'Dormitorio principal', 'Dormitorio', 'Baño', 'Sala', 'Comedor', 'Estudio', 'Pisos', 'Puertas', 'Lavandería'];
  const STATUS = [
    ['cotizando', 'Cotizando', '#b08d4a'], ['aprobada', 'Aprobada', '#3f7f4a'], ['produccion', 'En producción', '#c4622d'],
    ['entregada', 'Entregada', '#5b7a8c'], ['descartada', 'Descartada', '#9a6a62'],
  ];
  const CATS = [
    ['materiales', 'Materiales'], ['mano_obra', 'Mano de obra'], ['pintura', 'Pintura y acabados'],
    ['transporte', 'Transporte'], ['instalacion', 'Instalación'], ['otros', 'Otros'],
  ];
  const catName = (id) => (CATS.find((c) => c[0] === id) || CATS[5])[1];
  const statusOf = (pr) => STATUS.find((s) => s[0] === pr.status) || STATUS[0];

  const BIZ_DEFAULT = {
    name: 'Kafe', sub: 'Muebles & Pisos', slogan: 'Calidad garantizada, hecha a tu medida', phone: '', city: '', ruc: '', logo: '',
    defaults: { margin: 30, iva: 0, anticipo: 60, validez: 15, entrega: '30 días hábiles desde el anticipo', garantia: 'Garantía por escrito en mano de obra y herrajes', notas: '' },
  };

  const emblem = (s) => (DB.biz.logo
    ? '<img class="logoimg" src="' + esc(DB.biz.logo) + '" width="' + s + '" height="' + s + '" alt="">'
    : '<svg class="emb" width="' + s + '" height="' + s + '" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="#3a2415"/><circle cx="50" cy="50" r="43" fill="none" stroke="#c9a85c" stroke-width="1.8"/><circle cx="50" cy="50" r="39.5" fill="none" stroke="#c9a85c" stroke-width=".5"/><text x="50" y="66" text-anchor="middle" font-family="Georgia,\'Times New Roman\',serif" font-size="54" font-weight="700" fill="#f6efe2">K</text><path d="M30 75H70" stroke="#c9a85c" stroke-width="1.4"/></svg>');

  /* ================= datos ================= */
  let DB = { v: 2, biz: clone(BIZ_DEFAULT), projects: [], seq: 1 };
  try { const raw = LS.get(KEY); if (raw) DB = JSON.parse(raw); } catch (e) { /* empieza vacío */ }
  const persist = () => LS.set(KEY, JSON.stringify(DB));

  const SHEET_PRESETS = [[2440, 1220], [2440, 1830], [2750, 1830]];
  const defaultSheet = (t) => (t <= 6 ? { L: 2440, W: 1220, price: 0 } : { L: 2440, W: 1830, price: 0 });

  function newProject(name, client) {
    const d = DB.biz.defaults;
    return {
      id: uid(), no: DB.seq++, name: name || 'Obra nueva', client: Object.assign({ name: '', phone: '', addr: '' }, client || {}),
      status: 'cotizando', created: Date.now(), areas: [{ id: uid(), name: 'General', color: 0 }], items: [], free: [], lines: [],
      settings: { kerf: 3, trim: 0, grain: false }, sheets: {}, prices: { canto: 0 },
      q: { margin: d.margin, iva: d.iva, anticipo: d.anticipo, validez: d.validez, entrega: d.entrega, garantia: d.garantia, notas: d.notas || '' },
    };
  }

  function migrate() {
    if (!DB.projects) DB.projects = [];
    DB.biz = Object.assign(clone(BIZ_DEFAULT), DB.biz || {});
    DB.biz.defaults = Object.assign({}, BIZ_DEFAULT.defaults, DB.biz.defaults || {});
    DB.seq = DB.seq || DB.projects.length + 1;
    DB.projects.forEach((pr) => {
      if (!pr.areas || !pr.areas.length) pr.areas = [{ id: uid(), name: 'General', color: 0 }];
      pr.client = pr.client || { name: '', phone: '', addr: '' };
      pr.status = pr.status || 'cotizando';
      pr.no = pr.no || DB.seq++;
      pr.lines = pr.lines || [];
      const d = DB.biz.defaults;
      pr.q = Object.assign({ margin: pr.margin != null ? pr.margin : d.margin, iva: pr.iva || 0, anticipo: d.anticipo, validez: d.validez, entrega: d.entrega, garantia: d.garantia, notas: '' }, pr.q || {});
      if (pr.labor > 0) { pr.lines.push({ id: uid(), name: 'Mano de obra', cat: 'mano_obra', amount: pr.labor, show: true }); pr.labor = 0; }
      pr.settings = pr.settings || { kerf: 3, trim: 0, grain: false };
      pr.sheets = pr.sheets || {}; pr.prices = pr.prices || {}; pr.items = pr.items || []; pr.free = pr.free || [];
      pr.items.forEach((it) => { if (!it.area) it.area = pr.areas[0].id; if (it.incl === undefined) it.incl = true; it.labor = it.labor || 0; it.finish = it.finish || 0; });
      pr.free.forEach((f) => { if (!f.area) f.area = pr.areas[0].id; });
    });
  }
  migrate();

  const getProject = (id) => DB.projects.find((p) => p.id === id);
  const sheetCfg = (pr, t) => { if (!pr.sheets[t]) pr.sheets[t] = defaultSheet(+t); return pr.sheets[t]; };
  const areaOf = (pr, id) => pr.areas.find((a) => a.id === id) || pr.areas[0];
  const areaColor = (pr, id) => AREA_COLORS[areaOf(pr, id).color % AREA_COLORS.length];
  const areaIdx = (pr, id) => Math.max(0, pr.areas.findIndex((a) => a.id === id));
  const quoteNo = (pr) => 'P-' + String(pr.no).padStart(4, '0');

  /* ================= piezas, cortes y costos ================= */
  const activeItems = (pr) => pr.items.filter((i) => i.incl !== false);

  function collect(pr) {
    const rows = [];
    activeItems(pr).forEach((it) => {
      F.generate(it).pieces.forEach((p) => rows.push(Object.assign({}, p, { group: it.name, itemId: it.id, areaId: it.area })));
    });
    pr.free.forEach((f) => rows.push({
      key: f.id, name: f.name, group: 'Pieza suelta', areaId: f.area, t: f.t, l: f.l, a: f.a, qty: f.qty,
      eL: f.edge ? 2 : 0, eA: f.edge ? 2 : 0, noRotUser: !!f.noRot, visible: true, free: true,
    }));
    rows.forEach((r) => {
      r.noRot = !!(r.noRotUser || (pr.settings.grain && r.visible && !r.fondo));
      if (r.key === 'back' && r.fondo) { // el fondo delgado se parte si no cabe entero
        const sh = sheetCfg(pr, r.t), big = Math.max(sh.L, sh.W) - 2 * pr.settings.trim, small = Math.min(sh.L, sh.W) - 2 * pr.settings.trim;
        const fits = (l, a) => (l <= big && a <= small) || (a <= big && l <= small);
        let n = 1;
        while (n < 6 && !fits(r.l, r.a / n)) n++;
        if (n > 1 && fits(r.l, r.a / n)) { r.a = Math.ceil(r.a / n); r.qty *= n; r.name += ' (en ' + n + ' partes)'; }
      }
    });
    rows.forEach((r, i) => { r.ord = i; });
    rows.sort((a, b) => areaIdx(pr, a.areaId) - areaIdx(pr, b.areaId) || a.ord - b.ord);
    return rows;
  }

  function hardwareOf(pr) {
    const m = {};
    activeItems(pr).forEach((it) => F.generate(it).hw.forEach((h) => { if (m[h.name]) m[h.name].qty += h.qty; else m[h.name] = { name: h.name, qty: h.qty }; }));
    return Object.values(m);
  }

  function floorsOf(pr) {
    const out = [];
    activeItems(pr).forEach((it) => F.generate(it).extra.forEach((e) => out.push({ item: it.name, name: e.name, qty: e.qty, unit: e.unit, price: e.unitPrice, cost: e.qty * e.unitPrice })));
    return out;
  }

  const memo = { key: '', val: null };
  function computePlan(pr) {
    const rows = collect(pr);
    const key = JSON.stringify([rows.map((r) => [r.group, r.name, r.t, r.l, r.a, r.qty, r.noRot, r.areaId]), pr.settings, pr.sheets, pr.areas.map((a) => a.id)]);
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

  const edgeMeters = (rows) => sum(rows.map((r) => r.qty * (r.eL * r.l + r.eA * r.a))) / 1000;

  /** Todos los números de la cotización en un solo lugar. */
  function calcQuote(pr) {
    const plan = computePlan(pr);
    const planchas = plan.mats.map((m) => ({ t: m.t, n: m.res.stats.sheets, price: m.sh.price || 0, cost: m.res.stats.sheets * (m.sh.price || 0), size: m.sh.L / 10 + '×' + m.sh.W / 10 }));
    const em = edgeMeters(plan.rows);
    const edge = { m: em, price: pr.prices.canto || 0, cost: em * (pr.prices.canto || 0) };
    const hw = hardwareOf(pr).map((h) => { const price = pr.prices['hw:' + h.name] || 0; return Object.assign({}, h, { price, cost: price * h.qty }); });
    const floors = floorsOf(pr);
    const matTotal = sum(planchas.map((x) => x.cost)) + edge.cost + sum(hw.map((x) => x.cost)) + sum(floors.map((x) => x.cost));
    const rub = { materiales: matTotal, mano_obra: 0, pintura: 0, transporte: 0, instalacion: 0, otros: 0 };
    activeItems(pr).forEach((it) => { rub.mano_obra += it.labor || 0; rub.pintura += it.finish || 0; });
    const internal = [];
    pr.lines.forEach((l) => { if (l.show !== false) rub[l.cat] = (rub[l.cat] || 0) + l.amount; else internal.push(l); });
    const costVisible = sum(Object.values(rub)), costInternal = sum(internal.map((l) => l.amount));
    const k = 1 + (pr.q.margin || 0) / 100;
    const sale = {}; Object.keys(rub).forEach((c) => { sale[c] = rub[c] * k; });
    const subtotal = costVisible * k, iva = subtotal * (pr.q.iva || 0) / 100, total = subtotal + iva;
    const utility = subtotal - costVisible - costInternal;
    const anticipo = total * (pr.q.anticipo || 0) / 100;
    pr.lastTotal = total;
    return { plan, planchas, edge, hw, floors, rub, sale, internal, costVisible, costInternal, costTotal: costVisible + costInternal, subtotal, iva, total, utility, utilityPct: subtotal ? utility / subtotal * 100 : 0, anticipo, saldo: total - anticipo };
  }

  /* ================= estado de interfaz ================= */
  const ui = { modal: null, pick: null, zoom: {}, compare: {}, view: { yaw: -0.55, pitch: 0.28, zoom: 1 }, show: { door: true, drawer: true }, pieces: false, filter: 'todas', hw: false };
  let viewer = null, route = { screen: 'home' };

  const normHash = (h) => (h === '#' || !h ? '' : h);
  let cur = normHash(location.hash);
  function parseHash() {
    const m = cur.replace(/^#\/?/, '').split('/');
    if (m[0] === 'negocio') return { screen: 'negocio' };
    if (m[0] === 'p' && m[1]) {
      if (m[2] === 'i' && m[3]) return { screen: 'item', pid: m[1], iid: m[3] };
      let tab = m[2] || 'obra'; if (tab === 'muebles') tab = 'obra'; if (tab === 'resumen') tab = 'cotizacion';
      return { screen: 'project', pid: m[1], tab };
    }
    return { screen: 'home' };
  }
  const go = (h) => {
    cur = normHash(h);
    try { if (normHash(location.hash) !== cur) location.hash = h; } catch (e) { /* sin dirección */ }
    render();
  };

  /* ================= componentes ================= */
  const dataAttrs = (o) => Object.keys(o).filter((k) => o[k] !== undefined).map((k) => ' data-' + k + '="' + esc(o[k]) + '"').join('');

  function field(label, a) {
    const attrs = dataAttrs({ set: a.set, k: a.k, ci: a.ci, t: a.t, unit: a.unit, min: a.min, max: a.max });
    let v = a.val;
    if (a.unit === 'cm') v = v ? cm(v) : '';
    if (v === 0 && a.ph) v = '';
    const ul = { cm: 'cm', mm: 'mm', $: '$', pct: '%' }[a.unit] || '';
    return '<label class="field"><span class="lbl">' + label + '</span><span class="inp"><input type="text" inputmode="decimal" autocomplete="off" value="' + esc(v) + '" placeholder="' + esc(a.ph || '') + '"' + attrs + '>' +
      (ul ? '<em>' + ul + '</em>' : '') + '</span>' + (a.hint ? '<small>' + a.hint + '</small>' : '') + '</label>';
  }
  function tfield(label, a) {
    return '<label class="field"><span class="lbl">' + label + '</span><span class="inp"><input type="' + (a.type || 'text') + '" ' + (a.im ? 'inputmode="' + a.im + '" ' : '') + 'autocomplete="off" value="' + esc(a.val) + '" placeholder="' + esc(a.ph || '') + '"' +
      dataAttrs({ set: a.set, k: a.k, text: 1 }) + '></span></label>';
  }
  function tarea(label, a) {
    return '<label class="field"><span class="lbl">' + label + '</span><textarea class="ta" rows="' + (a.rows || 3) + '" placeholder="' + esc(a.ph || '') + '"' + dataAttrs({ set: a.set, k: a.k, text: 1 }) + '>' + esc(a.val) + '</textarea></label>';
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
      opts.map((o) => '<button type="button" class="chip' + (String(a.val) === String(o[0]) ? ' on' : '') + '" data-act="choose"' + dataAttrs({ set: a.set, k: a.k, ci: a.ci, v: o[0] }) + '>' + o[1] + '</button>').join('') + '</span></div>';
  }
  function toggle(label, a) {
    return '<div class="field"><button type="button" class="tog' + (a.val ? ' on' : '') + '" data-act="toggle"' + dataAttrs({ set: a.set, k: a.k, ci: a.ci }) + '><span class="knob"></span><span>' + label + '</span></button></div>';
  }
  const header = (title, back, extra, stripe) =>
    '<header class="top"' + (stripe ? ' style="border-bottom:5px solid ' + stripe + '"' : '') + '>' +
    (back ? '<button class="back" data-act="go" data-to="' + back + '" aria-label="Volver">‹</button>' : '') + '<span class="tmark">' + emblem(32) + '</span>' +
    '<h1>' + title + '</h1>' + (extra || '') + '</header>';

  /* ================= inicio: mis obras ================= */
  function screenHome() {
    const b = DB.biz;
    let h = '<header class="brand"><button class="icon light gear" data-act="go" data-to="#/negocio" aria-label="Mi negocio">⚙</button>' + emblem(86) +
      '<div class="bname">' + esc(b.name.toUpperCase()) + '</div><div class="bsub"><i></i>' + esc(b.sub.toUpperCase()) + '<i></i></div>' + (b.slogan ? '<div class="bslogan">' + esc(b.slogan) + '</div>' : '') + '</header>';
    h += '<main>';
    const all = DB.projects.slice().sort((a, c) => c.created - a.created);
    if (!all.length) {
      h += '<section class="card hero"><h2>Bienvenido</h2><p>Cada <b>obra</b> es una carpeta: ahí guardas las áreas, los muebles, los cortes y la cotización de un cliente.</p>' +
        '<button class="btn big" data-act="newProject">＋ Crear mi primera obra</button><button class="btn ghost" data-act="example">Ver un ejemplo ya armado</button></section>';
    } else {
      h += '<div class="chips filt"><button class="chip' + (ui.filter === 'todas' ? ' on' : '') + '" data-act="filter" data-v="todas">Todas (' + all.length + ')</button>' +
        STATUS.map((s) => { const n = all.filter((p) => p.status === s[0]).length; return n ? '<button class="chip st' + (ui.filter === s[0] ? ' on' : '') + '" style="--c:' + s[2] + '" data-act="filter" data-v="' + s[0] + '">' + s[1] + ' (' + n + ')</button>' : ''; }).join('') + '</div>';
      all.filter((p) => ui.filter === 'todas' || p.status === ui.filter).forEach((p) => {
        const st = statusOf(p), n = p.items.length;
        h += '<div class="card row link obra" style="border-left:8px solid ' + st[2] + '" data-act="go" data-to="#/p/' + p.id + '/obra"><div class="grow"><b>' + esc(p.name) + '</b>' +
          '<small>' + esc(p.client.name || 'Sin cliente') + ' · ' + n + (n === 1 ? ' ítem' : ' ítems') + ' · ' + new Date(p.created).toLocaleDateString('es-EC') + '</small>' +
          '<span class="pill" style="background:' + st[2] + '">' + st[1] + '</span>' + (p.lastTotal ? '<span class="amt">' + money(p.lastTotal) + '</span>' : '') + '</div><span class="chev">›</span></div>';
      });
      h += '<button class="btn big" data-act="newProject">＋ Nueva obra</button>';
    }
    h += '</main>';
    return h;
  }

  /* ================= obra ================= */
  function tabsBar(pid, tab) {
    const t = [['obra', '🗂️', 'Obra'], ['cortes', '✂️', 'Cortes'], ['cotizacion', '🧾', 'Cotización']];
    return '<nav class="tabs noprint">' + t.map((x) => '<button class="' + (tab === x[0] ? 'on' : '') + '" data-act="go" data-to="#/p/' + pid + '/' + x[0] + '"><span>' + x[1] + '</span>' + x[2] + '</button>').join('') + '</nav>';
  }

  function screenProject(pr, tab) {
    const st = statusOf(pr);
    let h = header(esc(pr.name), '#', '<span class="pill hp" style="background:' + st[2] + '">' + st[1] + '</span>', st[2]);
    h += '<main>' + (tab === 'obra' ? tabObra(pr) : tab === 'cortes' ? tabCortes(pr) : tabCotizacion(pr)) + '</main>' + tabsBar(pr.id, tab);
    return h;
  }

  function itemSummary(it) {
    const p = it.params, k = F.TYPES[it.type].kind;
    if (k === 'piso') return r1((p.W * p.D) / 1e6) + ' m²';
    if (k === 'puerta') return cm(p.W) + ' × ' + cm(p.H) + ' cm' + (p.n > 1 ? ' · ' + p.n + ' u.' : '');
    return cm(p.W) + ' × ' + cm(p.H) + ' × ' + cm(p.D) + ' cm';
  }

  function tabObra(pr) {
    const c = calcQuote(pr);
    let h = '<section class="card"><h3>Cliente y obra</h3>' +
      tfield('Nombre de la obra', { set: 'pinfo', k: 'name', val: pr.name }) +
      tfield('Nombre del cliente', { set: 'pinfo', k: 'client.name', val: pr.client.name, ph: 'Ej. Sra. María Pérez' }) +
      '<div class="grid2">' + tfield('WhatsApp del cliente', { set: 'pinfo', k: 'client.phone', val: pr.client.phone, ph: '09XXXXXXXX', im: 'tel', type: 'tel' }) +
      tfield('Dirección o lugar', { set: 'pinfo', k: 'client.addr', val: pr.client.addr, ph: 'Barrio, ciudad' }) + '</div>' +
      '<div class="field"><span class="lbl">Estado de la obra</span><span class="chips">' +
      STATUS.map((s) => '<button class="chip st' + (pr.status === s[0] ? ' on' : '') + '" style="--c:' + s[2] + '" data-act="setStatus" data-v="' + s[0] + '">' + s[1] + '</button>').join('') + '</span></div></section>';
    if (pr.items.length || pr.free.length) h += '<div class="strip"><span>Total estimado de la obra</span><b>' + money(c.total) + '</b></div>';

    pr.areas.forEach((ar) => {
      const col = areaColor(pr, ar.id);
      const its = pr.items.filter((i) => i.area === ar.id), fr = pr.free.filter((f) => f.area === ar.id);
      h += '<section class="card area" style="--ac:' + col + '"><div class="row ahead"><span class="dot"></span><h3 class="grow">' + esc(ar.name) + '</h3><button class="icon" data-act="editArea" data-id="' + ar.id + '" aria-label="Editar área">✎</button></div>';
      its.forEach((it) => {
        const T = F.TYPES[it.type], g = F.generate(it);
        h += '<div class="row link item' + (it.incl === false ? ' off' : '') + '" data-act="go" data-to="#/p/' + pr.id + '/i/' + it.id + '"><span class="ico">' + T.icon + '</span><div class="grow"><b>' + esc(it.name) + '</b>' +
          '<small>' + itemSummary(it) + (it.incl === false ? ' · no incluido' : '') + (g.warn.length ? ' · ⚠️' : '') + '</small></div>' +
          '<button class="icon" data-act="dupItem" data-id="' + it.id + '" aria-label="Duplicar">⧉</button><span class="chev">›</span></div>';
      });
      fr.forEach((f) => {
        h += '<div class="row item"><span class="ico">🪵</span><div class="grow"><b>' + esc(f.name) + '</b><small>' + cm(f.l) + ' × ' + cm(f.a) + ' cm · MDF ' + f.t + ' mm · ' + f.qty + ' u.</small></div>' +
          '<button class="icon" data-act="editFree" data-id="' + f.id + '">✎</button><button class="icon" data-act="delFree" data-id="' + f.id + '">🗑</button></div>';
      });
      if (!its.length && !fr.length) h += '<small>Esta área está vacía.</small>';
      h += '<div class="btns"><button class="btn small" data-act="catalog" data-area="' + ar.id + '">＋ Mueble, puerta o piso</button><button class="btn small ghost" data-act="addFree" data-area="' + ar.id + '">＋ Pieza suelta</button></div></section>';
    });
    h += '<button class="btn ghost" data-act="newArea">＋ Nueva área (cocina, dormitorio, pisos…)</button>';
    h += '<section class="btns"><button class="btn ghost" data-act="dupProject">⧉ Duplicar obra (para otra opción)</button><button class="btn danger" data-act="confirmDelProject" data-id="' + pr.id + '">🗑 Eliminar obra</button></section>';
    return h;
  }

  /* ================= editor de mueble ================= */
  function screenItem(pr, it) {
    const T = F.TYPES[it.type], g = F.generate(it), kind = T.kind, col = areaColor(pr, it.area);
    let h = header(esc(it.name), '#/p/' + pr.id + '/obra', '', col);
    h += '<main>';
    h += '<section class="card view"><canvas id="v3d"></canvas>' +
      (kind === 'modulo' ? '<div class="viewbar"><button class="chip' + (ui.show.door ? ' on' : '') + '" data-act="showToggle" data-k="door">Puertas</button><button class="chip' + (ui.show.drawer ? ' on' : '') + '" data-act="showToggle" data-k="drawer">Frentes de cajón</button><button class="chip" data-act="savePng">📷 Imagen</button></div>'
        : '<div class="viewbar"><button class="chip" data-act="savePng">📷 Imagen</button></div>') +
      '<small class="center">Desliza el dedo sobre el dibujo para girarlo</small></section>';
    if (g.warn.length) h += '<section class="card warn">' + g.warn.map((w) => '<p>⚠️ ' + esc(w) + '</p>').join('') + '</section>';

    h += '<section class="card"><h3>Nombre y ubicación</h3>' + tfield('Nombre (ej. Closet de la Sra. María)', { set: 'itemName', k: 'name', val: it.name }) +
      '<div class="field"><span class="lbl">Área de la obra</span><span class="chips">' +
      pr.areas.map((a) => '<button class="chip ar' + (a.id === it.area ? ' on' : '') + '" style="--c:' + AREA_COLORS[a.color % AREA_COLORS.length] + '" data-act="setItemArea" data-id="' + a.id + '">' + esc(a.name) + '</button>').join('') + '</span></div>' +
      toggle('Incluir en la cotización y en los cortes', { set: 'itemProp', k: 'incl', val: it.incl !== false }) + '</section>';

    if (kind === 'piso') {
      h += '<section class="card"><h3>Medidas del piso</h3><div class="grid2">' +
        field('Largo del espacio', { set: 'param', k: 'W', val: it.params.W, unit: 'cm', min: 50, max: 3000 }) +
        field('Ancho del espacio', { set: 'param', k: 'D', val: it.params.D, unit: 'cm', min: 50, max: 3000 }) + '</div><div class="grid2">' +
        field('Desperdicio', { set: 'param', k: 'waste', val: it.params.waste, unit: 'pct', min: 0, max: 40, hint: 'Cortes y rotura (5–10%)' }) +
        field('Precio por m²', { set: 'param', k: 'price', val: it.params.price, unit: '$', ph: '0' }) + '</div>' +
        '<div class="total"><span>Material a comprar</span><b>' + r1(g.need) + ' m²</b></div></section>';
    } else {
      h += '<section class="card"><h3>Medidas</h3><div class="grid3">' +
        field('Ancho', { set: 'param', k: 'W', val: it.params.W, unit: 'cm', min: 20, max: 600 }) +
        field('Alto', { set: 'param', k: 'H', val: it.params.H, unit: 'cm', min: 10, max: 320 }) +
        (kind === 'puerta' ? '' : field(kind === 'escritorio' ? 'Fondo' : 'Fondo total', { set: 'param', k: 'D', val: it.params.D, unit: 'cm', min: 10, max: 200 })) + '</div>';
      if (kind === 'modulo') {
        h += chips('Grosor del MDF', { set: 'param', k: 'T', val: it.params.T }, [[15, '15 mm'], [18, '18 mm']]) +
          chips('Fondo (trasera)', { set: 'param', k: 'backT', val: it.params.backT }, [[0, 'Sin fondo'], [3, '3 mm'], [6, '6 mm']]) +
          field('Zócalo (alto)', { set: 'param', k: 'P', val: it.params.P, unit: 'cm', ph: '0', min: 0, max: 30, hint: '0 si va directo al piso o a la pared' });
      } else if (kind === 'escritorio') {
        h += chips('Grosor del MDF', { set: 'param', k: 'T', val: it.params.T }, [[15, '15 mm'], [18, '18 mm']]) +
          field('Alto del faldón trasero', { set: 'param', k: 'skirt', val: it.params.skirt, unit: 'cm', min: 5, max: 60 }) + toggle('Repisa inferior', { set: 'param', k: 'shelf', val: it.params.shelf });
      } else {
        h += chips('Grosor del MDF', { set: 'param', k: 'T', val: it.params.T }, [[15, '15 mm'], [18, '18 mm'], [25, '25 mm']]) +
          stepper('Cantidad de puertas', { set: 'param', k: 'n', val: it.params.n, min: 1, max: 30 }) + toggle('Hoja doble (dos capas pegadas)', { set: 'param', k: 'double', val: it.params.double });
      }
      h += '</section>';
    }

    if (kind === 'modulo') {
      const n = it.cols.length, T18 = it.params.T;
      const totalInner = it.params.W - 2 * T18 - (n - 1) * T18;
      const fixed = sum(it.cols.map((c) => (c.w > 0 ? c.w : 0))), autos = it.cols.filter((c) => !(c.w > 0)).length;
      const autoW = autos ? (totalInner - fixed) / autos : 0;
      h += '<section class="card"><div class="row"><h3 class="grow">Cuerpos (columnas)</h3><button class="btn small" data-act="addCol">＋ Cuerpo</button></div><small>Cada cuerpo es una columna: puede llevar repisas, cajones, puertas o barra para colgar.</small>';
      it.cols.forEach((c, ci) => {
        const wi = c.w > 0 ? c.w : autoW;
        h += '<div class="colcard"><div class="row"><b class="grow">Cuerpo ' + (ci + 1) + '</b><button class="icon" data-act="dupCol" data-ci="' + ci + '" aria-label="Duplicar">⧉</button>' +
          (n > 1 ? '<button class="icon" data-act="delCol" data-ci="' + ci + '" aria-label="Quitar">🗑</button>' : '') + '</div>' +
          field('Ancho interior', { set: 'col', k: 'w', ci, val: c.w, unit: 'cm', ph: 'auto (' + cm(autoW) + ')', min: 10, max: 400, hint: 'Ancho útil: ' + cm(wi) + ' cm' }) +
          stepper('Repisas', { set: 'col', k: 'shelves', ci, val: c.shelves, max: 15 }) + stepper('Cajones', { set: 'col', k: 'drawers', ci, val: c.drawers, max: 10 }) +
          (c.drawers > 0 ? field('Alto de cada frente de cajón', { set: 'col', k: 'df', ci, val: c.df, unit: 'cm', min: 8, max: 60 }) : '') +
          chips('Puertas', { set: 'col', k: 'doors', ci, val: c.doors }, [[0, 'Sin puertas'], [1, '1 puerta'], [2, '2 puertas']]) +
          toggle('Barra para colgar ropa', { set: 'col', k: 'bar', ci, val: c.bar }) + '</div>';
      });
      h += '</section>';
    }

    h += '<section class="card"><h3>Costos de este ítem (opcional)</h3><small>Se suman a la cotización de la obra.</small><div class="grid2">' +
      field('Mano de obra', { set: 'itemProp', k: 'labor', val: it.labor || 0, unit: '$', ph: '0' }) + field('Pintura / acabado', { set: 'itemProp', k: 'finish', val: it.finish || 0, unit: '$', ph: '0' }) + '</div></section>';

    if (g.pieces.length) {
      const total = sum(g.pieces.map((p) => p.qty));
      h += '<section class="card"><div class="row" data-act="togglePieces"><h3 class="grow">Piezas (' + total + ')</h3><span class="chev">' + (ui.pieces ? '⌃' : '⌄') + '</span></div>';
      if (ui.pieces) {
        h += '<small>Toca ✎ para cambiar la medida de una pieza si el cliente pide algo especial.</small><div class="plist">';
        g.pieces.forEach((p) => {
          h += '<div class="row part' + (p.edited ? ' edited' : '') + '"><div class="grow"><b>' + esc(p.name) + '</b><small>' + cm(p.l) + ' × ' + cm(p.a) + ' cm · MDF ' + p.t + ' mm</small></div><span class="qty">×' + p.qty + '</span><button class="icon" data-act="editPiece" data-key="' + esc(p.key) + '">✎</button></div>';
        });
        h += '</div>';
      }
      h += '</section>';
    }
    h += '<section class="btns"><button class="btn ghost" data-act="dupItem" data-id="' + it.id + '">⧉ Duplicar</button><button class="btn danger" data-act="confirmDelItem" data-id="' + it.id + '">🗑 Eliminar</button></section></main>';
    return h;
  }

  /* ================= cortes ================= */
  function sheetSvg(res, si, pickNo, mat, colorOf) {
    const s = res.sheets[si], { L, W } = res.cfg, base = L / 30;
    let g = '<svg viewBox="0 0 ' + L + ' ' + W + '" xmlns="http://www.w3.org/2000/svg" class="sheet"><defs><pattern id="hatch" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="60" height="60" fill="#efe2c8"/><line x1="0" y1="0" x2="0" y2="60" stroke="#d6c29b" stroke-width="14"/></pattern></defs>';
    g += '<rect x="0" y="0" width="' + L + '" height="' + W + '" fill="#f4e8d0" stroke="#3a2415" stroke-width="' + base / 6 + '"/>';
    s.leftovers.forEach((f) => {
      g += '<rect x="' + f.x + '" y="' + f.y + '" width="' + f.w + '" height="' + f.h + '" fill="url(#hatch)" stroke="#bfa57a" stroke-width="' + base / 12 + '"/>';
      if (f.w > 420 && f.h > 200) g += '<text x="' + (f.x + f.w / 2) + '" y="' + (f.y + f.h / 2 + base * 0.3) + '" class="lo" font-size="' + base * 0.8 + '" text-anchor="middle">Sobrante ' + cm(f.w) + '×' + cm(f.h) + '</text>';
    });
    s.placed.forEach((p) => {
      const no = p.u.no, m = Math.min(p.w, p.h), on = pickNo === no, c = colorOf(p.u.row);
      g += '<g data-act="pick" data-t="' + mat.t + '" data-no="' + no + '"><rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" fill="' + tint(c, on ? 0.2 : 0.62) + '" stroke="' + (on ? '#c0392b' : '#3a2415') + '" stroke-width="' + (on ? base / 5 : base / 12) + '"/>';
      const fs = Math.max(26, Math.min(m * 0.42, base * 1.5)), hasDims = m >= 140 && Math.max(p.w, p.h) >= 330;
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
    if (!plan.rows.length) return '<section class="card hero"><h2>Aún no hay piezas</h2><p>Agrega un mueble en la pestaña “Obra” y aquí verás cómo cortar las planchas.</p></section>';
    const colorOf = (r) => areaColor(pr, r.areaId);
    let h = '<section class="card noprint"><h3>Ajustes de corte</h3><div class="grid3">' +
      field('Grosor de sierra', { set: 'pset', k: 'kerf', val: pr.settings.kerf, unit: 'mm', min: 0, max: 10 }) +
      field('Refilado del borde', { set: 'pset', k: 'trim', val: pr.settings.trim, unit: 'mm', min: 0, max: 30 }) + '</div>' +
      toggle('El material tiene veta (no girar las piezas visibles)', { set: 'pset', k: 'grain', val: pr.settings.grain }) + '</section>';
    if (pr.areas.length > 1) h += '<div class="legendareas">' + pr.areas.map((a) => '<span><i style="background:' + AREA_COLORS[a.color % AREA_COLORS.length] + '"></i>' + esc(a.name) + '</span>').join('') + '</div>';

    plan.mats.forEach((m) => {
      const { res, sh } = m, st = res.stats, eff = Math.round(st.efficiency * 100);
      h += '<section class="card mat"><div class="row"><h2 class="grow">MDF ' + m.t + ' mm</h2></div>' +
        '<div class="kpis"><div><b>' + st.sheets + '</b><small>' + (st.sheets === 1 ? 'plancha' : 'planchas') + '</small></div><div><b>' + eff + '%</b><small>aprovechado</small></div><div><b>' + r1(st.wasteArea / 1e6) + ' m²</b><small>desperdicio</small></div>' +
        (sh.price ? '<div><b>' + money(st.sheets * sh.price) + '</b><small>en planchas</small></div>' : '') + '</div>' +
        '<div class="field noprint"><span class="lbl">Tamaño de la plancha</span><span class="chips">' +
        SHEET_PRESETS.map((s) => '<button class="chip' + (sh.L === s[0] && sh.W === s[1] ? ' on' : '') + '" data-act="sheetSize" data-t="' + m.t + '" data-L="' + s[0] + '" data-W="' + s[1] + '">' + s[0] / 10 + ' × ' + s[1] / 10 + '</button>').join('') + '</span></div>' +
        '<div class="grid3 noprint">' + field('Largo plancha', { set: 'sheet', t: m.t, k: 'L', val: sh.L, unit: 'cm', min: 50, max: 400 }) + field('Ancho plancha', { set: 'sheet', t: m.t, k: 'W', val: sh.W, unit: 'cm', min: 50, max: 300 }) + field('Precio plancha', { set: 'sheet', t: m.t, k: 'price', val: sh.price, unit: '$', ph: '0' }) + '</div>';
      if (res.unplaced.length) {
        const names = [...new Set(res.unplaced.map((u) => u.row.group + ' · ' + u.row.name + ' (' + cm(u.l) + '×' + cm(u.a) + ')'))];
        h += '<div class="warn card"><p>⚠️ No caben en la plancha: ' + esc(names.join('; ')) + '. Cambia el tamaño de plancha o la medida.</p></div>';
      }
      const lastUsed = res.sheets.length ? Math.min.apply(null, res.sheets.map((s) => s.used)) / st.sheetArea : 1;
      if (res.sheets.length > 1 && lastUsed < 0.25) h += '<p class="tip">💡 Una plancha se usa solo al ' + Math.round(lastUsed * 100) + '%: el resto queda como sobrante grande para otro trabajo.</p>';
      const z = ui.zoom[m.t] || 1;
      h += '<div class="zoombar noprint"><span>Acercar:</span>' + [1, 2, 3].map((n) => '<button class="chip' + (z === n ? ' on' : '') + '" data-act="zoom" data-t="' + m.t + '" data-z="' + n + '">×' + n + '</button>').join('') + '</div>';
      res.sheets.forEach((s, si) => {
        h += '<div class="shtitle">Plancha ' + (si + 1) + ' de ' + st.sheets + ' · ' + Math.round((s.used / st.sheetArea) * 100) + '% usada</div><div class="sheetwrap"><div style="width:' + z * 100 + '%">' + sheetSvg(res, si, ui.pick && ui.pick.t === m.t ? ui.pick.no : null, m, colorOf) + '</div></div>';
      });
      h += '<div class="legend"><div class="row lh"><span class="n">#</span><span class="grow">Pieza</span><span class="dim">Medida (cm)</span><span class="qty">Cant.</span></div>';
      m.rows.forEach((r) => {
        const on = ui.pick && ui.pick.t === m.t && ui.pick.no === r.no;
        h += '<div class="row lr' + (on ? ' on' : '') + '" data-act="pick" data-t="' + m.t + '" data-no="' + r.no + '"><span class="n" style="background:' + tint(colorOf(r), 0.6) + '">' + r.no + '</span>' +
          '<span class="grow">' + esc(r.group) + ' · ' + esc(r.name) + (r.noRot ? ' <i title="no se gira">⟂</i>' : '') + (pr.areas.length > 1 ? '<small>' + esc(areaOf(pr, r.areaId).name) + '</small>' : '') + '</span><span class="dim">' + cm(r.l) + ' × ' + cm(r.a) + '</span><span class="qty">×' + r.qty + '</span></div>';
      });
      h += '</div><button class="btn ghost noprint" data-act="compare" data-t="' + m.t + '">' + (ui.compare[m.t] ? 'Ocultar comparación' : '🔎 Probar otros tamaños de plancha') + '</button>';
      if (ui.compare[m.t]) {
        h += '<table class="cmp noprint"><tr><th>Plancha</th><th>Cant.</th><th>Aprovechado</th></tr>';
        const opts = SHEET_PRESETS.map((s) => ({ s, r: PK.pack(m.units.map((u) => ({ l: u.l, a: u.a, noRot: u.noRot, no: u.no, row: u.row })), { L: s[0], W: s[1], kerf: pr.settings.kerf, trim: pr.settings.trim }) }));
        const ok = opts.filter((o) => !o.r.unplaced.length);
        const bestN = ok.length ? Math.min.apply(null, ok.map((o) => o.r.stats.sheets)) : 0;
        const bestA = ok.length ? Math.min.apply(null, ok.filter((o) => o.r.stats.sheets === bestN).map((o) => o.r.stats.sheets * o.s[0] * o.s[1])) : 0;
        opts.forEach((o) => {
          const bad = o.r.unplaced.length, best = !bad && o.r.stats.sheets === bestN && o.r.stats.sheets * o.s[0] * o.s[1] === bestA;
          h += '<tr class="' + (best ? 'best' : '') + '"><td>' + o.s[0] / 10 + ' × ' + o.s[1] / 10 + '</td><td>' + (bad ? 'no caben piezas' : o.r.stats.sheets) + '</td><td>' + (bad ? '—' : Math.round(o.r.stats.efficiency * 100) + '%' + (best ? ' ⭐ menos material' : '')) + '</td></tr>';
        });
        h += '</table><small class="noprint">Compara solo el material necesario; revisa qué medidas vende tu proveedor.</small>';
      }
      h += '</section>';
    });
    h += '<div class="btns noprint"><button class="btn" data-act="shareCuts">💬 Enviar lista de cortes por WhatsApp</button><button class="btn ghost" data-act="print">🖨 Imprimir / guardar PDF</button></div>';
    return h;
  }

  /* ================= cotización ================= */
  function proformaDoc(pr, c) {
    const b = DB.biz, q = pr.q;
    let h = '<div class="doc card"><div class="dhead">' + emblem(58) + '<div class="grow"><div class="dname">' + esc(b.name.toUpperCase()) + '</div><div class="dsub">' + esc(b.sub) + '</div>' + (b.slogan ? '<small>' + esc(b.slogan) + '</small>' : '') + '</div>' +
      '<div class="dno">PROFORMA<b>' + quoteNo(pr) + '</b><small>' + new Date().toLocaleDateString('es-EC') + '</small></div></div>';
    h += '<div class="dcl"><div><b>Cliente:</b> ' + esc(pr.client.name || '—') + '</div><div><b>Obra:</b> ' + esc(pr.name) + '</div>' + (pr.client.addr ? '<div><b>Lugar:</b> ' + esc(pr.client.addr) + '</div>' : '') + '</div>';
    const act = activeItems(pr);
    if (act.length) {
      h += '<h4>Incluye</h4>';
      pr.areas.forEach((ar) => {
        const its = act.filter((i) => i.area === ar.id);
        if (!its.length) return;
        h += '<div class="dar" style="border-left:5px solid ' + AREA_COLORS[ar.color % AREA_COLORS.length] + '"><b>' + esc(ar.name) + '</b><ul>' + its.map((i) => '<li>' + esc(i.name) + ' <small>(' + itemSummary(i) + ')</small></li>').join('') + '</ul></div>';
      });
    }
    h += '<h4>Inversión</h4><table class="dt">';
    CATS.forEach((cat) => { if (c.sale[cat[0]] > 0.004) h += '<tr><td>' + cat[1] + '</td><td>' + money(c.sale[cat[0]]) + '</td></tr>'; });
    if (q.iva > 0) h += '<tr class="sub"><td>Subtotal</td><td>' + money(c.subtotal) + '</td></tr><tr><td>IVA ' + q.iva + '%</td><td>' + money(c.iva) + '</td></tr>';
    h += '<tr class="tot"><td>TOTAL</td><td>' + money(c.total) + '</td></tr></table>';
    h += '<div class="dpay"><div>Anticipo (' + q.anticipo + '%)<b>' + money(c.anticipo) + '</b></div><div>Saldo contra entrega<b>' + money(c.saldo) + '</b></div></div>';
    h += '<ul class="dcond">' + (q.entrega ? '<li><b>Entrega:</b> ' + esc(q.entrega) + '</li>' : '') + (q.validez ? '<li><b>Validez de la proforma:</b> ' + q.validez + ' días</li>' : '') + (q.garantia ? '<li><b>Garantía:</b> ' + esc(q.garantia) + '</li>' : '') + (q.notas ? '<li>' + esc(q.notas) + '</li>' : '') + '</ul>';
    h += '<div class="dfoot">' + esc([b.name + ' · ' + b.sub, b.phone, b.city].filter(Boolean).join(' · ')) + '</div></div>';
    return h;
  }

  function clientText(pr, c) {
    const b = DB.biz, q = pr.q;
    let t = '*' + b.name.toUpperCase() + ' · ' + b.sub + '*\n' + (b.slogan ? '_' + b.slogan + '_\n' : '') + '\n*PROFORMA ' + quoteNo(pr) + '*\nFecha: ' + new Date().toLocaleDateString('es-EC') + '\n';
    if (pr.client.name) t += 'Cliente: ' + pr.client.name + '\n';
    t += 'Obra: ' + pr.name + '\n';
    const act = activeItems(pr);
    if (act.length) {
      t += '\n*Incluye:*\n';
      pr.areas.forEach((ar) => { const its = act.filter((i) => i.area === ar.id); if (its.length) { t += '▪ ' + ar.name + '\n'; its.forEach((i) => { t += '   • ' + i.name + ' (' + itemSummary(i) + ')\n'; }); } });
    }
    t += '\n*Inversión*\n';
    CATS.forEach((cat) => { if (c.sale[cat[0]] > 0.004) t += cat[1] + ': ' + money(c.sale[cat[0]]) + '\n'; });
    if (q.iva > 0) t += 'Subtotal: ' + money(c.subtotal) + '\nIVA ' + q.iva + '%: ' + money(c.iva) + '\n';
    t += '*TOTAL: ' + money(c.total) + '*\n\nAnticipo (' + q.anticipo + '%): ' + money(c.anticipo) + '\nSaldo contra entrega: ' + money(c.saldo) + '\n';
    if (q.entrega) t += '\nEntrega: ' + q.entrega + '\n';
    if (q.validez) t += 'Validez: ' + q.validez + ' días\n';
    if (q.garantia) t += q.garantia + '\n';
    if (q.notas) t += q.notas + '\n';
    t += '\n' + [b.name, b.phone, b.city].filter(Boolean).join(' · ');
    return t;
  }

  function internalText(pr, c) {
    let t = '*Proforma interna ' + quoteNo(pr) + '* — ' + pr.name + '\n' + (pr.client.name ? 'Cliente: ' + pr.client.name + '\n' : '') + '\n*Costos*\n';
    c.planchas.forEach((p) => { t += 'MDF ' + p.t + ' mm: ' + p.n + ' × ' + money(p.price) + ' = ' + money(p.cost) + '\n'; });
    if (c.edge.m) t += 'Tapacanto ' + r1(c.edge.m) + ' m = ' + money(c.edge.cost) + '\n';
    c.hw.forEach((x) => { if (x.cost) t += x.qty + ' × ' + x.name + ' = ' + money(x.cost) + '\n'; });
    c.floors.forEach((x) => { if (x.cost) t += x.name + ' ' + x.qty + ' m² = ' + money(x.cost) + '\n'; });
    CATS.slice(1).forEach((cat) => { if (c.rub[cat[0]] > 0.004) t += '→ ' + cat[1] + ': ' + money(c.rub[cat[0]]) + '\n'; });
    c.internal.forEach((l) => { t += '🔒 ' + l.name + ' (' + catName(l.cat) + '): ' + money(l.amount) + '\n'; });
    t += '\nCosto total: ' + money(c.costTotal) + '\nVenta (sin IVA): ' + money(c.subtotal) + '\n*Utilidad: ' + money(c.utility) + ' (' + r1(c.utilityPct) + '% de la venta)*\nTotal al cliente: ' + money(c.total);
    return t;
  }

  function tabCotizacion(pr) {
    const c = calcQuote(pr);
    if (!pr.items.length && !pr.free.length && !pr.lines.length) return '<section class="card hero"><h2>Sin datos todavía</h2><p>Agrega muebles, puertas o pisos en la pestaña “Obra” para ver la cotización.</p></section>';
    let h = '<section class="card noprint"><h3>Costos de materiales</h3><small>Escribe lo que te cuesta cada cosa. El cliente no ve esta parte.</small>';
    c.planchas.forEach((p) => {
      h += '<div class="hwrow"><div class="grow"><b>MDF ' + p.t + ' mm</b> · ' + p.n + (p.n === 1 ? ' plancha' : ' planchas') + ' de ' + p.size + ' cm</div><span class="inp"><input type="text" inputmode="decimal" value="' + (p.price || '') + '" placeholder="0" data-set="sheet" data-t="' + p.t + '" data-k="price" data-unit="$"><em>$ c/u</em></span></div>';
    });
    h += '<div class="hwrow"><div class="grow"><b>Tapacanto</b> · ' + r1(c.edge.m) + ' m</div><span class="inp"><input type="text" inputmode="decimal" value="' + (pr.prices.canto || '') + '" placeholder="0" data-set="price" data-k="canto" data-unit="$"><em>$ /m</em></span></div>';
    c.floors.forEach((f) => { h += '<div class="hwrow"><div class="grow"><b>' + esc(f.item) + '</b><small>' + esc(f.name) + ' · ' + r1(f.qty) + ' ' + f.unit + ' · precio en el ítem</small></div><b>' + money(f.cost) + '</b></div>'; });
    if (c.hw.length) {
      h += '<button class="btn small ghost" data-act="toggleHw">' + (ui.hw ? 'Ocultar herrajes' : 'Precios de herrajes (' + c.hw.length + ')') + '</button>';
      if (ui.hw) c.hw.forEach((x) => { h += '<div class="hwrow"><div class="grow"><b>' + x.qty + ' ×</b> ' + esc(x.name) + '</div><span class="inp"><input type="text" inputmode="decimal" value="' + (x.price || '') + '" placeholder="0" data-set="priceHw" data-k="' + esc('hw:' + x.name) + '"><em>$ c/u</em></span></div>'; });
    }
    h += '</section>';

    h += '<section class="card noprint"><div class="row"><h3 class="grow">Otros costos</h3><button class="btn small" data-act="addLine">＋ Agregar</button></div><small>Transporte, pintura, instalación… Puedes marcar un costo como <b>solo interno</b> y el cliente no lo verá.</small>';
    if (!pr.lines.length) h += '<div class="chips"><button class="chip" data-act="quickLine" data-cat="transporte">＋ Transporte</button><button class="chip" data-act="quickLine" data-cat="pintura">＋ Pintura</button><button class="chip" data-act="quickLine" data-cat="instalacion">＋ Instalación</button><button class="chip" data-act="quickLine" data-cat="mano_obra">＋ Mano de obra</button></div>';
    pr.lines.forEach((l) => {
      h += '<div class="row part link" data-act="editLine" data-id="' + l.id + '"><div class="grow"><b>' + esc(l.name) + '</b><small>' + catName(l.cat) + (l.show === false ? ' · 🔒 solo interno' : '') + '</small></div><b>' + money(l.amount) + '</b><span class="chev">›</span></div>';
    });
    h += '</section>';

    h += '<section class="card noprint"><h3>Ganancia y condiciones</h3><div class="grid3">' +
      field('Ganancia', { set: 'q', k: 'margin', val: pr.q.margin, unit: 'pct', ph: '0', hint: 'sobre el costo' }) + field('IVA', { set: 'q', k: 'iva', val: pr.q.iva, unit: 'pct', ph: '0', hint: '0 si no aplica' }) + field('Anticipo', { set: 'q', k: 'anticipo', val: pr.q.anticipo, unit: 'pct', ph: '0' }) + '</div>' +
      '<div class="grid2">' + field('Validez de la proforma', { set: 'q', k: 'validez', val: pr.q.validez, unit: 'n', ph: '0', hint: 'días' }) + tfield('Tiempo de entrega', { set: 'q', k: 'entrega', val: pr.q.entrega }) + '</div>' +
      tfield('Garantía', { set: 'q', k: 'garantia', val: pr.q.garantia }) + tarea('Notas para el cliente', { set: 'q', k: 'notas', val: pr.q.notas, ph: 'Ej. No incluye instalación eléctrica.' }) + '</section>';

    h += '<h2 class="sect noprint">Proforma para el cliente</h2>' + proformaDoc(pr, c);
    h += '<div class="btns noprint"><button class="btn" data-act="sendClient">💬 Enviar al cliente por WhatsApp</button><button class="btn ghost" data-act="print">🖨 Imprimir / guardar PDF</button></div>';

    h += '<h2 class="sect noprint">🔒 Proforma interna (solo para ti)</h2><section class="card noprint internal">';
    c.planchas.forEach((p) => { h += '<div class="row part"><span class="grow">MDF ' + p.t + ' mm × ' + p.n + '</span><b>' + money(p.cost) + '</b></div>'; });
    if (c.edge.m) h += '<div class="row part"><span class="grow">Tapacanto ' + r1(c.edge.m) + ' m</span><b>' + money(c.edge.cost) + '</b></div>';
    const hwCost = sum(c.hw.map((x) => x.cost)); if (c.hw.length) h += '<div class="row part"><span class="grow">Herrajes</span><b>' + money(hwCost) + '</b></div>';
    if (c.floors.length) h += '<div class="row part"><span class="grow">Pisos</span><b>' + money(sum(c.floors.map((x) => x.cost))) + '</b></div>';
    CATS.slice(1).forEach((cat) => { if (c.rub[cat[0]] > 0.004) h += '<div class="row part"><span class="grow">' + cat[1] + '</span><b>' + money(c.rub[cat[0]]) + '</b></div>'; });
    c.internal.forEach((l) => { h += '<div class="row part"><span class="grow">🔒 ' + esc(l.name) + ' <small>' + catName(l.cat) + '</small></span><b>' + money(l.amount) + '</b></div>'; });
    h += '<div class="row part strong"><span class="grow">Costo total</span><b>' + money(c.costTotal) + '</b></div><div class="row part"><span class="grow">Venta sin IVA</span><b>' + money(c.subtotal) + '</b></div>' +
      '<div class="total"><span>Utilidad (' + r1(c.utilityPct) + '% de la venta)</span><b>' + money(c.utility) + '</b></div></section>';
    h += '<div class="btns noprint"><button class="btn ghost" data-act="sendInternal">💬 Enviarme la proforma interna por WhatsApp</button></div>';
    return h;
  }

  /* ================= mi negocio ================= */
  function screenNegocio() {
    const b = DB.biz, d = b.defaults;
    let h = header('Mi negocio', '#');
    h += '<main><section class="card"><h3>Identidad</h3><div class="logoprev">' + emblem(80) + '<div><div class="bname dark">' + esc(b.name.toUpperCase()) + '</div><div class="bsub dark">' + esc(b.sub.toUpperCase()) + '</div></div></div>' +
      tfield('Nombre', { set: 'biz', k: 'name', val: b.name }) + tfield('Subtítulo', { set: 'biz', k: 'sub', val: b.sub }) + tfield('Eslogan', { set: 'biz', k: 'slogan', val: b.slogan }) +
      '<div class="grid2">' + tfield('WhatsApp / teléfono', { set: 'biz', k: 'phone', val: b.phone, im: 'tel', type: 'tel', ph: '09XXXXXXXX' }) + tfield('Ciudad', { set: 'biz', k: 'city', val: b.city }) + '</div>' +
      '<div class="btns"><label class="btn small file">📷 Subir mi logo<input type="file" accept="image/*" id="logoFile" hidden></label>' + (b.logo ? '<button class="btn small ghost" data-act="rmLogo">Quitar logo</button>' : '') + '</div>' +
      '<small>Sin logo propio, la app usa el emblema “K” de Kafe.</small></section>';
    h += '<section class="card"><h3>Valores para cada obra nueva</h3><div class="grid3">' +
      field('Ganancia', { set: 'bizd', k: 'margin', val: d.margin, unit: 'pct' }) + field('IVA', { set: 'bizd', k: 'iva', val: d.iva, unit: 'pct', ph: '0' }) + field('Anticipo', { set: 'bizd', k: 'anticipo', val: d.anticipo, unit: 'pct' }) + '</div>' +
      '<div class="grid2">' + field('Validez', { set: 'bizd', k: 'validez', val: d.validez, unit: 'n', hint: 'días' }) + tfield('Tiempo de entrega', { set: 'bizd', k: 'entrega', val: d.entrega }) + '</div>' +
      tfield('Garantía', { set: 'bizd', k: 'garantia', val: d.garantia }) + tarea('Notas por defecto', { set: 'bizd', k: 'notas', val: d.notas }) + '</section>';
    h += '<section class="card soft"><b>Copia de seguridad</b><small>Tus obras se guardan en este teléfono. Guarda una copia para no perderlas si cambias de celular.</small><div class="btns"><button class="btn small" data-act="exportBackup">Guardar copia</button><label class="btn small file">Cargar copia<input type="file" accept="application/json" id="importFile" hidden></label></div></section>';
    h += '<section class="card soft"><b>¿Qué te parece la app?</b><small>Cuéntanos qué falta o qué no se entiende.</small><div class="btns"><button class="btn small" data-act="feedback">💬 Enviar comentarios</button></div></section></main>';
    return h;
  }

  /* ================= ventanas emergentes ================= */
  const mv = (k) => esc((ui.modal.v && ui.modal.v[k]) != null ? ui.modal.v[k] : '');
  const mtext = (label, k, extra) => '<label class="field"><span class="lbl">' + label + '</span><span class="inp"><input data-m="' + k + '" type="text" value="' + mv(k) + '" ' + (extra || '') + '></span></label>';

  function modalHtml() {
    const m = ui.modal;
    if (!m) return '';
    let body = '';
    if (m.type === 'newProject') {
      body = '<h3>Nueva obra</h3>' + mtext('Nombre de la obra', 'name', 'placeholder="Ej. Casa de la Sra. María" id="mFirst"') + mtext('Nombre del cliente', 'cname') +
        mtext('WhatsApp del cliente', 'phone', 'inputmode="tel" placeholder="09XXXXXXXX"') + '<div class="btns"><button class="btn" data-act="mSaveProject">Crear obra</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'catalog') {
      const kinds = (list) => '<div class="catalog">' + list.map((k) => '<button class="cat" data-act="addItem" data-type="' + k + '"><span>' + F.TYPES[k].icon + '</span>' + F.TYPES[k].name + '</button>').join('') + '</div>';
      body = '<h3>¿Qué vas a agregar?</h3><b class="lbl">Muebles</b>' + kinds(['closet', 'cajonera', 'cocina_bajo', 'cocina_alto', 'librero', 'mesa_noche', 'mueble_tv', 'escritorio']) + '<b class="lbl">Puertas y pisos</b>' + kinds(['puerta', 'piso']) + '<button class="btn ghost" data-act="closeModal">Cancelar</button>';
    } else if (m.type === 'area') {
      body = '<h3>' + (m.id ? 'Editar área' : 'Nueva área') + '</h3>' + mtext('Nombre del área', 'name', 'id="mFirst" placeholder="Ej. Cocina"') +
        '<div class="chips">' + AREA_SUGG.map((n) => '<button class="chip" data-act="mSugg" data-n="' + esc(n) + '">' + n + '</button>').join('') + '</div>' +
        '<div class="field"><span class="lbl">Color</span><span class="swatches">' + AREA_COLORS.map((c, i) => '<button class="sw' + (m.color === i ? ' on' : '') + '" style="background:' + c + '" data-act="mColor" data-i="' + i + '" aria-label="color"></button>').join('') + '</span></div>' +
        '<div class="btns"><button class="btn" data-act="mSaveArea">Guardar</button>' + (m.id ? '<button class="btn danger" data-act="mDelArea">Eliminar área</button>' : '') + '<button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'line') {
      body = '<h3>' + (m.id ? 'Editar costo' : 'Agregar costo') + '</h3>' + mtext('Concepto', 'name', 'placeholder="Ej. Flete a la obra" id="mFirst"') +
        '<div class="field"><span class="lbl">Rubro</span><span class="chips">' + CATS.slice(1).map((c) => '<button class="chip' + (m.cat === c[0] ? ' on' : '') + '" data-act="mCat" data-c="' + c[0] + '">' + c[1] + '</button>').join('') + '</span></div>' +
        '<label class="field"><span class="lbl">Valor</span><span class="inp"><input data-m="amount" type="text" inputmode="decimal" value="' + mv('amount') + '" placeholder="0"><em>$</em></span></label>' +
        '<button type="button" class="tog' + (m.show === false ? ' on' : '') + '" data-act="mTogShow"><span class="knob"></span><span>🔒 Solo interno (el cliente no lo ve)</span></button>' +
        '<small>' + (m.show === false ? 'Este costo baja tu utilidad pero no aparece en la proforma del cliente.' : 'Aparece en la proforma del cliente dentro de su rubro, con la ganancia incluida.') + '</small>' +
        '<div class="btns"><button class="btn" data-act="mSaveLine">Guardar</button>' + (m.id ? '<button class="btn danger" data-act="mDelLine">Eliminar</button>' : '') + '<button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'piece') {
      body = '<h3>' + esc(m.name) + '</h3><div class="grid3"><label class="field"><span class="lbl">Largo</span><span class="inp"><input data-m="l" type="text" inputmode="decimal" value="' + mv('l') + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Ancho</span><span class="inp"><input data-m="a" type="text" inputmode="decimal" value="' + mv('a') + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Cantidad</span><span class="inp"><input data-m="qty" type="text" inputmode="numeric" value="' + mv('qty') + '"></span></label></div>' +
        '<small>Medida calculada: ' + cm(m.orig.l) + ' × ' + cm(m.orig.a) + ' cm × ' + m.orig.qty + '</small><div class="btns"><button class="btn" data-act="mSavePiece">Guardar</button><button class="btn ghost" data-act="mResetPiece">Volver a la medida calculada</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'free') {
      body = '<h3>' + (m.id ? 'Editar pieza' : 'Pieza suelta') + '</h3>' + mtext('Nombre', 'name', 'placeholder="Ej. Repisón" id="mFirst"') +
        '<div class="grid3"><label class="field"><span class="lbl">Largo</span><span class="inp"><input data-m="l" type="text" inputmode="decimal" value="' + mv('l') + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Ancho</span><span class="inp"><input data-m="a" type="text" inputmode="decimal" value="' + mv('a') + '"><em>cm</em></span></label>' +
        '<label class="field"><span class="lbl">Cantidad</span><span class="inp"><input data-m="qty" type="text" inputmode="numeric" value="' + mv('qty') + '"></span></label></div>' +
        '<div class="field"><span class="lbl">Grosor del MDF</span><span class="chips">' + [3, 6, 9, 12, 15, 18, 25].map((t) => '<button type="button" class="chip' + (m.t === t ? ' on' : '') + '" data-act="mPickT" data-t="' + t + '">' + t + '</button>').join('') + '</span></div>' +
        '<button type="button" class="tog' + (m.noRot ? ' on' : '') + '" data-act="mTogNoRot"><span class="knob"></span><span>No girar (respetar veta)</span></button>' +
        '<button type="button" class="tog' + (m.edge ? ' on' : '') + '" data-act="mTogEdge"><span class="knob"></span><span>Lleva tapacanto en todo el contorno</span></button>' +
        '<div class="btns"><button class="btn" data-act="mSaveFree">Guardar</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'text') {
      body = '<h3>' + esc(m.title) + '</h3><textarea id="mCopy" class="ta" readonly rows="10">' + esc(m.text) + '</textarea><div class="btns"><button class="btn" data-act="mCopy">Copiar texto</button>' +
        (m.url ? '<a class="btn ghost" href="' + esc(m.url) + '" target="_blank" rel="noopener">Abrir WhatsApp</a>' : '') + '<button class="btn ghost" data-act="closeModal">Cerrar</button></div>';
    } else if (m.type === 'feedback') {
      body = '<h3>Comentarios sobre la app</h3><small>Cuéntanos qué no se entiende, qué falta o qué medidas no salen como en tu taller.</small><textarea data-m="text" class="ta" rows="7" placeholder="Escribe aquí…"></textarea><div class="btns"><button class="btn" data-act="mSendFb">💬 Enviar por WhatsApp</button><button class="btn ghost" data-act="closeModal">Cancelar</button></div>';
    } else if (m.type === 'confirm') {
      body = '<h3>' + esc(m.text) + '</h3><div class="btns"><button class="btn danger" data-act="mYes">Sí, eliminar</button><button class="btn ghost" data-act="closeModal">No</button></div>';
    }
    return '<div class="overlay" data-act="closeModal"><div class="sheetm" data-stop="1">' + body + '</div></div>';
  }

  /* ================= render ================= */
  function render() {
    route = parseHash();
    const y = window.scrollY, app = $('#app');
    let html = '';
    if (route.screen === 'home') html = screenHome();
    else if (route.screen === 'negocio') html = screenNegocio();
    else {
      const pr = getProject(route.pid);
      if (!pr) { go('#'); return; }
      if (route.screen === 'project') html = screenProject(pr, route.tab);
      else {
        const it = pr.items.find((i) => i.id === route.iid);
        if (!it) { go('#/p/' + pr.id + '/obra'); return; }
        html = screenItem(pr, it);
      }
    }
    app.innerHTML = html;
    $('#modal-root').innerHTML = modalHtml();
    const cv = $('#v3d');
    if (cv) {
      const pr = getProject(route.pid), it = pr.items.find((i) => i.id === route.iid), g = F.generate(it);
      viewer = new window.View3D(cv, ui.view);
      viewer.show = ui.show; viewer.set(g.boxes, g.dims);
    } else viewer = null;
    const hdr = $('.top h1'); document.title = (hdr ? hdr.textContent + ' · ' : '') + DB.biz.name;
    window.scrollTo(0, y);
    const mt = $('#mFirst'); if (mt) { mt.focus(); }
  }

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400);
  }

  /* ================= edición de valores ================= */
  const curProject = () => getProject(route.pid);
  const curItem = () => { const p = curProject(); return p && p.items.find((i) => i.id === route.iid); };
  let renderTimer = 0;

  function setPath(obj, path, v) { const ps = path.split('.'); const last = ps.pop(); ps.forEach((p) => { obj = obj[p]; }); obj[last] = v; }

  function applySet(set, k, ci, t, value, defer) {
    const pr = curProject(), it = curItem();
    if (set === 'param') it.params[k] = value;
    else if (set === 'col') it.cols[+ci][k] = value;
    else if (set === 'pset') pr.settings[k] = value;
    else if (set === 'sheet') sheetCfg(pr, t)[k] = value;
    else if (set === 'price' || set === 'priceHw') pr.prices[k] = value;
    else if (set === 'q') pr.q[k] = value;
    else if (set === 'pinfo') setPath(pr, k, value);
    else if (set === 'itemProp') it[k] = value;
    else if (set === 'itemName') it.name = value || it.name;
    else if (set === 'biz') DB.biz[k] = value;
    else if (set === 'bizd') DB.biz.defaults[k] = value;
    persist();
    if (defer) { clearTimeout(renderTimer); renderTimer = setTimeout(render, 160); } else render();
  }

  function onField(el, rawOverride, defer) {
    const d = el.dataset;
    if (d.text !== undefined) return applySet(d.set, d.k, '', '', el.value.trim(), defer);
    if (d.set === 'priceHw') return applySet('priceHw', d.k, '', '', Math.max(0, parseNum(el.value)), defer);
    let v = parseNum(rawOverride != null ? rawOverride : el.value);
    if (d.unit === 'cm') v = Math.round(v * 10);
    else if (d.unit === 'mm') v = Math.round(v * 10) / 10;
    else if (d.unit === 'n') v = Math.round(v);
    else if (d.unit === 'pct') v = Math.max(0, Math.min(1000, v));
    const min = d.min != null ? +d.min : -Infinity, max = d.max != null ? +d.max : Infinity;
    const lo = d.unit === 'cm' ? min * 10 : min, hi = d.unit === 'cm' ? max * 10 : max;
    if (!(d.unit === 'cm' && d.k === 'w' && v === 0)) v = Math.min(hi, Math.max(lo, v));
    applySet(d.set, d.k, d.ci, d.t, v, defer);
  }

  /* ================= compartir ================= */
  function waNumber(p) {
    let d = String(p || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = '593' + d.slice(1);
    else if (d.length === 9 && d[0] === '9') d = '593' + d;
    return d;
  }
  function shareText(text, phone, title) {
    const url = 'https://wa.me/' + waNumber(phone) + '?text=' + encodeURIComponent(text);
    let w = null;
    try { w = window.open(url, '_blank'); } catch (e) { w = null; }
    if (!w) { ui.modal = { type: 'text', title: title || 'Copia este texto y pégalo en WhatsApp', text, url }; render(); }
  }

  function cutsText(pr) {
    const plan = computePlan(pr);
    let t = '*' + pr.name + '*\nLista de cortes\n';
    plan.mats.forEach((m) => {
      t += '\n*MDF ' + m.t + ' mm* — ' + m.res.stats.sheets + ' planchas de ' + m.sh.L / 10 + '×' + m.sh.W / 10 + ' cm (' + Math.round(m.res.stats.efficiency * 100) + '% aprovechado)\n';
      m.rows.forEach((r) => { t += r.no + ') ' + r.qty + ' × ' + cm(r.l) + ' × ' + cm(r.a) + ' — ' + r.group + ' · ' + r.name + '\n'; });
    });
    return t;
  }

  /* ================= eventos ================= */
  function snapModal() { if (!ui.modal) return; ui.modal.v = ui.modal.v || {}; $$('#modal-root [data-m]').forEach((el) => { ui.modal.v[el.dataset.m] = el.value; }); }

  function resizeLogo(file, cb) {
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, 420 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        cb(cv.toDataURL('image/png'));
      };
      img.onerror = () => toast('No se pudo leer la imagen');
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  }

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
          migrate(); persist(); render(); toast('Copia cargada');
        } catch (err) { toast('El archivo no es válido'); }
      };
      rd.readAsText(f); return;
    }
    if (el.id === 'logoFile') { const f = el.files[0]; if (f) resizeLogo(f, (url) => { DB.biz.logo = url; persist(); render(); toast('Logo actualizado'); }); return; }
    if (el.dataset && el.dataset.set) onField(el, null, true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      if (e.target.dataset.set) e.target.blur();
      else if (ui.modal && ui.modal.type === 'newProject') act('mSaveProject', e.target);
    }
  });

  function newItemIn(pr, type, areaId) {
    const it = F.defaultItem(type);
    it.area = areaId || pr.areas[0].id;
    pr.items.push(it);
    return it;
  }

  function act(a, el) {
    const d = el.dataset, pr = curProject();
    switch (a) {
      case 'go': return go(d.to);
      case 'closeModal': ui.modal = null; return render();
      case 'filter': ui.filter = d.v; return render();
      case 'newProject': ui.modal = { type: 'newProject', v: { name: '', cname: '', phone: '' } }; return render();
      case 'mSaveProject': {
        snapModal(); const v = ui.modal.v;
        const p = newProject((v.name || '').trim() || (v.cname ? 'Obra de ' + v.cname.trim() : 'Obra nueva'), { name: (v.cname || '').trim(), phone: (v.phone || '').trim() });
        DB.projects.push(p); persist(); ui.modal = null; return go('#/p/' + p.id + '/obra');
      }
      case 'example': {
        const p = newProject('Ejemplo: Casa de la Sra. María', { name: 'María Pérez', phone: '', addr: 'Quito' });
        p.areas = [{ id: uid(), name: 'Dormitorio principal', color: 0 }, { id: uid(), name: 'Cocina', color: 1 }, { id: uid(), name: 'Sala y pisos', color: 2 }];
        const c = newItemIn(p, 'closet', p.areas[0].id); c.name = 'Closet principal'; c.labor = 180; c.finish = 90;
        const n = newItemIn(p, 'mesa_noche', p.areas[0].id); n.name = 'Mesa de noche';
        const k = newItemIn(p, 'cocina_bajo', p.areas[1].id); k.name = 'Mueble bajo de cocina'; k.labor = 120;
        const pu = newItemIn(p, 'puerta', p.areas[2].id); pu.name = 'Puerta de la sala'; pu.params.n = 2;
        const pi = newItemIn(p, 'piso', p.areas[2].id); pi.name = 'Piso flotante de la sala'; pi.params.price = 22; pi.labor = 150;
        p.sheets[18] = { L: 2440, W: 1830, price: 68 }; p.sheets[15] = { L: 2440, W: 1830, price: 58 }; p.sheets[3] = { L: 2440, W: 1220, price: 14 };
        p.prices.canto = 0.9;
        p.lines.push({ id: uid(), name: 'Flete a la obra', cat: 'transporte', amount: 40, show: true });
        p.lines.push({ id: uid(), name: 'Comisión del ayudante', cat: 'mano_obra', amount: 60, show: false });
        DB.projects.push(p); calcQuote(p); persist(); return go('#/p/' + p.id + '/obra');
      }
      case 'confirmDelProject':
        ui.modal = { type: 'confirm', text: '¿Eliminar esta obra completa?', onYes: () => { DB.projects = DB.projects.filter((p) => p.id !== d.id); persist(); go('#'); } };
        return render();
      case 'dupProject': {
        const c = clone(pr); c.id = uid(); c.no = DB.seq++; c.name = pr.name + ' (opción B)'; c.created = Date.now(); c.status = 'cotizando';
        DB.projects.push(c); persist(); toast('Obra duplicada'); return go('#/p/' + c.id + '/obra');
      }
      case 'setStatus': pr.status = d.v; persist(); return render();
      case 'mYes': { const f = ui.modal.onYes; ui.modal = null; f(); return render(); }
      case 'catalog': ui.modal = { type: 'catalog', area: d.area }; return render();
      case 'addItem': {
        const it = newItemIn(pr, d.type, ui.modal.area); persist(); ui.modal = null; ui.pieces = false; return go('#/p/' + pr.id + '/i/' + it.id);
      }
      case 'dupItem': {
        const src = pr.items.find((i) => i.id === d.id), c = clone(src);
        c.id = F.newId(); c.name = src.name + ' (copia)'; pr.items.push(c); persist(); toast('Duplicado'); return render();
      }
      case 'confirmDelItem':
        ui.modal = { type: 'confirm', text: '¿Eliminar este ítem?', onYes: () => { pr.items = pr.items.filter((i) => i.id !== d.id); persist(); go('#/p/' + pr.id + '/obra'); } };
        return render();
      case 'setItemArea': curItem().area = d.id; persist(); return render();
      /* áreas */
      case 'newArea': ui.modal = { type: 'area', color: pr.areas.length % AREA_COLORS.length, v: { name: '' } }; return render();
      case 'editArea': { const ar = pr.areas.find((x) => x.id === d.id); ui.modal = { type: 'area', id: ar.id, color: ar.color, v: { name: ar.name } }; return render(); }
      case 'mSugg': snapModal(); ui.modal.v.name = d.n; return render();
      case 'mColor': snapModal(); ui.modal.color = +d.i; return render();
      case 'mSaveArea': {
        snapModal(); const name = (ui.modal.v.name || '').trim() || 'Área';
        if (ui.modal.id) { const ar = pr.areas.find((x) => x.id === ui.modal.id); ar.name = name; ar.color = ui.modal.color; }
        else pr.areas.push({ id: uid(), name, color: ui.modal.color });
        persist(); ui.modal = null; return render();
      }
      case 'mDelArea': {
        if (pr.areas.length < 2) { toast('Debe quedar al menos un área'); return; }
        const id = ui.modal.id, dest = pr.areas.find((x) => x.id !== id).id;
        pr.items.forEach((i) => { if (i.area === id) i.area = dest; }); pr.free.forEach((f) => { if (f.area === id) f.area = dest; });
        pr.areas = pr.areas.filter((x) => x.id !== id); persist(); ui.modal = null; toast('Lo que había en el área pasó a “' + areaOf(pr, dest).name + '”'); return render();
      }
      /* opciones del editor */
      case 'choose': return applySet(d.set, d.k, d.ci, d.t, parseNum(d.v));
      case 'toggle': {
        const it = curItem();
        const curV = d.set === 'param' ? it.params[d.k] : d.set === 'col' ? it.cols[+d.ci][d.k] : d.set === 'itemProp' ? it[d.k] !== false && !!it[d.k] : pr.settings[d.k];
        return applySet(d.set, d.k, d.ci, d.t, !curV);
      }
      case 'step': { const inp = $('input', el.parentNode); return onField(inp, parseNum(inp.value) + (+d.d)); }
      case 'addCol': { const it = curItem(); it.cols.push({ w: 0, shelves: 2, drawers: 0, df: 180, doors: 1, bar: false }); persist(); return render(); }
      case 'dupCol': { const it = curItem(); it.cols.splice(+d.ci + 1, 0, clone(it.cols[+d.ci])); persist(); return render(); }
      case 'delCol': { const it = curItem(); it.cols.splice(+d.ci, 1); persist(); return render(); }
      case 'togglePieces': ui.pieces = !ui.pieces; return render();
      case 'editPiece': {
        const p = F.generate(curItem()).pieces.find((x) => x.key === d.key);
        ui.modal = { type: 'piece', key: p.key, name: p.name, orig: p.orig, v: { l: cm(p.l), a: cm(p.a), qty: p.qty } }; return render();
      }
      case 'mSavePiece': {
        snapModal(); const it = curItem(), v = ui.modal.v;
        it.ov[ui.modal.key] = { l: Math.max(1, Math.round(parseNum(v.l) * 10)), a: Math.max(1, Math.round(parseNum(v.a) * 10)), qty: Math.max(0, Math.round(parseNum(v.qty))) };
        persist(); ui.modal = null; return render();
      }
      case 'mResetPiece': { delete curItem().ov[ui.modal.key]; persist(); ui.modal = null; return render(); }
      /* piezas sueltas */
      case 'addFree': ui.modal = { type: 'free', area: d.area, t: 18, noRot: false, edge: false, v: { name: '', l: '', a: '', qty: 1 } }; return render();
      case 'editFree': { const f = pr.free.find((x) => x.id === d.id); ui.modal = { type: 'free', id: f.id, area: f.area, t: f.t, noRot: f.noRot, edge: f.edge, v: { name: f.name, l: cm(f.l), a: cm(f.a), qty: f.qty } }; return render(); }
      case 'delFree': pr.free = pr.free.filter((x) => x.id !== d.id); persist(); return render();
      case 'mPickT': snapModal(); ui.modal.t = +d.t; return render();
      case 'mTogNoRot': snapModal(); ui.modal.noRot = !ui.modal.noRot; return render();
      case 'mTogEdge': snapModal(); ui.modal.edge = !ui.modal.edge; return render();
      case 'mSaveFree': {
        snapModal(); const m = ui.modal, v = m.v;
        const rec = { id: m.id || uid(), area: m.area, name: (v.name || '').trim() || 'Pieza', l: Math.round(parseNum(v.l) * 10), a: Math.round(parseNum(v.a) * 10), qty: Math.max(1, Math.round(parseNum(v.qty)) || 1), t: m.t, noRot: !!m.noRot, edge: !!m.edge };
        if (rec.l <= 0 || rec.a <= 0) { toast('Escribe el largo y el ancho'); return; }
        const i = pr.free.findIndex((x) => x.id === rec.id);
        if (i >= 0) pr.free[i] = rec; else pr.free.push(rec);
        persist(); ui.modal = null; return render();
      }
      /* costos adicionales */
      case 'addLine': ui.modal = { type: 'line', cat: 'transporte', show: true, v: { name: '', amount: '' } }; return render();
      case 'quickLine': ui.modal = { type: 'line', cat: d.cat, show: true, v: { name: catName(d.cat), amount: '' } }; return render();
      case 'editLine': { const l = pr.lines.find((x) => x.id === d.id); ui.modal = { type: 'line', id: l.id, cat: l.cat, show: l.show !== false, v: { name: l.name, amount: l.amount || '' } }; return render(); }
      case 'mCat': snapModal(); ui.modal.cat = d.c; return render();
      case 'mTogShow': snapModal(); ui.modal.show = ui.modal.show === false; return render();
      case 'mSaveLine': {
        snapModal(); const m = ui.modal, rec = { id: m.id || uid(), name: (m.v.name || '').trim() || catName(m.cat), cat: m.cat, amount: Math.max(0, parseNum(m.v.amount)), show: m.show !== false };
        const i = pr.lines.findIndex((x) => x.id === rec.id);
        if (i >= 0) pr.lines[i] = rec; else pr.lines.push(rec);
        persist(); ui.modal = null; return render();
      }
      case 'mDelLine': pr.lines = pr.lines.filter((x) => x.id !== ui.modal.id); persist(); ui.modal = null; return render();
      case 'toggleHw': ui.hw = !ui.hw; return render();
      /* 3D y cortes */
      case 'showToggle': ui.show[d.k] = !ui.show[d.k]; return render();
      case 'savePng': {
        if (!viewer) return;
        const a2 = document.createElement('a'); a2.href = viewer.png(); a2.download = (curItem().name || 'mueble') + '.png'; document.body.appendChild(a2); a2.click(); a2.remove(); return;
      }
      case 'sheetSize': { const s = sheetCfg(pr, +d.t); s.L = +d.L; s.W = +d.W; persist(); return render(); }
      case 'zoom': ui.zoom[d.t] = +d.z; return render();
      case 'pick': ui.pick = { t: +d.t, no: +d.no }; return render();
      case 'compare': ui.compare[d.t] = !ui.compare[d.t]; return render();
      /* compartir */
      case 'shareCuts': return shareText(cutsText(pr));
      case 'sendClient': return shareText(clientText(pr, calcQuote(pr)), pr.client.phone, 'Copia la proforma y pégala en WhatsApp');
      case 'sendInternal': return shareText(internalText(pr, calcQuote(pr)), DB.biz.phone, 'Copia la proforma interna');
      case 'print': try { window.print(); } catch (e) { toast('Usa el menú del navegador para imprimir'); } return;
      case 'mCopy': {
        const ta = $('#mCopy'); ta.focus(); ta.select();
        try { navigator.clipboard.writeText(ta.value).then(() => toast('Texto copiado'), () => toast('Mantén presionado el texto para copiar')); } catch (e) { toast('Mantén presionado el texto para copiar'); }
        return;
      }
      case 'feedback': ui.modal = { type: 'feedback', v: { text: '' } }; return render();
      case 'mSendFb': { snapModal(); const t = (ui.modal.v.text || '').trim(); if (!t) { toast('Escribe tu comentario'); return; } ui.modal = null; return shareText('Comentarios sobre la app ' + DB.biz.name + ':\n' + t); }
      case 'rmLogo': DB.biz.logo = ''; persist(); return render();
      case 'exportBackup': {
        if (window.__noDownload) { ui.modal = { type: 'text', title: 'Copia de seguridad: guarda este texto en un lugar seguro', text: JSON.stringify(DB) }; return render(); }
        const blob = new Blob([JSON.stringify(DB)], { type: 'application/json' });
        const a2 = document.createElement('a'); a2.href = URL.createObjectURL(blob); a2.download = 'kafe-copia.json'; document.body.appendChild(a2); a2.click(); a2.remove(); return;
      }
    }
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('a[href]')) return;
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (el.classList.contains('overlay') && e.target !== el) return;
    e.preventDefault();
    act(el.dataset.act, el);
  });

  window.addEventListener('hashchange', () => { if (normHash(location.hash) === cur) return; cur = normHash(location.hash); render(); });
  window.addEventListener('resize', () => { if (viewer) viewer.draw(); });
  render();

  if ('serviceWorker' in navigator && !window.__noDownload && /^https?:$/.test(location.protocol)) {
    try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* sin offline */ }
  }
})();
