// اختبار أدوات السبورة الجديدة على متصفحين حقيقيين
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3300';
const results = [];
const check = (label, ok, extra) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(vp) {
  return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: vp });
}
// بننزّل السبورة لنص الشاشة الأول: الصفحة بقت طويلة والقماش ممكن يبقى تحت الشاشة
const canvasBox = async (page) => {
  await page.$eval('#board', (el) => el.scrollIntoView({ block: 'center' }));
  await new Promise((r) => setTimeout(r, 250));
  return page.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
};

async function drag(page, box, x1, y1, x2, y2) {
  await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(box.x + box.width * (x1 + (x2 - x1) * i / 8), box.y + box.height * (y1 + (y2 - y1) * i / 8));
    await sleep(12);
  }
  await page.mouse.up();
  await sleep(250);
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const tb = await launch({ width: 1280, height: 900 });
  const sb = await launch({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const teacher = await tb.newPage();
  const student = await sb.newPage();
  teacher.on('dialog', async (d) => { await d.accept('مرحبا يا فصل'); });

  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1200);

  await teacher.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(400);
  let tBox = await canvasBox(teacher);

  // 1) مستطيل
  await teacher.click('.tool-btn[data-tool="rect"]');
  tBox = await canvasBox(teacher);
  await drag(teacher, tBox, 0.2, 0.2, 0.5, 0.45);
  const rectItems = await student.evaluate(() => board.items.map((i) => i.tool));
  check('rectangle tool draws and reaches the student', rectItems.includes('rect'), JSON.stringify(rectItems));

  // 2) دائرة
  await teacher.click('.tool-btn[data-tool="ellipse"]');
  tBox = await canvasBox(teacher);
  await drag(teacher, tBox, 0.6, 0.2, 0.8, 0.4);
  check('ellipse tool works', (await student.evaluate(() => board.items.some((i) => i.tool === 'ellipse'))));

  // 3) مستقيم
  await teacher.click('.tool-btn[data-tool="line"]');
  tBox = await canvasBox(teacher);
  await drag(teacher, tBox, 0.2, 0.6, 0.7, 0.7);
  check('line tool works', (await student.evaluate(() => board.items.some((i) => i.tool === 'line'))));

  // 4) نص
  await teacher.click('.tool-btn[data-tool="text"]');
  tBox = await canvasBox(teacher);
  await teacher.mouse.click(tBox.x + tBox.width * 0.3, tBox.y + tBox.height * 0.5);
  await sleep(600);
  const textItem = await student.evaluate(() => board.items.find((i) => i.kind === 'text'));
  check('text tool adds a text item on the student board', Boolean(textItem && textItem.text.includes('مرحبا')), JSON.stringify(textItem && textItem.text));

  // 5) ممحاة جزئية تمسح خط واحد
  const before = await student.evaluate(() => board.items.length);
  await teacher.click('.tool-btn[data-tool="eraser"]');
  tBox = await canvasBox(teacher);
  await teacher.mouse.click(tBox.x + tBox.width * 0.2, tBox.y + tBox.height * 0.2);
  await sleep(500);
  const afterErase = await student.evaluate(() => board.items.length);
  check('eraser deletes one stroke only', afterErase === before - 1, before + ' -> ' + afterErase);

  // 6) شبكة
  await teacher.click('#gridToggle');
  await sleep(500);
  check('grid reaches the student', await student.evaluate(() => board.grid === true));

  // 7) قفل السبورة
  await teacher.click('#lockToggle');
  await sleep(500);
  check('lock reaches the student', await student.evaluate(() => board.locked === true));

  // 8) مؤشر المعلم
  await teacher.mouse.move(tBox.x + tBox.width * 0.4, tBox.y + tBox.height * 0.4);
  await sleep(400);
  const cursor = await student.evaluate(() => [...board.remoteCursors.keys()]);
  check('teacher cursor shows on the student board', cursor.includes('المعلم'), JSON.stringify(cursor));

  // 9) السماح بالرسم + لون الطالب
  await teacher.click('#lockToggle');
  await teacher.click('#allowDraw');
  await sleep(600);
  await student.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(400);
  const sBox = await canvasBox(student);
  await drag(student, sBox, 0.3, 0.5, 0.6, 0.6);
  await sleep(500);
  const last = await teacher.evaluate(() => board.items[board.items.length - 1]);
  check('student stroke reaches teacher in the student colour', Boolean(last && last.author && last.color === '#2563eb'), JSON.stringify({ author: last && last.author, color: last && last.color }));

  // 10) تراجع المعلم وإعادته
  const n1 = await teacher.evaluate(() => board.items.length);
  await teacher.click('#undoBtn');
  await sleep(500);
  const n2 = await teacher.evaluate(() => board.items.length);
  await teacher.click('#redoBtn');
  await sleep(500);
  const n3 = await teacher.evaluate(() => board.items.length);
  check('teacher undo and redo', n2 === n1 - 1 && n3 === n1, `${n1} -> ${n2} -> ${n3}`);

  // 11) تراجع الطالب عن خطه
  await student.click('#studentUndo');
  await sleep(600);
  const n4 = await teacher.evaluate(() => board.items.length);
  check('student undo removes their own stroke', n4 === n1 - 1, n3 + ' -> ' + n4);

  // 12) حفظ صورة PNG
  const png = await teacher.evaluate(() => board.toPng().slice(0, 22));
  check('board exports PNG', png.startsWith('data:image/png'), png);

  await tb.close(); await sb.close();
  const failed = results.filter((r) => !r).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' board checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(1); });
