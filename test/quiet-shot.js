const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { code } = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const t = await b.newPage();
  await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await t.evaluateOnNewDocument(() => { window.QUIET_MS_OVERRIDE = 2500; });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'domcontentloaded' });
  await sleep(6000);
  const xy = await t.evaluate(() => { const c = document.getElementById('onlineChip'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; });
  await t.mouse.click(xy.x, xy.y);
  await sleep(600);
  const info = await t.evaluate(() => {
    const list = document.getElementById('onlineList');
    list.scrollIntoView({ block: 'center' });
    const chip = document.getElementById('onlineChip');
    return { chipText: chip.textContent.replace(/\s+/g,' ').trim(), quiet: document.querySelectorAll('#onlineList .who .state.quiet').length, nudge: !!document.querySelector('#onlineList .who .nudge'), listText: list.textContent.replace(/\s+/g,' ').trim().slice(0,80) };
  });
  console.log(JSON.stringify(info));
  await sleep(400);
  await t.screenshot({ path: '/downloads/audit/live/10-quiet-list-open.png' });
  await b.close();
})();
