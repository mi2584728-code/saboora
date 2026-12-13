// اختبار: المؤقت الكبير، نقاط المشاركة، ملاحظة السلوك، المجموعات، ورسم الحضور
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  const answers = ['ملاحظة دقيقة', '2'];
  t.on('dialog', async (d) => { await d.accept(answers.shift() || 'ملاحظة'); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1400);

  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);
  const sb2 = await launch({ width: 390, height: 844 });
  const s2 = await sb2.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) رفع إيد = نقطة مشاركة
  await s.evaluate(() => document.getElementById('raiseHand').click());
  await sleep(900);
  const rowText = await t.evaluate(() => document.getElementById('attendanceList').textContent);
  check('رفع الإيد حسب مشاركة', rowText.includes('1 نقطة'), rowText.slice(0, 80));

  // ٢) ملاحظة سلوك إيجابية
  await t.evaluate(() => {
    const btn = [...document.querySelectorAll('#attendanceList .attendee .tool-btn')].find((b) => b.textContent === 'ملاحظة');
    btn.click();
  });
  await sleep(1000);
  const afterNote = await t.evaluate(() => document.getElementById('attendanceList').textContent);
  check('ملاحظة السلوك ظهرت في صف الطالب', afterNote.includes('· +'), afterNote.slice(0, 100));
  check('نقاط الطالب زادت بعد الملاحظة الإيجابية', afterNote.includes('3 نقطة'), afterNote.slice(0, 120));

  // ٣) مؤقت كبير أثناء سؤال بوقت
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '١ + ١ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '٢'; o[1].value = '٣'; o[2].value = '٤'; o[3].value = '٥';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('quizSeconds').value = '30';
    document.getElementById('startQuiz').click();
  });
  await sleep(1500);
  const big = await t.evaluate(() => ({
    hidden: document.getElementById('bigTimer').hidden,
    value: document.getElementById('bigTimerValue').textContent,
    size: getComputedStyle(document.getElementById('bigTimer')).fontSize
  }));
  check('المؤقت الكبير ظاهر بخط كبير', !big.hidden && Number(big.value) > 20 && parseFloat(big.size) >= 30, JSON.stringify(big));

  await t.evaluate(() => document.getElementById('endQuiz').click());
  await sleep(800);
  const bigAfter = await t.evaluate(() => document.getElementById('bigTimer').hidden);
  check('المؤقت الكبير بيختفي بعد إنهاء السؤال', bigAfter === true);

  // ٤) تقسيم مجموعات
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('makeGroups').click();
  });
  await sleep(700);
  const groups = await t.evaluate(() => document.getElementById('groupsBox').textContent);
  check('المجموعات اتقسمت وفيها كل الطلاب', groups.includes('مجموعة 1') && groups.includes('سارة') && groups.includes('علي'), groups.slice(0, 120));

  // ٥) رسم الحضور بعد حفظ حصة
  await t.evaluate(() => document.getElementById('saveSession').click());
  await sleep(800);
  const chart = await t.evaluate(() => ({
    bars: document.querySelectorAll('#attendanceChart .chart-bar').length,
    text: document.getElementById('attendanceChart').textContent
  }));
  check('رسم الحضور ظهر بعد حفظ حصة', chart.bars >= 1 && chart.text.includes('حضور'), JSON.stringify(chart));

  await bt.close(); await sb.close(); await sb2.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
