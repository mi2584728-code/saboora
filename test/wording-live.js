// صياغة الأعداد والموعد والتباين: العدّ العربي من الجذر، سطر الموعد بالعربي، وزرار «إجابة» مقروء
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, detail) { results.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); }, sel).catch(() => {});
  await sleep(200);
  const box = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, d: Boolean(el.disabled) }; }, sel);
  if (!box || !box.w || box.d) return false;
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

  // ١) صيغ العدّ
  const forms = await t.evaluate(() => ({
    m1: arCount(1, AR_FORMS.minutes), m0: arCount(0, AR_FORMS.minutes), m2: arCount(2, AR_FORMS.minutes),
    m5: arCount(5, AR_FORMS.minutes), m12: arCount(12, AR_FORMS.minutes), o1: arCount(1, AR_FORMS.online)
  }));
  log('العدّ العربي من الجذر', forms.m1 === 'دقيقة واحدة' && forms.m0 === '٠ دقيقة' && forms.m2 === 'دقيقتين' && forms.m5 === '٥ دقايق' && forms.m12 === '١٢ دقيقة' && forms.o1 === 'متصل واحد', JSON.stringify(forms));

  // ٢) شيب «متصل واحد» مع طالب واحد
  const p1 = await b.newPage(); await p1.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await sleep(2500);
  const chip1 = await t.evaluate(() => document.getElementById('onlineChip').textContent.replace(/\s+/g, ' ').trim());
  log('شيب طالب واحد بيقول «متصل واحد»', chip1 === 'متصل واحد', chip1);

  // ٣) سطر الموعد بالعربي
  await t.evaluate(() => {
    const el = document.getElementById('lessonStart');
    el.value = '2026-12-20T17:30';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await sleep(400);
  const human = await t.evaluate(() => {
    const el = document.getElementById('lessonStartHuman');
    return { hidden: el.hidden, text: el.textContent.trim(), onScreen: el.getBoundingClientRect().height > 0 };
  });
  const arabicOnly = !/[0-9]/.test(human.text) && !/mm|dd|yyyy/i.test(human.text);
  log('سطر الموعد بالعربي تحت الخانة', !human.hidden && human.onScreen && /الموعد:/.test(human.text) && arabicOnly, JSON.stringify(human));

  // ٤) تباين زرار «إجابة»
  const contrast = await t.evaluate(() => {
    const el = document.getElementById('quickReveal');
    const cs = getComputedStyle(el);
    const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    const bg = parse(cs.backgroundColor); const fg = parse(cs.color);
    const l1 = L(bg), l2 = L(fg);
    return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
  });
  log('تباين زرار «إجابة» ٤.٥:١ أو أكتر', contrast >= 4.5, String(contrast));

  // ٥) رسالة بدء المؤقت بالعربي (بنقفل صفحة الطالب الأول عشان مفيش رسائل دخول تغطي الحالة)
  await p1.close();
  await sleep(700);
  // بنقرا رسالة الحالة في نفس اللحظة (قبل أي رسالة دخول/خروج تغطيها)
  const started = await t.evaluate(() => {
    document.getElementById('lessonMinutes').value = '٥';
    document.getElementById('startLessonTimer').click();
    return (document.getElementById('statusBox') || {}).textContent || '';
  });
  await sleep(600);
  log('رسالة بدء المؤقت بالعربي', /مؤقت الحصة بدأ: ٥ دقايق/.test(started), started.slice(0, 60));

  await b.close();
  const pass = results.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + results.length);
  process.exit(pass === results.length ? 0 : 1);
})();
