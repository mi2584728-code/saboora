// أزرار شاشة المعلم بكليك حقيقي: كل زرار → المتوقع → اللي حصل
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const VW = Number(process.env.VW) || 390;
const VH = VW >= 1000 ? 900 : 844;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, d: Boolean(el.disabled) };
  }, sel);
  if (!box || box.w < 2 || box.d) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: VW, height: VH, isMobile: VW < 1000, hasTouch: VW < 1000 });
  // أي prompt بيرجع «1» (اختيار أول عنصر) عشان اختيار سؤال من البنك يشتغل
  t.on('dialog', async (d) => { try { await d.accept('1'); } catch { await d.dismiss(); } });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  const s = await b.newPage(); await s.setViewport({ width: VW, height: VH, isMobile: VW < 1000, hasTouch: VW < 1000 });
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(1500);

  // ١) التبويبات
  await clickReal(t, '.tab[data-panel="quizPanel"]'); await sleep(400);
  const quizOn = await t.evaluate(() => document.getElementById('quizPanel').classList.contains('active') && !document.getElementById('boardPanel').classList.contains('active'));
  await clickReal(t, '.tab[data-panel="attendPanel"]'); await sleep(400);
  const attendOn = await t.evaluate(() => document.getElementById('attendPanel').classList.contains('active'));
  await clickReal(t, '.tab[data-panel="boardPanel"]'); await sleep(400);
  const boardOn = await t.evaluate(() => document.getElementById('boardPanel').classList.contains('active'));
  row('التبويبات بتغيّر اللوحة', quizOn && attendOn && boardOn, JSON.stringify({ quizOn, attendOn, boardOn }));

  // ٢) رسم + تراجع + مسح
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(500);
  const bx = await t.evaluate(() => { const r = document.getElementById('board').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(bx.x + 40, bx.y + 60); await t.mouse.down();
  for (let i = 0; i < 8; i++) await t.mouse.move(bx.x + 40 + i * 14, bx.y + 60 + i * 8);
  await t.mouse.up();
  await sleep(800);
  const ink = () => t.evaluate(() => {
    const c = document.getElementById('board'); const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4 * 41) if (d[i + 3] > 10 && (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240)) n++;
    return n;
  });
  const drawn = await ink();
  await clickReal(t, '#undoBtn'); await sleep(700);
  const afterUndo = await ink();
  row('الرسم بيتشال بالتراجع', drawn > 3 && afterUndo < drawn, 'حبر: ' + drawn + ' → ' + afterUndo);
  await clickReal(t, '#clearBtn'); await sleep(900);
  const afterClear = await ink();
  row('المسح بيفضّي السبورة', afterClear === 0, 'حبر بعد المسح: ' + afterClear);

  // ٣) الإعلان بيوصل للطالب
  await t.evaluate(() => { const el = document.getElementById('announceText'); el.value = 'الواجب صفحة ١٢'; });
  await clickReal(t, '#sendAnnounce');
  await sleep(1500);
  const announced = await s.evaluate(() => { const a = document.getElementById('announceBox'); return a ? a.textContent.trim() : ''; });
  row('الإعلان بيوصل للطالب', /الواجب صفحة ١٢/.test(announced), announced.slice(0, 50) || 'مفيش إعلان');

  // ٤) مؤقت الحصة (زرار البدء جوه تبويب الحضور)
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(500);
  await clickReal(t, '#startLessonTimer');
  await sleep(1200);
  const clock = await t.evaluate(() => { const c = document.getElementById('lessonClock'); return c ? { hidden: c.hidden, text: c.textContent.trim() } : null; });
  row('مؤقت الحصة بيبدأ ويبان', Boolean(clock) && clock.hidden === false && /باقي/.test(clock.text), JSON.stringify(clock));

  // ٥) «تسجيل الحضور» من الشريط السريع
  await clickReal(t, '#quickPresent');
  await sleep(1500);
  const present = await t.evaluate(() => document.getElementById('attendPanel').innerText.includes('حاضر'));
  const count = await t.evaluate(() => (document.getElementById('attendCount') || {}).textContent);
  row('«تسجيل الحضور» بيسجل الكل', present && /[١-٩]/.test(count || ''), 'عدّاد الحضور: ' + count);

  // ٦) مهمة قصيرة بتوصل للطالب
  await clickReal(t, '#quickTask');
  await sleep(1800);
  const task = await s.evaluate(() => { const b2 = document.getElementById('studentTaskBox'); return b2 && !b2.hidden ? b2.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : ''; });
  row('«مهمة قصيرة» بتوصل للطالب', task.length > 5, task || 'مفيش مهمة');

  // ٧) سؤال من البنك
  await clickReal(t, '.tab[data-panel="quizPanel"]'); await sleep(400);
  // نحفظ سؤال في البنك الأول، وبعدين نمسح الخانة ونحمّله من البنك
  await t.evaluate(() => {
    document.getElementById('qText').value = 'ما ناتج ٣ × ٤؟';
    [...document.querySelectorAll('#optionsList .opt')].forEach((el, i) => { el.value = ['١٢', '١١', '١٣', '١٤'][i] || ''; });
  });
  await clickReal(t, '#saveToBank');
  await sleep(1200);
  await t.evaluate(() => { document.getElementById('qText').value = ''; });
  await clickReal(t, '#quickBank');
  await sleep(1500);
  const qText = await t.evaluate(() => (document.getElementById('qText') || {}).value || '');
  row('«من البنك» بيحمّل سؤال محفوظ', qText.trim().length > 3, qText.slice(0, 50) || 'الخانة فاضية');

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
