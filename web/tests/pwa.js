// Офлайн режим: dist/ шағын серверден беріледі (Vercel сияқты "/" -> spectra_lab.html), бет бір рет ашылады,
// сервер өшіріледі, бет service worker кэшінен қайта ашылуы тиіс.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const dist = path.join(__dirname, '..', '..', 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

(async () => {
  const fail = [], check = (ok, message) => { if (!ok) fail.push(message); };
  const server = http.createServer((req, res) => {
    let name = new URL(req.url, 'http://x').pathname.slice(1) || 'spectra_lab.html';
    const file = path.join(dist, path.basename(name));
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    await page.waitForFunction(() => caches.match(location.href.split('#')[0]).then(Boolean), null, { timeout: 15000 });
    const manifest = await page.evaluate(() => fetch(document.querySelector('link[rel=manifest]').href).then(r => r.json()));
    check(manifest.icons.length >= 2 && manifest.start_url === './', 'manifest: ' + JSON.stringify(manifest));

    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    check(await page.evaluate(() => fetch('nope.txt').then(() => false, () => true)), 'сервер өшірілмеген');

    await page.reload();
    await page.waitForSelector('#speciesGrid .sp');
    check(await page.locator('#speciesGrid .sp').count() === 29, 'офлайн бетте түрлер жоқ');
    await page.goto(url + 'spectra_lab.html#quiz');     // басқа жол да кэштелген бетке түседі
    await page.waitForSelector('#quizOptions button');
    check(!errors.length, 'pageerror: ' + errors.join(' | '));
  } catch (error) {
    fail.push(error.message);
  } finally {
    await browser.close();
    server.close();
  }
  console.log(JSON.stringify({ ok: !fail.length, fail }));
  process.exit(fail.length ? 1 : 0);
})();
