// ياخد صور حقيقية من الموقع الشغال لملف README
// متصفحين منفصلين (واحد للمعلم وواحد للطالب) لأن نافذتين بمقاسين مختلفين في متصفح واحد بتفصل
const puppeteer = require('puppeteer-core');
const CHROME = '/usr/bin/google-chrome';
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(viewport) {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
    defaultViewport: viewport
  });
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  console.log('code', code);

  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);

  const bs = await launch({ width: 390, height: 844 });
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) السبورة: المعلم بيرسم منحنى، والطالب بيرسم خط بلونه
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.18, box.y + box.h * 0.35);
  await t.mouse.down();
  for (let i = 0; i <= 24; i++) {
    await t.mouse.move(box.x + box.w * (0.18 + 0.45 * i / 24), box.y + box.h * (0.35 - 0.18 * Math.sin(i / 24 * Math.PI)));
    await sleep(12);
  }
  await t.mouse.up();
  await sleep(500);

  // نسمح للطالب يرسم قبل ما ناخد الصورة
  await t.evaluate(() => { const c = document.getElementById('allowDraw'); if (!c.checked) c.click(); });
  await sleep(500);
  await s.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const sbox = await s.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await s.mouse.move(sbox.x + sbox.w * 0.3, sbox.y + sbox.h * 0.65);
  await s.mouse.down();
  for (let i = 0; i <= 12; i++) { await s.mouse.move(sbox.x + sbox.w * (0.3 + 0.4 * i / 12), sbox.y + sbox.h * 0.65); await sleep(12); }
  await s.mouse.up();
  await sleep(600);
  const boardPanel = await t.$('#boardPanel');
  await boardPanel.screenshot({ path: '/downloads/doc-board.png' });
  await t.evaluate(() => window.scrollTo(0, 0));
  await sleep(200);
  await t.screenshot({ path: '/downloads/doc-teacher-full.png' });

  // ٢) كويز: المعلم بيبدأ سؤال، والطالب بيجاوب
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
  await sleep(500);
  await s.screenshot({ path: '/downloads/doc-student-quiz.png' });
  await s.evaluate(() => document.querySelectorAll('#quizOptions .option')[1].click());
  await sleep(700);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(900);
  // نخلي الهيدر مش ثابت عشان مايغطيش الكارت في الصورة
  await t.evaluate(() => { const h = document.querySelector('.topbar'); if (h) h.style.position = 'static'; });
  await sleep(200);
  const liveResults = await t.$('#liveResults');
  await liveResults.screenshot({ path: '/downloads/doc-report.png' });

  // ٣) الحضور
  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(500);
  const attendPanel = await t.$('#attendPanel');
  await attendPanel.screenshot({ path: '/downloads/doc-attendance.png' });

  await bt.close();
  await bs.close();
  console.log('shots done');
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
