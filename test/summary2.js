const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  t.on('dialog', async (d) => { await d.dismiss(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  const s = await b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('مازن'), { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('copySummary').click();
  });
  await sleep(800);
  const text = await t.evaluate(() => window.__lastSummary || '');
  console.log((text.includes(code) && text.includes('مازن') ? 'PASS ' : 'FAIL ') + 'summary text :: ' + JSON.stringify(text.slice(0, 80)));
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
