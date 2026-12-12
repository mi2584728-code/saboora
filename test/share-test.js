const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4500';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  const popups = [];
  b.on('targetcreated', (target) => { if (target.url().includes('wa.me')) popups.push(target.url()); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1600);
  await t.evaluate(() => { window.__opened = null; window.open = (u) => { window.__opened = u; return null; }; });
  await t.evaluate(() => document.getElementById('shareWhatsapp').click());
  await sleep(600);
  const url = await t.evaluate(() => window.__opened || 'none');
  const ok = url.includes('wa.me') && url.includes(code);
  console.log((ok ? 'PASS' : 'FAIL') + ' whatsapp share link contains the room code :: ' + decodeURIComponent(url).slice(0, 90));
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
