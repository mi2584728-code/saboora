// اختبار صفحات السبورة: صفحة جديدة، الرسم فيها لوحده، والرجوع للأولى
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

  // رسم على الصفحة الأولى
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  let box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.3);
  await t.mouse.down();
  for (let i = 0; i <= 12; i++) { await t.mouse.move(box.x + box.w * (0.2 + 0.4 * i / 12), box.y + box.h * 0.3); await sleep(12); }
  await t.mouse.up();
  await sleep(600);
  check('الصفحة الأولى فيها رسم', (await s.evaluate(() => board.items.length)) === 1);

  // صفحة جديدة
  await t.evaluate(() => document.getElementById('addPage').click());
  await sleep(900);
  const emptyNew = await s.evaluate(() => board.items.length);
  check('الصفحة الجديدة فاضية عند الطالب', emptyNew === 0, 'items=' + emptyNew);
  const label = await t.evaluate(() => document.getElementById('pageLabel').textContent);
  check('عداد الصفحات اتحدّث', /2/.test(label), label);

  // رسم على الصفحة التانية
  box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.3, box.y + box.h * 0.6);
  await t.mouse.down();
  for (let i = 0; i <= 12; i++) { await t.mouse.move(box.x + box.w * (0.3 + 0.3 * i / 12), box.y + box.h * 0.6); await sleep(12); }
  await t.mouse.up();
  await sleep(700);
  check('الصفحة التانية فيها رسم واحد', (await s.evaluate(() => board.items.length)) === 1);

  // رجوع للأولى
  await t.evaluate(() => document.getElementById('prevPage').click());
  await sleep(900);
  const backItems = await s.evaluate(() => board.items.length);
  const backLabel = await t.evaluate(() => document.getElementById('pageLabel').textContent);
  check('الرجوع للصفحة الأولى رجّع رسمها', backItems === 1, 'items=' + backItems);
  check('العداد رجع لصفحة 1', /1/.test(backLabel), backLabel);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
