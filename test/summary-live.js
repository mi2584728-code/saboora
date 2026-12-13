// ملخص الحصة: المعلم بيدوس «اعرض ملخص الحصة على الطلبة» والطالب بيشوفه على الموبايل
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
  if (!el) return { ok: false, why: 'مفيش عنصر', text: '' };
  if (el.hidden) return { ok: false, why: 'مخفي', text: '' };
  if (ov && !ov.hidden) return { ok: false, why: 'شاشة الانتظار مغطياها', text: '' };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return { ok: false, why: 'مقاسه صفر', text: '' };
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const hitOk = hit ? (el === hit || el.contains(hit)) : false;
  return { ok: hitOk && r.top >= 0 && r.top < innerHeight, why: hitOk ? '' : 'مغطّى', text: el.innerText.replace(/\s+/g, ' ').trim().slice(0, 90) };
}, sel);
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 800 });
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
  await sleep(1200);

  // سؤال واحد + إجابة
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(700);
  await t.select('#quizKind', 'mcq').catch(() => {});
  await sleep(300);
  await t.$eval('#qText', (e) => { e.value = 'سؤال الملخص'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await t.$$eval('#optionsList .opt', (els) => { ['أ', 'ب', 'ج', 'د'].forEach((v, i) => { els[i].value = v; els[i].dispatchEvent(new Event('input', { bubbles: true })); }); });
  await t.select('#correctIndex', '1');
  await clickReal(t, '#startQuiz');
  await sleep(1800);
  await s.waitForFunction(() => { const c = document.getElementById('quizCard'); return c && !c.hidden; }, { timeout: 20000 }).catch(() => {});
  await s.evaluate(() => { const bs = document.querySelectorAll('#quizOptions button'); if (bs[1]) bs[1].click(); });
  await sleep(1800);
  await clickReal(t, '#revealQuiz');
  await sleep(1500);
  await t.evaluate(() => { const e = document.getElementById('endQuiz'); if (e && !e.disabled) e.click(); });
  await sleep(1000);

  const before = await s.evaluate(() => { const c = document.getElementById('summaryCard'); return Boolean(c && c.hidden); });
  log('مفيش ملخص قبل ما المعلم يبعته', before, before ? 'مخفي' : 'ظاهر من الأول');

  // الزرار جوه تبويب الحضور
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(700);
  await clickReal(t, '#showSummary');
  await sleep(2000);
  const seen = await onTop(s, '#summaryCard');
  log('الطالب شاف ملخص الحصة على الموبايل', seen.ok && /ملخص/.test(seen.text), (seen.ok ? '' : seen.why + ' — ') + seen.text);
  await s.screenshot({ path: OUT + '/71-summary-student.png' }).catch(() => {});
  await t.screenshot({ path: OUT + '/72-summary-teacher.png' }).catch(() => {});

  // إغلاق الحصة: الملخص بيختفي وشاشة النهاية تظهر
  await t.evaluate(() => { const e = document.getElementById('lessonDone'); if (e) e.click(); });
  await sleep(2500);
  const afterClose = await s.evaluate(() => {
    const c = document.getElementById('summaryCard');
    const over = document.getElementById('lessonOverCard');
    return { summaryHidden: Boolean(c && c.hidden), overShown: Boolean(over && !over.hidden) };
  });
  log('بعد إغلاق الحصة: الملخص اتشال وشاشة النهاية ظهرت', afterClose.summaryHidden && afterClose.overShown, 'ملخص مخفي: ' + afterClose.summaryHidden + ' / شاشة النهاية: ' + afterClose.overShown);

  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
