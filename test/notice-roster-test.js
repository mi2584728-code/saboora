// اختبار: إشعار قبل الحصة، الملخص الأسبوعي، قائمة طلابي، واستئناف كويز بعد تحديث الصفحة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1400);

  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1600);

  // ١) إشعار قبل الحصة
  await t.evaluate(() => send({ type: 'lesson-schedule', at: Date.now() + 10 * 60000, text: 'الحصة النهاردة عن النحو' }));
  await sleep(1200);
  const notice = await s1.evaluate(() => {
    const box = document.getElementById('lessonNotice');
    return { hidden: box ? box.hidden : true, text: box ? box.textContent : '' };
  });
  check('الطالب شاف إشعار قبل الحصة', notice.hidden === false && /هتبدأ|باقي/.test(notice.text), notice.text.slice(0, 100));

  // ٢) قائمة طلابي: نحفظ ونشوف مين ناقص
  await t.evaluate(() => document.getElementById('saveRoster').click());
  await sleep(500);
  const saved = await t.evaluate(() => JSON.parse(localStorage.getItem('myStudents') || '[]'));
  check('قائمة الطلاب اتحفظت على الجهاز', saved.includes('سارة'), JSON.stringify(saved));

  await t.evaluate(() => {
    localStorage.setItem('myStudents', JSON.stringify(['سارة', 'مريم', 'خالد']));
    document.getElementById('checkRoster').click();
  });
  await sleep(500);
  const roster = await t.evaluate(() => {
    const box = document.getElementById('rosterBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('«مين ناقص النهاردة» بيوريك الناقص', roster.hidden === false && /مريم/.test(roster.text) && /خالد/.test(roster.text), roster.text.slice(0, 120));

  // ٣) الملخص الأسبوعي من الأرشيف
  const weekly = await t.evaluate(() => {
    const now = Date.now();
    const archive = [
      { at: now - 2 * 86400000, code: 'AAA11', students: ['سارة', 'علي'], questions: [{ text: 'س١', answered: 2, correctCount: 1 }] },
      { at: now - 1 * 86400000, code: 'BBB22', students: ['سارة'], questions: [{ text: 'س٢', answered: 1, correctCount: 1 }] }
    ];
    localStorage.setItem('sessionArchive', JSON.stringify(archive));
    renderWeekly();
    const box = document.getElementById('weeklyBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('الملخص الأسبوعي اتجمع صح', weekly.hidden === false && /حصة/.test(weekly.text) && /٧ أيام|7 أيام/.test(weekly.text), weekly.text.slice(0, 120));

  // ٤) استئناف كويز بعد تحديث صفحة المعلم
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('quizKind').value = 'mcq';
    document.getElementById('quizKind').dispatchEvent(new Event('change'));
    document.getElementById('qText').value = '٩ − ٤ = ؟';
    document.querySelectorAll('.opt').forEach((o, i) => { o.value = ['٥', '٦', '٧', '٨'][i]; });
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1200);
  await s1.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '٥');
    if (btn) btn.click();
  });
  await sleep(800);
  await t.reload({ waitUntil: 'networkidle2' });
  await sleep(1800);
  const resumed = await t.evaluate(() => ({
    text: document.getElementById('qText').value,
    bars: document.getElementById('bars').textContent,
    live: !document.getElementById('liveResults').hidden
  }));
  check('الكويز رجع بعد تحديث الصفحة', resumed.text === '٩ − ٤ = ؟' && resumed.live, JSON.stringify(resumed).slice(0, 160));

  await bt.close(); await s1b.close();
})();
