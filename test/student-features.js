// اختبار: إشارات الطالب (مش فاهم / بطّل الشرح)، ملاحظات محفوظة، وحفظ الاسم وشارة السؤال
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4100';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1800);

  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('عمر'), { waitUntil: 'domcontentloaded' });
  await sleep(1800);

  // إشارة "مش فاهم"
  await s.evaluate(() => document.getElementById('confusedBtn').click());
  await sleep(700);
  const toast = await t.evaluate(() => ({ hidden: document.getElementById('statusBox').hidden, text: document.getElementById('statusBox').textContent.trim() }));
  check('teacher sees the "I do not understand" signal', !toast.hidden && toast.text.includes('مش فاهم'), JSON.stringify(toast));

  // ملاحظات محفوظة بعد إعادة التحميل
  await s.evaluate(() => { const n = document.getElementById('notes'); n.value = 'مراجعة صفحة ١٢'; n.dispatchEvent(new Event('input')); });
  await sleep(900);
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('عمر'), { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  const notes = await s.evaluate(() => document.getElementById('notes').value);
  check('student notes persist on the device', notes.includes('صفحة ١٢'), notes);

  // شارة السؤال الجديد
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'سؤال تجربة';
    document.querySelectorAll('.opt').forEach((o, i) => { o.value = 'خيار ' + (i + 1); });
    document.getElementById('startQuiz').click();
  });
  await sleep(1200);
  const badge = await s.evaluate(() => ({ hidden: document.getElementById('quizBadge').hidden, text: document.getElementById('quizBadge').textContent.trim() }));
  check('new-question badge shows for the student', !badge.hidden, JSON.stringify(badge));

  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
