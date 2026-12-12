const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4400';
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
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('ياسمين'), { waitUntil: 'domcontentloaded' });
  await sleep(1600);

  // قطع الشبكة → وضع القراءة فقط
  await s.setOfflineMode(true);
  await sleep(6000);
  const bar = await s.evaluate(() => { const el = document.getElementById('readOnlyBar'); return el ? { hidden: el.hidden, text: el.textContent } : null; });
  check('offline shows a read-only bar', bar && !bar.hidden && bar.text.includes('قراءة فقط'), JSON.stringify(bar));
  await s.setOfflineMode(false);
  await sleep(5000);
  const bar2 = await s.evaluate(() => { const el = document.getElementById('readOnlyBar'); return el ? el.hidden : true; });
  check('bar disappears when the connection returns', bar2 === true, String(bar2));

  // ملخص الطالب بعد إنهاء السؤال
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'سؤال للملخص';
    document.querySelectorAll('.opt').forEach((o, i) => { o.value = 'خيار ' + (i + 1); });
    document.getElementById('startQuiz').click();
  });
  await sleep(1200);
  await s.evaluate(() => { document.querySelector('.tab[data-panel="quizPanel"]').click(); });
  await sleep(300);
  await s.evaluate(() => document.querySelectorAll('#quizOptions .option')[0].click());
  await sleep(700);
  await t.evaluate(() => document.getElementById('endQuiz').click());
  await sleep(900);
  const summary = await s.evaluate(() => document.getElementById('statusBox').textContent.trim());
  check('student gets a personal quiz summary', summary.includes('ملخصك'), summary);
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
