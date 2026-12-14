const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const snap = async (p, label) => {
    const st = await p.evaluate(() => {
      const btn = document.getElementById('createRoom');
      const err = document.getElementById('createError');
      return { text: btn ? btn.textContent.trim() : '(no btn)', disabled: btn ? btn.disabled : null, error: err && !err.hidden ? err.textContent.trim() : '' };
    });
    console.log(label, JSON.stringify(st));
  };
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.setRequestInterception(true);
  let delayed = false;
  p.on('request', (req) => {
    if (req.url().includes('/api/rooms') && !delayed) { delayed = true; setTimeout(() => req.continue(), 15000); }
    else req.continue();
  });
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await sleep(1200);
  const xy = await p.evaluate(() => { const el = document.getElementById('createRoom'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p.mouse.click(xy.x, xy.y);
  await sleep(2000); await snap(p, 'T+2s'); await p.screenshot({ path: '/downloads/audit/live/cold-2s.png' });
  await sleep(8000); await snap(p, 'T+10s'); await p.screenshot({ path: '/downloads/audit/live/cold-10s.png' });
  await sleep(10000); await snap(p, 'T+20s'); await p.screenshot({ path: '/downloads/audit/live/cold-20s.png' });
  console.log('URL after 20s:', p.url());
  await p.close();
  const q = await b.newPage();
  await q.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await q.setRequestInterception(true);
  q.on('request', (req) => { if (req.url().includes('/api/rooms')) req.abort('failed'); else req.continue(); });
  await q.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await sleep(1000);
  const xy2 = await q.evaluate(() => { const el = document.getElementById('createRoom'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await q.mouse.click(xy2.x, xy2.y);
  await sleep(2500);
  const st2 = await q.evaluate(() => { const btn = document.getElementById('createRoom'); const err = document.getElementById('createError'); return { text: btn.textContent.trim(), disabled: btn.disabled, error: err.hidden ? '' : err.textContent.trim() }; });
  console.log('OFFLINE', JSON.stringify(st2));
  await q.screenshot({ path: '/downloads/audit/live/cold-offline.png' });
  await b.close();
})();
