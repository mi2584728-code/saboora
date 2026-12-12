// اختبار مؤقت السؤال، جدول إجابات الطلاب، وتصدير نتائج الكويز
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3300';
const results = [];
const check = (l, ok, extra) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b1 = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const b2 = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const teacher = await b1.newPage();
  const student = await b2.newPage();
  teacher.on('dialog', async (d) => d.dismiss());

  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('منى'), { waitUntil: 'networkidle2' });
  await sleep(1200);

  await teacher.click('.tab[data-panel="quizPanel"]');
  await teacher.type('#qText', 'كم يساوي ٣ + ٤؟');
  await teacher.type('.opt[data-index="0"]', '٦');
  await teacher.type('.opt[data-index="1"]', '٧');
  await teacher.select('#quizSeconds', '15');
  await teacher.select('#correctIndex', '1');
  await teacher.click('#startQuiz');
  await sleep(900);

  const timerStudent = await student.$eval('#quizTimer', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('countdown shows on the student phone', !timerStudent.hidden && timerStudent.text.includes('ثانية'), JSON.stringify(timerStudent));
  const timerTeacher = await teacher.$eval('#timerLine', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('countdown shows on the teacher screen', !timerTeacher.hidden && timerTeacher.text.includes('ثانية'), JSON.stringify(timerTeacher));

  await student.click('.tab[data-panel="quizPanel"]');
  await sleep(300);
  await student.click('#quizOptions .option[data-index="1"]');
  await sleep(700);
  const detail = await teacher.$eval('#detailBox', (el) => el.textContent.trim());
  check('teacher sees each student answer', detail.includes('منى') && detail.includes('٧'), detail);
  const exportVisible = await teacher.$eval('#exportQuiz', (el) => !el.hidden);
  check('quiz results export button appears', exportVisible);

  // كشف تلقائي عند انتهاء الوقت
  await teacher.evaluate(() => startTimer(Date.now() + 1200));
  await sleep(3000);
  const revealed = await student.$eval('#quizFeedback', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('answer is revealed automatically when time runs out', !revealed.hidden && revealed.text.includes('صحيحة'), JSON.stringify(revealed));

  await b1.close(); await b2.close();
  const failed = results.filter((r) => !r).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' quiz checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(1); });
