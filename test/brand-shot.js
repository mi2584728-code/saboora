const puppeteer = require('puppeteer-core');
const BASE = 'https://saboora.onrender.com';
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
  const p = await b.newPage();
  await p.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await p.screenshot({ path: '/downloads/saboora-landing.png', fullPage: true });
  await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 1200));
  await p.screenshot({ path: '/downloads/saboora-teacher.png' });
  console.log('title:', await p.title());
  await b.close();
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
