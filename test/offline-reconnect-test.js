// بند ٤٤٣: انقطاع شبكة حقيقي (بنقطعه ونوصله من المتصفح نفسه)
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844 } });
  // المعلم لازم يكون موجود ويسمح بالرسم
  const t = await b.newPage();
  await t.setViewport({ width: 1280, height: 900 });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  await t.evaluate(() => { const cb = document.getElementById('allowDraw'); if (cb && !cb.checked) cb.click(); });
  await sleep(400);

  const s = await b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب النت'), { waitUntil: 'networkidle2' });
  await sleep(1300);

  // الطالب يرسم قبل القطع
  await s.evaluate(() => {
    const c = document.querySelector('canvas');
    c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ clientX: r.x + r.width * x, clientY: r.y + r.height * y, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true });
    board.setTool('pen');
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.3, 0.4)));
    c.dispatchEvent(new PointerEvent('pointermove', at(0.5, 0.4)));
    c.dispatchEvent(new PointerEvent('pointerup', at(0.5, 0.4)));
  });
  await sleep(600);
  const before = await s.evaluate(() => board.items.length);

  // نقطع الشبكة
  await s.setOfflineMode(true);
  await sleep(3000);
  const offline = await s.evaluate(() => ({
    status: (document.getElementById('statusBox') || {}).textContent || '',
    hidden: (document.getElementById('statusBox') || {}).hidden,
    bodyClass: document.body.className
  }));
  check('الطالب شايف إن النت قطع', /انقطع|اتصال/i.test(offline.status) || /read-only|offline/.test(offline.bodyClass), JSON.stringify(offline));

  // نرجّع الشبكة
  await s.setOfflineMode(false);
  await sleep(5000);
  const after = await s.evaluate(() => ({
    items: board.items.length,
    status: (document.getElementById('statusBox') || {}).textContent || '',
    online: navigator.onLine
  }));
  check('الشبكة رجعت والطالب متصل تاني', after.online === true, String(after.online));
  check('رسم الطالب لسه موجود بعد الرجوع', after.items >= before && after.items >= 1, before + ' -> ' + after.items);

  // الطالب يقدر يرسم تاني
  const diag = await s.evaluate(() => ({
    can: board.canDraw(), locked: board.locked, tool: board.tool,
    ro: document.body.classList.contains('read-only'),
    roBar: (document.getElementById('readOnlyBar') || {}).hidden
  }));
  console.log('DIAG', JSON.stringify(diag));
  const drew = await s.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ clientX: r.x + r.width * x, clientY: r.y + r.height * y, bubbles: true, pointerId: 2, pointerType: 'mouse', isPrimary: true });
    board.setTool('pen');
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.3, 0.6)));
    c.dispatchEvent(new PointerEvent('pointermove', at(0.55, 0.6)));
    c.dispatchEvent(new PointerEvent('pointerup', at(0.55, 0.6)));
    return board.items.length;
  });
  check('الطالب رجع يرسم بعد الرجوع', drew > after.items, after.items + ' -> ' + drew);

  await b.close();
})();
