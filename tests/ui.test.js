// Prueba de interfaz en móvil. Uso: node tests/ui.test.js [carpeta-de-capturas] [archivo.html]
const { chromium } = require('playwright');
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
  const url = 'http://localhost:' + srv.address().port + '/' + (process.argv[3] || '');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const shot = async (n, full) => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png'), fullPage: !!full }); };
  const expect = (c, msg) => { if (!c) errors.push('FALLA: ' + msg); };

  await page.addInitScript(() => { window.open = () => null; }); // fuerza el cuadro de "copiar texto"
  await page.goto(url);
  await page.waitForSelector('text=Bienvenido');
  expect(await page.locator('.bname').innerText() === 'KAFE', 'marca KAFE en el inicio');
  await shot('01-inicio');

  await page.tap('text=Ver un ejemplo ya armado');
  await page.waitForSelector('text=Closet principal');
  await shot('02-obra', true);
  expect(await page.locator('.area').count() === 3, '3 áreas en el ejemplo');

  // editor
  await page.tap('text=Closet principal');
  await page.waitForSelector('#v3d');
  await page.waitForTimeout(250);
  await shot('03-editor');
  const ancho = page.locator('input[data-k="W"]').first();
  await ancho.fill('210'); await ancho.blur(); await page.waitForTimeout(400);
  expect(await page.locator('input[data-k="W"]').first().inputValue() === '210', 'el ancho se guardó');
  const before = await page.locator('input[data-k="drawers"]').first().inputValue();
  await page.locator('button[data-act="step"][data-d="1"]').nth(1).tap(); await page.waitForTimeout(250);
  expect(+(await page.locator('input[data-k="drawers"]').first().inputValue()) === +before + 1, 'stepper de cajones');
  await page.tap('.back');

  // nueva área + puerta + piso
  await page.tap('text=＋ Nueva área');
  await page.waitForSelector('#mFirst');
  await page.tap('text=Baño'); await page.locator('.sw').nth(5).tap();
  await page.tap('.sheetm >> text=Guardar');
  await page.waitForSelector('.area >> text=Baño');
  await page.locator('.area', { hasText: 'Baño' }).locator('text=＋ Mueble, puerta o piso').tap();
  await page.locator('button[data-type="puerta"]').tap();
  await page.waitForSelector('#v3d');
  await page.tap('.back');
  expect(await page.locator('.area', { hasText: 'Baño' }).locator('.item').count() === 1, 'puerta dentro del área Baño');

  // cortes
  await page.tap('.tabs >> text=Cortes');
  await page.waitForSelector('.sheet');
  await page.locator('.sheet g').first().tap();
  await shot('04-cortes', true);

  // cotización
  await page.tap('.tabs >> text=Cotización');
  await page.waitForSelector('.doc');
  const totalBefore = await page.locator('.dt tr.tot td').last().innerText();
  const utilBefore = await page.locator('.internal .total b').innerText();
  await page.tap('text=＋ Agregar');
  await page.fill('[data-m="name"]', 'Pintura laca'); await page.fill('[data-m="amount"]', '100');
  await page.locator('.chip', { hasText: 'Pintura y acabados' }).tap();
  await page.tap('.sheetm >> text=Guardar');
  await page.waitForSelector('text=Pintura laca');
  const totalAfter = await page.locator('.dt tr.tot td').last().innerText();
  expect(totalAfter !== totalBefore, 'el total sube al agregar pintura (' + totalBefore + ' → ' + totalAfter + ')');
  expect((await page.locator('.dt').innerText()).includes('Pintura'), 'la pintura aparece en la proforma del cliente');
  // costo interno: no aparece al cliente pero baja la utilidad
  await page.tap('text=＋ Agregar');
  await page.fill('[data-m="name"]', 'Gasto interno secreto'); await page.fill('[data-m="amount"]', '50');
  await page.locator('.tog', { hasText: 'Solo interno' }).tap();
  await page.tap('.sheetm >> text=Guardar');
  await page.waitForSelector('text=Gasto interno secreto');
  expect(!(await page.locator('.doc').innerText()).includes('secreto'), 'el gasto interno NO sale al cliente');
  expect((await page.locator('.internal').innerText()).includes('secreto'), 'el gasto interno sí sale en la interna');
  await shot('05-cotizacion', true);
  await page.tap('text=Enviar al cliente por WhatsApp');
  await page.waitForSelector('#mCopy');
  const txt = await page.locator('#mCopy').inputValue();
  expect(txt.includes('PROFORMA') && txt.includes('KAFE') && txt.includes('TOTAL') && !txt.includes('secreto'), 'texto de WhatsApp para el cliente');
  await shot('06-whatsapp');
  await page.tap('.sheetm >> text=Cerrar');
  await page.tap('text=Enviarme la proforma interna');
  await page.waitForSelector('#mCopy');
  expect((await page.locator('#mCopy').inputValue()).includes('Utilidad'), 'texto interno con utilidad');
  await page.tap('.sheetm >> text=Cerrar');

  // estado y filtro en inicio
  await page.tap('.tabs >> text=Obra');
  await page.locator('.chip.st', { hasText: 'Aprobada' }).tap();
  await page.tap('.back');
  await page.waitForSelector('.obra');
  expect((await page.locator('.obra .pill').first().innerText()) === 'Aprobada', 'estado Aprobada en la lista');
  await shot('07-inicio-obras');

  // mi negocio
  await page.tap('.gear');
  await page.waitForSelector('text=Identidad');
  const sl = page.locator('input[data-k="slogan"]'); await sl.fill('Tradición y calidad'); await sl.blur(); await page.waitForTimeout(400);
  await shot('08-negocio', true);
  await page.tap('.back');
  expect((await page.locator('.bslogan').innerText()) === 'Tradición y calidad', 'eslogan editable');

  // persistencia
  await page.reload();
  await page.waitForSelector('.obra');
  expect(await page.locator('.obra').count() === 1, 'la obra sigue después de recargar');

  await b.close(); srv.close();
  if (errors.length) { console.log('FALLOS:\n' + errors.join('\n')); process.exit(1); }
  console.log('UI OK');
})().catch(e => { console.error(e); process.exit(1); });
