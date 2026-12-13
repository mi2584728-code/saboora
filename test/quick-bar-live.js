// شريط إجراءات الحصة: أظهر الإجابة / سؤال من البنك / الكل حاضر / مهمة ٥ دقايق — بضغطة من أي تبويب
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const OUT = '/downloads/flow';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, detail) { results.push({ name, ok, detail }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); }, sel).catch(() => {});
  await sleep(200);
  const box = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, d: Boolean(el.disabled) }; }, sel);
  if (!box || !box.w || box.d) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
const onTop = (page, sel) => page.evaluate((q) => {
  const el = document.querySelector(q);
  const ov = document.getElementById('waitingOverlay');
  if (!el) return { ok: false, why: 'مفيش عنصر' };
  if (el.hidden) return { ok: false, why: 'مخفي' };
  if (ov && !ov.hidden) return { ok: false, why: 'شاشة الانتظار مغطياها' };
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return { ok: false, why: 'مقاسه صفر' };
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const hitOk = hit ? (el === hit || el.contains(hit)) : false;
  return { ok: hitOk && r.top >= 0 && r.top < innerHeight, why: hitOk ? '' : 'مغطّى' };
}, sel);
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 800 });
  let lastDialog = '';
  t.on('dialog', async (d) => { lastDialog = d.message(); try { await d.accept('1'); } catch { await d.dismiss(); } });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();

  const s = await b.newPage(); await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(1200);

  const bar = await onTop(t, '#quickBar');
  log('شريط الإجراءات ظاهر فوق', bar.ok, bar.ok ? 'ظاهر' : bar.why);
  await t.screenshot({ path: OUT + '/57-quick-bar.png' }).catch(() => {});

  // ١) سؤال من البنك بضغطة (والبنك فيه سؤال)
  await t.evaluate(() => {
    localStorage.setItem('quizBank', JSON.stringify([{ kind: 'mcq', text: 'سؤال من البنك', options: ['أ', 'ب', 'ج', 'د'], correct: 0 }]));
  });
  const bankClicked = await clickReal(t, '#quickBank');
  await sleep(1500);
  const bankState = await t.evaluate(() => ({
    qText: (document.getElementById('qText') || {}).value || '',
    onQuizTab: Boolean(document.querySelector('.tab[data-panel="quizPanel"]').classList.contains('active'))
  }));
  log('«سؤال من البنك» حمّل السؤال من غير تنقّل يدوي', bankClicked && bankState.qText === 'سؤال من البنك', bankState.qText || 'مفيش نص');

  // ٢) ابدأ السؤال (من التبويب) وبعدين «أظهر الإجابة» من الشريط
  await clickReal(t, '#startQuiz');
  await sleep(1800);
  await t.evaluate(() => document.querySelector('.tab[data-panel="boardPanel"]').click());
  await sleep(600);
  const revealState = await t.evaluate(() => ({ quick: document.getElementById('quickReveal').disabled }));
  log('«أظهر الإجابة» بقى متاح بعد بدء السؤال', revealState.quick === false, revealState.quick ? 'لسه مقفول' : 'متاح');
  const revealClicked = await clickReal(t, '#quickReveal');
  await sleep(1500);
  const revealed = await s.evaluate(() => { const fb = document.getElementById('quizFeedback'); return Boolean(fb && !fb.hidden); });
  log('«أظهر الإجابة» كشف السؤال للطالب', revealClicked && revealed, revealed ? 'الطالب شاف الإجابة' : 'مفيش كشف');

  // ٣) الكل حاضر بضغطة
  const presentClicked = await clickReal(t, '#quickPresent');
  await sleep(1800);
  const attendance = await t.evaluate(() => {
    const raw = localStorage.getItem('attendance:' + (document.getElementById('codeChip') || {}).textContent) || '';
    const list = [...document.querySelectorAll('#attendanceList .attendee')].map((r) => r.textContent.replace(/\s+/g, ' ').slice(0, 30));
    return { list, hasPresent: /حاضر/.test(list.join(' ')) };
  });
  log('«الكل حاضر» علّم الحضور', presentClicked && attendance.hasPresent, attendance.list.join(' | ').slice(0, 80) || 'مفيش صفوف');

  // ٤) مهمة قصيرة بضغطة + تأكيد بيقول المدة
  lastDialog = '';
  const taskClicked = await clickReal(t, '#quickTask');
  await sleep(1800);
  const taskSeen = await s.evaluate(() => { const b = document.getElementById('studentTaskBox'); return b ? { hidden: b.hidden, text: b.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) } : null; });
  const taskLatin = String(taskSeen ? taskSeen.text : '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  log('التأكيد بيقول المدة بالكلام', /مهمة ٥ دقايق — ابدأ؟/.test(lastDialog), lastDialog || 'مفيش تأكيد');
  log('«مهمة ٥ دقايق» وصلت للطالب', taskClicked && Boolean(taskSeen) && !taskSeen.hidden && /4:5\d|5:00/.test(taskLatin), taskSeen ? (taskSeen.hidden ? 'مخفية' : taskSeen.text) : 'مفيش شريط');
  await s.screenshot({ path: OUT + '/58-quick-task-student.png' }).catch(() => {});

  // الشريط على ٣٩٠
  await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await sleep(1200);
  const mobile = await onTop(t, '#quickBar');
  const overflow = await t.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  log('الشريط ظاهر على ٣٩٠ من غير خروج', mobile.ok && overflow <= 1, (mobile.ok ? 'ظاهر' : mobile.why) + ' / خروج: ' + overflow);
  await t.screenshot({ path: OUT + '/59-quick-bar-390.png' }).catch(() => {});

  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
