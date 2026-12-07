const assert = require('assert');
require('../js/packer.js'); require('../js/furniture.js');
const { Packer, Furniture } = globalThis;

// 1. Todos los tipos generan piezas válidas
for (const t of Object.keys(Furniture.TYPES)) {
  const it = Furniture.defaultItem(t);
  const g = Furniture.generate(it);
  assert(g.pieces.length > 0 || t === 'piso', t + ' sin piezas');
  if (t === 'piso') assert(g.extra.length === 1 && g.extra[0].qty > 12, 'piso sin m2');
  g.pieces.forEach(p => { assert(p.l > 0 && p.a > 0 && p.qty > 0, t + ' pieza inválida ' + p.key); });
  assert(g.boxes.length > 0, t + ' sin cajas 3D');
  console.log(t.padEnd(12), 'piezas', g.pieces.reduce((a, p) => a + p.qty, 0), 'avisos', g.warn.length);
}

// 2. Empaquetado: ninguna pieza se sale ni se solapa, kerf respetado
function check(res, cfg) {
  for (const s of res.sheets) {
    for (const p of s.placed) {
      assert(p.x >= cfg.trim - 1e-6 && p.y >= cfg.trim - 1e-6, 'fuera (origen)');
      assert(p.x + p.w <= cfg.L - cfg.trim + 1e-6 && p.y + p.h <= cfg.W - cfg.trim + 1e-6, 'fuera de plancha');
    }
    for (let i = 0; i < s.placed.length; i++) for (let j = i + 1; j < s.placed.length; j++) {
      const a = s.placed[i], b = s.placed[j];
      const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      assert(Math.max(gapX, gapY) >= cfg.kerf - 1e-6, 'piezas sin espacio para la sierra');
    }
  }
}
const cfg = { L: 2440, W: 1830, kerf: 3, trim: 0 };
let units = [];
Furniture.generate(Furniture.defaultItem('closet')).pieces.filter(p => p.t === 18).forEach(p => { for (let i = 0; i < p.qty; i++) units.push({ l: p.l, a: p.a, noRot: false, name: p.name }); });
const t0 = Date.now();
const res = Packer.pack(units, cfg);
console.log('closet 18mm:', units.length, 'piezas ->', res.stats.sheets, 'planchas,', (res.stats.efficiency * 100).toFixed(1) + '% aprovechado', (Date.now() - t0) + 'ms');
assert.strictEqual(res.unplaced.length, 0);
assert.strictEqual(res.sheets.reduce((a, s) => a + s.placed.length, 0), units.length);
check(res, cfg);

// 3. Determinismo
const res2 = Packer.pack(units, cfg);
assert.strictEqual(JSON.stringify(res.stats), JSON.stringify(res2.stats));

// 4. Pieza que no cabe
const big = Packer.pack([{ l: 3000, a: 500 }], cfg);
assert.strictEqual(big.unplaced.length, 1);

// 5. Con veta (sin rotar) también cumple
const res3 = Packer.pack(units.map(u => ({ ...u, noRot: true })), { ...cfg, trim: 5 });
check(res3, { ...cfg, trim: 5 });
console.log('con veta + refilado 5mm:', res3.stats.sheets, 'planchas');

// 6. Caso simple conocido: 4 piezas de 1200x900 caben exactas en 2440x1830 con kerf 3
const four = Packer.pack(Array(4).fill(0).map(() => ({ l: 1218, a: 913 })), cfg);
assert.strictEqual(four.stats.sheets, 1);
console.log('OK');
