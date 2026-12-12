// اختبار: طابور الأسئلة، إعادة السؤال للغلطانيين، وواجب آخر الحصة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

async function fillQuiz(t, text, options, correctIndex) {
  await t.evaluate(({ text, options, correctIndex }) => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('quizKind').value = 'mcq';
    document.getElementById('quizKind').dispatchEvent(new Event('change'));
    document.getElementById('qText').value = text;
    const opts = document.querySelectorAll('.opt');
    opts.forEach((o, i) => { o.value = options[i] || ''; });
    document.getElementById('correctIndex').value = String(correctIndex);
  }, { text, options, correctIndex });
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);

  // طالبين
  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  const s2b = await launch({ width: 390, height: 844 });
  const s2 = await s2b.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) طابور من سؤالين
  await fillQuiz(t, '٢ + ٢ = ؟', ['٤', '٥', '٦', '٧'], 0);
  await t.evaluate(() => document.getElementById('queueQuiz').click());
  await sleep(300);
  await fillQuiz(t, '٥ × ٣ = ؟', ['١٠', '١٥', '٢٠', '٢٥'], 1);
  await t.evaluate(() => document.getElementById('queueQuiz').click());
  await sleep(300);
  const queued = await t.evaluate(() => document.querySelectorAll('#queueList li').length);
  check('الطابور فيه سؤالين', queued === 2, 'count=' + queued);

  await t.evaluate(() => document.getElementById('startQueue').click());
  await sleep(1200);
  const q1 = await s1.evaluate(() => document.getElementById('quizQuestion').textContent);
  check('أول سؤال في الطابور وصل', q1.includes('٢ + ٢'), q1);
  const left = await t.evaluate(() => document.querySelectorAll('#queueList li').length);
  check('الطابور نقص سؤال', left === 1, 'left=' + left);

  // الطالب الأول يجاوب غلط، والتاني صح
  await s1.evaluate(() => document.querySelectorAll('#quizOptions .option')[1].click());
  await s2.evaluate(() => document.querySelectorAll('#quizOptions .option')[0].click());
  await sleep(900);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1000);

  // ٢) إعادة السؤال للغلطانيين بس
  const retryVisible = await t.evaluate(() => !document.getElementById('retryWrong').hidden);
  check('زر إعادة السؤال ظهر بعد الكشف', retryVisible);
  await t.evaluate(() => document.getElementById('retryWrong').click());
  await sleep(1200);
  const s1Sees = await s1.evaluate(() => document.getElementById('quizCard').hidden === false);
  const s2Sees = await s2.evaluate(() => document.getElementById('quizCard').hidden === false);
  check('اللي غلط شاف السؤال تاني', s1Sees);
  check('اللي جاوب صح ماشافش السؤال', !s2Sees);

  // ٣) إنهاء السؤال يبعت اللي بعده من الطابور
  await t.evaluate(() => document.getElementById('endQuiz').click());
  await sleep(1600);
  const q2 = await s1.evaluate(() => document.getElementById('quizQuestion').textContent);
  check('السؤال التاني اتبعت لوحده بعد الإنهاء', q2.includes('٥ × ٣'), q2);

  // ٤) الواجب
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('homeworkText').value = 'حل صفحة ٤٢ رقم ١ إلى ٥';
    document.getElementById('sendHomework').click();
  });
  await sleep(900);
  const hw = await s1.evaluate(() => ({ hidden: document.getElementById('homeworkCard').hidden, text: document.getElementById('homeworkText').textContent }));
  check('الواجب وصل للطالب', !hw.hidden && hw.text.includes('صفحة ٤٢'), JSON.stringify(hw));
  const hw2 = await s2.evaluate(() => document.getElementById('homeworkCard').hidden);
  check('الواجب وصل لباقي الطلاب', hw2 === false);

  await bt.close(); await s1b.close(); await s2b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
