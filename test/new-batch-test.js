// اختبار دفعة ٤٦١–٥٠٠: قفل السؤال، سؤال مجهول، نقط الطالب، أسرع/أدق، بحث السجل، اختصارات، حجم خط السؤال
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const launch = () => puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844 }
});

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);

  const students = [];
  for (const name of ['ليلى', 'فادي']) {
    const b = await launch();
    const p = await b.newPage();
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2' });
    await sleep(1100);
    students.push({ b, p, name });
  }

  // ---------- ٤٨١: قفل السؤال ----------
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '٢ + ٢ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '٤'; o[1].value = '٥'; o[2].value = '٦'; o[3].value = '٧';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1400);
  await t.evaluate(() => document.getElementById('lockQuiz').click());
  await sleep(1000);
  const lockBtn = await t.evaluate(() => document.getElementById('lockQuiz').textContent);
  check('زر القفل بيتحول لـ«فتح السؤال»', /فتح/.test(lockBtn), lockBtn);

  // الطالب يحاول يجاوب والسؤال مقفول
  await students[0].p.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab')].find((b) => /الكويز/.test(b.textContent));
    if (tab) tab.click();
    document.querySelectorAll('#quizOptions button')[0].click();
  });
  await sleep(1200);
  const answeredWhileLocked = await t.evaluate(() => document.getElementById('answeredLine').textContent);
  check('مفيش إجابة والسؤال مقفول', /لم يجب|0/.test(answeredWhileLocked), answeredWhileLocked);

  // نفتح السؤال ونجاوب
  await t.evaluate(() => document.getElementById('lockQuiz').click());
  await sleep(800);
  await students[0].p.evaluate(() => document.querySelectorAll('#quizOptions button')[0].click());
  await sleep(1200);
  const answeredAfterUnlock = await t.evaluate(() => document.getElementById('answeredLine').textContent);
  check('الإجابة اشتغلت بعد الفتح', /1/.test(answeredAfterUnlock), answeredAfterUnlock);

  // ---------- ٤٧٥: أسرع ٣ ----------
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1300);
  const fastest = await t.evaluate(() => document.getElementById('fastestBox').textContent);
  check('لوحة أسرع ٣ ظهرت', /أسرع ٣/.test(fastest), fastest.slice(0, 70));

  // ---------- ٤٩٥: نقط الطالب ----------
  const points = await students[0].p.evaluate(() => {
    const bar = document.getElementById('studentPointsBar');
    return { hidden: bar.hidden, value: document.getElementById('studentPointsValue').textContent };
  });
  check('شريط نقط الطالب ظاهر ومتحدّث', points.hidden === false && Number(points.value) > 0, JSON.stringify(points));

  // ---------- ٤٦٥: سؤال مجهول ----------
  await students[1].p.evaluate(() => {
    document.getElementById('anonQuestionInput').value = 'ممكن نعيد المثال التاني؟';
    document.getElementById('anonQuestionSend').click();
  });
  await sleep(1200);
  const anonShown = await t.evaluate(() => {
    // المعلم بيستقبل السؤال المجهول كإشعار — نتحقق من ظهوره في الصفحة
    return document.body.textContent.includes('ممكن نعيد المثال التاني') || document.querySelector('.notice.info') !== null;
  });
  const anonStatus = await students[1].p.evaluate(() => (document.getElementById('statusBox') || {}).textContent || '');
  check('الطالب اتأكد إن سؤاله وصل', /مجهول/.test(anonStatus), anonStatus.slice(0, 60));

  const anonBox = await t.evaluate(() => {
    const box = document.getElementById('anonBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('المعلم شايف السؤال المجهول من غير اسم', anonBox.hidden === false && /سؤال مجهول/.test(anonBox.text) && !/فادي/.test(anonBox.text), anonBox.text.slice(0, 70));

  // ---------- ٤٦٦: تقسيم بالحجم ----------
  const bySize = await t.evaluate(() => {
    window.prompt = () => '1 لكل مجموعة';
    document.getElementById('makeGroups').click();
    return document.getElementById('groupsBox').textContent;
  });
  check('تقسيم بالحجم بيعمل مجموعة لكل طالب', /فريق 1/.test(bySize) && /فريق 2/.test(bySize), bySize.slice(0, 70));

  // ---------- ٤٩١ و٤٩٩: البنك وقالب الكويز ----------
  const bank = await t.evaluate(() => {
    localStorage.setItem('quizBank', JSON.stringify([{ text: 'سؤال من البنك', options: ['أ', 'ب'], correct: 0, kind: 'mcq' }]));
    window.prompt = () => '1';
    document.getElementById('pickFromBank').click();
    return document.getElementById('qText').value;
  });
  check('سؤال من البنك اتحمّل في الفورم', /سؤال من البنك/.test(bank), bank);

  const template = await t.evaluate(() => {
    document.getElementById('quizSeconds').value = '30';
    document.getElementById('saveQuizTemplate').click();
    document.getElementById('quizSeconds').value = '0';
    document.getElementById('loadQuizTemplate').click();
    return document.getElementById('quizSeconds').value;
  });
  check('قالب الكويز بيرجّع الإعدادات', template === '30', template);

  // ---------- ٥٠٠: ما الجديد ----------
  const whatsNew = await t.evaluate(() => {
    let message = '';
    window.alert = (text) => { message = text; };
    document.getElementById('whatsNew').click();
    return message;
  });
  check('صفحة «ما الجديد» بتعرض الإصدار', /الإصدار/.test(whatsNew), whatsNew.slice(0, 60));

  // ---------- ٤٦٩: بحث في سجل الأحداث ----------
  await t.evaluate(() => document.getElementById('showEvents').click());
  await sleep(1000);
  const searchResult = await t.evaluate(() => {
    const input = document.getElementById('eventsSearch');
    input.value = 'إجابة';
    input.dispatchEvent(new Event('input'));
    const withQuery = document.getElementById('eventsBox').textContent;
    input.value = 'كلمة-مش-موجودة';
    input.dispatchEvent(new Event('input'));
    const noResult = document.getElementById('eventsBox').textContent;
    return { withQuery, noResult };
  });
  check('بحث السجل بيلاقي أحداث', /بحث: إجابة/.test(searchResult.withQuery), searchResult.withQuery.slice(0, 60));
  check('بحث السجل بيقول مفيش نتايج', /مفيش نتايج/.test(searchResult.noResult), searchResult.noResult.slice(0, 40));

  // ---------- ٤٨٩: مين شارك النهاردة ----------
  const participation = await t.evaluate(() => {
    lastParticipation = [{ name: 'ليلى', participated: true }, { name: 'فادي', participated: false }];
    renderReport([{ name: 'ليلى', correct: 1, answered: 1 }], []);
    return document.getElementById('reportBox').textContent;
  });
  check('تقرير الحصة بيقول مين شارك', /شارك النهاردة: 1 من 2/.test(participation), participation.slice(0, 90));

  // ---------- ٤٧١: اختصارات لوحة المفاتيح ----------
  const shortcut = await t.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    const afterE = document.querySelector('.tool-btn.active').dataset.tool;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    const afterP = document.querySelector('.tool-btn.active').dataset.tool;
    return { afterE, afterP };
  });
  check('اختصار E بيختار الممحاة', shortcut.afterE === 'eraser', shortcut.afterE);
  check('اختصار P بيرجّع القلم', shortcut.afterP === 'pen', shortcut.afterP);

  // ---------- ٤٧٨: حجم خط السؤال ----------
  const fontSizes = await students[0].p.evaluate(() => {
    const q = document.getElementById('quizQuestion');
    const shortText = 'سؤال قصير';
    const longText = 'س'.repeat(140);
    // نحاكي العرض بحالتين
    const before = q.style.fontSize;
    currentQuiz = { ...currentQuiz, text: longText, revealed: false };
    renderQuiz();
    const long = q.style.fontSize;
    currentQuiz = { ...currentQuiz, text: shortText };
    renderQuiz();
    const short = q.style.fontSize;
    return { before, long, short };
  });
  check('السؤال الطويل بياخد خط أصغر', fontSizes.long === '1rem', JSON.stringify(fontSizes));
  check('السؤال القصير بيرجع للخط العادي', fontSizes.short === '', JSON.stringify(fontSizes));

  for (const st of students) await st.b.close();
  await bt.close();
})();
