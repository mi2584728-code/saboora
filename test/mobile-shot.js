const puppeteer = require('puppeteer-core');
const BASE = 'https://live-classroom-yqp3.onrender.com';
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
  const p = await b.newPage();
  await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 1500));
  const box = await p.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
  console.log('canvas css size on phone:', JSON.stringify(box));
  await p.screenshot({ path: '/downloads/demo-teacher-mobile.png', fullPage: true });
  await b.close();
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
