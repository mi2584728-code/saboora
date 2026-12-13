const puppeteer = require('puppeteer-core');
const BASE = 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);
  const before = await p.evaluate(() => { const el = document.getElementById('hideNames'); return { exists: !!el, text: el && el.textContent, hasFn: typeof window.aliasName }; });
  const after = await p.evaluate(() => {
    const el = document.getElementById('hideNames');
    try { el.click(); } catch (e) { return { err: String(e) }; }
    return { text: el.textContent };
  });
  console.log(JSON.stringify({ before, after, errs }, null, 1));
  await b.close();
})();
