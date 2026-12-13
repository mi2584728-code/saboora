// اختبار: إدراج رابط ومعادلة ورسم بياني + حفظ واسترجاع نسخة من السبورة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  const answers = ['https://saboora.onrender.com', 'دليل سبورة', 'س² + ٢س + ١ = ٠', '10,25,40', 'نسخة تجريب', '1'];
  let i = 0;
  t.on('dialog', async (d) => {
    console.log('DIALOG:', d.message().slice(0, 40), '→', answers[i]);
    await d.accept(answers[i] !== undefined ? answers[i] : undefined);
    i += 1;
  });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1600);
  const s1b = await launch({ width: 390, height: 844 });
  const s = await s1b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1600);

  // رابط
  await t.evaluate(() => document.getElementById('insertLink').click());
  await sleep(1000);
  const link = await s.evaluate(() => (board.items.find((x) => x.href) || {}).href);
  check('الرابط وصل للطالب', link === 'https://saboora.onrender.com', 'href=' + link);

  // معادلة
  await t.evaluate(() => document.getElementById('insertMath').click());
  await sleep(1000);
  const math = await s.evaluate(() => (board.items.find((x) => x.math) || {}).text);
  check('المعادلة وصلت للطالب', /س²/.test(math || ''), 'text=' + math);

  // رسم بياني
  await t.evaluate(() => document.getElementById('insertChart').click());
  await sleep(1200);
  const chart = await s.evaluate(() => board.items.filter((x) => x.kind === 'image').length);
  check('الرسم البياني وصل للطالب', chart >= 1, 'images=' + chart);

  // حفظ نسخة
  await t.evaluate(() => document.getElementById('saveBoardCopy').click());
  await sleep(500);
  const saved = await t.evaluate(() => JSON.parse(localStorage.getItem('boardSaves') || '[]').length);
  check('النسخة اتحفظت', saved >= 1, 'saves=' + saved);

  // نمسح كل حاجة وبعدين نسترجع النسخة
  await t.evaluate(() => {
    send({ type: 'board-restore', items: [] });
    board.items = [];
    board.redraw();
  });
  await sleep(800);
  const afterClear = await s.evaluate(() => board.items.length);
  await t.evaluate(() => document.getElementById('restoreBoardCopy').click());
  await sleep(1200);
  const afterRestore = await s.evaluate(() => board.items.length);
  check('الاسترجاع رجّع العناصر للطالب', afterClear === 0 && afterRestore >= 3, 'before=' + afterClear + ' after=' + afterRestore);

  await bt.close(); await s1b.close();
})();
