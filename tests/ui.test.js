// Prueba de interfaz con navegador (celular). Uso: node tests/ui.test.js [carpeta-de-capturas]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const shots = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, s) => {
  let f = path.join(root, q.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); s.end(d); });
});
(async () => {
  await new Promise(r => srv.listen(0, r));
  const url = 'http://localhost:' + srv.address().port + '/';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png'), fullPage: false }); };
  const fullShot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png'), fullPage: true }); };

  await page.goto(url);
  await page.waitForSelector('text=Bienvenido');
  await shot('01-inicio');

  await page.tap('text=Ver un ejemplo ya armado');
  await page.waitForSelector('text=Closet principal');
  await shot('02-muebles');

  await page.tap('text=Closet principal');
  await page.waitForSelector('#v3d');
  await page.waitForTimeout(300);
  await shot('03-editor');
  await fullShot('03b-editor-full');

  // cambiar el ancho a 210 cm y comprobar que se recalcula
  const ancho = page.locator('input[data-k="W"]').first();
  await ancho.fill('210'); await ancho.blur();
  await page.waitForTimeout(400);
  const val = await page.locator('input[data-k="W"]').first().inputValue();
  if (val !== '210') errors.push('el ancho no se guardó: ' + val);

  // + cajón en el cuerpo 1 con el stepper
  const before = await page.locator('input[data-k="drawers"]').first().inputValue();
  await page.locator('button[data-act="step"][data-d="1"]').nth(1).tap();
  await page.waitForTimeout(250);
  const after = await page.locator('input[data-k="drawers"]').first().inputValue();
  if (+after !== +before + 1) errors.push('stepper de cajones: ' + before + ' -> ' + after);

  // piezas
  await page.tap('text=/Piezas de este mueble/');
  await page.waitForSelector('text=Lateral');
  await page.locator('button[data-act="editPiece"]').first().tap();
  await page.waitForSelector('#mL');
  await shot('04-editar-pieza');
  await page.fill('#mL', '240'); await page.tap('text=Guardar');
  await page.waitForTimeout(200);

  // cortes
  await page.tap('.back');
  await page.tap('text=Cortes');
  await page.waitForSelector('.sheet');
  await shot('05-cortes');
  await fullShot('05b-cortes-full');
  await page.tap('text=Probar otros tamaños de plancha');
  await page.waitForSelector('.cmp');
  await page.locator('.sheet g').first().tap();
  await shot('06-pieza-elegida');

  // resumen
  await page.tap('.tabs >> text=Resumen');
  await page.waitForSelector('text=Presupuesto para el cliente');
  await fullShot('07-resumen');

  // piezas sueltas + muebles
  await page.tap('.tabs >> text=Muebles');
  await page.tap('text=＋ Pieza');
  await page.waitForSelector('#mName');
  await page.fill('#mName', 'Repisón'); await page.fill('#mL', '120'); await page.fill('#mA', '30');
  await page.tap('text=Guardar');
  await page.waitForSelector('text=Repisón');

  // todos los tipos de mueble
  for (const t of ['escritorio', 'librero', 'mueble_tv', 'cocina_alto', 'cajonera']) {
    await page.tap('text=＋ Agregar mueble');
    await page.locator('button[data-type="' + t + '"]').tap();
    await page.waitForSelector('#v3d');
    await page.tap('.back');
  }
  await shot('08-catalogo-resultado');
  await page.tap('.tabs >> text=Cortes');
  await page.waitForSelector('.sheet');
  await fullShot('09-cortes-todo');

  // persistencia al recargar
  await page.reload();
  await page.waitForSelector('text=Ejemplo: Closet y cocina');
  await page.tap('text=Ejemplo: Closet y cocina');
  await page.waitForSelector('text=Closet principal');

  // imprimir (emulación) no debe romper
  await page.emulateMedia({ media: 'print' });
  await page.tap('.tabs >> text=Cortes').catch(() => {});

  await b.close(); srv.close();
  if (errors.length) { console.log('FALLOS:\n' + errors.join('\n')); process.exit(1); }
  console.log('UI OK');
})().catch(e => { console.error(e); process.exit(1); });
