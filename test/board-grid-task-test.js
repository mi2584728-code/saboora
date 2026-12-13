// اختبار: ٤٠٠ حجم الشبكة، ٤٢٥ ترتيب خيارات مختلف لكل طالب، ٤٢٧ مهمة مؤقتة بعدّاد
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
  await sleep(1200);

  const students = [];
  for (const name of ['سها', 'مراد', 'هالة']) {
    const b = await launch();
    const p = await b.newPage();
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2' });
    await sleep(1000);
    students.push({ b, p, name });
  }

  // ---------- ٤٠٠: حجم الشبكة ----------
  await t.evaluate(() => {
    const cb = document.getElementById('gridToggle');
    if (!cb.checked) cb.click();
    const sel = document.getElementById('gridSizeSelect');
    sel.value = '8';
    sel.dispatchEvent(new Event('change'));
  });
  await sleep(1300);
  const grid = await students[0].p.evaluate(() => ({ grid: board.grid, size: board.gridSize }));
  check('حجم الشبكة وصل للطالب (٨ كبيرة)', grid.grid === true && grid.size === 8, JSON.stringify(grid));

  await t.evaluate(() => {
    const sel = document.getElementById('gridSizeSelect');
    sel.value = '32';
    sel.dispatchEvent(new Event('change'));
  });
  await sleep(1300);
  const grid2 = await students[0].p.evaluate(() => board.gridSize);
  check('تغيير الحجم التاني وصل كمان (٣٢ صغيرة)', grid2 === 32, String(grid2));

  // ---------- ٤٢٥: ترتيب الخيارات مختلف لكل طالب ----------
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'عاصمة مصر؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = 'القاهرة'; o[1].value = 'الإسكندرية'; o[2].value = 'أسوان'; o[3].value = 'طنطا';
    document.getElementById('correctIndex').value = '0';
    const shuffle = document.getElementById('shuffleOptions');
    if (shuffle) shuffle.checked = true;
    document.getElementById('startQuiz').click();
  });
  await sleep(1600);

  const orders = [];
  for (const st of students) {
    orders.push(await st.p.evaluate(() => ({
      order: currentQuiz.order,
      shown: [...document.querySelectorAll('#quizOptions button')].map((b) => b.textContent.trim())
    })));
  }
  const distinct = new Set(orders.map((o) => JSON.stringify(o.order)));
  check('كل طالب عنده ترتيب خيارات (مش كلهم نفس الترتيب)', orders.every((o) => Array.isArray(o.order) && o.order.length === 4), JSON.stringify(orders.map((o) => o.order)));
  check('الترتيب بيختلف بين الطلاب', distinct.size >= 2, String(distinct.size));
  check('الطالب شايف الخيارات بترتيبه هو', orders.every((o) => o.shown.length === 4 && o.shown.includes('القاهرة')), JSON.stringify(orders[0].shown));

  // كل طالب يختار «القاهرة» من مكانها في ترتيبه
  for (const st of students) {
    await st.p.evaluate(() => {
      const idx = currentQuiz.order ? currentQuiz.order.indexOf(0) : 0;
      document.querySelectorAll('#quizOptions button')[idx].click();
    });
  }
  await sleep(1000);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1400);

  // التصحيح لازم يعتبرهم كلهم صح
  const detail = await t.evaluate(() => document.getElementById('detailBox').textContent);
  const pct = await t.evaluate(() => document.getElementById('classPct').textContent);
  check('التصحيح صح رغم اختلاف الترتيب (٣/٣ صح)', /100٪/.test(pct), pct);

  // ---------- ٤٢٧: مهمة مؤقتة ----------
  await t.evaluate(() => {
    document.getElementById('taskMinutes').value = '1';
    window.prompt = () => 'حل التمرين ٣';
    document.getElementById('startTask').click();
  });
  await sleep(1500);
  const taskStudent = await students[0].p.evaluate(() => {
    const box = document.getElementById('studentTaskBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('المهمة وصلت للطالب بعدّاد', taskStudent.hidden === false && /حل التمرين ٣/.test(taskStudent.text) && /باقي/.test(taskStudent.text), taskStudent.text.slice(0, 60));
  const taskTeacher = await t.evaluate(() => {
    const box = document.getElementById('taskBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('المعلم شايف عدّاد المهمة', taskTeacher.hidden === false && /باقي/.test(taskTeacher.text), taskTeacher.text.slice(0, 60));

  await t.evaluate(() => document.getElementById('endTask').click());
  await sleep(1200);
  const afterEnd = await students[0].p.evaluate(() => document.getElementById('studentTaskBox').hidden);
  check('إنهاء المهمة بيقفلها عند الطالب', afterEnd === true, String(afterEnd));

  for (const st of students) await st.b.close();
  await bt.close();
})();
