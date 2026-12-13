// اختبار ١٢٢: نفس الطالب مايدخلش من جهازين — التبويب التاني بياخد مكان الأول
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 900 }
  });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  // المعلم بيسمح بالرسم
  await t.evaluate(() => { const cb = document.getElementById('allowDraw'); if (!cb.checked) cb.click(); });
  await sleep(400);

  // نفس المتصفح = نفس بصمة الجهاز
  const url = BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('منة');
  const s1 = await b.newPage();
  await s1.goto(url, { waitUntil: 'networkidle2' });
  await sleep(1400);
  const s2 = await b.newPage();
  await s2.goto(url, { waitUntil: 'networkidle2' });
  await sleep(1800);

  const count = await t.evaluate(() => (document.getElementById('onlineLine') || {}).textContent || '');
  check('الطالب اتسجل مرة واحدة بس', /: 1\b/.test(count) || /١/.test(count), count);

  const firstStopped = await s1.evaluate(() => {
    const box = document.getElementById('errorBox');
    return box && !box.hidden ? box.textContent.trim() : '';
  });
  check('التبويب القديم وقف وبيقول السبب', /تبويب تاني/.test(firstStopped), firstStopped);

  const secondName = await s2.evaluate(() => document.getElementById('studentName').textContent);
  check('التبويب الجديد شغال بنفس الاسم', secondName === 'منة', secondName);

  // الطالب يقدر يرسم من التبويب الجديد والمعلم يشوف
  await s2.evaluate(() => {
    const c = document.querySelector('canvas');
    c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ clientX: r.x + r.width * x, clientY: r.y + r.height * y, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true });
    board.setTool('pen');
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.3, 0.3)));
    for (let i = 1; i <= 5; i += 1) c.dispatchEvent(new PointerEvent('pointermove', at(0.3 + i * 0.05, 0.3)));
    c.dispatchEvent(new PointerEvent('pointerup', at(0.55, 0.3)));
  });
  await sleep(1200);
  const teacherItems = await t.evaluate(() => board.items.length);
  const own = await s2.evaluate(() => ({ items: board.items.length, locked: board.locked, can: board.canDraw(), ro: document.body.classList.contains('readonly') }));
  check('رسم التبويب الجديد وصل للمعلم', teacherItems >= 1, JSON.stringify({ teacherItems, own }));

  await b.close();
})();
