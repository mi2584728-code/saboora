// اختبار: منع تكرار الأسماء، الإجابة بالكيبورد، وعلامات صح/غلط النصية، وaria-live
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);

  // طالبين بنفس الاسم
  const b1 = await launch({ width: 390, height: 844 });
  const s1 = await b1.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1200);
  const b2 = await launch({ width: 390, height: 844 });
  const s2 = await b2.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  const name1 = await s1.evaluate(() => document.getElementById('studentName').textContent);
  const name2 = await s2.evaluate(() => document.getElementById('studentName').textContent);
  check('الاسم الأول زي ما هو', name1 === 'سارة', name1);
  check('الاسم المكرر بقى مميز', name2 !== 'سارة' && name2.includes('سارة'), name2);
  const list = await t.evaluate(() => document.getElementById('attendanceList').textContent);
  check('قائمة الحضور فيها الاسمين', list.includes('سارة') && list.includes('(2)'), list.slice(0, 60));

  // سؤال: الإجابة بالكيبورد
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '٣ + ٣ = ؟';
    const opts = document.querySelectorAll('.opt');
    opts[0].value = '٦'; opts[1].value = '٧'; opts[2].value = '٨'; opts[3].value = '٩';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1400);
  const live = await s1.evaluate(() => document.getElementById('liveAnnounce').textContent);
  check('aria-live بيعلن السؤال الجديد', live.includes('سؤال جديد'), live);
  check('aria-live عنده aria-live=polite', await s1.evaluate(() => document.getElementById('liveAnnounce').getAttribute('aria-live') === 'polite'));

  // نجاوب بالكيبورد: نفتح تبويب الكويز عند الطالب الأول، وبعدها نركّز على الخيار الغلط ونضغط Enter
  await s1.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  await sleep(400);
  await s1.evaluate(() => document.querySelectorAll('#quizOptions .option')[1].focus());
  await s1.keyboard.press('Enter');
  await sleep(1000);
  const answered = await s1.evaluate(() => document.getElementById('quizFeedback').textContent + document.getElementById('statusBox').textContent);
  check('الإجابة بالكيبورد اشتغلت', answered.includes('تم إرسال إجابتك'), answered.slice(0, 60));

  // بعد الكشف: علامة نصية مش لون بس
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(900);
  const labels = await s1.evaluate(() => [...document.querySelectorAll('#quizOptions .option')].map((b) => b.textContent));
  check('الإجابة الصح عليها ✓', labels.some((l) => l.startsWith('✓')), JSON.stringify(labels));
  check('الإجابة الغلط عليها ✗', labels.some((l) => l.startsWith('✗')), JSON.stringify(labels));

  await bt.close(); await b1.close(); await b2.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
