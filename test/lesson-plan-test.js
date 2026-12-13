// اختبار: ٤٢٨ قائمة مهام الحصة، ٤٢٩ خطة محفوظة تُحمَّل بضغطة، ٤٣٠ سجل ما تم شرحه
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

  const bs = await launch();
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('ياسمين'), { waitUntil: 'networkidle2' });
  await sleep(1300);

  // ٤٢٨: قائمة المهام
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('tasksText').value = 'شرح القانون الأول\nحل مثال ١\nكويز سريع';
    document.getElementById('saveTasks').click();
  });
  await sleep(1400);
  const studentTasks = await s.evaluate(() => {
    const box = document.getElementById('studentTasksBox');
    return { hidden: box.hidden, items: [...document.querySelectorAll('#studentTasksList li')].map((li) => li.textContent) };
  });
  check('قائمة المهام وصلت للطالب', studentTasks.hidden === false && studentTasks.items.length === 3, JSON.stringify(studentTasks.items).slice(0, 120));
  check('المهام فيها علامة «مش خلصت»', studentTasks.items.every((t) => t.includes('⬜')), studentTasks.items[0]);

  const progress = await t.evaluate(() => document.getElementById('tasksProgress').textContent);
  check('المعلم شايف تقدم المهام', /0 من 3/.test(progress), progress);

  // نعلّم على مهمة (المعلم يبعت المهام بعلامة تم)
  await t.evaluate(() => {
    const done = [...document.querySelectorAll('#studentTasksList li')]; // مش موجود عند المعلم
    window.__tasks = [{ text: 'شرح القانون الأول', done: true }, { text: 'حل مثال ١', done: false }, { text: 'كويز سريع', done: false }];
  });
  await t.evaluate(() => {
    // نعيد الإرسال من نفس الواجهة: نعلّم على أول مهمة
    const lines = document.getElementById('tasksText').value.split('\n').map((l) => l.trim()).filter(Boolean);
    const tasks = lines.map((text, i) => ({ text, done: i === 0 }));
    send({ type: 'tasks-set', tasks });
  });
  await sleep(1400);
  const afterDone = await s.evaluate(() => [...document.querySelectorAll('#studentTasksList li')].map((li) => li.textContent));
  check('علامة «تم» بتوصل للطالب', afterDone[0].includes('✅') && afterDone[1].includes('⬜'), afterDone.join(' | ').slice(0, 100));
  const progress2 = await t.evaluate(() => document.getElementById('tasksProgress').textContent);
  check('التقدم اتحدّث عند المعلم', /1 من 3/.test(progress2), progress2);

  // ٤٢٩: حفظ خطة وتحميلها
  await t.evaluate(() => {
    window.prompt = () => 'خطة الأحد';
    document.getElementById('savePlanNamed').click();
  });
  await sleep(400);
  const saved = await t.evaluate(() => JSON.parse(localStorage.getItem('saboora:lessonPlans') || '{}'));
  check('الخطة اتحفظت باسم', Array.isArray(saved['خطة الأحد']) && saved['خطة الأحد'].length === 3, JSON.stringify(Object.keys(saved)));

  await t.evaluate(() => {
    document.getElementById('tasksText').value = '';
    window.prompt = () => 'خطة الأحد';
    document.getElementById('loadPlanNamed').click();
  });
  await sleep(1400);
  const loaded = await t.evaluate(() => document.getElementById('tasksText').value);
  check('الخطة اتحمّلت بضغطة', /شرح القانون الأول/.test(loaded), loaded.replace(/\n/g, ' / '));
  const studentAfterLoad = await s.evaluate(() => [...document.querySelectorAll('#studentTasksList li')].map((li) => li.textContent));
  check('الخطة المحمّلة اتبعتت للطالب', studentAfterLoad.length === 3, String(studentAfterLoad.length));

  // ٤٣٠: سجل ما تم شرحه
  await t.evaluate(() => document.getElementById('showCoverage').click());
  await sleep(1200);
  const coverage = await t.evaluate(() => document.getElementById('coverageBox').textContent);
  check('سجل الشرح بيوري صفحات السبورة', /صفحات السبورة/.test(coverage), coverage.slice(0, 80));
  // تحميل الخطة بيعيد المهام من غير علامات «تم»، فالمتوقع ٠ من ٣
  check('سجل الشرح بيوري المهام', /مهام الحصة: 0 من 3/.test(coverage), coverage.slice(0, 160));

  await bs.close();
  await bt.close();
})();
