// اختبار: المراجعة السريعة من البنك + ملخص الحصة على الطلبة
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

  // بنحط ٣ أسئلة في بنك الأسئلة بتاع المتصفح
  await t.evaluate(() => {
    const bank = [
      { text: '١ + ١ = ؟', options: ['٢', '٣', '٤', '٥'], correct: 0 },
      { text: '٣ × ٣ = ؟', options: ['٦', '٩', '١٢', '١٥'], correct: 1 },
      { text: '١٠ - ٤ = ؟', options: ['٥', '٦', '٧', '٨'], correct: 1 }
    ];
    localStorage.setItem('questionBank', JSON.stringify(bank));
  });
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('warmupBtn').click();
  });
  await sleep(1500);
  const q = await s.evaluate(() => document.getElementById('quizQuestion').textContent);
  check('المراجعة السريعة بدأت بأول سؤال من البنك', q.includes('١ + ١'), q);
  const queued = await t.evaluate(() => document.querySelectorAll('#queueList li').length);
  check('باقي سؤالين في الطابور', queued === 2, 'queued=' + queued);

  // نجيب سؤال، نجيب إجابة غلط، ونكشف
  await s.evaluate(() => document.querySelectorAll('#quizOptions .option')[1].click());
  await sleep(700);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(900);

  // ملاحظات + ملخص
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('teacherNotes').value = 'شرحنا الجمع والطرح';
    document.getElementById('showSummary').click();
  });
  await sleep(1000);
  const sum = await s.evaluate(() => ({
    hidden: document.getElementById('summaryCard').hidden,
    points: [...document.querySelectorAll('#summaryList li')].map((li) => li.textContent)
  }));
  check('ملخص الحصة وصل للطالب', !sum.hidden, JSON.stringify(sum.points));
  check('الملخص فيه أصعب سؤال', sum.points.some((p) => p.includes('أصعب سؤال')), JSON.stringify(sum.points));
  check('الملخص ٣ نقاط كحد أقصى', sum.points.length <= 3, 'n=' + sum.points.length);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
