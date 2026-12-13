// اختبار: اسم المكان ولونه يظهر للطلاب (باكدج السنتر)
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
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // المعلم بيحفظ اسم السنتر ولون
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('roomTitle').value = 'سنتر النخبة — رياضة ٣';
    document.getElementById('roomAccent').value = '#b91c1c';
    document.getElementById('saveBrand').click();
  });
  await sleep(1000);

  const brand = await s.evaluate(() => ({
    chip: document.getElementById('roomTitleChip').textContent,
    hidden: document.getElementById('roomTitleChip').hidden,
    title: document.title
  }));
  check('اسم السنتر وصل للطالب', !brand.hidden && brand.chip.includes('سنتر النخبة'), JSON.stringify(brand));
  check('عنوان الصفحة بقى اسم السنتر', brand.title.includes('سنتر النخبة'), brand.title);

  const color = await s.evaluate(() => {
    const btn = document.querySelector('.btn:not(.ghost):not(.danger)');
    return btn ? getComputedStyle(btn).backgroundColor : 'none';
  });
  check('لون المكان اتطبق على الأزرار', color === 'rgb(185, 28, 28)', color);

  // المعلم شاف تأكيد الحفظ
  const saved = await t.evaluate(() => !document.getElementById('brandSaved').hidden);
  check('المعلم شاف تأكيد الحفظ', saved);

  // طالب جديد يدخل بعد كده بيشوف نفس الاسم
  const sb2 = await launch({ width: 390, height: 844 });
  const s2 = await sb2.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'networkidle2' });
  await sleep(1600);
  const late = await s2.evaluate(() => document.getElementById('roomTitleChip').textContent);
  check('الطالب اللي يدخل متأخر بيشوف اسم السنتر', late.includes('سنتر النخبة'), late);

  await bt.close(); await sb.close(); await sb2.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
