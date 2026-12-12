// اختبار: التقرير الشهري من الأرشيف + ملخص ولي الأمر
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
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // سؤال + إجابة صح + كشف، عشان الحصة يبقى فيها بيانات
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '٢ × ٥ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '١٠'; o[1].value = '١٢'; o[2].value = '١٤'; o[3].value = '١٦';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1300);
  await s.evaluate(() => document.querySelectorAll('#quizOptions .option')[0].click());
  await sleep(700);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(900);

  // نحفظ الحصة في الأرشيف
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('saveSession').click();
  });
  await sleep(700);

  const summary = await t.evaluate(() => {
    const box = document.getElementById('archiveSummary');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('التقرير الشهري بيظهر', !summary.hidden && summary.text.includes('حصة'), summary.text);
  check('التقرير الشهري فيه عدد الطلاب', summary.text.includes('طالب'), summary.text);

  // ملخص ولي الأمر
  await t.evaluate(() => {
    document.getElementById('parentStudent').value = 'سارة';
    document.getElementById('makeParentSummary').click();
  });
  await sleep(500);
  const parent = await t.evaluate(() => document.getElementById('parentSummary').value);
  check('ملخص ولي الأمر اتولد', parent.includes('سارة') && parent.includes('عدد الحصص'), parent.split('\n')[0]);
  check('الملخص فيه الأسئلة والإجابات', parent.includes('سؤال'), parent.split('\n')[2] || parent);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
