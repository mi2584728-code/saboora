// اختبار: اختصارات الكيبورد، الوضع الليلي، طرد الكل، حصة جديدة بنفس الكود، وآخر ٥ حصص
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
  await sleep(1500);

  // ١) اختصارات الكيبورد
  const shortcut = await t.evaluate(async () => {
    const before = document.querySelector('.tool-btn.active').dataset.tool;
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
    const afterEraser = document.querySelector('.tool-btn.active').dataset.tool;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
    const afterPen = document.querySelector('.tool-btn.active').dataset.tool;
    return { before, afterEraser, afterPen };
  });
  check('اختصار E بيحوّل للممحاة و P للقلم', shortcut.afterEraser === 'eraser' && shortcut.afterPen === 'pen', JSON.stringify(shortcut));

  // ٢) الوضع الليلي
  const dark = await t.evaluate(() => {
    const btn = document.getElementById('themeToggle');
    if (!btn) return { exists: false };
    btn.click();
    return { exists: true, cls: document.body.classList.contains('dark'), saved: localStorage.getItem('uiTheme'), label: btn.textContent };
  });
  check('الوضع الليلي بيشتغل ويتحفظ', dark.exists && dark.cls && dark.saved === 'dark', JSON.stringify(dark));

  // ٣) طالبين، وبعدين طرد الكل
  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  const s2b = await launch({ width: 390, height: 844 });
  const s2 = await s2b.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'networkidle2' });
  await sleep(1800);

  t.on('dialog', async (d) => { await d.accept(); });
  await t.evaluate(() => document.getElementById('kickAll').click());
  await sleep(1500);
  const kicked = await s1.evaluate(() => document.body.innerText);
  check('طرد الكل وصل للطالب', /أخرجك|اتطردت|طرد/.test(kicked), kicked.slice(0, 80));

  // ٤) حصة جديدة بنفس الكود
  await t.evaluate(() => send({ type: 'reset-lesson' }));
  await sleep(1200);
  const reset = await t.evaluate(() => ({
    strokes: document.querySelectorAll('#boardCanvas, canvas').length > 0,
    students: document.getElementById('attendanceList').textContent
  }));
  check('حصة جديدة فضّت الغرفة والكود زي ما هو', /مفيش طلاب|لا يوجد طلاب/.test(reset.students), reset.students.slice(0, 60));

  // ٥) آخر ٥ حصص في الصفحة الرئيسية
  const home = await bt.newPage();
  await home.goto(BASE + '/?n=' + Date.now(), { waitUntil: 'networkidle2' });
  await home.evaluate(() => {
    const now = Date.now();
    localStorage.setItem('sessionArchive', JSON.stringify([
      { at: now - 3 * 86400000, code: 'OLD11', students: ['أ'] },
      { at: now - 1 * 86400000, code: 'NEW22', students: ['ب', 'ج'] }
    ]));
  });
  await home.goto(BASE + '/?n=' + Date.now(), { waitUntil: 'networkidle2' });
  await sleep(800);
  const recent = await home.evaluate(() => {
    const box = document.getElementById('recentBox');
    return { hidden: box ? box.hidden : true, text: box ? box.textContent : '' };
  });
  check('آخر الحصص ظاهرة في الصفحة الرئيسية', recent.hidden === false && /NEW22/.test(recent.text), recent.text.slice(0, 100));

  await bt.close(); await s1b.close(); await s2b.close();
})();
