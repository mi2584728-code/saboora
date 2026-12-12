// اختبار مزايا الحصة: إشعار الدخول، عدّاد المتصلين، رفع الإيد، بنك الأسئلة، التصويت السريع، اختيار طالب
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
  const dialogs = [];
  teacher.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });

  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('خالد'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // إشعار الدخول
  const toast = await teacher.$eval('#statusBox', (el) => ({ text: el.textContent.trim(), hidden: el.hidden }));
  check('teacher gets a join notice', !toast.hidden && toast.text.includes('خالد'), JSON.stringify(toast));

  // عدّاد المتصلين
  const online = await teacher.$eval('#onlineLine', (el) => el.textContent.trim());
  check('online counter shows 1', online.includes('1'), online);

  // رفع الإيد
  await student.click('#raiseHand');
  await sleep(800);
  const raised = await teacher.$eval('#raisedBox', (el) => ({ text: el.textContent.trim(), hidden: el.hidden }));
  check('raised hand appears on the teacher screen', !raised.hidden && raised.text.includes('خالد'), JSON.stringify(raised));

  // اختيار طالب عشوائي
  await teacher.click('.tab[data-panel="attendPanel"]');
  await teacher.click('#pickStudent');
  await sleep(600);
  check('random student picker names a student', dialogs.some((d) => d.includes('خالد')), JSON.stringify(dialogs));

  // بنك الأسئلة: حفظ ثم تحميل
  await teacher.click('.tab[data-panel="quizPanel"]');
  await teacher.type('#qText', 'ما عاصمة مصر؟');
  await teacher.type('.opt[data-index="0"]', 'الإسكندرية');
  await teacher.type('.opt[data-index="1"]', 'القاهرة');
  await teacher.select('#correctIndex', '1');
  await teacher.click('#saveToBank');
  await sleep(400);
  const bankCount = await teacher.$$eval('#bankList .attendee', (els) => els.length);
  check('question saved to the bank', bankCount === 1, 'rows=' + bankCount);
  await teacher.evaluate(() => { document.getElementById('qText').value = ''; document.querySelectorAll('.opt').forEach((i) => { i.value = ''; }); });
  await teacher.click('#bankList .attendee .tool-btn');
  await sleep(400);
  const loaded = await teacher.$eval('#qText', (el) => el.value.trim());
  check('question loads back from the bank', loaded.includes('عاصمة'), loaded);

  // التصويت السريع
  await teacher.click('#quickPoll');
  await sleep(900);
  const poll = await student.evaluate(() => ({
    visible: !document.getElementById('quizCard').hidden,
    text: document.getElementById('quizQuestion').textContent.trim(),
    options: document.querySelectorAll('#quizOptions .option').length
  }));
  check('quick poll reaches the student with two options', poll.visible && poll.options === 2, JSON.stringify(poll));

  await b1.close(); await b2.close();
  const failed = results.filter((r) => !r).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' class checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(1); });
