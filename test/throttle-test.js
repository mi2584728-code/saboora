// اختبار شبكة بطيئة فعلًا (مش أوفلاين): ٢٠٠ كيلوبايت/ثانية → الإجابة توصل في أقل من ١٥ ثانية،
// وشبكة أبطأ بكتير → الإجابة تفضل محفوظة والطالب يشوف إنها ما اتبعتتش.
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, x) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (x ? ' :: ' + x : ''));

async function setup(browser, code) {
  const t = await browser.newPage();
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  const s = await browser.newPage();
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سلمى'), { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  return { t, s };
}

async function sendQuestion(t) {
  await t.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  await sleep(400);
  await t.evaluate(() => {
    document.getElementById('qText').value = 'سؤال الشبكة البطيئة';
    const o = [...document.querySelectorAll('#optionsList .opt')];
    o[0].value = 'أ'; o[1].value = 'ب';
    document.getElementById('startQuiz').disabled = false;
    document.getElementById('startQuiz').click();
  });
  await sleep(2000);
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true }
  });

  // ---------- ١) شبكة بطيئة ٢٠٠ كيلوبايت ----------
  const room1 = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const { t: t1, s: s1 } = await setup(browser, room1.code);
  await sendQuestion(t1);
  const cdp1 = await s1.target().createCDPSession();
  await cdp1.send('Network.enable');
  await cdp1.send('Network.emulateNetworkConditions', {
    offline: false, latency: 400, downloadThroughput: 200 * 1024, uploadThroughput: 200 * 1024
  });
  await sleep(300);
  const started = Date.now();
  await s1.evaluate(() => { const btn = document.querySelectorAll('#quizOptions button')[0]; if (btn) btn.click(); });
  let arrived = false;
  for (let i = 0; i < 15; i++) {
    await sleep(1000);
    const line = await t1.evaluate(() => document.getElementById('answeredLine').textContent);
    if (/أجاب 1/.test(line)) { arrived = true; break; }
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  check('شبكة ٢٠٠ كيلوبايت: الإجابة وصلت في أقل من ١٥ ثانية', arrived && seconds < 15, seconds + ' ثانية');
  const badge1 = await s1.evaluate(() => (document.getElementById('sendBadge') || {}).textContent || '');
  check('الطالب شاف تأكيد الوصول', /وصلت/.test(badge1), badge1);
  await cdp1.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // ---------- ٢) شبكة أبطأ بكتير (٢ كيلوبايت/ثانية) ----------
  // النتيجة الحقيقية: رسالة الإجابة صغيرة (~٥٠ بايت) فبتمشي حتى على خط بطيء جدًا،
  // والحالة اللي فيها «محفوظة مش اتبعتت» بتحصل لما الاتصال يقطع خالص (اختبار weak-network).
  const room2 = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const { t: t2, s: s2 } = await setup(browser, room2.code);
  await sendQuestion(t2);
  const cdp2 = await s2.target().createCDPSession();
  await cdp2.send('Network.enable');
  await cdp2.send('Network.emulateNetworkConditions', {
    offline: false, latency: 3000, downloadThroughput: 2 * 1024, uploadThroughput: 2 * 1024
  });
  await sleep(300);
  await s2.evaluate(() => { const btn = document.querySelectorAll('#quizOptions button')[0]; if (btn) btn.click(); });
  let slowArrived = false;
  for (let i = 0; i < 15; i++) {
    await sleep(1000);
    const line = await t2.evaluate(() => document.getElementById('answeredLine').textContent);
    if (/أجاب 1/.test(line)) { slowArrived = true; break; }
  }
  check('شبكة ٢ كيلوبايت: الإجابة الصغيرة بتوصل برضه في أقل من ١٥ ثانية', slowArrived === true, String(slowArrived));

  // ---------- ٣) قطع كامل: لازم تبقى محفوظة والطالب يشوفها ----------
  const room3 = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const { t: t3, s: s3 } = await setup(browser, room3.code);
  await sendQuestion(t3);
  const cdp3 = await s3.target().createCDPSession();
  await cdp3.send('Network.enable');
  await cdp3.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await sleep(300);
  await s3.evaluate(() => { const btn = document.querySelectorAll('#quizOptions button')[0]; if (btn) btn.click(); });
  await sleep(1500);
  const cut = await s3.evaluate((code) => ({
    badge: (document.getElementById('sendBadge') || {}).textContent || '',
    pending: JSON.parse(localStorage.getItem('pendingAnswers:' + code) || '[]').length
  }), room3.code);
  check('قطع كامل: الإجابة محفوظة والطالب شايف حالتها', cut.pending >= 1 && cut.badge.length > 0, JSON.stringify(cut));
  await cdp3.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  let back = false;
  for (let i = 0; i < 12; i++) {
    await sleep(1000);
    const line = await t3.evaluate(() => document.getElementById('answeredLine').textContent);
    if (/أجاب 1/.test(line)) { back = true; break; }
  }
  check('بعد رجوع الشبكة الإجابة المحفوظة اتبعتت لوحدها', back === true, String(back));

  await browser.close();
})();
