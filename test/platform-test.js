// اختبار: صحة السيرفر، معلم واحد، حجم الصفحة، الشاشات المختلفة، و CSV بإكسل
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  // ١) صحة السيرفر
  const health = await fetch(BASE + '/api/health').then((r) => r.json());
  check('فحص صحة السيرفر بيرد ok', health.ok === true, JSON.stringify(health));

  // ٢) حجم الصفحة المستهدف
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  await t.goto(BASE + '/student.html?code=' + code + '&name=x', { waitUntil: 'networkidle2' });
  await sleep(1200);
  const total = await t.evaluate(() => {
    const entries = performance.getEntriesByType('resource');
    const sum = entries.reduce((acc, e) => acc + (e.transferSize || e.encodedBodySize || 0), 0);
    const doc = performance.getEntriesByType('navigation')[0];
    return sum + (doc ? (doc.transferSize || doc.encodedBodySize || 0) : 0);
  });
  check('حجم صفحة الطالب أقل من ٣٠٠ كيلو', total > 0 && total < 300 * 1024, Math.round(total / 1024) + ' كيلو');

  // ٣) معلم تاني على نفس الغرفة (الأول لازم يكون داخل كمعلم)
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);
  const bt2 = await launch({ width: 1280, height: 900 });
  const t2 = await bt2.newPage();
  await t2.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1600);
  const err = await t2.evaluate(() => {
    const box = document.getElementById('errorBox');
    return box && !box.hidden ? box.textContent : '';
  });
  check('المعلم التاني بياخد رسالة واضحة', err.includes('معلم تاني'), err);

  // ٤) الشاشات: صغيرة (320) وكبيرة (1920) بدون سكرول أفقي
  for (const [w, h, label] of [[320, 640, 'صغيرة'], [390, 844, 'موبايل'], [1920, 1080, 'كبيرة']]) {
    const b = await launch({ width: w, height: h });
    const p = await b.newPage();
    await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
    await sleep(1200);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('شاشة ' + label + ' (' + w + 'px) مفيش سكرول أفقي', overflow <= 2, 'overflow=' + overflow);
    await b.close();
  }

  // ٥) CSV: BOM عشان إكسل يقرأ العربي
  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
  });
  await sleep(400);
  await t.evaluate(() => {
    window.__csv = null;
    const origCreate = document.createElement.bind(document);
    document.createElement = (tag) => {
      const el = origCreate(tag);
      if (tag === 'a') el.click = () => {};
      return el;
    };
    const OrigBlob = window.Blob;
    window.Blob = function (parts, opts) {
      window.__csv = { parts, type: opts && opts.type };
      return new OrigBlob(parts, opts);
    };
    document.getElementById('exportCsv').click();
  });
  await sleep(800);
  const csv = await t.evaluate(() => window.__csv);
  check('ملف CSV فيه BOM وإسمه UTF-8', Boolean(csv && csv.parts[0].startsWith('\uFEFF') && csv.type.includes('utf-8')), csv ? csv.type : 'none');
  check('CSV فيه اسم الطالب', Boolean(csv && csv.parts[0].includes('سارة')), csv ? csv.parts[0].slice(0, 40) : '');

  await bt.close(); await bt2.close(); await s1b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
