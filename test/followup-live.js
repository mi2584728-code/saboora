// سؤال متابعة بضغطة: بعد الكشف، سؤال من البنك بيروح لللي غلطوا بس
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
const cardText = (p) => p.evaluate(() => { const c = document.getElementById('quizCard'); return c && !c.hidden ? c.innerText.replace(/\s+/g, ' ').trim().slice(0, 40) : ''; });
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 800 });
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();

  const join = async (name) => {
    const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
    await sleep(1000);
    return p;
  };
  const good = await join('سارة');
  const bad = await join('محمد');
  log('طالبين دخلوا', true, 'سارة + محمد');

  // بنك فيه سؤال متابعة
  await t.evaluate(() => localStorage.setItem('quizBank', JSON.stringify([
    { kind: 'mcq', text: 'سؤال البنك للمتابعة', options: ['١', '٢', '٣', '٤'], correct: 0 }
  ])));

  // سؤال أول
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(700);
  // نوع السؤال اختيار من متعدد بشكل صريح (كان ممكن يكون «سؤال مفتوح» من إعداد محفوظ)
  await t.select('#quizKind', 'mcq').catch(() => {});
  await sleep(400);
  await t.$eval('#qText', (e) => { e.value = 'السؤال الأول'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await t.$$eval('#optionsList .opt', (els) => { ['أ', 'ب', 'ج', 'د'].forEach((v, i) => { els[i].value = v; els[i].dispatchEvent(new Event('input', { bubbles: true })); }); });
  await t.select('#correctIndex', '1');
  // ترتيب الخيارات ثابت في التست، وإلا «أول زرار» ممكن يطلع هو الصح بالحظ
  await t.evaluate(() => { const sh = document.getElementById('shuffleOptions'); if (sh && sh.checked) sh.click(); });
  await clickReal(t, '#startQuiz');
  await sleep(2000);
  // نستنى السؤال يوصل للطالبين الأول، وإلا ممكن نضغط قبل ما الخيارات تظهر
  for (const p of [good, bad]) {
    await p.waitForFunction(() => { const c = document.getElementById('quizCard'); return c && !c.hidden && document.querySelectorAll('#quizOptions button').length >= 2; }, { timeout: 20000 }).catch(() => {});
  }
  await sleep(600);
  await good.evaluate(() => { const bs = document.querySelectorAll('#quizOptions button'); if (bs[1]) bs[1].click(); }); // صح
  await sleep(400);
  await bad.evaluate(() => { const bs = document.querySelectorAll('#quizOptions button'); if (bs[0]) bs[0].click(); });   // غلط
  await sleep(2000);
  await clickReal(t, '#revealQuiz');
  await sleep(1800);

  const enabled = await t.evaluate(() => {
    const q = document.getElementById('quickFollowup');
    const r = document.getElementById('retryWrong');
    return q ? { disabled: q.disabled, retryHidden: r ? r.hidden : 'مفيش', detail: (typeof lastDetail !== 'undefined' ? lastDetail.map((d) => d.name + ':' + d.choice + ':' + d.correct) : '?') } : null;
  });
  log('زرار «متابعة» بقى متاح بعد الكشف', Boolean(enabled) && enabled.disabled === false, enabled ? (enabled.disabled ? 'لسه مقفول (أعد السؤال مخفي=' + enabled.retryHidden + '، نتايج=' + JSON.stringify(enabled.detail) + ')' : 'متاح') : 'مفيش زرار');
  await t.screenshot({ path: OUT + '/68-followup-ready.png' }).catch(() => {});

  const clicked = await clickReal(t, '#quickFollowup');
  await sleep(2200);
  const badCard = await cardText(bad);
  const goodCard = await cardText(good);
  log('الغلطان أخد سؤال المتابعة', clicked && /سؤال البنك للمتابعة/.test(badCard), badCard || 'مفيش سؤال');
  log('اللي جاوب صح ماخدش سؤال', !/سؤال البنك للمتابعة/.test(goodCard), goodCard || 'مفيش سؤال عنده');
  await bad.screenshot({ path: OUT + '/69-followup-student.png' }).catch(() => {});

  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
