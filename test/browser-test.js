// اختبار حقيقي بمتصفحين منفصلين (كروم) للمعلم والطالب
const puppeteer = require('puppeteer-core');
const path = require('path');

const CHROME = '/usr/bin/google-chrome';
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const SHOTS = process.env.SHOTS || '/downloads';
const PREFIX = process.env.PREFIX || 'saboora';

const results = [];
function check(label, ok, extra) {
  results.push({ label, ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' :: ' + extra : ''));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(viewport) {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
    defaultViewport: viewport
  });
}

// عدد البكسلات غير البيضاء في كانفس السبورة (دليل أن الرسم وصل فعلًا)
const paintedPixels = () => {
  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const opaque = data[i + 3] > 200;
    const notWhite = data[i] < 240 || data[i + 1] < 240 || data[i + 2] < 240;
    if (opaque && notWhite) count++;
  }
  return count;
};

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  console.log('room code:', code);

  const teacherBrowser = await launch({ width: 1280, height: 900 });
  const studentBrowser = await launch({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  const teacher = await teacherBrowser.newPage();
  const student = await studentBrowser.newPage();

  // ---- المعلم يفتح غرفته ----
  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await teacher.waitForFunction(() => document.getElementById('codeChip').textContent.trim().length === 5);
  check('teacher page shows the room code', true);

  // ---- الطالب يدخل من الصفحة الرئيسية بالكود والاسم ----
  await student.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await student.type('#code', code);
  await student.type('#name', 'سارة أحمد');
  await student.click('#joinRoom');
  await student.waitForFunction(
    () => location.pathname.endsWith('student.html') &&
          document.getElementById('studentName').textContent.includes('سارة'),
    { timeout: 15000 }
  );
  check('student joined with code and name', true);

  await teacher.waitForFunction(
    () => document.querySelectorAll('#attendanceList .attendee').length === 1,
    { timeout: 8000 }
  );
  const attendName = await teacher.$eval('#attendanceList .attendee', (el) => el.textContent.trim());
  check('teacher attendance list shows the student', attendName.includes('سارة'), attendName);

  // ---- المعلم يرسم على السبورة ----
  // لازم ننزل بالسبورة في الشاشة الأول، وإلا الإحداثيات تطلع برة الشاشة والرسم ما يوصلش
  await teacher.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(400);
  const box = await teacher.$eval('#board', (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  await teacher.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await teacher.mouse.down();
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    await teacher.mouse.move(
      box.x + box.width * (0.2 + 0.55 * t),
      box.y + box.height * (0.3 + 0.35 * Math.sin(t * Math.PI))
    );
    await sleep(12);
  }
  await teacher.mouse.up();
  await sleep(600);

  const teacherPixels = await teacher.evaluate(paintedPixels);
  const studentPixels = await student.evaluate(paintedPixels);
  check('teacher canvas has the drawn stroke', teacherPixels > 300, 'pixels=' + teacherPixels);
  check('the stroke reached the student canvas live', studentPixels > 300, 'pixels=' + studentPixels);

  // ---- الكويز: المعلم يرسل سؤالًا ----
  await teacher.click('.tab[data-panel="quizPanel"]');
  await teacher.type('#qText', 'ما ناتج ٧ × ٨؟');
  await teacher.type('.opt[data-index="0"]', '٥٤');
  await teacher.type('.opt[data-index="1"]', '٥٦');
  await teacher.type('.opt[data-index="2"]', '٦٤');
  await teacher.type('.opt[data-index="3"]', '٥٨');
  await teacher.select('#correctIndex', '1');
  await teacher.click('#startQuiz');
  await sleep(800);

  // ---- الطالب يرى السؤال ويجيب ----
  await student.click('.tab[data-panel="quizPanel"]');
  await student.waitForFunction(() => !document.getElementById('quizCard').hidden, { timeout: 8000 });
  const questionText = await student.$eval('#quizQuestion', (el) => el.textContent.trim());
  check('question appears on the student phone', questionText.includes('٧ × ٨'), questionText);
  const optionCount = await student.$$eval('#quizOptions .option', (els) => els.length);
  check('student sees all four options', optionCount === 4, 'options=' + optionCount);

  await student.click('#quizOptions .option[data-index="1"]');
  await sleep(700);
  const feedback = await student.$eval('#quizFeedback', (el) => el.textContent.trim());
  check('student gets confirmation after answering', feedback.includes('تم إرسال'), feedback);

  await teacher.waitForFunction(
    () => document.getElementById('answeredLine').textContent.includes('أجاب 1'),
    { timeout: 8000 }
  );
  const bars = await teacher.$$eval('#bars .bar-label', (els) => els.map((e) => e.textContent.trim()));
  check('teacher sees the live count per choice', bars[1].includes('1'), JSON.stringify(bars));

  // ---- صور المعلم ----
  await teacher.click('.tab[data-panel="boardPanel"]');
  await sleep(400);
  await teacher.screenshot({ path: path.join(SHOTS, PREFIX + '-teacher-board.png') });

  await teacher.click('.tab[data-panel="quizPanel"]');
  await sleep(400);
  await teacher.screenshot({ path: path.join(SHOTS, PREFIX + '-teacher-quiz.png'), fullPage: true });

  await teacher.click('.tab[data-panel="attendPanel"]');
  await sleep(400);
  await teacher.screenshot({ path: path.join(SHOTS, PREFIX + '-teacher-attendance.png'), fullPage: true });

  // ---- الطالب: صورة السؤال ثم كشف الإجابة ----
  await student.screenshot({ path: path.join(SHOTS, PREFIX + '-student-quiz.png') });

  await teacher.click('.tab[data-panel="quizPanel"]');
  await teacher.click('#revealQuiz');
  await sleep(700);
  const revealFeedback = await student.$eval('#quizFeedback', (el) => el.textContent.trim());
  check('student is told the answer was correct after reveal', revealFeedback.includes('صحيحة'), revealFeedback);
  await student.screenshot({ path: path.join(SHOTS, PREFIX + '-student-reveal.png') });

  // ---- السماح للطالب بالرسم: يرسم فيظهر عند المعلم ----
  await teacher.click('.tab[data-panel="boardPanel"]');
  await sleep(300);
  const before = await teacher.evaluate(paintedPixels);
  await teacher.click('#allowDraw');
  await sleep(800);
  console.log('DEBUG checkbox:', await teacher.$eval('#allowDraw', (el) => el.checked),
    'student allowDraw:', await student.evaluate(() => (typeof allowDraw !== 'undefined' ? allowDraw : 'undefined')),
    'teacher strokes:', await teacher.evaluate(() => board.items.length),
    'ink before:', before);
  await student.click('.tab[data-panel="boardPanel"]');
  await sleep(500);
  const studentBox = await student.$eval('#board', (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  await student.mouse.move(studentBox.x + studentBox.width * 0.3, studentBox.y + studentBox.height * 0.45);
  await student.mouse.down();
  for (let i = 0; i <= 12; i++) {
    await student.mouse.move(
      studentBox.x + studentBox.width * (0.3 + 0.35 * i / 12),
      studentBox.y + studentBox.height * (0.45 + 0.2 * i / 12)
    );
    await sleep(15);
  }
  await student.mouse.up();
  await sleep(800);
  const after = await teacher.evaluate(paintedPixels);
  console.log('DEBUG teacher strokes after:', await teacher.evaluate(() => board.items.length), 'ink after:', after);
  check('student can draw on the teacher board after permission', after > before, before + ' -> ' + after);
  await teacher.screenshot({ path: path.join(SHOTS, PREFIX + '-teacher-board-student-drawing.png') });

  await teacherBrowser.close();
  await studentBrowser.close();

  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' browser checks passed');
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((err) => { console.error('ERROR', err.stack); process.exit(1); });
