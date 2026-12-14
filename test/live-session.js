// جلسة حقيقية كاملة على الحي: معلم + طالب، كويز، حضور، CSV، وتنبيه الطالب الساكت
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const row = (name, ok, detail) => { rows.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' :: ' + detail); };
const clickReal = async (page, sel) => {
  const box = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, sel);
  if (!box || box.w < 2) return false;
  await page.mouse.click(box.x, box.y);
  return true;
};
(async () => {
  const { code } = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const errors = [];
  const mk = async (url, quiet) => {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    p.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));
    if (quiet) await p.evaluateOnNewDocument((q) => { window.QUIET_MS_OVERRIDE = q; }, quiet);
    await p.evaluateOnNewDocument(() => {
      const orig = URL.createObjectURL;
      URL.createObjectURL = function (blob) {
        try { const fr = new FileReader(); fr.onload = () => { window.__lastBlob = fr.result; }; fr.readAsText(blob); } catch (e) {}
        return orig.call(URL, blob);
      };
    });
    await p.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    return p;
  };
  const t = await mk('/teacher.html?code=' + code, 3000);
  const s = await mk('/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), 0);
  await sleep(3500);

  // ١) الطالب دخل وظهر عند المعلم
  const onlineTxt = await t.evaluate(() => document.getElementById('onlineCount').textContent.trim());
  row('الطالب ظهر في عدّاد المتصلين', onlineTxt !== '٠' && onlineTxt !== '', 'العدّاد: ' + onlineTxt);
  await t.screenshot({ path: '/downloads/audit/live/01-teacher-student-joined.png' });

  // ٢) قائمة المتصلين فيها اسم الطالب
  await clickReal(t, '#onlineChip');
  await sleep(500);
  const listTxt = await t.evaluate(() => document.getElementById('onlineList').textContent.trim());
  row('قائمة المتصلين فيها اسم الطالب', listTxt.includes('سارة'), listTxt.slice(0, 60));
  await t.screenshot({ path: '/downloads/audit/live/02-online-list.png' });

  // ٣) المعلم يبعت سؤال كويز
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(600);
  await clickReal(t, '#qText');
  await t.type('#qText', 'ما ناتج ٧ × ٨؟', { delay: 8 });
  const optCount = await t.evaluate(() => document.querySelectorAll('#optionsList input').length);
  if (optCount >= 2) {
    await t.evaluate(() => {
      const ins = [...document.querySelectorAll('#optionsList input')];
      ins[0].value = '٥٦'; ins[0].dispatchEvent(new Event('input', { bubbles: true }));
      ins[1].value = '٥٤'; ins[1].dispatchEvent(new Event('input', { bubbles: true }));
      const sel = document.getElementById('correctIndex'); if (sel) { sel.value = '0'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    });
  }
  const sent = await t.evaluate(() => {
    const btn = [...document.querySelectorAll('#quizPanel button')].find((x) => /ابعت|أرسل/.test(x.textContent));
    if (!btn) return false; btn.scrollIntoView({ block: 'center' }); const r = btn.getBoundingClientRect(); window.__sendXY = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; return true;
  });
  if (sent) { const xy = await t.evaluate(() => window.__sendXY); await t.mouse.click(xy.x, xy.y); }
  await sleep(1200);
  const studentSawQuiz = await s.evaluate(() => { const c = document.getElementById('quizCard'); return c && !c.hidden ? document.getElementById('quizQuestion').textContent : ''; });
  row('السؤال وصل للطالب', studentSawQuiz.includes('٧'), studentSawQuiz.slice(0, 40));
  await s.screenshot({ path: '/downloads/audit/live/03-student-quiz.png' });

  // ٤) الطالب يجاوب
  await clickReal(s, '.tab[data-panel="quizPanel"]');
  await sleep(400);
  const answered = await s.evaluate(() => {
    const btn = document.querySelector('#quizOptions button');
    if (!btn) return false; btn.scrollIntoView({ block: 'center' }); const r = btn.getBoundingClientRect(); window.__ansXY = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; return true;
  });
  if (answered) { const xy = await s.evaluate(() => window.__ansXY); await s.mouse.click(xy.x, xy.y); }
  await sleep(1200);
  const chipDone = await t.evaluate(() => document.getElementById('quizChipDone').textContent.trim());
  row('إجابة الطالب وصلت لعدّاد المعلم', chipDone !== '٠', 'العدّاد: ' + chipDone);
  await t.screenshot({ path: '/downloads/audit/live/04-teacher-answers.png' });
  await s.screenshot({ path: '/downloads/audit/live/05-student-answered.png' });

  // ٥) أظهر الإجابة
  await clickReal(t, '#revealQuiz');
  await sleep(900);
  const revealed = await s.evaluate(() => (document.getElementById('quizFeedback') || {}).textContent || '');
  row('«أظهر الإجابة» وصل للطالب', revealed.trim().length > 0, revealed.slice(0, 50));
  await s.screenshot({ path: '/downloads/audit/live/06-student-reveal.png' });

  // ٦) الطالب سكت أكتر من ٣ ثواني → تنبيه الساكت
  await sleep(16500);
  const quietInfo = await t.evaluate(() => {
    const chip = document.getElementById('onlineChip');
    const list = document.getElementById('onlineList');
    if (list.hidden) chip.click();
    const q = document.querySelectorAll('#onlineList .who .state.quiet').length;
    const nudge = document.querySelector('#onlineList .who .nudge');
    return { hasQuietClass: chip.classList.contains('has-quiet'), quietRows: q, nudge: nudge ? nudge.textContent : '', title: chip.title };
  });
  row('المعلم شاف الطالب الساكت', quietInfo.hasQuietClass && quietInfo.quietRows > 0, 'ساكتين: ' + quietInfo.quietRows + ' | ' + quietInfo.title.slice(0, 50));
  row('زرار «نبّه» ظاهر', quietInfo.nudge === 'نبّه', quietInfo.nudge);
  await t.screenshot({ path: '/downloads/audit/live/07-quiet-student.png' });
  await clickReal(t, '#onlineList .who .nudge');
  await sleep(900);
  const dm = await s.evaluate(() => (document.getElementById('statusBar') || document.body).textContent.match(/رسالة من المعلم[^\n]{0,60}/));
  row('«نبّه» وصل كرسالة للطالب', Boolean(dm), dm ? dm[0].slice(0, 60) : 'مفيش رسالة');
  await s.screenshot({ path: '/downloads/audit/live/08-student-dm.png' });

  // ٧) الحضور + CSV
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(800);
  const att = await t.evaluate(() => document.getElementById('attendanceList').textContent.trim());
  row('الطالب في قائمة الحضور', att.includes('سارة'), att.slice(0, 60));
  await clickReal(t, '#exportCsv');
  await sleep(900);
  const csv = await t.evaluate(() => window.__lastBlob || '');
  row('تصدير CSV فيه صف الطالب', csv.includes('سارة'), (csv.split('\n')[0] || '').slice(0, 60) + ' | صفوف: ' + csv.split('\n').length);
  await t.screenshot({ path: '/downloads/audit/live/09-attendance.png' });
  await b.close();
  console.log('ERRORS', errors.length ? JSON.stringify(errors.slice(0, 3)) : 'none');
  console.log('SUMMARY', rows.filter((r) => r.ok).length + '/' + rows.length);
})();
