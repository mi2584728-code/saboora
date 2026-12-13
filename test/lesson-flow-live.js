// تدفق الحصة كامل على الموقع الحي: بدء الحصة → كويز → حضور → إغلاق وتصدير
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const OUT = '/downloads/flow';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync('/tmp/dl', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail);
}
async function clickReal(page, sel) {
  // نسكرول، نستنى لحظة، وبعد كده نقيس المكان من جديد — الصفحة بتتغيّر تحت إيدينا
  // (زي صندوق «بيجاوب دلوقتي» اللي بيظهر ويختفي) فالكليك لازم يكون على المكان النهائي.
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); }, sel).catch(() => {});
  await sleep(200);
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, disabled: Boolean(el.disabled) };
  }, sel);
  if (!box || !box.w) return false;
  if (box.disabled) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
async function shot(page, name) { try { await page.screenshot({ path: OUT + '/' + name + '.png' }); } catch {} }

(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-extensions', '--disable-background-timer-throttling'] });
  const t = await b.newPage();
  await t.setViewport({ width: 1280, height: 800 });
  t.on('dialog', async (d) => { await d.accept(); });
  const bcdp = await b.target().createCDPSession();
  await bcdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp/dl', eventsEnabled: true }).catch(async () => {
    const cdp = await t.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp/dl' });
  });

  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  await t.waitForFunction(() => { const c = document.getElementById('codeChip'); return c && c.textContent.trim().length >= 4; }, { timeout: 30000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  log('غرفة جديدة على الحي', /^[A-Z0-9]{4,8}$/.test(code), code);
  await shot(t, '01-teacher-board');

  // الطالب على موبايل
  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  const joined = await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 60000 }).then(() => true).catch(() => false);
  log('الطالب دخل الغرفة من الموبايل', joined, await s.evaluate(() => (document.getElementById('studentName') || {}).textContent || ''));
  await sleep(1500);
  await shot(s, '02-student-joined');
  const seen = await t.waitForFunction(() => /المتصلون الآن: [1-9]/.test((document.getElementById('onlineLine') || {}).textContent || ''), { timeout: 30000 }).then(() => true).catch(() => false);
  log('المعلم شاف الطالب متصل', seen, await t.$eval('#onlineLine', (e) => e.textContent));

  // طالب تاني: هيجاوب غلط عشان نتأكد من «أعد السؤال للغلطانيين»
  const s2 = await b.newPage();
  await s2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s2.on('dialog', async (d) => { await d.accept(); });
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('محمد'), { waitUntil: 'networkidle2', timeout: 90000 });
  const joined2 = await s2.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 60000 }).then(() => true).catch(() => false);
  log('طالب تاني دخل الغرفة', joined2, joined2 ? 'محمد' : 'ما دخلش');
  await sleep(1200);

  console.log('T', Date.now()%100000, 'before start click');
  // ١) بدء الحصة
  await clickReal(t, '#startLessonBtn').catch((e)=>console.log('CLICKERR', e.message.slice(0,80)));
  console.log('T', Date.now()%100000, 'after start click');
  const started = await t.waitForFunction(() => {
    const b = document.getElementById('startLessonBtn');
    return b && /بدأت/.test(b.textContent);
  }, { timeout: 15000 }).then(() => true).catch(() => false);
  log('ابدأ الحصة', started, await t.$eval('#startLessonBtn', (e) => e.textContent.trim()));
  await sleep(600);
  await shot(t, '03-lesson-started');

  // ٢) كويز
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(700);
  await t.$eval('#qText', (e) => { e.value = 'ما ناتج ٧ × ٨؟'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  const opts = await t.$$eval('#optionsList .opt', (els) => els.length);
  await t.$$eval('#optionsList .opt', (els) => {
    const vals = ['٥٤', '٥٦', '٦٣', '٤٨'];
    els.forEach((el, i) => { el.value = vals[i] || 'خيار ' + (i + 1); el.dispatchEvent(new Event('input', { bubbles: true })); });
  });
  await t.select('#correctIndex', '1');
  await clickReal(t, '#startQuiz');
  await sleep(1800);
  await shot(t, '04-quiz-teacher');
  const qShown = await s.waitForFunction(() => { const c = document.getElementById('quizCard'); return c && !c.hidden; }, { timeout: 30000 }).then(() => true).catch(() => false);
  log('السؤال وصل للطالب (' + opts + ' خيارات)', qShown, qShown ? await s.$eval('#quizQuestion', (e) => e.textContent.trim()) : 'مفيش سؤال');
  await clickReal(s, '.tab[data-panel="quizPanel"]');
  await sleep(700);
  await shot(s, '05-quiz-student');

  // مين لسه ما جاوبش (قبل ما الطالب يجاوب)
  await sleep(800);
  const waiting = await t.$eval('#waitingLine', (e) => ({ hidden: e.hidden, text: e.textContent })).catch(() => null);
  log('المعلم شاف مين لسه ما جاوبش', Boolean(waiting) && !waiting.hidden && /سارة/.test(waiting.text), waiting ? (waiting.hidden ? 'مخفي' : waiting.text) : 'مفيش عنصر');

  // الطالب يجاوب
  let answered = false;
  if (qShown) {
    // سارة تجاوب صح (الخيار التاني) — كده «أعد السؤال للغلطانيين» المفروض تروح لمحمد بس
    await s.evaluate(() => { const btns = document.querySelectorAll('#quizOptions button'); if (btns[1]) btns[1].click(); });
    await sleep(2000);
    answered = await s.evaluate(() => {
      const txt = document.body.innerText;
      return /إجابتك وصلت|تم إرسال|وصلت ✓/.test(txt);
    });
    log('الطالب جاوب وشاف تأكيد', answered, (await s.evaluate(() => document.body.innerText)).slice(0, 0) || '');
    await shot(s, '06-student-answered');
    const counted = await t.waitForFunction(() => {
      const box = document.getElementById('answeredLine');
      return box && /أجاب|لم يجب/.test(box.textContent || '') && /\d/.test(box.textContent || '');
    }, { timeout: 20000 }).then(() => true).catch(() => false);
    log('المعلم شاف الإجابة', counted, await t.evaluate(() => {
      const b = document.getElementById('answeredLine');
      return b ? b.textContent.trim().slice(0, 60) : 'مفيش صندوق إجابات';
    }));
  }
  // محمد يجاوب غلط (الخيار الأول، الصح هو التاني)
  await s2.evaluate(() => { const b = document.querySelector('#quizOptions button'); if (b) b.click(); });
  await sleep(1800);

  // أظهر الإجابة + إنهاء
  await clickReal(t, '#revealQuiz');
  await sleep(1500);
  const revealed = await s.waitForFunction(() => {
    const opts = [...document.querySelectorAll('#quizOptions button')].map((b) => b.textContent);
    const fb = document.getElementById('quizFeedback');
    return opts.some((x) => x.includes('✓')) && fb && !fb.hidden;
  }, { timeout: 15000 }).then(() => true).catch(() => false);
  log('الطالب شاف الإجابة الصح', revealed, await s.evaluate(() => (document.getElementById('quizFeedback') || {}).textContent || ''));
  await shot(s, '07-student-reveal');

  // «أعد السؤال للغلطانيين»: لازم يظهر بعد الكشف لأن فيه واحد غلط، والسؤال يرجع له هو بس
  const retryShown = await t.waitForFunction(() => { const r = document.getElementById('retryWrong'); return r && !r.hidden; }, { timeout: 20000 }).then(() => true).catch(() => false);
  log('زرار «أعد السؤال للغلطانيين» ظهر', retryShown, retryShown ? 'ظاهر' : 'مخفي');
  if (retryShown) {
    await clickReal(t, '#retryWrong');
    await sleep(1800);
    const s2Again = await s2.evaluate(() => { const c = document.getElementById('quizCard'); return Boolean(c && !c.hidden); });
    const s1Cleared = await s.evaluate(() => {
      const c = document.getElementById('quizCard');
      const e = document.getElementById('quizEmpty');
      return Boolean((c && c.hidden) || (e && !e.hidden));
    });
    log('السؤال رجع للغلطان بس', s2Again && s1Cleared, 'محمد: ' + (s2Again ? 'استلم السؤال' : 'مفيش سؤال') + ' / سارة: ' + (s1Cleared ? 'اتشال منها' : 'لسه شايفاه'));
    await shot(s2, '07b-student-retry');
  }
  await t.evaluate(() => { const e = document.getElementById('endQuiz'); if (e && !e.disabled) e.click(); });
  await sleep(800);

  // ٣) حضور
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(1200);
  const marked = await t.evaluate(() => {
    const row = [...document.querySelectorAll('#attendanceList .attendee')].find((r) => r.textContent.includes('سارة'));
    if (!row) return 'مفيش صف للطالب';
    const btn = [...row.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('حاضر'));
    if (!btn) return 'مفيش زرار حاضر';
    btn.click();
    return 'اتضغط حاضر';
  });
  await sleep(1500);
  const markedOk = await t.evaluate(() => {
    const row = [...document.querySelectorAll('#attendanceList .attendee')].find((r) => r.textContent.includes('سارة'));
    return row ? row.textContent.includes('حاضر ✓') : false;
  });
  log('تسجيل الحضور', markedOk, marked);
  await shot(t, '08-attendance');

  // حضور جماعي بضغطة واحدة
  await clickReal(t, '#markAllPresent');
  await sleep(1200);
  const allPresent = await t.evaluate(() => {
    const rows = [...document.querySelectorAll('#attendanceList .attendee')];
    return rows.length > 0 && rows.every((r) => r.textContent.includes('حاضر ✓'));
  });
  log('«الكل حاضر» بضغطة واحدة', allPresent, (await t.$$eval('#attendanceList .attendee', (els) => els.length)) + ' صف');
  await shot(t, '08b-attendance-all');

  // ٤) الحصة خلصت + تقرير + تصدير
  await clickReal(t, '#lessonDone');
  await sleep(2000);
  const report = await t.evaluate(() => {
    const box = document.getElementById('reportBox');
    return box ? box.textContent.trim().slice(0, 120) : 'مفيش تقرير';
  });
  log('التقرير ظهر بعد الإغلاق', report !== 'مفيش تقرير' && report.length > 10, report);
  const overShown = await s.waitForFunction(() => {
    const c = document.getElementById('lessonOverCard');
    return c && !c.hidden;
  }, { timeout: 15000 }).then(() => true).catch(() => false);
  log('الطالب شاف شاشة نهاية الحصة', overShown, overShown ? await s.$eval('#lessonOverStats', (e) => e.textContent) : 'مفيش شاشة');
  await shot(s, '09b-student-lesson-over');

  await shot(t, '09-report');

  // ورقة ملخص الحصة: أرقام + تصدير
  const sheetOpen = await t.evaluate(() => {
    const el = document.getElementById('lessonSheet');
    return el ? !el.hidden : false;
  });
  const sheetText = await t.evaluate(() => {
    const el = document.getElementById('lessonSheetBody');
    return el ? el.innerText.replace(/\s+/g, ' ').slice(0, 200) : '';
  });
  log('ورقة ملخص الحصة ظهرت', sheetOpen, sheetText);
  await shot(t, '10-lesson-sheet');

  // إعادة الفتح من تبويب الحضور بعد الإغلاق
  await clickReal(t, '#sheetClose');
  await sleep(600);
  const closed = await t.evaluate(() => document.getElementById('lessonSheet').hidden);
  await clickReal(t, '#openSheetBtn');
  await sleep(700);
  const reopened = await t.evaluate(() => !document.getElementById('lessonSheet').hidden);
  log('الملخص يتفتح تاني من تبويب الحضور', closed && reopened, 'اتقفل: ' + closed + ' / اتفتح: ' + reopened);

  await clickReal(t, '#sheetDownloadHtml');
  await sleep(2000);
  await clickReal(t, '#sheetDownloadCsv');
  await sleep(2000);
  const files = fs.existsSync('/tmp/dl') ? fs.readdirSync('/tmp/dl') : [];
  const htmlFile = files.find((f) => /\.html$/.test(f));
  const csvFile = files.find((f) => /\.csv$/.test(f));
  log('تقرير الحصة نزل كملف HTML', Boolean(htmlFile), htmlFile || files.join(',') || 'مفيش ملف');
  log('كشف الحضور نزل CSV', Boolean(csvFile), csvFile || files.join(',') || 'مفيش ملف');
  if (htmlFile) {
    const content = fs.readFileSync('/tmp/dl/' + htmlFile, 'utf8');
    log('ملف التقرير فيه أرقام الحصة', /تقرير حصة/.test(content) && /سارة/.test(content), content.length + ' حرف');
  }

  await clickReal(t, '#sheetSaveArchive');
  await sleep(1200);
  const saved = await t.evaluate(() => {
    const raw = localStorage.getItem('sessionArchive') || '[]';
    try { return JSON.parse(raw).length; } catch { return -1; }
  });
  log('الحصة اتحفظت في الأرشيف', saved > 0, 'عدد الحصص في الأرشيف: ' + saved);


  // حصة جديدة بنفس الكود: الطالب يفضل في الغرفة وشاشة النهاية تختفي
  await clickReal(t, '#sheetNewLesson');
  await sleep(2000);
  const resetOk = await s.evaluate(() => {
    const over = document.getElementById('lessonOverCard');
    const board = document.getElementById('boardPanel');
    return Boolean(over && over.hidden && board && board.classList.contains('active'));
  });
  const stillThere = await t.$eval('#onlineLine', (e) => e.textContent);
  const onlineCount = Number((stillThere.match(/(\d+)/) || [])[1] || 0);
  log('حصة جديدة بنفس الكود والطلبة فضلوا', resetOk && onlineCount === 2, stillThere);
  await shot(t, '10b-new-lesson');

  fs.writeFileSync(OUT + '/results.json', JSON.stringify(results, null, 1));
  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
