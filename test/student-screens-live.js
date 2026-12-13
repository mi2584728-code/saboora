// شاشات الطالب الحرجة: الانتظار، كود غلط، انتهاء الحصة، وانقطاع الاتصال في نص سؤال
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
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  }, sel);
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

  // ١) كود غلط
  const bad = await b.newPage(); await bad.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  bad.on('dialog', async (d) => { await d.accept(); });
  await bad.goto(BASE + '/student.html?code=ZZZZZZ&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await sleep(4000);
  const badState = await bad.evaluate(() => {
    const e = document.getElementById('errorBox');
    const w = document.getElementById('waitingOverlay');
    return { errorHidden: e ? e.hidden : 'مفيش', errorText: e ? e.textContent.trim().slice(0, 60) : '', waiting: w ? !w.hidden : 'مفيش' };
  });
  row('كود غلط بيقول للطالب إن الكود غلط على طول', !badState.errorHidden && /مفيش فصل|الكود/.test(badState.errorText) && !/اتعاد تشغيله/.test(badState.errorText), JSON.stringify(badState));
  await bad.close();

  // ٢) شاشة الانتظار: لازم تبان أول ما الصفحة تفتح وبعدين تتشال
  const s = await b.newPage(); await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  // بنسجّل حالة شاشة الانتظار أول ما الصفحة تتحمّل (قبل أي اتصال)، مش بعد ما نستنى
  await s.evaluateOnNewDocument(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const w = document.getElementById('waitingOverlay');
      window.__waitingAtStart = w ? !w.hidden : false;
    });
  });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'domcontentloaded', timeout: 90000 });
  const waitingShown = await s.evaluate(() => Boolean(window.__waitingAtStart)).catch(() => false);
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(1200);
  const waitingGone = await s.evaluate(() => { const w = document.getElementById('waitingOverlay'); return !w || w.hidden; });
  row('شاشة الانتظار تبان وبعدين تتشال', waitingShown && waitingGone, 'ظهرت: ' + waitingShown + ' / اختفت: ' + waitingGone);

  // ٣) انقطاع الاتصال في نص سؤال
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(400);
  await t.evaluate(() => {
    document.getElementById('quizKind').value = 'mcq';
    document.getElementById('qText').value = '٢ + ٢ = ؟';
    const ready = document.getElementById('readyToggle'); if (ready) ready.checked = false;
    [...document.querySelectorAll('#optionsList .opt')].forEach((el, i) => { el.value = ['٤', '٥', '٣', '٦'][i] || ''; });
    document.getElementById('startQuiz').click();
  });
  await sleep(2200);
  const optionsShown = await s.evaluate(() => document.querySelectorAll('#quizOptions .option').length);
  // نقطع الاتصال
  await s.evaluate(() => { try { socket.close(); } catch { /* تجاهل */ } });
  await sleep(800);
  const offlineNow = await s.evaluate(() => ({ state: socket.readyState, badge: (document.getElementById('sendBadge') || {}).textContent || '' }));
  // الطالب بيجاوب وهو مقطوع
  const answered = await s.evaluate(() => {
    const opt = document.querySelector('#quizOptions .option');
    if (!opt) return false;
    opt.click();
    return true;
  });
  await sleep(1500);
  const heldBadge = await s.evaluate(() => { const b2 = document.getElementById('sendBadge'); return b2 ? b2.textContent.trim() : ''; });
  row('إجابة وقت الانقطاع بتتحفظ مش بتضيع', optionsShown > 0 && answered && /محفوظة/.test(heldBadge), 'خيارات: ' + optionsShown + ' / حالة السوكيت: ' + offlineNow.state + ' / شيب: «' + heldBadge + '»');

  // نستنى رجوع الشبكة والطالب يبعت لوحده
  let sent = '';
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    sent = await s.evaluate(() => { const b2 = document.getElementById('sendBadge'); return b2 ? b2.textContent.trim() : ''; });
    if (/وصلت/.test(sent)) break;
  }
  row('أول ما الشبكة ترجع الإجابة بتتبعت لوحدها', /وصلت/.test(sent), 'شيب: «' + sent + '»');
  await t.evaluate(() => { const r = document.getElementById('revealQuiz'); if (r && !r.disabled) r.click(); });
  await sleep(1500);
  const teacherSaw = await t.evaluate(() => { const d = document.getElementById('detailBox'); return d ? d.textContent.replace(/\s+/g, ' ').slice(0, 70) : ''; });
  row('المعلم استلم الإجابة اللي كانت معلّقة', /سارة/.test(teacherSaw), teacherSaw || 'مفيش تفاصيل');

  // ٤) انتهاء الحصة — طالب تاني (لسه صفر نقط) يدخل قبل القفل
  const z = await b.newPage(); await z.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  z.on('dialog', async (d) => { await d.accept(); });
  await z.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('يوسف'), { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => {});
  await sleep(2000);
  await t.evaluate(() => { const c = document.getElementById('closeRoom'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(2500);
  const over = await s.evaluate(() => {
    const card = document.getElementById('lessonOverCard');
    const vis = (sel) => { const el = document.querySelector(sel); if (!el) return 'مفيش'; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return {
      hidden: card ? card.hidden : 'مفيش',
      text: card ? card.textContent.replace(/\s+/g, ' ').trim().slice(0, 70) : '',
      locked: document.body.classList.contains('lesson-over'),
      hand: vis('#raiseHand'),
      chat: vis('#chatCard'),
      tools: vis('#studentTools') || vis('#viewTools'),
      tabs: vis('.tabs'),
      badge: (document.getElementById('connBadge') || {}).textContent || ''
    };
  });
  row('انتهاء الحصة بيبان للطالب بنقطه', over.hidden === false && /نقطك|مفيش نقط/.test(over.text), JSON.stringify(over.text));
  row('بعد النهاية أدوات الحصة والاتصال مقفولة', over.locked && over.hand === false && over.chat === false && over.tools === false && over.tabs === false && /انتهت/.test(over.badge), JSON.stringify({ locked: over.locked, hand: over.hand, chat: over.chat, tools: over.tools, tabs: over.tabs, badge: over.badge }));

  // طالب عنده صفر نقط: الشاشة بتقول «مفيش نقط لسه» مش «٠»
  const zeroText = await z.evaluate(() => {
    const el = document.getElementById('lessonOverStats');
    return el ? el.textContent.trim() : '';
  });
  row('صفر نقط بيتقال بالكلام', /مفيش نقط لسه/.test(zeroText) && !/٠/.test(zeroText), '«' + zeroText + '»');
  await z.close();

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
