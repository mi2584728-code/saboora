// اختبار: رابط الدخول المؤقت، دور المستمع، وتصدير Excel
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

  // ١) المعلم يعمل رابط مؤقت
  await t.evaluate(() => send({ type: 'join-token', minutes: 60 }));
  await sleep(700);
  const box = await t.evaluate(() => {
    const el = document.getElementById('tempLinkBox');
    return { hidden: el.hidden, text: el.textContent };
  });
  const token = (box.text.match(/t=([a-f0-9]+)/) || [])[1];
  check('رابط الدخول المؤقت ظهر للمعلم', box.hidden === false && Boolean(token), box.text.slice(0, 120));

  // ٢) طالب يدخل بالرابط المؤقت
  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة') + '&t=' + token, { waitUntil: 'networkidle2' });
  await sleep(1600);
  const joined = await s1.evaluate(() => document.body.innerText.includes('سارة'));
  check('طالب دخل من الرابط المؤقت', joined);

  // ٣) توكن غلط بيترفض
  const s2b = await launch({ width: 390, height: 844 });
  const s2 = await s2b.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي') + '&t=deadbeef', { waitUntil: 'networkidle2' });
  await sleep(1600);
  const badMsg = await s2.evaluate(() => document.body.innerText);
  check('التوكن الغلط بيترفض برسالة واضحة', /مش صحيح|انتهى/.test(badMsg), badMsg.slice(0, 120));

  // ٤) المعلم يخلي سارة مستمع
  const okRole = await t.evaluate(async () => {
    const rows = [...document.querySelectorAll('#attendanceList .attendee')];
    const row = rows.find((r) => r.textContent.includes('سارة'));
    if (!row) return 'no-row';
    const btn = [...row.querySelectorAll('button')].find((b) => b.textContent.includes('مستمع'));
    if (!btn) return 'no-btn';
    btn.click();
    return 'clicked';
  });
  await sleep(1200);
  const roleSeen = await s1.evaluate(() => {
    const bar = document.getElementById('roleBar');
    return { shown: bar && !bar.hidden, text: bar ? bar.textContent : '' };
  });
  check('الطالب شاف إنه مستمع', okRole === 'clicked' && roleSeen.shown, okRole + ' / ' + roleSeen.text.slice(0, 60));
  const roleBtnNow = await t.evaluate(() => {
    const row = [...document.querySelectorAll('#attendanceList .attendee')].find((r) => r.textContent.includes('سارة'));
    return row ? [...row.querySelectorAll('button')].map((b) => b.textContent).join('|') : '';
  });
  check('زرار الدور اتغيّر لمتحدث', /متحدث/.test(roleBtnNow), roleBtnNow);

  // ٥) تصدير Excel (بنفحص المحتوى اللي بيتولّد قبل التنزيل)
  const excel = await t.evaluate(() => {
    const xml = buildExcelXml();
    return { len: xml.length, sheets: (xml.match(/<Worksheet /g) || []).length, names: [...xml.matchAll(/ss:Name="([^"]+)"/g)].map((m) => m[1]) };
  });
  check('ملف Excel فيه ٣ أوراق', excel.sheets === 3 && excel.len > 300, JSON.stringify(excel));

  // ٦) إلغاء الرابط المؤقت
  await t.evaluate(() => send({ type: 'join-token', minutes: 0 }));
  await sleep(700);
  const afterCancel = await t.evaluate(() => document.getElementById('tempLinkBox').hidden);
  check('الرابط المؤقت اتلغى', afterCancel === true);

  await bt.close(); await s1b.close(); await s2b.close();
})();
