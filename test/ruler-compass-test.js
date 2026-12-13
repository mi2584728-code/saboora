// اختبار: المسطرة والفرجار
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

  // المسطرة
  const ruler = await t.evaluate(async () => {
    document.getElementById('rulerBtn').click();
    await new Promise((r) => setTimeout(r, 200));
    const on = Boolean(board.ruler);
    const label = document.getElementById('rulerBtn').textContent;
    document.getElementById('rulerBtn').click();
    await new Promise((r) => setTimeout(r, 200));
    return { on, label, off: !board.ruler };
  });
  check('المسطرة بتظهر وتختفي', ruler.on && /إخفاء/.test(ruler.label) && ruler.off, JSON.stringify(ruler));

  // الفرجار: نرسم دايرة برمجيًا ونتأكد إنها وصلت للطالب
  const before = await s.evaluate(() => board.items.length);
  await t.evaluate(() => {
    const item = { id: 'circle-1', kind: 'stroke', tool: 'compass', color: '#2563eb', size: 0.02, points: [[0.5, 0.5], [0.7, 0.5]], author: 'teacher' };
    board.items.push(item);
    send({ type: 'draw-start', stroke: item });
    send({ type: 'draw-end', id: item.id });
    board.redraw();
  });
  await sleep(1000);
  const after = await s.evaluate(() => board.items.filter((i) => i.tool === 'compass').length);
  check('الفرجار بيرسم دايرة وتوصل للطالب', after === 1, 'before=' + before + ' compass=' + after);

  await bt.close(); await s1b.close();
})();
