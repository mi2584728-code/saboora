// اختبار أنواع الأسئلة (صح/غلط، إجابة قصيرة)، لوحة النتائج، سجل الحصة، واستيراد البنك
const puppeteer = require('puppeteer-core');
const fs = require('fs');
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
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('هدى'), { waitUntil: 'networkidle2' });
  await sleep(1200);

  // ---- سؤال صح/غلط ----
  await teacher.click('.tab[data-panel="quizPanel"]');
  await teacher.select('#quizKind', 'tf');
  await teacher.type('#qText', 'القاهرة عاصمة مصر.');
  await teacher.select('#correctIndex', '0');
  await teacher.click('#startQuiz');
  await sleep(900);

  await student.click('.tab[data-panel="quizPanel"]');
  await sleep(300);
  const tfOptions = await student.$$eval('#quizOptions .option', (els) => els.map((e) => e.textContent.trim()));
  check('true/false question shows two fixed options', tfOptions.length === 2 && tfOptions[0] === 'صح', JSON.stringify(tfOptions));

  await student.click('#quizOptions .option[data-index="0"]');
  await sleep(600);
  await teacher.click('#revealQuiz');
  await sleep(800);
  const leader = await teacher.$eval('#leaderBox', (el) => el.textContent.trim());
  check('leaderboard shows the student score', leader.includes('هدى') && leader.includes('1 صح'), leader);

  // ---- سؤال إجابة قصيرة ----
  await teacher.click('#endQuiz');
  await sleep(400);
  await teacher.select('#quizKind', 'short');
  await sleep(200);
  await teacher.type('#qText', 'اكتب اسم عاصمة مصر');
  await teacher.type('#shortAnswer', 'القاهرة');
  await teacher.click('#startQuiz');
  await sleep(900);

  const shortVisible = await student.$eval('#shortAnswerBox', (el) => !el.hidden);
  check('short answer box appears for the student', shortVisible);
  await student.type('#shortAnswerInput', 'القاهرة');
  await student.click('#sendShortAnswer');
  await sleep(700);

  const detail = await teacher.$eval('#detailBox', (el) => el.textContent.trim());
  check('teacher sees the typed answer', detail.includes('القاهرة'), detail);

  await teacher.click('#revealQuiz');
  await sleep(800);
  const feedback = await student.$eval('#quizFeedback', (el) => el.textContent.trim());
  check('student is told the short answer is correct', feedback.includes('صحيحة'), feedback);

  const history = await teacher.$eval('#historyBox', (el) => el.textContent.trim());
  check('lesson history lists both questions with percentages', history.includes('عاصمة مصر') && history.includes('٪'), history.slice(0, 80));

  // ---- استيراد بنك أسئلة من ملف ----
  const bankFile = '/tmp/bank-test.json';
  fs.writeFileSync(bankFile, JSON.stringify([
    { text: 'سؤال مستورد ١', options: ['أ', 'ب'], correct: 0 },
    { text: 'سؤال مستورد ٢', options: ['ج', 'د'], correct: 1 }
  ]));
  const input = await teacher.$('#bankFile');
  await input.uploadFile(bankFile);
  await sleep(900);
  const bankRows = await teacher.$$eval('#bankList .attendee', (els) => els.length);
  check('question bank imports from a JSON file', bankRows === 2, 'rows=' + bankRows);

  await b1.close(); await b2.close();
  const failed = results.filter((r) => !r).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' type checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(1); });
