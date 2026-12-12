// اختبار الأدوات الجديدة: الرموز، التظليل، وأداة التحديد
const puppeteer = require('puppeteer-core');
const CHROME = '/usr/bin/google-chrome';
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

async function launch(viewport) {
  return puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: viewport });
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const bs = await launch({ width: 390, height: 844 });
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) رمز جاهز: نختار π ونضغط مكانه على السبورة
  await t.evaluate(() => {
    document.querySelector('.sym[data-sym="π"]').click();
    document.getElementById('board').scrollIntoView({ block: 'center' });
  });
  await sleep(400);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.click(box.x + box.w * 0.5, box.y + box.h * 0.4);
  await sleep(800);
  const studentTexts = await s.evaluate(() => board.items.filter((i) => i.kind === 'text').map((i) => i.text));
  check('الرمز الجاهز وصل للطالب', studentTexts.includes('π'), JSON.stringify(studentTexts));

  // ٢) التظليل يظهر عند الطالب
  await t.evaluate(() => document.getElementById('spotlightToggle').click());
  await sleep(700);
  const spot = await s.evaluate(() => board.spotlight);
  check('التظليل وصل للطالب', Boolean(spot && spot.on), JSON.stringify(spot));
  await t.evaluate(() => document.getElementById('spotlightToggle').click());
  await sleep(600);
  const spotOff = await s.evaluate(() => board.spotlight);
  check('إطفاء التظليل وصل للطالب', !spotOff || !spotOff.on, JSON.stringify(spotOff));

  // ٣) أداة التحديد: نقص جزء ونتأكد إنه صورة PNG فيها رسم
  await t.evaluate(() => {
    board.setTool('pen');
    board.items.push({ id: 'x1', kind: 'stroke', tool: 'pen', color: '#dc2626', width: 0.01, points: [[0.2, 0.3], [0.6, 0.5]] });
    board.redraw();
  });
  await sleep(300);
  const crop = await t.evaluate(() => board.cropArea([0.1, 0.2], [0.7, 0.6]));
  check('أداة التحديد بترجّع صورة PNG', crop.startsWith('data:image/png;base64,') && crop.length > 500, 'len=' + crop.length);

  // ٤) أداة التحديد موجودة في شريط الأدوات
  const hasSelect = await t.evaluate(() => Boolean(document.querySelector('.tool-btn[data-tool="select"]')));
  check('زر «تحديد جزء» موجود', hasSelect);

  await bt.close();
  await bs.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
