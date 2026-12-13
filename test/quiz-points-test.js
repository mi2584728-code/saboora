// اختبار: نقاط السؤال، نسبة الفصل اللي جاوب صح، وإخفاء الأسماء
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
  await sleep(1300);

  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  const s2b = await launch({ width: 390, height: 844 });
  const s2 = await s2b.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) سؤال بنقاط ٥
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('quizKind').value = 'mcq';
    document.getElementById('quizKind').dispatchEvent(new Event('change'));
    document.getElementById('qText').value = '٣ + ٤ = ؟';
    const opts = document.querySelectorAll('.opt');
    opts.forEach((o, i) => { o.value = ['٧', '٨', '٩', '١٠'][i]; });
    document.getElementById('correctIndex').value = '0';
    document.getElementById('quizPoints').value = '5';
    document.getElementById('startQuiz').click();
  });
  await sleep(1200);
  await s1.evaluate(() => document.querySelectorAll('.quiz-opt, button')[0] && [...document.querySelectorAll('button')].find((b) => b.textContent.includes('٧'))?.click());
  await sleep(700);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);

  // نسبة الفصل
  const pct = await t.evaluate(() => {
    const el = document.getElementById('classPct');
    return { hidden: el.hidden, text: el.textContent };
  });
  check('نسبة الفصل اللي جاوبت صح ظاهرة', pct.hidden === false && /٪/.test(pct.text), JSON.stringify(pct));

  // نقاط الطالب = ٥
  const pts = await t.evaluate(() => {
    const rows = [...document.querySelectorAll('#attendanceList .attendee')];
    return rows.map((r) => r.textContent).join(' | ');
  });
  check('الطالب اللي جاوب صح خد نقاط السؤال (٥ على الأقل)', /(5|6|7) نقطة/.test(pts) && /0 نقطة/.test(pts), pts.slice(0, 120));

  // ٢) إخفاء الأسماء
  await t.evaluate(() => document.getElementById('hideNames').click());
  await sleep(400);
  const masked = await t.evaluate(() => ({
    detail: document.getElementById('detailBox').textContent,
    board: document.getElementById('leaderBox').textContent,
    btn: document.getElementById('hideNames').textContent
  }));
  check('الأسماء اتخفت وظهرت أرقام', !/سارة|علي/.test(masked.detail) && /طالب ١/.test(masked.detail), masked.detail.slice(0, 80));
  check('زرار إخفاء الأسماء بيبدّل نصه', masked.btn.includes('إظهار'), masked.btn);

  await t.evaluate(() => document.getElementById('hideNames').click());
  await sleep(300);
  const back = await t.evaluate(() => document.getElementById('detailBox').textContent);
  check('الأسماء رجعت لما نضغط تاني', /سارة|علي/.test(back), back.slice(0, 60));

  await bt.close(); await s1b.close(); await s2b.close();
})();
