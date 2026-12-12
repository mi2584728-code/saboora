const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const p = await b.newPage();
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => localStorage.setItem('studentName', 'سامي'));
  await p.goto(BASE + '/student.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  const name = await p.evaluate(() => document.getElementById('studentName').textContent.trim());
  console.log((name.includes('سامي') ? 'PASS' : 'FAIL') + ' saved name shows without asking :: ' + name);
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
