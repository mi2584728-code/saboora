// اختبار: مؤشر جودة الاتصال، إعادة المزامنة عند رجوع التاب، وإحصاءات السيرفر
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
  await sleep(1200);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) مؤشر الاتصال بيظهر بعد أول ping
  await sleep(6000);
  const badgeT = await t.evaluate(() => document.getElementById('connBadge').textContent);
  const badgeS = await s.evaluate(() => document.getElementById('connBadge').textContent);
  check('مؤشر الاتصال ظهر عند المعلم', badgeT.includes('اتصال'), badgeT);
  check('مؤشر الاتصال ظهر عند الطالب', badgeS.includes('اتصال'), badgeS);

  // ٢) إعادة المزامنة: الطالب يمسح السبورة محليًا، ولما يرجع للتاب الحالة ترجع
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.25, box.y + box.h * 0.4);
  await t.mouse.down();
  for (let i = 0; i <= 10; i++) { await t.mouse.move(box.x + box.w * (0.25 + 0.35 * i / 10), box.y + box.h * 0.4); await sleep(12); }
  await t.mouse.up();
  await sleep(700);
  const before = await s.evaluate(() => board.items.length);
  await s.evaluate(() => { board.items = []; board.redraw(); });
  const cleared = await s.evaluate(() => board.items.length);
  await s.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await sleep(1200);
  const after = await s.evaluate(() => board.items.length);
  check('الطالب استرجع السبورة بعد رجوع التاب', before > 0 && cleared === 0 && after === before, `${before} -> ${cleared} -> ${after}`);

  // ٣) إحصاءات السيرفر
  const stats = await fetch(BASE + '/api/stats').then((r) => r.json());
  check('إحصاءات السيرفر فيها عدد الغرف', typeof stats.rooms === 'number' && stats.rooms > 0, JSON.stringify(stats));
  check('إحصاءات السيرفر فيها حجم الذاكرة', typeof stats.memoryMB === 'number' && stats.memoryMB > 0);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
