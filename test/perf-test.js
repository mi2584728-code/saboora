// اختبار الأداء: تقليل إعادة الرسم مع حركة المؤشرات، وتقريب إحداثيات السبورة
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
  await sleep(1300);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) حركة مؤشر كتير = إعادة رسم قليلة
  await t.evaluate(() => {
    window.__redraws = 0;
    const original = board.redraw.bind(board);
    board.redraw = () => { window.__redraws += 1; original(); };
  });
  await s.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await s.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  for (let i = 0; i < 30; i++) {
    await s.mouse.move(box.x + box.w * (0.2 + 0.02 * i), box.y + box.h * 0.4);
    await sleep(15);
  }
  await sleep(500);
  const redraws = await t.evaluate(() => window.__redraws);
  check('حركة مؤشر كتير ماعملتش إعادة رسم لكل حركة', redraws > 0 && redraws <= 12, 'redraws=' + redraws + ' لـ ٣٠ حركة');

  // ٢) إحداثيات السبورة مقرّبة (حجم بيانات أقل)
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const tbox = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(tbox.x + tbox.w * 0.2, tbox.y + tbox.h * 0.3);
  await t.mouse.down();
  for (let i = 0; i <= 20; i++) { await t.mouse.move(tbox.x + tbox.w * (0.2 + 0.4 * i / 20), tbox.y + tbox.h * (0.3 + 0.05 * Math.sin(i))); await sleep(12); }
  await t.mouse.up();
  await sleep(1000);
  const decimals = await s.evaluate(() => {
    const stroke = board.items.find((i) => i.kind === 'stroke');
    if (!stroke) return -1;
    let maxDecimals = 0;
    for (const p of stroke.points) {
      for (const v of p) {
        const text = String(v);
        const dot = text.indexOf('.');
        if (dot !== -1) maxDecimals = Math.max(maxDecimals, text.length - dot - 1);
      }
    }
    return maxDecimals;
  });
  check('إحداثيات السبورة مقرّبة لأربع خانات', decimals >= 0 && decimals <= 4, 'maxDecimals=' + decimals);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
