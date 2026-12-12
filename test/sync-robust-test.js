// اختبار: ضغط الخطوط، رفض الرسائل المتأخرة، ومنع تكرار العنصر
const puppeteer = require('puppeteer-core');
const WebSocket = require('ws');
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

  // ١) خط متعرج كتير النقاط → لازم يتضغط قبل الإرسال
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.15, box.y + box.h * 0.5);
  await t.mouse.down();
  for (let i = 0; i <= 160; i++) {
    const fx = 0.15 + (0.7 * i) / 160;
    const fy = 0.5 + 0.06 * Math.sin(i / 3);
    await t.mouse.move(box.x + box.w * fx, box.y + box.h * fy);
    await sleep(6);
  }
  await t.mouse.up();
  await sleep(1200);

  const teacherPts = await t.evaluate(() => (board.items.find((i) => i.kind === 'stroke') || { points: [] }).points.length);
  const studentPts = await s.evaluate(() => (board.items.find((i) => i.kind === 'stroke') || { points: [] }).points.length);
  check('الخط اتضغط (نقاط أقل من ١٦٠ حركة)', teacherPts > 2 && teacherPts < 120, 'teacher=' + teacherPts);
  check('الطالب عنده نفس عدد النقاط المضغوطة', Math.abs(studentPts - teacherPts) <= 2, `student=${studentPts} teacher=${teacherPts}`);
  const ink = await s.evaluate(() => {
    const c = document.getElementById('board'); const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 200) n++;
    return n;
  });
  check('الخط لسه مرسوم عند الطالب بعد الضغط', ink > 300, 'ink=' + ink);

  // ٢) رفض الرسائل القديمة على العميل
  const order = await t.evaluate(() => {
    board.lastSeq = 0;
    return [board.acceptSeq(5), board.acceptSeq(3), board.acceptSeq(7)];
  });
  check('الرسائل المتأخرة بتترفض والجديدة بتتقبل', JSON.stringify(order) === '[true,false,true]', JSON.stringify(order));

  // ٣) منع تكرار نفس العنصر: نبعت نفس النص مرتين بنفس المعرف
  const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws');
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ type: 'join', role: 'teacher', code }));
  await sleep(400);
  const item = { id: 'dup-test-1', kind: 'text', x: 0.5, y: 0.5, text: 'مرة واحدة بس', color: '#111827', size: 0.06 };
  ws.send(JSON.stringify({ type: 'item-add', item }));
  ws.send(JSON.stringify({ type: 'item-add', item }));
  await sleep(900);
  ws.close();
  const dupes = await s.evaluate(() => board.items.filter((i) => i.id === 'dup-test-1').length);
  check('العنصر المكرر اتضاف مرة واحدة', dupes === 1, 'count=' + dupes);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
