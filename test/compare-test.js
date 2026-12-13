// اختبار: مقارنة الحضور بحصص سابقة، مؤشر الالتزام، وتنبيه الغياب المتكرر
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
  await sleep(1400);

  // بنحط أرشيف فيه ٣ حصص: سارة وعلي حضروا، ومريم غابت في آخر حصتين
  await t.evaluate(() => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const archive = [
      { code: 'OLD01', at: new Date(now - 3 * day).toISOString(), students: ['سارة', 'علي', 'مريم'], questions: [], notes: '' },
      { code: 'OLD02', at: new Date(now - 2 * day).toISOString(), students: ['سارة', 'علي'], questions: [], notes: '' },
      { code: 'OLD03', at: new Date(now - 1 * day).toISOString(), students: ['سارة', 'علي'], questions: [], notes: '' }
    ];
    localStorage.setItem('sessionArchive', JSON.stringify(archive));
  });
  await t.reload({ waitUntil: 'networkidle2' });
  await sleep(1500);

  // طالبين يدخلوا النهاردة
  const sb = await launch({ width: 390, height: 844 });
  const s1 = await sb.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  // نستنى لحد ما الطالب يدخل فعلًا (السيرفر المجاني بياخد وقت)
  for (let i = 0; i < 40; i++) {
    const joined = await s1.evaluate(() => document.getElementById('waitingOverlay').hidden).catch(() => false);
    if (joined) break;
    await sleep(250);
  }
  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(600);
  for (let i = 0; i < 20; i++) {
    const has = await t.evaluate(() => document.getElementById('attendanceList').textContent.includes('سارة'));
    if (has) break;
    await sleep(250);
  }

  const compare = await t.evaluate(() => {
    const box = document.getElementById('compareBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('مقارنة الحضور بالحصص السابقة ظاهرة', !compare.hidden && compare.text.includes('متوسط حضور'), compare.text);

  const row = await t.evaluate(() => document.getElementById('attendanceList').textContent);
  check('مؤشر التزام الطالب ظاهر في صفه', row.includes('التزام 3/3'), row.slice(0, 90));

  const absence = await t.evaluate(() => {
    const box = document.getElementById('absenceBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  // مريم غابت آخر حصتين مسجلتين، وعلي حضر واحدة منهم فمش المفروض يظهر
  check('تنبيه الغياب المتكرر ظهر لمريم بس', !absence.hidden && absence.text.includes('مريم') && !absence.text.includes('علي'), absence.text);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
