// اختبار تجربة الطالب: حفظ الاسم، شارة السؤال الجديد، تأكيد الإرسال، النتيجة بعد الكشف
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3500';
const results = [];
const check = (l, ok, extra) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const s = await b.newPage();

  // يدخل من الصفحة الرئيسية بالكود والاسم
  await s.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await s.type('#code', code);
  await s.type('#name', 'سلمى');
  await s.click('#joinRoom');
  await s.waitForFunction(() => location.pathname.endsWith('student.html'), { timeout: 15000 });
  await sleep(800);

  // إعادة فتح رابط الغرفة بدون اسم: الاسم محفوظ على الجهاز
  await s.goto(BASE + '/student.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(900);
  const name = await s.$eval('#studentName', (el) => el.textContent.trim());
  check('student name is remembered on the device', name.includes('سلمى'), name);

  // المعلم يرسل سؤالًا والطالب على تبويب السبورة → تظهر شارة "جديد"
  const t = await b.newPage();
  await t.setViewport({ width: 1280, height: 900 });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(800);
  await t.click('.tab[data-panel="quizPanel"]');
  await t.type('#qText', 'ما ٢ + ٢؟');
  await t.type('.opt[data-index="0"]', '٣');
  await t.type('.opt[data-index="1"]', '٤');
  await t.select('#correctIndex', '1');
  await t.click('#startQuiz');
  await sleep(900);

  const badge = await s.$eval('#quizBadge', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('new-question badge appears while the student is on the board tab', !badge.hidden, JSON.stringify(badge));

  // الطالب يجاوب ويشوف تأكيد
  await s.click('.tab[data-panel="quizPanel"]');
  await sleep(300);
  await s.click('#quizOptions .option[data-index="1"]');
  await sleep(700);
  const confirmText = await s.$eval('#quizFeedback', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('student gets a sent confirmation', !confirmText.hidden && confirmText.text.includes('تم إرسال'), JSON.stringify(confirmText));

  // بعد كشف الإجابة: النتيجة تظهر للطالب
  await t.click('#revealQuiz');
  await sleep(800);
  const result = await s.$eval('#quizFeedback', (el) => el.textContent.trim());
  check('student sees their result after reveal', result.includes('صحيحة'), result);

  await b.close();
  const failed = results.filter((r) => !r).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' ux checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(1); });
