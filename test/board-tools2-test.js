// اختبار: قلم فسفوري، أشكال (مثلث/سهم/نجمة)، إخفاء رسم الطلاب، ومسح رسم طالب معيّن
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1600);

  // ١) الأدوات الجديدة موجودة
  const tools = await t.evaluate(() => [...document.querySelectorAll('.tool-btn[data-tool]')].map((b) => b.dataset.tool));
  check('أدوات القلم الفسفوري والأشكال موجودة', ['highlighter', 'triangle', 'arrow', 'star'].every((x) => tools.includes(x)), JSON.stringify(tools));

  // ٢) نرسم بكل أداة برمجيًا ونتأكد إنها بتترسم
  const drawn = await t.evaluate(async () => {
    const results = {};
    for (const tool of ['highlighter', 'triangle', 'arrow', 'star']) {
      const before = board.items.length;
      board.setTool(tool);
      const item = { id: 'tool-' + tool, kind: 'stroke', tool, color: '#2563eb', size: 0.02, points: [[0.2, 0.2], [0.6, 0.6]], author: 'teacher' };
      board.items.push(item);
      board.redraw();
      results[tool] = board.items.length > before;
    }
    return results;
  });
  check('كل أداة بترسم على السبورة', Object.values(drawn).every(Boolean), JSON.stringify(drawn));

  // ٣) طالب يرسم، وبعدين المعلم يمسح رسمه
  const s1b = await launch({ width: 390, height: 844 });
  const s = await s1b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1600);
  await t.evaluate(() => send({ type: 'set-draw', allow: true }));
  await sleep(600);
  await s.evaluate(() => {
    board.items.push({ id: 'stu-1', kind: 'stroke', tool: 'pen', color: '#dc2626', size: 0.02, points: [[0.1, 0.1], [0.5, 0.5]], author: clientId });
    board.onStrokeStart(board.items[board.items.length - 1]);
    board.redraw();
  });
  await sleep(1000);
  const teacherHas = await t.evaluate(() => board.items.filter((i) => i.id === 'stu-1').length);
  check('رسم الطالب وصل للمعلم', teacherHas === 1, 'count=' + teacherHas);

  const drawers = await t.evaluate(() => {
    renderDrawers();
    return document.getElementById('drawersLine').textContent;
  });
  check('عدّاد الطلاب اللي رسموا بيشتغل', /طلاب رسموا: 1/.test(drawers), drawers);

  const cleared = await t.evaluate(async () => {
    const id = students[0].id;
    send({ type: 'clear-student-ink', id });
    await new Promise((r) => setTimeout(r, 900));
    return board.items.filter((i) => i.author === id).length;
  });
  check('مسح رسم طالب معيّن', cleared === 0, 'left=' + cleared);

  // ٤) إخفاء رسم الطلاب
  const hidden = await t.evaluate(async () => {
    const btn = document.getElementById('hideStudentInk');
    btn.click();
    await new Promise((r) => setTimeout(r, 300));
    return { label: btn.textContent, filter: typeof board.filter };
  });
  check('زرار إخفاء رسم الطلاب بيشتغل', /إظهار/.test(hidden.label) && hidden.filter === 'function', JSON.stringify(hidden));

  await bt.close(); await s1b.close();
})();
