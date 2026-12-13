// اختبار زر «ابدأ الحصة»: ضغطة واحدة، مفيش دبل، ولو خطوة فشلت الباقي بيكمّل والسبورة تفضل مفتوحة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, x) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (x ? ' :: ' + x : ''));

(async () => {
  const b = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 900 }
  });
  const room = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const p = await b.newPage();
  p.on('dialog', async (d) => { await d.accept(); });
  // بنزرع سؤال في بنك الأسئلة + واجب، وبنقفل السبورة قبل البدء
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('questionBank', JSON.stringify([
      { kind: 'mcq', text: 'سؤال البنك الأول', options: ['أ', 'ب'], correct: 0 }
    ]));
  });
  await p.goto(BASE + '/teacher.html?code=' + room.code, { waitUntil: 'domcontentloaded' });
  await sleep(3000);

  const before = await p.evaluate(() => ({
    lockChecked: document.getElementById('lockToggle').checked,
    activePanel: (document.querySelector('.panel.active') || {}).id
  }));

  // نقفل السبورة ونسيب الواجب فاضي عشان نتأكد من سلوك «اتخطت»
  await p.evaluate(() => {
    const lock = document.getElementById('lockToggle');
    if (!lock.checked) lock.click();
    document.getElementById('homeworkText').value = '';
    document.querySelector('.tab[data-panel="quizPanel"]').click();
  });
  await sleep(600);

  // ضغطتين ورا بعض بسرعة: لازم يحصل مرة واحدة
  await p.evaluate(() => {
    const btn = document.getElementById('startLessonBtn');
    btn.click();
    btn.click();
  });
  await sleep(2500);

  const after = await p.evaluate(() => ({
    panel: (document.querySelector('.panel.active') || {}).id,
    lockChecked: document.getElementById('lockToggle').checked,
    steps: [...document.querySelectorAll('#startLessonSteps div')].map((d) => d.textContent.trim()),
    btnText: document.getElementById('startLessonBtn').textContent,
    qText: document.getElementById('qText').value,
    disabled: document.getElementById('startLessonBtn').disabled
  }));

  check('الضغطتين عملوا تجهيز واحد بس', after.steps.length === 3 && !after.disabled, JSON.stringify(after.steps));
  check('السبورة اتفتحت', after.panel === 'boardPanel', String(after.panel));
  check('قفل السبورة اتفك', after.lockChecked === false, String(after.lockChecked));
  check('سؤال البنك اتجهّز', /سؤال البنك الأول/.test(after.qText), after.qText);
  check('الواجب الفاضي اتعلّم عليه «اتخطت»', /اتخطت/.test(after.steps.join(' ')), after.steps.join(' | '));
  check('الزرار بيقول إن الحصة بدأت', /بدأت/.test(after.btnText), after.btnText);

  // الضغط تاني بعد البدء فورًا: بيتجاهل (حماية من الدبل كليك)
  await p.evaluate(() => document.getElementById('startLessonBtn').click());
  await sleep(400);
  const again = await p.evaluate(() => document.getElementById('startLessonBtn').textContent);
  check('الضغط التاني فورًا بيتجاهل', /بدأت/.test(again), again);

  // بعد ما يعدّي وقت الحماية، الضغط بيسأل تأكيد قبل ما يرجّع الحالة
  await sleep(3200);
  await p.evaluate(() => document.getElementById('startLessonBtn').click());
  await sleep(400);
  const reset = await p.evaluate(() => document.getElementById('startLessonBtn').textContent);
  check('بعد الوقت، الضغط بيرجّع الزرار لحالته الأولى', /ابدأ الحصة/.test(reset), reset);

  await b.close();
})();
