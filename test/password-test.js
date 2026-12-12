// اختبار كلمة سر الغرفة وسجل محاولات الدخول
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4000';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1800);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('roomPassword').value = '1234';
    document.getElementById('savePassword').click();
  });
  await sleep(700);

  // طالب بدون كلمة سر
  const s1 = await b.newPage();
  await s1.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('هاني'), { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  const err1 = await s1.evaluate(() => ({ hidden: document.getElementById('errorBox').hidden, text: document.getElementById('errorBox').textContent.trim() }));
  check('student without the password is refused', !err1.hidden && err1.text.includes('كلمة سر'), JSON.stringify(err1));

  // طالب بكلمة السر
  const s2 = await b.newPage();
  await s2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('هند') + '&pass=1234', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  const err2 = await s2.evaluate(() => document.getElementById('errorBox').hidden);
  const rows = await t.evaluate(() => document.querySelectorAll('#attendanceList .attendee').length);
  check('student with the right password joins', err2 === true && rows === 1, 'errHidden=' + err2 + ' rows=' + rows);

  // سجل محاولات كود غلط
  const s3 = await b.newPage();
  await s3.goto(BASE + '/student.html?code=ZZZZZ&name=' + encodeURIComponent('مجهول'), { waitUntil: 'domcontentloaded' });
  await sleep(1200);
  await t.evaluate(() => document.getElementById('showAttempts').click());
  await sleep(700);
  const box = await t.evaluate(() => ({ hidden: document.getElementById('attemptsBox').hidden, text: document.getElementById('attemptsBox').textContent }));
  check('wrong-code attempts are logged for the teacher', !box.hidden && box.text.includes('ZZZZZ'), box.text.slice(0, 60));
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
