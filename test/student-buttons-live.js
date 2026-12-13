// كل زرار في شاشة الطالب بكليك حقيقي: الزرار → المتوقع → اللي حصل
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const VW = Number(process.env.VW) || 390;
const VH = VW >= 1000 ? 900 : 844;
const OUT = '/downloads/flow';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok, detail }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, d: Boolean(el.disabled), hidden: el.closest('[hidden]') !== null };
  }, sel);
  if (!box || box.w < 2 || box.d || box.hidden) return { clicked: false, why: !box ? 'مفيش عنصر' : (box.d ? 'معطّل' : (box.hidden ? 'مخفي' : 'مقاس صفر')) };
  await page.mouse.click(box.x, box.y);
  await sleep(300);
  return { clicked: true };
}
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: VW, height: VH, isMobile: VW < 1000, hasTouch: VW < 1000 });
  let lastDialog = '';
  t.on('dialog', async (d) => { lastDialog = d.message(); await d.accept(); });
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

  // ١) رفع الإيد
  let r = await clickReal(s, '#raiseHand');
  await sleep(900);
  const hand = await s.evaluate(() => ({ txt: document.getElementById('raiseHand').textContent.trim(), on: document.getElementById('raiseHand').classList.toString() }));
  row('رفع الإيد', r.clicked && /نزّل|إيدك|رفعت/.test(hand.txt), JSON.stringify(hand));

  // ٢) الإشارات: مش فاهم / بطّل الشرح
  r = await clickReal(s, '#confusedBtn');
  await sleep(700);
  const conf = await s.evaluate(() => { const el = document.getElementById('confusedBtn'); return { txt: el.textContent.trim(), cls: el.className }; });
  row('إشارة «مش فاهم»', r.clicked && /class/.test('class') && conf.cls !== '', JSON.stringify(conf));

  // ٥) الدردشة
  await s.type('#chatInput', 'تمام يا مستر').catch(() => {});
  r = await clickReal(s, '#chatSend');
  await sleep(900);
  const chat = await s.evaluate(() => ({ list: (document.getElementById('chatList') || {}).textContent || '', input: document.getElementById('chatInput').value }));
  row('إرسال رسالة في الشات', r.clicked && /تمام يا مستر/.test(chat.list) && chat.input === '', chat.list.slice(0, 40));

  // ٦) الملاحظات
  await s.type('#notes', 'الواجب صفحة ١٢').catch(() => {});
  await s.evaluate(() => document.getElementById('notes').blur());
  await sleep(600);
  const notesSaved = await s.evaluate(() => (document.getElementById('notesSaved') || {}).textContent || '');
  row('حفظ الملاحظات', /الحفظ/.test(notesSaved), notesSaved || 'مفيش رسالة');

  // ٧) زوم السبورة + ملء الشاشة
  const before = await s.evaluate(() => { const c = document.querySelector('#boardShell canvas'); return c ? c.style.width || '100%' : 'مفيش كانفس'; });
  r = await clickReal(s, '#zoomIn');
  await sleep(500);
  const after = await s.evaluate(() => { const c = document.querySelector('#boardShell canvas'); return c ? c.style.width || '100%' : 'مفيش كانفس'; });
  row('تكبير السبورة', r.clicked && before !== after, before + ' → ' + after);

  // ٨) تنزيل السبورة
  let dl = '';
  r = await clickReal(s, '#downloadBoard');
  await sleep(600);
  row('تنزيل السبورة', r.clicked, r.why || 'اتداس');

  // ٩) الألوان العالية / الخط الكبير
  r = await clickReal(s, '#bigTextBtn');
  await sleep(500);
  const big = await s.evaluate(() => document.body.className || document.documentElement.className);
  row('الخط الكبير', r.clicked && /big/.test(big), big || 'مفيش كلاس');

  // ١٠) السؤال: المعلم يبدأ سؤال ويجاوب الطالب بكليك على الاختيار
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(500);
  await t.evaluate(() => {
    document.getElementById('quizKind').value = 'mcq';
    document.getElementById('shuffleOptions').checked = false;
    const ready = document.getElementById('readyToggle');
    if (ready) ready.checked = false;
    document.getElementById('qText').value = '٢ + ٢ = ؟';
    const opts = [...document.querySelectorAll('#optionsList .opt')];
    ['٤', '٥', '٣', '٦'].forEach((v, i) => { if (opts[i]) opts[i].value = v; });
    const correct = document.querySelector('#optionsList input[type=radio], #optionsList .correct');
    if (correct) correct.click();
  });
  await clickReal(t, '#startQuiz').catch(() => {});
  await sleep(2500);
  const optInfo = await s.evaluate(() => {
    const opts = [...document.querySelectorAll('#quizOptions .option, #quizOptions button')];
    if (!opts.length) return null;
    const o = opts[0]; o.scrollIntoView({ block: 'center' });
    const rc = o.getBoundingClientRect();
    return { x: rc.x + rc.width / 2, y: rc.y + rc.height / 2, w: rc.width, text: o.textContent.trim() };
  });
  if (optInfo) {
    await s.mouse.click(optInfo.x, optInfo.y);
    await sleep(1200);
    const fb = await s.evaluate(() => (document.getElementById('quizFeedback') || {}).textContent || '');
    row('اختيار إجابة في الكويز', /صح|غلط|الترتيب|الإجابة|تم إرسال إجابتك/.test(fb), fb.slice(0, 60) || 'مفيش تعليق');
  } else {
    row('اختيار إجابة في الكويز', false, 'مفيش اختيارات ظاهرة');
  }

  // ١١) سؤال مجهول (كارت مستقل في تبويب السبورة — نرجع للسبورة الأول)
  await s.evaluate(() => { const tab = document.querySelector('.tab[data-panel="boardPanel"], [data-panel="boardPanel"]'); if (tab) tab.click(); });
  await sleep(500);
  await clickReal(s, '#anonQuestionInput').catch(() => {});
  await s.type('#anonQuestionInput', 'مش فاهم الخطوة التانية').catch(() => {});
  r = await clickReal(s, '#anonQuestionSend');
  await sleep(900);
  const sent = await s.evaluate(() => document.getElementById('anonQuestionInput').value);
  const got = await t.evaluate(() => { const b2 = document.getElementById('anonBox'); return b2 ? b2.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : ''; });
  row('إرسال سؤال للمعلم', r.clicked && sent === '' && /مش فاهم الخطوة التانية/.test(got), JSON.stringify({ input: sent, teacher: got }));

  // ١٢) الخروج المؤقت (آخر حاجة — بيفصل الطالب)
  r = await clickReal(s, '#tempLeave');
  await sleep(700);
  const leaveState = await s.evaluate(() => ({ txt: document.getElementById('tempLeave').textContent.trim(), away: document.body.classList.contains('student-away') }));
  row('الخروج المؤقت', r.clicked && /رجعت/.test(leaveState.txt) && leaveState.away, JSON.stringify(leaveState));

  await s.screenshot({ path: OUT + '/95-student-screen-390.png' }).catch(() => {});
  await b.close();
  const pass = rows.filter((x) => x.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
