// gera uma etiqueta, envia ao app e confere leitura e rota (mapas simulados)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), assert = require('assert');
const { optimize } = require('./public/logic.js');

(async () => {
  const { default: ler } = await import('./netlify/functions/ler.mjs');
  const fake = { messages: { create: async () => ({ content: [{ type: 'tool_use', input: { entregas: [{ cep: '1' }] } }] }) } };
  const req = body => new Request('http://x/api/ler', { method: 'POST', body: JSON.stringify(body) });
  // funções da nuvem contra um Postgres em memória, com a migração de verdade
  const { NetlifyDB } = await import('@netlify/database-dev');
  const local = new NetlifyDB();
  process.env.NETLIFY_DB_URL = await local.start();
  await local.applyMigrations('./netlify/database/migrations');
  const { getDatabase } = await import('@netlify/database');
  const { dados } = await import('./netlify/lib/dados.mjs');
  const { default: gastos } = await import('./netlify/functions/gastos.mjs');
  const database = getDatabase();
  const deps = (user) => ({ user: async () => user, checkOrigin: () => {}, db: dados(database.sql) });
  const driver = { id: 'u1', email: 'a@example.com' }, boss = { id: 'u2', email: 'b@example.com', roles: ['admin'] };
  fake.messages.create = async () => ({ usage: { input_tokens: 3000, output_tokens: 200 }, content: [{ type: 'tool_use', input: { entregas: [{ cep: '1' }] } }] });
  assert.strictEqual((await ler(req({ image: 'abc' }), {}, fake, deps(null))).status, 401);
  assert.strictEqual((await ler(req({ image: 'abc' }), {}, fake, deps(driver))).status, 403);
  const approve = user => gastos(new Request('http://x/api/gastos', { method: 'POST', body: JSON.stringify({ id: 'u1', approved: true }) }), {}, deps(user));
  assert.strictEqual((await approve(driver)).status, 403);
  assert.strictEqual((await approve(boss)).status, 200);
  assert.strictEqual((await ler(req({ image: 'abc' }), {}, fake, deps(driver))).status, 200);
  assert.strictEqual((await ler(req({}), {}, fake, deps(driver))).status, 400);
  const seen = await (await gastos(new Request('http://x/api/gastos'), {}, deps(driver))).json();
  assert.strictEqual(seen.accounts.length, 1);
  assert.strictEqual(seen.accounts[0].reads, 1);
  assert.ok(Math.abs(seen.accounts[0].credits - 0.72) < 1e-9);
  process.env.LIMITE_DIARIO = '1';
  assert.strictEqual((await ler(req({ image: 'abc' }), {}, fake, deps(driver))).status, 429);
  await database.pool.end();
  await local.stop();
  const p = (lat) => ({ lat, lon: 0 });
  assert.deepStrictEqual(optimize(p(0), [p(3), p(1), p(2)]).map(s => s.lat), [1, 2, 3]);
  const types = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm' };
  const server = http.createServer((req, res) => {
    const file = 'public' + (req.url === '/' ? '/index.html' : req.url);
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    const csp = fs.readFileSync('netlify.toml', 'utf8').match(/Content-Security-Policy = "(.*)"/)[1];
    res.writeHead(200, { 'Content-Security-Policy': csp, 'Content-Type': types[file.split('.').pop()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(8123);
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const page = await browser.newPage({ viewport: { width: 400, height: 900 } });
  // login simulado: o Identity só funciona no site publicado
  await page.route('**/vendor/identity.js', r => r.fulfill({ contentType: 'text/javascript', body: `
    const who = () => localStorage.getItem('fake') ? { id: 'u1', email: 'teste@example.com' } : null;
    window.Auth = { handleAuthCallback: async () => null, getUser: async () => who(),
      login: async (e, p) => { if (p !== 'segredo123') throw { status: 401 }; localStorage.setItem('fake', 1); return who(); },
      logout: async () => localStorage.removeItem('fake') };` }));
  await page.route('**/api/gastos', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ admin: true, approved: true, accounts: [{ id: 'u1', email: 'teste@example.com', name: '', approved: false, reads: 3, credits: 4.5 }] }) }));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent(`<body style="font:28px Arial;padding:30px;width:700px">
    DESTINATÁRIO<br>Maria Silva<br>Rua das Flores, 123<br>Centro - Curitiba/PR<br>CEP: 80010-000<br><br>REMETENTE<br>Loja X<br>CEP: 01001-000</body>`);
  const label = await page.screenshot();
  const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await page.route('**/viacep.com.br/**', r => r.fulfill(json({ logradouro: 'Rua das Flores', bairro: 'Centro', localidade: 'Curitiba', uf: 'PR' })));
  await page.route('**/nominatim.openstreetmap.org/**', r => r.fulfill(json([{ lat: '-25.43', lon: '-49.27' }])));
  await page.route('**/router.project-osrm.org/**', r => r.fulfill(json({ code: 'Ok', durations: Array.from({ length: 51 }, (_, i) => Array.from({ length: 51 }, (_, j) => Math.abs(i - j))) })));
  await page.route('**/api/ler', r => r.fulfill(json({ entregas: [{ name: 'Maria', street: 'Rua das Flores', number: '123', cep: '80010-000' }] })));
  await page.goto('http://localhost:8123');
  assert.strictEqual(await page.isVisible('#open'), false);
  await page.fill('#auth-email', 'teste@example.com');
  await page.fill('#auth-password', 'errada');
  await page.click('#auth-send');
  await page.waitForSelector('text=E-mail ou senha incorretos');
  await page.fill('#auth-password', 'segredo123');
  await page.click('#auth-send');
  await page.waitForSelector('#open');
  await page.click('nav >> text=Conta');
  await page.waitForSelector('text=4.5 créditos de IA');
  await page.click('nav >> text=Entregas');
  await page.setInputFiles('#photo', { name: 'e.png', mimeType: 'image/png', buffer: label });
  await page.waitForSelector('li', { timeout: 90000 });
  const value = l => page.inputValue(`li input[aria-label="${l}"]`);
  assert.strictEqual(await value('CEP'), '80010000');
  assert.strictEqual(await value('Número'), '123');
  assert.strictEqual(await value('Rua'), 'Rua das Flores');
  await page.click('#route');
  await page.waitForSelector('#links a');
  // câmera: botão manual e leitura automática por código, sem repetir o mesmo código parado
  let calls = 0;
  await page.route('**/api/ler', r => r.fulfill(json({ entregas: [{ name: 'Cam ' + ++calls, street: 'Rua A', number: '1', cep: '' }] })));
  await page.click('#open');
  await page.waitForFunction(() => document.getElementById('video').videoWidth > 0);
  await page.click('#shot');
  await page.waitForFunction(() => document.querySelectorAll('li').length === 2);
  await page.evaluate(() => { window.barcode = () => ''; });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { window.barcode = () => 'ABC123'; });
  await page.waitForTimeout(2500);
  assert.strictEqual(calls, 2);
  await page.click('#close');
  // menu: entregue vira lugar visitado, problema avisa e rota vai para o histórico
  page.on('dialog', d => d.accept());
  const count = sel => page.locator(sel).count();
  await page.click('li >> nth=0 >> text=Entregue');
  await page.selectOption('li >> nth=0 >> select', 'Cliente ausente');
  assert.match(await page.textContent('li >> nth=0'), /Já deu problema/);
  await page.click('#finish');
  assert.strictEqual(await count('li'), 0);
  await page.click('nav >> text=Lugares');
  assert.strictEqual(await count('#places .card'), 1);
  await page.click('nav >> text=Problemas');
  assert.strictEqual(await count('#problems .card'), 1);
  await page.screenshot({ path: process.argv[2].replace('.png', '-menu.png') });
  await page.click('text=Resolvido');
  assert.strictEqual(await count('#problems .card'), 0);
  await page.click('nav >> text=Rotas');
  assert.ok(await count('#routes .card') >= 1);
  await page.click('#routes >> text=Repetir >> nth=0');
  assert.ok(await count('li') >= 1);
  await page.click('#clear');
  assert.strictEqual(await count('li'), 0);
  // 50 endereços embaralhados: rota completa, sem passar do limite
  await page.evaluate(() => localStorage.setItem('stops', JSON.stringify(Array.from({ length: 50 }, (_, i) =>
    ({ name: 'P' + i, street: 'Rua ' + i, number: '1', cep: '', lat: -25 - ((i * 17) % 50) / 1000, lon: -49 })))));
  await page.reload();
  await page.click('#add');
  assert.strictEqual(await page.locator('li').count(), 50);
  const t = Date.now();
  await page.click('#route');
  await page.waitForSelector('#links a');
  assert.strictEqual(await page.locator('#links a').count(), 5);
  console.log('rota de 50 em', Date.now() - t, 'ms');
  assert.deepStrictEqual(errors, []);
  await page.screenshot({ path: process.argv[2] });
  console.log('OK');
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
