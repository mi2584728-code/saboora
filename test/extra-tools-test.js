// اختبار أدوات الزيادة: إحصاءات، SVG، إعدادات، عدّاد، بروجيكتور، مؤشر الإجابة،
// حد الإجابات، خروج مؤقت، جودة الاتصال
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (label, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' :: ' + extra : ''));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 900 }
  });

  const codeRes = await fetch(BASE + '/api/rooms', { method: 'POST' });
  const room = await codeRes.json();
  const code = room.code;

  const teacher = await browser.newPage();
  teacher.on('pageerror', (e) => console.log('TEACHER ERROR', String(e).slice(0, 160)));
  // أي alert/confirm في الصفحة بيوقف الاختبار لو ماتعاملناش معاه
  teacher.on('dialog', async (dialog) => { await dialog.dismiss(); });
  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);

  const s1 = await browser.newPage();
  s1.on('pageerror', (e) => console.log('S1 ERROR', String(e).slice(0, 160)));
  s1.on('dialog', async (dialog) => { await dialog.dismiss(); });
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سلمى'), { waitUntil: 'networkidle2' });
  const s2 = await browser.newPage();
  s2.on('dialog', async (dialog) => { await dialog.dismiss(); });
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('كريم'), { waitUntil: 'networkidle2' });
  await sleep(2000);

  // (472) إعدادات المعلم بتتحفظ
  const prefs = await teacher.evaluate(() => {
    const swatch = document.querySelector('.swatch[data-color="#dc2626"]');
    swatch.click();
    const saved = JSON.parse(localStorage.getItem('teacherPrefs') || '{}');
    return saved.color;
  });
  check('إعدادات المعلم اتحفظت', prefs === '#dc2626', prefs);

  // (462) تصدير SVG
  const svg = await teacher.evaluate(() => {
    board.addItem({ id: 'x1', kind: 'stroke', points: [[0.1, 0.1], [0.2, 0.2]], color: '#000', width: 0.003 });
    return boardToSvg();
  });
  check('تصدير SVG فيه عناصر', /<svg/.test(svg) && /<polyline/.test(svg), svg.length + ' حرف');

  // (473) عدّاد «استعد» قبل السؤال
  await teacher.evaluate(() => {
    document.getElementById('readyToggle').checked = true;
    document.getElementById('qText').value = 'سؤال العدّاد';
    const opts = [...document.querySelectorAll('#optionsList .opt')];
    opts[0].value = 'أ'; opts[1].value = 'ب';
  });
  await teacher.evaluate(() => document.getElementById('startQuiz').click());
  await sleep(600);
  const countdownVisible = await teacher.evaluate(() => !document.getElementById('readyCountdown').hidden);
  check('عدّاد «استعد» ظهر قبل السؤال', countdownVisible === true, String(countdownVisible));
  await sleep(3200);
  const quizOnStudent = await s1.evaluate(() => (document.getElementById('quizQuestion') || {}).textContent || '');
  check('السؤال وصل بعد العدّاد', /العدّاد/.test(quizOnStudent), quizOnStudent);

  // (480) مؤشر «بيجاوب دلوقتي»
  await s1.evaluate(() => document.querySelectorAll('#quizOptions .option, #quizOptions button')[0].click());
  await sleep(1200);
  const answering = await teacher.evaluate(() => {
    const box = document.getElementById('answeringBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('مؤشر «بيجاوب دلوقتي» ظهر للمعلم', answering.hidden === false && /سلمى/.test(answering.text), answering.text);

  // (461) إحصاءات الحصة
  const stats = await teacher.evaluate(() => {
    renderSessionStats();
    const box = document.getElementById('sessionStatsBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('إحصاءات الحصة ظهرت', stats.hidden === false && /الطلاب/.test(stats.text), stats.text.slice(0, 90));

  // (479) وضع البروجيكتور
  const projector = await teacher.evaluate(() => {
    toggleProjector();
    const box = document.getElementById('projectorBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('وضع البروجيكتور بيعرض السؤال كبير', projector.hidden === false && /العدّاد/.test(projector.text), projector.text.slice(0, 60));
  await teacher.evaluate(() => toggleProjector());

  // (474) أعد السؤال بنفس الترتيب
  await teacher.evaluate(() => document.getElementById('reaskSameBtn').click());
  await sleep(1200);
  const reasked = await s2.evaluate(() => (document.getElementById('quizQuestion') || {}).textContent || '');
  check('إعادة السؤال بنفس الترتيب وصلت', /العدّاد/.test(reasked), reasked);

  // (490) نسخ نص السؤال على السبورة
  const boardText = await teacher.evaluate(() => {
    const before = board.items.length;
    questionToBoard();
    return { before, after: board.items.length, last: board.items[board.items.length - 1] };
  });
  check('نص السؤال اتحط على السبورة', boardText.after === boardText.before + 1 && boardText.last.kind === 'text', JSON.stringify(boardText.last && boardText.last.kind));

  // (496) خروج مؤقت
  await s2.evaluate(() => document.getElementById('tempLeave').click());
  await sleep(1200);
  const awayState = await teacher.evaluate(() => {
    const list = [...document.querySelectorAll('#attendanceList .attendee')].map((el) => el.textContent);
    return list.join(' | ');
  });
  const awayBtn = await s2.evaluate(() => document.getElementById('tempLeave').textContent);
  check('زر الخروج المؤقت اتغيّر عند الطالب', /رجعت/.test(awayBtn), awayBtn);

  // (498) جودة الاتصال
  await teacher.evaluate(() => document.getElementById('qualityBtn').click());
  await sleep(1200);
  const quality = await teacher.evaluate(() => {
    const box = document.getElementById('qualityBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('جودة الاتصال ظهرت للمعلم', quality.hidden === false && /سلمى|كريم/.test(quality.text), quality.text.slice(0, 80));

  // (492) الخيارات قابلة للسحب
  const sortable = await teacher.evaluate(() => document.getElementById('optionsList').dataset.sortable === '1');
  check('الخيارات قابلة لإعادة الترتيب بالسحب', sortable === true, String(sortable));

  // ---------- (494) حد الإجابات + (463) وضع الامتحان في غرفة نضيفة ----------
  const room2 = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const t2 = await browser.newPage();
  t2.on('dialog', async (dialog) => { await dialog.dismiss(); });
  await t2.goto(BASE + '/teacher.html?code=' + room2.code, { waitUntil: 'networkidle2' });
  const a1 = await browser.newPage();
  await a1.goto(BASE + '/student.html?code=' + room2.code + '&name=' + encodeURIComponent('نور'), { waitUntil: 'networkidle2' });
  const a2 = await browser.newPage();
  await a2.goto(BASE + '/student.html?code=' + room2.code + '&name=' + encodeURIComponent('هاني'), { waitUntil: 'networkidle2' });
  await sleep(2200);

  await t2.evaluate(() => {
    document.getElementById('qText').value = 'سؤال الحد';
    const opts = [...document.querySelectorAll('#optionsList .opt')];
    opts[0].value = 'أ'; opts[1].value = 'ب';
    document.getElementById('maxAnswers').value = '1';
    document.getElementById('startQuiz').click();
  });
  await sleep(2000);
  await a1.evaluate(() => document.querySelectorAll('#quizOptions button')[0].click());
  await sleep(800);
  await a2.evaluate(() => document.querySelectorAll('#quizOptions button')[0].click());
  await sleep(1200);
  const capped = await t2.evaluate(() => document.getElementById('answeredLine').textContent);
  check('حد الإجابات اشتغل (إجابة واحدة بس)', /أجاب 1 من/.test(capped), capped);

  await t2.evaluate(() => {
    document.getElementById('endQuiz').click();
    document.getElementById('startQuiz').disabled = false;
    document.getElementById('maxAnswers').value = '0';
    document.getElementById('examToggle').checked = true;
    // بعد إنهاء السؤال الفورم بيتفضى، فبنكتبه من جديد
    document.getElementById('qText').value = 'سؤال امتحان';
    const opts = [...document.querySelectorAll('#optionsList .opt')];
    opts[0].value = 'أ'; opts[1].value = 'ب';
    document.getElementById('startQuiz').click();
  });
  await sleep(2200);
  const examUi = await a1.evaluate(() => {
    const note = document.getElementById('examNote');
    return { shown: note ? !note.hidden : false, text: note ? note.textContent : '' };
  });
  check('وضع الامتحان ظاهر للطالب', examUi.shown === true && /امتحان/.test(examUi.text), examUi.text);

  await browser.close();
})();
