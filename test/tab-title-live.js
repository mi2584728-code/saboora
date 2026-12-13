// عنوان التاب: المعلم بيلاقي الحصة بين تابات كتير
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  const box = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2, w: r.width }; }, sel);
  if (!box || box.w < 2) return false;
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
  // العنوان الأصلي من الملف نفسه (بيتغيّر أول ما الغرفة تفتح)
  const baseTitle = 'غرفة المعلم — سبورة';
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  p.on('dialog', async (d) => { await d.accept(); });
  await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(2500);
  const liveTitle = await t.title();
  row('عنوان التاب بيقول فيه حصة جارية وعدد المتصلين', /الحصة جارية/.test(liveTitle) && /١/.test(liveTitle), liveTitle);
  await t.evaluate(() => { const c = document.getElementById('closeRoom'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(1200);
  const afterTitle = await t.title();
  row('العنوان بيرجع عادي بعد نهاية الحصة', afterTitle === baseTitle, '«' + afterTitle + '» مقابل «' + baseTitle + '»');
  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
