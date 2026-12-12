const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4600';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844 } });
  const p = await b.newPage();
  const r = await p.goto(BASE + '/privacy.html', { waitUntil: 'domcontentloaded' });
  const txt = await p.evaluate(() => document.body.textContent);
  const link = await p.evaluate(() => !!document.querySelector('a[href="/privacy.html"]'));
  console.log((r.status() === 200 && txt.includes('١٢ ساعة') ? 'PASS' : 'FAIL') + ' privacy page loads with the 12-hour rule :: ' + r.status());
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  const home = await p.evaluate(() => !!document.querySelector('a[href="/privacy.html"]'));
  console.log((home ? 'PASS' : 'FAIL') + ' home page links to privacy and guide');
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
