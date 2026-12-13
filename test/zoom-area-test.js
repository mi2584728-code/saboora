// اختبار: تكبير جزء من السبورة — بيتكبّر عند المعلم والطالب، والرسم بعد التكبير بيحط في مكانه الصح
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
  await sleep(1600);
  const s1b = await launch({ width: 390, height: 844 });
  const s = await s1b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1600);

  const zoom = await t.evaluate(() => {
    board.setTool('zoom');
    board.setView({ x: 0.2, y: 0.2, w: 0.4, h: 0.4 });
    if (board.onZoom) board.onZoom(board.view);
    return { view: board.view, scale: board.viewScale() };
  });
  await sleep(900);
  const atStudent = await s.evaluate(() => ({ view: board.view, scale: board.viewScale() }));
  check('التكبير بيوصل للطالب', Boolean(atStudent.view) && Math.abs(atStudent.scale - 2.5) < 0.01,
    JSON.stringify(atStudent));

  // الرسم بعد التكبير: نقطة في نص الشاشة المفروض تتحوّل للنقطة الصح في السبورة
  const mapping = await t.evaluate(() => {
    const rect = board.canvas.getBoundingClientRect();
    const fake = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    const point = board.toPoint(fake);
    return point;
  });
  check('تحويل النقطة مع التكبير صح', Math.abs(mapping[0] - 0.4) < 0.02 && Math.abs(mapping[1] - 0.4) < 0.02,
    JSON.stringify(mapping));

  // إرجاع العرض
  await t.evaluate(() => document.getElementById('zoomReset').click());
  await sleep(900);
  const reset = await s.evaluate(() => board.view);
  check('إرجاع العرض بيوصل للطالب', reset === null, JSON.stringify(reset));

  await bt.close(); await s1b.close();
})();
