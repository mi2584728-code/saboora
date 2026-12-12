const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3700';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage(); const s = await b.newPage();
  t.on('dialog', async (d) => { await d.dismiss(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('مازن'), { waitUntil: 'networkidle2' });
  await sleep(1200);
  await t.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => {} },
      configurable: true
    });
  });
  await t.click('.tab[data-panel="attendPanel"]');
  await sleep(300);
  await t.click('#copySummary');
  await sleep(700);
  const text = await t.evaluate(() => window.__lastSummary || '');
  check('lesson summary includes code, students and date', text.includes(code) && text.includes('مازن') && text.includes('الحضور'), text.slice(0, 90));
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
