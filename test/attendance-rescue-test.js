// اختبار استرجاع الحضور من جهاز الطالب بعد إعادة تشغيل السيرفر
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, x) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (x ? ' :: ' + x : ''));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 900 }
  });

  // غرفة جديدة + طالب بيحفظ سجل حضور على جهازه
  const code = 'ATT' + Math.floor(Math.random() * 900 + 100);
  const teacher = await browser.newPage();
  teacher.on('dialog', async (d) => { await d.accept(); });
  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(2500);

  const student = await browser.newPage();
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سلمى'), { waitUntil: 'domcontentloaded' });
  await sleep(2500);

  const log = await student.evaluate((c) => {
    const raw = localStorage.getItem('attendanceLog:' + c);
    return raw ? JSON.parse(raw) : null;
  }, code);
  check('الطالب بيحفظ سجل حضور على جهازه', Boolean(log && log.name), JSON.stringify(log || {}).slice(0, 80));

  // نحاكي إعادة تشغيل السيرفر: نطلب من الطالب يبعت سجله تاني لسيرفر مفيهوش بيانات
  // (بنستخدم غرفة جديدة بنفس الكود من غير ما نمر على المعلم)
  const room2 = 'RST' + Math.floor(Math.random() * 900 + 100);
  const fresh = await browser.newPage();
  const freshLog = { name: 'كريم', joinedAt: Date.now() - 600000, points: 5, answers: 3 };
  await fresh.evaluateOnNewDocument((c, l) => {
    localStorage.setItem('attendanceLog:' + c, JSON.stringify(l));
  }, room2, freshLog);
  await fresh.goto(BASE + '/student.html?code=' + room2 + '&name=' + encodeURIComponent('كريم'), { waitUntil: 'domcontentloaded' });
  await sleep(2000);

  // المعلم بيفتح نفس الكود → الغرفة بترجع، والطالب بيرجّع حضوره
  const t2 = await browser.newPage();
  t2.on('dialog', async (d) => { await d.accept(); });
  await t2.goto(BASE + '/teacher.html?code=' + room2, { waitUntil: 'domcontentloaded' });
  await sleep(3500);
  const attendance = await t2.evaluate(() => {
    const rows = [...document.querySelectorAll('#attendanceList .attendee')].map((el) => el.textContent);
    return { rows, count: document.getElementById('attendCount').textContent };
  });
  check('الطالب رجع في كشف الحضور بعد إعادة التشغيل', /كريم/.test(attendance.rows.join(' ')), attendance.rows.join(' | ').slice(0, 100));

  await browser.close();
})();
