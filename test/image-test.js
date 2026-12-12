// اختبار رفع صورة على السبورة ووصولها للطالب
const puppeteer = require('puppeteer-core');
const CHROME = '/usr/bin/google-chrome';
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

async function launch(v) { return puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const bs = await launch({ width: 390, height: 844 });
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1400);

  // نجهّز صورة صغيرة في المتصفح ونحطها في حقل الملف
  const png = await t.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 300;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fde68a'; ctx.fillRect(0, 0, 400, 300);
    ctx.fillStyle = '#b91c1c'; ctx.beginPath(); ctx.arc(200, 150, 90, 0, Math.PI * 2); ctx.fill();
    return c.toDataURL('image/png');
  });
  const input = await t.$('#boardImageFile');
  const b64 = png.split(',')[1];
  const tmp = '/tmp/test-board-image.png';
  require('fs').writeFileSync(tmp, Buffer.from(b64, 'base64'));
  await input.uploadFile(tmp);
  await t.evaluate(() => document.getElementById('boardImageFile').dispatchEvent(new Event('change', { bubbles: true })));
  await sleep(2500);

  const studentImages = await s.evaluate(() => board.items.filter((i) => i.kind === 'image').length);
  check('الصورة وصلت للطالب', studentImages === 1, 'count=' + studentImages);

  const loaded = await s.evaluate(() => {
    const item = board.items.find((i) => i.kind === 'image');
    const img = item && board.images.get(item.id);
    return Boolean(img && img.complete && img.naturalWidth > 0);
  });
  check('الطالب حمّل الصورة ورسمها', loaded);

  // الرسم فوق الصورة
  await s.evaluate(() => { const c = document.getElementById('allowDraw'); if (c) c.click(); });
  await t.evaluate(() => { const c = document.getElementById('allowDraw'); if (!c.checked) c.click(); });
  await sleep(600);
  await s.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await s.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await s.mouse.move(box.x + box.w * 0.3, box.y + box.h * 0.3);
  await s.mouse.down();
  for (let i = 0; i <= 10; i++) { await s.mouse.move(box.x + box.w * (0.3 + 0.3 * i / 10), box.y + box.h * 0.3); await sleep(12); }
  await s.mouse.up();
  await sleep(800);
  const teacherStrokes = await t.evaluate(() => board.items.filter((i) => i.kind === 'stroke').length);
  check('الطالب يرسم فوق الصورة والمعلم بيشوف', teacherStrokes >= 1, 'strokes=' + teacherStrokes);

  await bt.close(); await bs.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
