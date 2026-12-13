// نفس الطالب يفتح الفصل من تابين: التاب القديم بيقف ويشرح له إيه اللي حصل، ويقدر يرجّع الفصل هنا
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const OUT = '/downloads/flow';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, detail) { results.push({ name, ok, detail }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); }, sel).catch(() => {});
  await sleep(200);
  const box = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, d: Boolean(el.disabled) }; }, sel);
  if (!box || !box.w || box.d) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
const screenState = (page) => page.evaluate(() => {
  const o = document.getElementById('waitingOverlay');
  const retry = document.getElementById('joinRetry');
  return {
    overlay: Boolean(o && !o.hidden),
    title: o ? (o.querySelector('h2') || {}).textContent || '' : '',
    retry: Boolean(retry),
    visible: o ? !o.hidden && o.getBoundingClientRect().height > 100 : false
  };
});
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 800 });
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();

  const openStudent = async () => {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
    await sleep(1500);
    return p;
  };
  const a = await openStudent();
  log('التاب الأول دخل', !(await screenState(a)).overlay, 'سارة');
  const bTab = await openStudent();
  log('التاب التاني دخل', !(await screenState(bTab)).overlay, 'نفس الاسم');

  const stA = await screenState(a);
  log('التاب القديم وقف وبيلاقي شاشة', stA.overlay && stA.visible, stA.title || 'مفيش عنوان');
  log('الشاشة فيها زرار «جرّب تاني»', stA.retry, stA.retry ? 'موجود' : 'مفيش');
  await a.screenshot({ path: OUT + '/48-same-tab-old.png' }).catch(() => {});

  // يرجع الفصل للتاب ده
  if (stA.retry) {
    await clickReal(a, '#joinRetry');
    // الريفريش بيهدّ الـ execution context، فمينفعش waitForFunction — بنسأل الشاشة في لوب
    let back = false;
    for (let i = 0; i < 40; i += 1) {
      await sleep(1000);
      back = await a.evaluate(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }).catch(() => false);
      if (back) break;
    }
    await sleep(1500);
    const stB = await screenState(bTab);
    const stA2 = await screenState(a);
    log('رجّع الفصل للتاب ده', back && stB.overlay, 'التاب ده رجع: ' + (back ? 'شغال' : 'لسه واقف (' + (stA2.title || 'بدون عنوان') + ')') + ' / التاب التاني: ' + (stB.overlay ? 'وقف برضه' : 'لسه شغال'));
    // مفيش تبادل مستمر: التاب ده يفضل شغال
    await sleep(4000);
    const still = await screenState(a);
    log('مفيش تبادل بين التابين', !still.overlay, still.overlay ? 'التاب رجع وقف تاني' : 'ثابت');
  }
  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
