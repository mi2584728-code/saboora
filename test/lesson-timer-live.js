// مؤقت الحصة: المعلم بيحدد المدة، الطالب بيشوف باقي الوقت في الشريط العلوي، ويفضل بعد الريفريش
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
const chipState = (page) => page.evaluate(() => {
  const c = document.getElementById('lessonLeftChip');
  if (!c) return { ok: false, text: '', why: 'مفيش شريط' };
  const r = c.getBoundingClientRect();
  const onScreen = !c.hidden && r.width > 0 && r.top >= 0 && r.top < innerHeight && r.left >= 0 && r.left < innerWidth;
  return { ok: onScreen, text: c.textContent.trim(), why: c.hidden ? 'مخفي' : (onScreen ? '' : 'برّه الشاشة') };
});
const toSeconds = (text) => { const m = text.match(/(\d+):(\d\d)/); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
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
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
    await sleep(1200);
    return p;
  };
  const s1 = await join('سارة');
  log('طالب دخل', true, 'سارة');
  const before = await chipState(s1);
  log('مفيش مؤقت قبل ما المعلم يشغله', !before.ok, before.ok ? 'ظاهر (' + before.text + ')' : 'مخفي');

  // المعلم يشغّل مؤقت ٥ دقايق
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(700);
  await t.evaluate(() => { const m = document.getElementById('lessonMinutes'); if (m) { m.value = '5'; m.dispatchEvent(new Event('input', { bubbles: true })); } });
  const started = await clickReal(t, '#startLessonTimer');
  await sleep(2500);
  const tClock = await t.evaluate(() => { const c = document.getElementById('lessonClock'); return c ? { hidden: c.hidden, text: c.textContent.trim() } : null; });
  log('المعلم شغّل المؤقت', started && Boolean(tClock) && !tClock.hidden, tClock ? tClock.text : 'مفيش عنصر');

  const c1 = await chipState(s1);
  const sec1 = toSeconds(c1.text);
  log('الطالب شاف باقي الوقت', c1.ok && sec1 > 200 && sec1 <= 300, (c1.ok ? '' : c1.why + ' — ') + c1.text);
  await s1.screenshot({ path: OUT + '/49-lesson-timer-student.png' }).catch(() => {});

  // بينقص فعلاً
  await sleep(3000);
  const c2 = await chipState(s1);
  log('العدّاد بينقص', c2.ok && toSeconds(c2.text) > 0 && toSeconds(c2.text) < sec1, c2.text);

  // طالب يدخل بعد ما المؤقت شغال
  const s2 = await join('محمد');
  const c3 = await chipState(s2);
  log('اللي دخل بعد كده شاف باقي الوقت', c3.ok && toSeconds(c3.text) > 0, (c3.ok ? '' : c3.why + ' — ') + c3.text);

  // المعلم يعمل ريفريش: المؤقت يفضل من السيرفر
  await t.reload({ waitUntil: 'networkidle2', timeout: 90000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  // نستنى المؤقت يظهر على الشاشة فعلاً قبل ما نصوّر (الصورة لازم توري اللي بنقوله)
  let tClock2 = null;
  for (let i = 0; i < 30; i += 1) {
    await sleep(1000);
    tClock2 = await t.evaluate(() => { const c = document.getElementById('lessonClock'); if (!c || c.hidden) return { hidden: true, text: '' }; const r = c.getBoundingClientRect(); return { hidden: false, text: c.textContent.trim(), onScreen: r.top >= 0 && r.top < innerHeight && r.width > 0 }; }).catch(() => null);
    if (tClock2 && !tClock2.hidden && tClock2.onScreen) break;
  }
  log('المؤقت فضل بعد ريفريش المعلم', Boolean(tClock2) && !tClock2.hidden && toSeconds(tClock2.text) > 0, tClock2 ? (tClock2.hidden ? 'مخفي' : tClock2.text) : 'مفيش عنصر');
  await t.screenshot({ path: OUT + '/50-lesson-timer-teacher.png' }).catch(() => {});

  // الشريط العلوي للطالب: مفيش زحمة ولا خروج عن الشاشة، والوقت هو الأوضح
  const layout = await s1.evaluate(() => {
    const chip = document.getElementById('lessonLeftChip');
    const name = document.getElementById('studentName');
    const code = document.getElementById('codeChip');
    const r = chip.getBoundingClientRect();
    const nameSize = parseFloat(getComputedStyle(name).fontSize);
    const chipSize = parseFloat(getComputedStyle(chip).fontSize);
    const codeSize = parseFloat(getComputedStyle(code).fontSize);
    return {
      overflowX: document.documentElement.scrollWidth - innerWidth,
      chipInside: r.left >= -1 && r.right <= innerWidth + 1 && r.width > 0,
      chipText: chip.textContent.trim(),
      timerBiggest: chipSize > nameSize && chipSize > codeSize,
      sizes: { name: nameSize, chip: chipSize, code: codeSize }
    };
  });
  log('الشريط العلوي على ٣٩٠: الوقت واضح ومفيش زحمة', layout.overflowX <= 1 && layout.chipInside && layout.timerBiggest, 'خروج أفقي: ' + layout.overflowX + ' / مقاسات: ' + JSON.stringify(layout.sizes));

  // على شاشة كبيرة
  await s1.setViewport({ width: 1440, height: 900 });
  await sleep(1200);
  const wide = await s1.evaluate(() => {
    const chip = document.getElementById('lessonLeftChip');
    const r = chip.getBoundingClientRect();
    return { ok: !chip.hidden && r.width > 0 && r.right <= innerWidth + 1, text: chip.textContent.trim(), overflowX: document.documentElement.scrollWidth - innerWidth };
  });
  log('الوقت ظاهر على ١٤٤٠', wide.ok && wide.overflowX <= 1, wide.text + ' / خروج: ' + wide.overflowX);
  await s1.screenshot({ path: OUT + '/51-lesson-timer-1440.png' }).catch(() => {});
  await s1.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await sleep(800);

  // آخر الوقت: «خلصت الحصة» لازم تبان في نفس المكان من غير ما تتقص
  // (بنحط وقت نهاية عدّى بنفس الدالة اللي رسالة السيرفر بتستخدمها)
  await s1.evaluate(() => { if (typeof renderLessonLeft === 'function') renderLessonLeft(Date.now() - 1000); });
  await sleep(1200);
  const zero = await chipState(s1);
  const zeroFit = await s1.evaluate(() => {
    const chip = document.getElementById('lessonLeftChip');
    const r = chip.getBoundingClientRect();
    return { inside: r.left >= -1 && r.right <= innerWidth + 1 && r.width > 0, overflowX: document.documentElement.scrollWidth - innerWidth, text: chip.textContent.trim() };
  });
  log('آخر الوقت: «خلصت الحصة» بانت ومقاسها مظبوط', zero && zero.ok && /خلصت الحصة/.test(zero.text) && zeroFit.inside && zeroFit.overflowX <= 1, zeroFit.text + ' / خروج: ' + zeroFit.overflowX);
  await s1.screenshot({ path: OUT + '/52-lesson-timer-zero.png' }).catch(() => {});

  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
