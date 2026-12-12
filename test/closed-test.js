const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3900';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(900);
  await t.click('.tab[data-panel="attendPanel"]');
  await sleep(300);
  await t.click('#closeRoom');
  await sleep(500);

  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طارق'), { waitUntil: 'networkidle2' });
  await sleep(1200);
  const err = await s.$eval('#errorBox', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('late student is blocked when the room is closed', !err.hidden && err.text.includes('مقفول'), JSON.stringify(err));

  // المعلم يفتح الدخول والطالب يدخل بعد إعادة التحميل
  await t.click('#closeRoom');
  await sleep(500);
  const s2 = await b.newPage();
  await s2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طارق'), { waitUntil: 'domcontentloaded' });
  await sleep(1800);
  const attendee = await t.$$eval('#attendanceList .attendee', (els) => els.map((e) => e.textContent).join(' '));
  check('student can join after the room is reopened', attendee.includes('طارق'), attendee.slice(0, 60));
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
