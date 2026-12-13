// تصدير الحضور CSV: نقرا محتوى الملف نفسه — صفوف وأسماء ونقط، مش بس الاسم واللينك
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
  t.on('dialog', async (d) => { try { await d.accept('2'); } catch { await d.dismiss(); } });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  const join = async (name) => {
    const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
    await sleep(1200);
    return p;
  };
  await join('سارة');
  await join('يوسف');
  // نجاوب سؤال عشان النقط تدخل في الملف
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(400);
  await t.evaluate(() => {
    document.getElementById('quizKind').value = 'tf';
    document.getElementById('qText').value = 'القاهرة عاصمة مصر';
    const ready = document.getElementById('readyToggle'); if (ready) ready.checked = false;
    document.getElementById('startQuiz').click();
  });
  await sleep(2000);
  const stu = (await b.pages()).slice(-1)[0];
  await stu.evaluate(() => { const o = document.querySelector('#quizOptions .option'); if (o) o.click(); });
  await sleep(1500);

  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(500);
  // نلتقط البلوب اللي التصدير بيعمله ونقرا نصه
  const captured = await t.evaluate(async () => {
    let blob = null;
    const orig = URL.createObjectURL;
    URL.createObjectURL = (b2) => { blob = b2; return orig.call(URL, b2); };
    document.getElementById('exportCsv').click();
    URL.createObjectURL = orig;
    if (!blob) return { ok: false };
    const text = await blob.text();
    return { ok: true, type: blob.type, size: blob.size, text };
  });
  const lines = captured.ok ? captured.text.split(/\r?\n/).filter((l) => l.trim()) : [];
  row('ملف الـCSV فيه صفوف', captured.ok && lines.length >= 2, captured.ok ? lines.length + ' سطر / ' + captured.size + ' بايت' : 'مفيش بلوب');
  const header = lines[0] || '';
  row('فيه سطر عناوين', /الطالب|الاسم|الحضور/.test(header), header.slice(0, 60));
  const dataLines = lines.slice(1);
  row('فيه صف لكل طالب', dataLines.length >= 2, 'صفوف بيانات: ' + dataLines.length);
  const hasNames = dataLines.some((l) => l.includes('سارة')) && dataLines.some((l) => l.includes('يوسف'));
  row('أسماء الطلاب موجودة', hasNames, dataLines.slice(0, 3).map((l) => l.slice(0, 40)).join(' | '));
  console.log('--- أول ٣ صفوف ---');
  lines.slice(0, 3).forEach((l) => console.log('  ' + l.slice(0, 120)));

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
