// عدّاد إجابات السؤال في الصف الثابت: يظهر من أي تبويب، يتحدّث، وبيوصل لتبويب الكويز
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  const box = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, d: Boolean(el.disabled) }; }, sel);
  if (!box || box.w < 2 || box.d) return false;
  await page.mouse.click(box.x, box.y); return true;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  t.on('dialog', async (d) => { try { await d.accept('2'); } catch { await d.dismiss(); } });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  const join = async (n) => {
    const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(n), { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
    await sleep(1200);
    return p;
  };
  const s1 = await join('سارة');
  await join('يوسف');

  const beforeHidden = await t.evaluate(() => document.getElementById('quizChip').hidden);
  row('العدّاد مخفي قبل أي سؤال', beforeHidden === true, String(beforeHidden));

  await clickReal(t, '.tab[data-panel="quizPanel"]'); await sleep(400);
  await t.evaluate(() => {
    document.getElementById('quizKind').value = 'tf';
    document.getElementById('qText').value = 'القاهرة عاصمة مصر';
    const r = document.getElementById('readyToggle'); if (r) r.checked = false;
    document.getElementById('startQuiz').click();
  });
  await sleep(2200);
  await clickReal(t, '.tab[data-panel="boardPanel"]'); await sleep(500);
  const zero = await t.evaluate(() => { const c = document.getElementById('quizChip'); return { hidden: c.hidden, text: c.textContent.replace(/\s+/g, ' ').trim() }; });
  row('بيظهر من تبويب السبورة بعد بدء سؤال', zero.hidden === false && /جاوب ٠ من ٢/.test(zero.text), JSON.stringify(zero));

  await s1.evaluate(() => { const o = document.querySelector('#quizOptions .option'); if (o) o.click(); });
  await sleep(1800);
  const one = await t.evaluate(() => document.getElementById('quizChip').textContent.replace(/\s+/g, ' ').trim());
  row('العدّاد بيتحدّث لما طالب يجاوب', /جاوب ١ من ٢/.test(one), one);

  await clickReal(t, '#quizChip'); await sleep(500);
  const onQuiz = await t.evaluate(() => document.getElementById('quizPanel').classList.contains('active'));
  row('الضغط على العدّاد بيفتح تبويب الكويز', onQuiz === true, String(onQuiz));

  await t.evaluate(() => { const e = document.getElementById('endQuiz'); if (e && !e.disabled) e.click(); });
  await sleep(1500);
  const afterEnd = await t.evaluate(() => document.getElementById('quizChip').hidden);
  row('بيختفي بعد إنهاء السؤال', afterEnd === true, String(afterEnd));

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
