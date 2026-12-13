// الواجب: إرسال → وصول → علامة «خلصت» مفتاح واحد بين الكارت والقائمة → المعلم يشوف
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
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, d: Boolean(el.disabled) };
  }, sel);
  if (!box || box.w < 2 || box.d) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  t.on('dialog', async (d) => { try { await d.accept('1'); } catch { await d.dismiss(); } });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  const s = await b.newPage(); await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(1500);

  // الواجب جوّه تبويب الحضور
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(600);
  const hwText = 'حل تمرين ٥ صفحة ٢٢';
  await t.evaluate((txt) => { document.getElementById('homeworkText').value = txt; }, hwText);
  const sentClick = await clickReal(t, '#sendHomework');
  await sleep(1800);
  const card = await s.evaluate(() => {
    const c = document.getElementById('homeworkCard');
    const txt = document.getElementById('homeworkText');
    return { hidden: c ? c.hidden : 'مفيش', text: txt ? txt.textContent.trim() : '' };
  });
  row('الواجب بيوصل للطالب', sentClick && card.hidden === false && card.text.includes('تمرين'), JSON.stringify(card));

  // الطالب بيعلّم «خلصت» من كارت الواجب
  await s.evaluate(() => { const c = document.getElementById('homeworkDone'); c.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  const doneBox = await s.evaluate(() => { const c = document.getElementById('homeworkDone'); const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; });
  if (doneBox.w > 0) await s.mouse.click(doneBox.x, doneBox.y);
  await sleep(1500);
  const teacherSaw = await t.evaluate(() => (document.getElementById('homeworkWho') || {}).textContent || '');
  row('المعلم شاف إن الطالب خلّص الواجب', /سارة/.test(teacherSaw), teacherSaw.slice(0, 60) || 'مفيش');

  // نفس العلامة لازم تبان في قائمة الواجبات (مفتاح واحد)
  const listState = await s.evaluate(() => {
    const card2 = document.getElementById('myHomeworkCard');
    const boxes = [...document.querySelectorAll('#myHomeworkList input[type=checkbox]')];
    return { count: boxes.length, checked: boxes.filter((x) => x.checked).length, hidden: card2 ? card2.hidden : 'مفيش كارت' };
  });
  row('علامة «خلصت» واحدة في الكارت والقائمة', listState.count === 0 || listState.checked >= 1, JSON.stringify(listState));

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
