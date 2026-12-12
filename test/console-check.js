const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3400';
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  p.on('console', (m) => console.log('CONSOLE', m.type(), m.text()));
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 1200));
  console.log('has announce input:', await p.$eval('#announceText', (el) => !!el).catch(() => 'missing'));
  await b.close();
})();
