// اختبار: السبورة تفضل محفوظة على الجهاز + الرجوع بعد انقطاع ٣٠ ثانية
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

  // المعلم يرسم
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.35);
  await t.mouse.down();
  for (let i = 0; i <= 14; i++) { await t.mouse.move(box.x + box.w * (0.2 + 0.45 * i / 14), box.y + box.h * 0.35); await sleep(12); }
  await t.mouse.up();
  await sleep(1200);

  // ١) الحفظ المحلي: الطالب يعمل تحديث للصفحة والسبورة تفضل ظاهرة فورًا
  const cachedBefore = await s.evaluate(() => localStorage.getItem('boardCache:' + (new URLSearchParams(location.search).get('code')) + ':student'));
  check('السبورة اتحفظت على جهاز الطالب', Boolean(cachedBefore && cachedBefore.includes('stroke')), cachedBefore ? cachedBefore.length + ' chars' : 'none');

  await s.reload({ waitUntil: 'domcontentloaded' });
  await sleep(500);
  const itemsAfterReload = await s.evaluate(() => board.items.length);
  check('بعد تحديث الصفحة السبورة ظاهرة من الكاش', itemsAfterReload >= 1, 'items=' + itemsAfterReload);

  // ٢) انقطاع ٣٠ ثانية ثم رجوع: السبورة ترجع زي ما هي
  await s.setOfflineMode(true);
  await sleep(1000);
  const roState = await s.evaluate(() => ({
    cls: document.body.className,
    onLine: navigator.onLine,
    bar: document.getElementById('readOnlyBar') ? document.getElementById('readOnlyBar').hidden : 'no-bar'
  }));
  check('وضع القراءة فقط اشتغل وقت الانقطاع', String(roState.cls).includes('read-only') || roState.bar === false, JSON.stringify(roState));
  await sleep(29000);
  await s.setOfflineMode(false);
  await sleep(5000);
  const afterOnline = await s.evaluate(() => board.items.length);
  const barHidden = await s.evaluate(() => { const b = document.getElementById('readOnlyBar'); return !b || b.hidden; });
  check('بعد ٣٠ ثانية انقطاع السبورة رجعت', afterOnline >= 1, 'items=' + afterOnline);
  check('شريط القراءة فقط اتشال بعد الرجوع', barHidden);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
