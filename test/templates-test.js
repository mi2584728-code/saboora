const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4900';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1600);
  await t.evaluate(() => {
    const sel = document.getElementById('templateSelect');
    sel.value = sel.options[1].value;
    document.getElementById('useTemplate').click();
  });
  await sleep(300);
  const filled = await t.evaluate(() => document.getElementById('announceText').value);
  check('canned message fills the announcement box', filled.includes('الواجب'), filled);
  await t.evaluate(() => document.getElementById('sendAnnounce').click());
  await sleep(700);
  const log = await t.evaluate(() => document.getElementById('sentLog').textContent);
  check('sent messages are logged for the teacher', log.includes('إعلان'), log.slice(0, 60));
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
