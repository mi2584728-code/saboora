const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4800';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1600);
  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('مريم'), { waitUntil: 'domcontentloaded' });
  await sleep(1600);

  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'سؤال صعب';
    document.querySelectorAll('.opt').forEach((o, i) => { o.value = 'خيار ' + (i + 1); });
    document.getElementById('startQuiz').click();
  });
  await sleep(1200);
  await s.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  await sleep(300);
  await s.evaluate(() => document.querySelectorAll('#quizOptions .option')[2].click()); // إجابة غلط
  await sleep(600);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(900);

  const report = await t.evaluate(() => document.getElementById('reportBox').textContent);
  check('session report lists the student score', report.includes('مريم') && report.includes('0 / 1'), report.slice(0, 80));
  check('report names the hardest question and average time', report.includes('أصعب سؤال') && report.includes('ثانية'), report.slice(-60));
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
