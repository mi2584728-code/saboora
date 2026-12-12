// اختبار الإعلان للمعلم، كتم الطالب، وطرده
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
  teacher.on('dialog', async (d) => d.accept()); // نقبل تأكيد الطرد

  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('ريم'), { waitUntil: 'networkidle2' });
  await sleep(1200);

  // ---- إعلان ----
  await teacher.type('#announceText', 'الواجب صفحة ٤٢');
  await teacher.click('#sendAnnounce');
  await sleep(700);
  const banner = await student.$eval('#announceBox', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('announcement appears on the student screen', !banner.hidden && banner.text.includes('٤٢'), JSON.stringify(banner));

  // ---- كتم ----
  await teacher.click('.tab[data-panel="attendPanel"]');
  await sleep(300);
  await teacher.evaluate(() => {
    const btn = [...document.querySelectorAll('#attendanceList .tool-btn')].find((b) => b.textContent.trim() === 'كتم');
    btn.click();
  });
  await sleep(700);
  const mutedNote = await teacher.$eval('#attendanceList', (el) => el.textContent.includes('مكتوم'));
  check('teacher can mute a student', mutedNote);

  // الطالب المكتوم مايقدرش يجاوب
  await teacher.click('.tab[data-panel="quizPanel"]');
  await teacher.type('#qText', 'هل الكتم شغال؟');
  await teacher.type('.opt[data-index="0"]', 'نعم');
  await teacher.type('.opt[data-index="1"]', 'لا');
  await teacher.click('#startQuiz');
  await sleep(800);
  await student.click('.tab[data-panel="quizPanel"]');
  await sleep(300);
  await student.click('#quizOptions .option[data-index="0"]');
  await sleep(700);
  const answered = await teacher.$eval('#answeredLine', (el) => el.textContent.trim());
  check('muted student cannot answer the quiz', answered.includes('لم يجب'), answered);

  // ---- طرد ----
  await teacher.click('.tab[data-panel="attendPanel"]');
  await sleep(300);
  await teacher.evaluate(() => {
    const btn = [...document.querySelectorAll('#attendanceList .tool-btn')].find((b) => b.textContent.trim() === 'طرد');
    btn.click();
  });
  await sleep(1200);
  const remaining = await teacher.$eval('#attendanceList', (el) => el.textContent.trim());
  check('kicked student is removed from attendance', !remaining.includes('ريم'), remaining.slice(0, 60));
  const kickedMsg = await student.$eval('#errorBox', (el) => ({ hidden: el.hidden, text: el.textContent.trim() }));
  check('student sees they were removed', !kickedMsg.hidden && kickedMsg.text.includes('أخرجك'), JSON.stringify(kickedMsg));

  await b1.close(); await b2.close();
  const failed = results.filter((r) => !r).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' manage checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(1); });
