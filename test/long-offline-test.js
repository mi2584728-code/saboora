// اختبار: انقطاع طويل (٤٥ ثانية) وإعادة الإرسال بعد الرجوع
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1400);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // رسم + سؤال قبل الانقطاع
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.25, box.y + box.h * 0.35);
  await t.mouse.down();
  for (let i = 0; i <= 12; i++) { await t.mouse.move(box.x + box.w * (0.25 + 0.4 * i / 12), box.y + box.h * 0.35); await sleep(12); }
  await t.mouse.up();
  await sleep(700);

  // ٤٥ ثانية انقطاع
  await s.setOfflineMode(true);
  await sleep(45000);
  await s.setOfflineMode(false);
  await sleep(6000);

  const after = await s.evaluate(() => ({
    items: board.items.length,
    bar: (() => { const b = document.getElementById('readOnlyBar'); return b ? b.hidden : true; })(),
    connected: socket && socket.readyState === 1
  }));
  check('بعد ٤٥ ثانية انقطاع السبورة رجعت', after.items >= 1, 'items=' + after.items);
  check('الاتصال رجع تلقائي', after.connected === true);
  check('شريط القراءة فقط اتشال', after.bar === true);

  // إرسال بعد الرجوع: إشارة الطالب توصل للمعلم
  await s.evaluate(() => document.getElementById('confusedBtn').click());
  await sleep(1200);
  const signal = await t.evaluate(() => {
    const box = document.getElementById('statusBox');
    return box && !box.hidden ? box.textContent : '';
  });
  check('الطالب يقدر يبعت بعد الانقطاع الطويل', signal.includes('مش فاهم'), signal.slice(0, 60));

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
