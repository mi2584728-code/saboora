// اختبار الرسالة الخاصة من المعلم لطالب واحد
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3600';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b1 = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const b2 = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const t = await b1.newPage(); const s = await b2.newPage();
  t.on('dialog', async (d) => d.accept('ركز في السؤال الأخير'));
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('نور'), { waitUntil: 'networkidle2' });
  await sleep(1200);
  await t.click('.tab[data-panel="attendPanel"]');
  await sleep(400);
  await t.evaluate(() => [...document.querySelectorAll('#attendanceList .tool-btn')].find((b) => b.textContent.trim() === 'رسالة').click());
  await sleep(800);
  const note = await s.$eval('#statusBox', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('private message reaches only that student', !note.hidden && note.text.includes('ركز في السؤال'), JSON.stringify(note));
  await b1.close(); await b2.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
