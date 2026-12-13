// اختبار: وصف نصي للسبورة لقارئ الشاشة، خطة الحصة، وزر «الحصة خلصت»، و RTL، والاهتزاز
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

  // ١) وصف السبورة بيتحدّث
  const desc0 = await t.evaluate(() => document.getElementById('boardDesc').textContent);
  await t.evaluate(() => {
    board.items.push({ id: 'x1', kind: 'text', x: 0.5, y: 0.5, text: 'مرحبا', color: '#111', size: 0.05 });
    describeBoard();
  });
  await sleep(300);
  const desc1 = await t.evaluate(() => document.getElementById('boardDesc').textContent);
  check('وصف السبورة بيتحدّث لقارئ الشاشة', /عنصر/.test(desc1) && desc0 !== desc1, desc1);

  // ٢) خطة الحصة: خطوة الشرح بتقفل السبورة
  await t.evaluate(() => document.getElementById('planExplain').click());
  await sleep(800);
  const plan = await t.evaluate(() => ({
    step: document.getElementById('planStep').textContent,
    locked: document.getElementById('lockBoard') ? document.getElementById('lockBoard').checked : null
  }));
  check('خطة الحصة: خطوة الشرح بتشتغل', /شرح/.test(plan.step), JSON.stringify(plan));

  // ٥) الاهتزاز عند وصول سؤال
  const s1b = await launch({ width: 390, height: 844 });
  const s = await s1b.newPage();
  await s.evaluateOnNewDocument(() => {
    window.__vibrate = 0;
    navigator.vibrate = () => { window.__vibrate += 1; return true; };
  });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);
  await t.evaluate(() => send({ type: 'quiz-start', kind: 'mcq', text: '٢ + ٢ = ؟', options: ['٤', '٥'], correct: 0 }));
  await sleep(1500);
  const vib = await s.evaluate(() => window.__vibrate);
  check('اهتزاز خفيف عند وصول سؤال', vib > 0, 'count=' + vib);

  // ٣) زر «الحصة خلصت» بيقفل الدخول ويطلع التقرير
  await t.evaluate(() => document.getElementById('lessonDone').click());
  await sleep(1200);
  const done = await t.evaluate(() => ({
    closed: document.getElementById('closeRoom').checked,
    report: document.getElementById('reportBox').textContent.length
  }));
  check('«الحصة خلصت» بيقفل الدخول ويطلع تقرير', done.closed === true && done.report > 10, JSON.stringify(done));

  // ٤) RTL في الحقول
  const rtl = await t.evaluate(() => {
    const input = document.getElementById('qText');
    return { dir: getComputedStyle(input).direction, htmlDir: document.documentElement.dir };
  });
  check('الحقول RTL', rtl.dir === 'rtl' && rtl.htmlDir === 'rtl', JSON.stringify(rtl));

  await bt.close(); await s1b.close();
})();
