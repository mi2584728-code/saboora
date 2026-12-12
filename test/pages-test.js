const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4300';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844 } });
  const p = await b.newPage();
  const r1 = await p.goto(BASE + '/guide.html', { waitUntil: 'domcontentloaded' });
  const t1 = await p.evaluate(() => document.title + '|' + document.body.textContent.includes('للمعلم'));
  check('guide page loads for teachers and students', r1.status() === 200 && t1.endsWith('true'), r1.status() + ' ' + t1);
  const r2 = await p.goto(BASE + '/no-such-page', { waitUntil: 'domcontentloaded' });
  const t2 = await p.evaluate(() => document.body.textContent.includes('مش موجودة'));
  check('404 page is branded and in Arabic', r2.status() === 404 && t2, r2.status() + ' ' + t2);
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
