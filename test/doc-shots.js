const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);
  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // رسم على السبورة
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.3);
  await t.mouse.down();
  for (let i = 0; i <= 24; i++) { await t.mouse.move(box.x + box.w * (0.2 + 0.5 * i / 24), box.y + box.h * (0.3 + 0.25 * Math.sin(i / 24 * Math.PI))); await sleep(10); }
  await t.mouse.up();
  await sleep(600);
  await t.screenshot({ path: '/downloads/doc-board.png' });

  // كويز + تقرير
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'ما ناتج ٧ × ٨؟';
    const opts = document.querySelectorAll('.opt');
    opts[0].value = '٥٤'; opts[1].value = '٥٦'; opts[2].value = '٦٤'; opts[3].value = '٥٨';
    document.getElementById('correctIndex').value = '1';
    document.getElementById('startQuiz').click();
  });
  await sleep(1200);
  await s.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  await sleep(300);
  await s.screenshot({ path: '/downloads/doc-student-quiz.png' });
  await s.evaluate(() => document.querySelectorAll('#quizOptions .option')[1].click());
  await sleep(600);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(900);
  await t.screenshot({ path: '/downloads/doc-report.png', fullPage: true });

  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(400);
  await t.screenshot({ path: '/downloads/doc-attendance.png' });

  await b.close();
  console.log('shots done');
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
