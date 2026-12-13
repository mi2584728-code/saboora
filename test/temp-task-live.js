// المهمة المؤقتة بعدّاد: المعلم يبدأ مهمة، الطالب يشوفها بالعدّاد، واللي يدخل وسط المهمة يلاقيها
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const fs = require('fs');
const OUT = '/downloads/flow';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name) { try { await page.screenshot({ path: OUT + '/' + name + '.png' }); } catch {} }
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
// هل العنصر ظاهر فعلاً على الشاشة؟ (مش بس hidden=false — ممكن يكون جوه تبويب مقفول)
const onScreen = (page, sel) => page.evaluate((q) => {
  const el = document.querySelector(q);
  if (!el) return { ok: false, why: 'مفيش عنصر', text: '' };
  if (el.hidden) return { ok: false, why: 'مخفي', text: '' };
  const r = el.getBoundingClientRect();
  const text = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 70);
  if (!r.width || !r.height) return { ok: false, why: 'مقاسه صفر', text };
  const vw = innerWidth, vh = innerHeight;
  const inView = r.top < vh && r.bottom > 0 && r.left < vw && r.right > 0;
  const hit = document.elementFromPoint(Math.min(vw - 2, r.left + r.width / 2), Math.min(vh - 2, Math.max(1, r.top + r.height / 2)));
  const hitOk = hit ? (el === hit || el.contains(hit)) : false;
  return { ok: inView && hitOk, why: (inView ? '' : 'برّه الشاشة ') + (hitOk ? '' : 'مغطّى بـ ' + (hit ? hit.tagName + '#' + (hit.id || hit.className) : 'فراغ')), text };
}, sel);

const TASK_TEXT = 'حل التمرين اللي على السبورة';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 800 });
  t.on('dialog', async (d) => { try { await d.accept(TASK_TEXT); } catch { await d.dismiss(); } });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  log('غرفة جديدة', /^[A-Z0-9]{4,8}$/.test(code), code);

  const join = async (name) => {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2', timeout: 90000 });
    const ok = await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).then(() => true).catch(() => false);
    await sleep(1200);
    return { p, ok };
  };
  const s1 = await join('سارة');
  log('طالب دخل', s1.ok, 'سارة');

  // المعلم يبدأ مهمة دقيقة (الزرار جوه تبويب الكويز)
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(700);
  await t.evaluate(() => { const m = document.getElementById('taskMinutes'); if (m) { m.value = '1'; m.dispatchEvent(new Event('input', { bubbles: true })); } });
  const started = await clickReal(t, '#startTask');
  await sleep(1500);
  log('المعلم بدأ المهمة', started, await t.evaluate(() => { const b = document.getElementById('taskBox'); return b ? (b.hidden ? 'مخفي' : b.textContent.trim().slice(0, 50)) : 'مفيش صندوق'; }));

  const s1Box = await onScreen(s1.p, '#studentTaskBox');
  log('الطالب شاف المهمة والعدّاد', s1Box.ok && /\d+:\d\d/.test(s1Box.text), (s1Box.ok ? '' : s1Box.why + ' — ') + s1Box.text);

  await shot(s1.p, '44-temp-task-student');
  await shot(t, '45-temp-task-teacher');

  // طالب يدخل وسط المهمة
  const s2 = await join('محمد');
  const s2Box = await onScreen(s2.p, '#studentTaskBox');
  await shot(s2.p, '46-temp-task-late-join');
  log('اللي دخل وسط المهمة لاقاها', s2Box.ok && /\d+:\d\d/.test(s2Box.text), (s2Box.ok ? '' : s2Box.why + ' — ') + s2Box.text);

  // ولو الطالب فتح تبويب الكويز برضه لازم تفضل ظاهرة
  await s1.p.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  await sleep(700);
  const s1QuizTab = await onScreen(s1.p, '#studentTaskBox');
  log('المهمة ظاهرة والطالب في تبويب الكويز', s1QuizTab.ok, s1QuizTab.ok ? 'ظاهرة' : s1QuizTab.why);
  await shot(s1.p, '47-temp-task-quiz-tab');

  // إنهاء المهمة
  await clickReal(t, '#endTask');
  await sleep(1500);
  const s1Gone = await s1.p.evaluate(() => { const b = document.getElementById('studentTaskBox'); return Boolean(b && b.hidden); });
  const s2Gone = await s2.p.evaluate(() => { const b = document.getElementById('studentTaskBox'); return Boolean(b && b.hidden); });
  const tGone = await t.evaluate(() => { const b = document.getElementById('taskBox'); return Boolean(b && b.hidden); });
  log('إنهاء المهمة شالها من الكل', s1Gone && s2Gone && tGone, 'سارة: ' + (s1Gone ? 'اختفت' : 'لسه شايفاها') + ' / محمد: ' + (s2Gone ? 'اختفت' : 'لسه شايفها') + ' / المعلم: ' + (tGone ? 'اختفت' : 'لسه شايفها'));

  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
