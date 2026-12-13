// اختبار: تحديد عنصر، نسخه، لفه، تلوينه، ترتيب طبقاته، ومسحه — والتغييرات توصل للطالب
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
  const s1b = await launch({ width: 390, height: 844 });
  const s = await s1b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1600);

  // نضيف عنصر نص ونختاره بأداة «تحديد عنصر»
  const picked = await t.evaluate(() => {
    const item = { id: 'txt-1', kind: 'text', x: 0.3, y: 0.3, text: 'مرحبا', color: '#111827', size: 0.06, author: 'teacher' };
    board.items.push(item);
    send({ type: 'item-add', item });
    board.setTool('item');
    board.redraw();
    const hit = board.itemAt([0.32, 0.32]);
    board.selectItem(hit);
    return hit ? hit.id : null;
  });
  check('أداة «تحديد عنصر» بتختار العنصر', picked === 'txt-1', 'picked=' + picked);

  // نسخ
  const dup = await t.evaluate(() => {
    const copy = board.duplicateSelected();
    if (copy) send({ type: 'item-add', item: copy });
    return copy ? copy.id : null;
  });
  await sleep(900);
  const studentCount = await s.evaluate(() => board.items.length);
  check('نسخ العنصر وصل للطالب', Boolean(dup) && studentCount >= 2, 'student items=' + studentCount);

  // لف ٩٠ درجة
  const rotated = await t.evaluate(() => {
    board.selectItem(board.items.find((i) => i.id === 'txt-1'));
    const item = board.rotateSelected(90);
    send({ type: 'item-update', item: JSON.parse(JSON.stringify(item)) });
    return item.rotation;
  });
  await sleep(900);
  const studentRotation = await s.evaluate(() => (board.items.find((i) => i.id === 'txt-1') || {}).rotation);
  check('لف العنصر وصل للطالب', rotated === 90 && studentRotation === 90, 'rotation=' + studentRotation);

  // تلوين
  const recolored = await t.evaluate(() => {
    board.selectItem(board.items.find((i) => i.id === 'txt-1'));
    board.color = '#dc2626';
    const item = board.recolorSelected('#dc2626');
    send({ type: 'item-update', item: JSON.parse(JSON.stringify(item)) });
    return item.color;
  });
  await sleep(900);
  const studentColor = await s.evaluate(() => (board.items.find((i) => i.id === 'txt-1') || {}).color);
  check('لون العنصر وصل للطالب', recolored === '#dc2626' && studentColor === '#dc2626', 'color=' + studentColor);

  // طبقات: نبعت ترتيب معكوس
  const order = await t.evaluate(() => {
    const ids = board.items.map((i) => i.id).reverse();
    send({ type: 'item-order', ids });
    return ids;
  });
  await sleep(900);
  const studentFirst = await s.evaluate(() => board.items[0].id);
  check('ترتيب الطبقات وصل للطالب', studentFirst === order[0], 'first=' + studentFirst);

  // مسح العنصر
  await t.evaluate(() => {
    send({ type: 'item-delete', id: 'txt-1' });
    board.items = board.items.filter((i) => i.id !== 'txt-1');
  });
  await sleep(900);
  const studentHas = await s.evaluate(() => board.items.some((i) => i.id === 'txt-1'));
  check('مسح العنصر وصل للطالب', studentHas === false);

  await bt.close(); await s1b.close();
})();
