// كل أنواع السؤال: المعلم يبعتها والطالب يجاوب بكليك حقيقي، ونتأكد إن الإجابة وصلت واتحسبت
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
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
async function clickByText(page, sel, text) {
  const box = await page.evaluate((s, t) => {
    const el = [...document.querySelectorAll(s)].find((x) => x.textContent.trim() === t);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  }, sel, text);
  if (!box || box.w < 2) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  const s = await b.newPage(); await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(1500);
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(500);

  async function sendQuiz(kind, text, setup) {
    await t.evaluate((k, q) => {
      document.getElementById('quizKind').value = k;
      document.getElementById('qText').value = q;
      const ready = document.getElementById('readyToggle'); if (ready) ready.checked = false;
      const shuffle = document.getElementById('shuffleOptions'); if (shuffle) shuffle.checked = false;
      [...document.querySelectorAll('#optionsList .opt')].forEach((i) => { i.value = ''; });
    }, kind, text);
    if (setup) await t.evaluate(setup);
    await t.evaluate(() => document.getElementById('startQuiz').click());
    await sleep(2200);
  }
  const feedback = () => s.evaluate(() => (document.getElementById('quizFeedback') || {}).textContent.trim());
  // بين كل سؤال والتاني: ننهي السؤال عشان زرار «أرسل السؤال» يرجع يتفعّل
  async function endQuiz() {
    await t.evaluate(() => { const e = document.getElementById('endQuiz'); if (e && !e.disabled) e.click(); });
    await sleep(1200);
  }
  const teacherBoard = () => t.evaluate(() => {
    const box = document.getElementById('detailBox');
    return box ? box.textContent.replace(/\s+/g, ' ').slice(0, 90) : '';
  });

  // ١) ترتيب خطوات
  await sendQuiz('order', 'رتّب خطوات الوضوء', () => {
    const opts = [...document.querySelectorAll('#optionsList .opt')];
    ['اغسل اليدين', 'تمضمض', 'اغسل الوجه'].forEach((v, i) => { if (opts[i]) opts[i].value = v; });
  });
  const orderVisible = await s.evaluate(() => { const p = document.getElementById('orderPool'); return p ? p.querySelectorAll('button').length : 0; });
  let ok = orderVisible > 0;
  if (ok) {
    const steps = await s.evaluate(() => [...document.querySelectorAll('#orderPool button')].map((x) => x.textContent.trim()));
    for (const st of steps) { await clickByText(s, '#orderPool button', st); await sleep(250); }
    await clickReal(s, '#orderSend');
    await sleep(1500);
  }
  const orderFb = await feedback();
  row('سؤال ترتيب: الطالب رتّب وبعت', ok && /تم إرسال إجابتك|صح|غلط/.test(orderFb), 'خطوات ظاهرة: ' + orderVisible + ' / «' + orderFb + '»');
  await endQuiz();

  // ٢) مطابقة
  await sendQuiz('match', 'وصّل كل عاصمة بدولتها', () => {
    const opts = [...document.querySelectorAll('#optionsList .opt')];
    ['مصر|القاهرة', 'السعودية|الرياض'].forEach((v, i) => { if (opts[i]) opts[i].value = v; });
  });
  const selects = await s.evaluate(() => document.querySelectorAll('#matchBox select').length);
  ok = selects > 0;
  if (ok) {
    await s.evaluate(() => {
      const els = [...document.querySelectorAll('#matchBox select')];
      els.forEach((el, i) => { el.value = String(i); el.dispatchEvent(new Event('change', { bubbles: true })); });
    });
    await clickByText(s, '#matchBox button', 'أرسل التوصيل');
    await sleep(1500);
  }
  const matchFb = await feedback();
  row('سؤال مطابقة: الطالب وصّل وبعت', ok && /تم إرسال إجابتك|صح|غلط/.test(matchFb), 'قوائم: ' + selects + ' / «' + matchFb + '»');
  await endQuiz();

  // ٣) إجابة قصيرة
  await sendQuiz('short', 'ما عاصمة مصر؟', () => { document.getElementById('shortAnswer').value = 'القاهرة'; });
  const shortShown = await s.evaluate(() => !document.getElementById('shortAnswerBox').hidden);
  if (shortShown) {
    await s.type('#shortAnswerInput', 'القاهرة');
    await clickReal(s, '#sendShortAnswer');
    await sleep(1500);
  }
  const shortFb = await feedback();
  row('سؤال إجابة قصيرة: الطالب كتب وبعت', shortShown && /تم إرسال إجابتك|صح|غلط/.test(shortFb), 'الخانة ظاهرة: ' + shortShown + ' / «' + shortFb + '»');
  await endQuiz();

  // ٤) صح / غلط
  await sendQuiz('tf', 'القاهرة عاصمة مصر');
  const tfCount = await s.evaluate(() => document.querySelectorAll('#quizOptions .option').length);
  ok = tfCount === 2;
  if (ok) {
    await clickByText(s, '#quizOptions .option', 'صح');
    await sleep(1500);
  }
  const tfFb = await feedback();
  row('سؤال صح/غلط: الطالب اختار وبعت', ok && /تم إرسال إجابتك|صح|غلط/.test(tfFb), 'خيارات: ' + tfCount + ' / «' + tfFb + '»');

  // المعلم شاف الإجابات؟
  await t.evaluate(() => { const r = document.getElementById('revealQuiz'); if (r && !r.disabled) r.click(); });
  await sleep(1500);
  const board = await teacherBoard();
  row('المعلم شاف إجابات الطالب', board.length > 0, board || 'مفيش لوحة');

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
