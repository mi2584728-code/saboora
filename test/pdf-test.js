// اختبار تصدير PDF: صفحات السبورة + تقرير الحصة (بنعترض نافذة الطباعة بدل ما نفتحها)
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
  await sleep(1300);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // نعترض النافذة اللي بتفتح للطباعة
  await t.evaluate(() => {
    window.__printed = '';
    window.open = () => ({
      document: { write: (h) => { window.__printed += h; }, close: () => {} },
      print: () => { window.__printed += '<!--PRINT-->'; }
    });
  });

  // نرسم على صفحتين
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  let box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.3);
  await t.mouse.down();
  for (let i = 0; i <= 10; i++) { await t.mouse.move(box.x + box.w * (0.2 + 0.4 * i / 10), box.y + box.h * 0.3); await sleep(12); }
  await t.mouse.up();
  await sleep(500);
  await t.evaluate(() => document.getElementById('addPage').click());
  await sleep(800);
  box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.3, box.y + box.h * 0.6);
  await t.mouse.down();
  for (let i = 0; i <= 10; i++) { await t.mouse.move(box.x + box.w * (0.3 + 0.3 * i / 10), box.y + box.h * 0.6); await sleep(12); }
  await t.mouse.up();
  await sleep(600);

  // ١) تصدير السبورة PDF
  await t.evaluate(() => document.getElementById('exportPdf').click());
  await sleep(2500);
  const pdf = await t.evaluate(() => window.__printed);
  const imgCount = (pdf.match(/<img /g) || []).length;
  check('تصدير السبورة عمل صفحتين صور', imgCount === 2, 'imgs=' + imgCount);
  check('الملف بيفتح الطباعة (حفظ كـ PDF)', pdf.includes('PRINT'));
  check('الصفحات فيها صور PNG فعلية', (pdf.match(/data:image\/png;base64,/g) || []).length >= 2);

  // ٢) تقرير الحصة PDF
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('exportReportPdf').click();
  });
  await sleep(1500);
  const rep = await t.evaluate(() => window.__printed);
  check('تقرير الحصة فيه جدول الحضور', rep.includes('الحضور') && rep.includes('سارة'), rep.length + ' chars');
  check('تقرير الحصة فيه نتائج الكويز', rep.includes('نتائج الكويز'));
  check('تقرير الحصة فيه لقطة السبورة', rep.includes('لقطة من السبورة') && rep.includes('data:image/png'));

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
