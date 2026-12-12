const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(2000);
  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(300);
  await t.evaluate(() => document.getElementById('closeRoom').click()); // قفل
  await sleep(600);
  await t.evaluate(() => document.getElementById('closeRoom').click()); // فتح
  await sleep(600);
  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طارق'), { waitUntil: 'domcontentloaded' });
  await sleep(2000);
  const err = await s.evaluate(() => ({ hidden: document.getElementById('errorBox').hidden, text: document.getElementById('errorBox').textContent.trim() }));
  const rows = await t.evaluate(() => document.querySelectorAll('#attendanceList .attendee').length);
  console.log((!err.hidden ? 'FAIL' : 'PASS') + ' reopen allows join :: err=' + JSON.stringify(err) + ' rows=' + rows);
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
