// اختبار: ٤١٧ إعادة تشغيل حركة الرسم، ٣٩٥ محاذاة العناصر
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);

  // نرسم ٣ خطوط بأوقات مختلفة
  await t.evaluate(async () => {
    const c = document.querySelector('canvas');
    c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ clientX: r.x + r.width * x, clientY: r.y + r.height * y, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true });
    board.setTool('pen');
    const draw = (y) => {
      c.dispatchEvent(new PointerEvent('pointerdown', at(0.2, y)));
      c.dispatchEvent(new PointerEvent('pointermove', at(0.4, y)));
      c.dispatchEvent(new PointerEvent('pointerup', at(0.4, y)));
    };
    draw(0.3);
    await new Promise((res) => setTimeout(res, 700));
    draw(0.5);
    await new Promise((res) => setTimeout(res, 700));
    draw(0.7);
  });
  await sleep(1000);

  const before = await t.evaluate(() => ({
    count: board.items.length,
    times: board.items.map((i) => typeof i.t),
    sorted: board.items.map((i) => i.t)
  }));
  check('كل رسمة معاها وقت', before.times.every((k) => k === 'number'), JSON.stringify(before.sorted));
  check('الرسم اتسجل بالترتيب الزمني', before.sorted.every((v, i, arr) => i === 0 || v >= arr[i - 1]), JSON.stringify(before.sorted));

  // نبدأ الإعادة ونشوف الرسم بيتزايد
  const replay = await t.evaluate(async () => {
    document.getElementById('replayBoard').click();
    const immediately = board.items.length;
    await new Promise((res) => setTimeout(res, 400));
    const mid = board.items.length;
    const btnText = document.getElementById('replayBoard').textContent;
    return { immediately, mid, btnText, replaying: board.replaying };
  });
  check('الإعادة بتبدأ من شاشة فاضية', replay.immediately === 0, String(replay.immediately));
  check('الرسم بيرجع بالتدريج', replay.mid >= 1 && replay.mid <= 3, String(replay.mid));
  check('الزرار بيتحول لإيقاف', /إيقاف/.test(replay.btnText) && replay.replaying === true, replay.btnText);

  // نستنى تخلص ونتأكد إن كل الرسم رجع
  await sleep(2500);
  const after = await t.evaluate(() => ({ count: board.items.length, replaying: board.replaying, btn: document.getElementById('replayBoard').textContent }));
  check('بعد الإعادة الرسم كله رجع', after.count === 3 && after.replaying === false, JSON.stringify(after));
  check('الزرار رجع لحالته', /إعادة تشغيل/.test(after.btn), after.btn);

  // ---------- ٣٩٥: المحاذاة ----------
  const aligned = await t.evaluate(() => {
    // نضيف عنصر نصي ونحاذيه
    board.items.push({ id: 'align-test', kind: 'text', x: 0.11, y: 0.42, text: 'نص للتجربة', color: '#111', size: 0.06 });
    board.redraw();
    const item = board.items.find((i) => i.id === 'align-test');
    board.selectItem(item);
    board.alignSelected('left');
    const left = item.x;
    board.alignSelected('centerX');
    const center = item.x;
    board.alignSelected('right');
    const right = item.x;
    board.alignSelected('middle');
    const middle = item.y;
    return { left, center, right, middle };
  });
  check('محاذاة لليسار', Math.abs(aligned.left - 0.02) < 0.001, String(aligned.left));
  check('محاذاة في النص الأفقي', Math.abs(aligned.center - 0.4) < 0.001, String(aligned.center));
  check('محاذاة لليمين', Math.abs(aligned.right - 0.78) < 0.001, String(aligned.right));
  check('محاذاة في النص الرأسي', Math.abs(aligned.middle - 0.45) < 0.001, String(aligned.middle));

  // المحاذاة للخطوط (نقاط) كمان
  const lineAligned = await t.evaluate(() => {
    const stroke = board.items.find((i) => Array.isArray(i.points) && i.points.length > 1);
    board.selectItem(stroke);
    board.alignSelected('top');
    const minY = Math.min(...stroke.points.map((p) => p[1]));
    return minY;
  });
  check('محاذاة خط (نقاط) لفوق', Math.abs(lineAligned - 0.02) < 0.001, String(lineAligned));

  await bt.close();
})();
