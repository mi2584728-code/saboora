// اختبار: أرشيف الحصص + البحث باسم طالب
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);
  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  const s2b = await launch({ width: 390, height: 844 });
  const s2 = await s2b.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'networkidle2' });
  await sleep(1800);

  // نحفظ الحصة
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('teacherNotes').value = 'شرحنا الكسور';
    document.getElementById('saveSession').click();
  });
  await sleep(700);
  const stored = await t.evaluate(() => JSON.parse(localStorage.getItem('sessionArchive') || '[]'));
  check('الحصة اتحفظت في الأرشيف', stored.length === 1, JSON.stringify(stored.map((x) => x.students)));
  check('الأرشيف فيه أسماء الطلاب', stored[0] && stored[0].students.length === 2, JSON.stringify(stored[0] && stored[0].students));
  check('الأرشيف فيه كود الغرفة والتاريخ', stored[0] && stored[0].code === code && Boolean(stored[0].at));

  // البحث باسم طالب
  await t.evaluate(() => {
    const input = document.getElementById('archiveSearch');
    input.value = 'سارة';
    input.dispatchEvent(new Event('input'));
  });
  await sleep(400);
  const found = await t.evaluate(() => document.getElementById('archiveList').textContent);
  check('البحث باسم طالب لاقى الحصة', found.includes('سارة'), found.slice(0, 80));

  await t.evaluate(() => {
    const input = document.getElementById('archiveSearch');
    input.value = 'اسم مش موجود';
    input.dispatchEvent(new Event('input'));
  });
  await sleep(400);
  const notFound = await t.evaluate(() => document.getElementById('archiveList').textContent);
  check('البحث باسم مش موجود بيرجّع فاضي', notFound.includes('مفيش'), notFound.slice(0, 60));

  await bt.close(); await s1b.close(); await s2b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
