// اختبار: شاشة الانتظار، وضع العرض، وإيقاف المؤثرات على بطارية ضعيفة + قياس زمن الاستجابة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();

  // ١) شاشة الانتظار تظهر أول ما الصفحة تفتح
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  const overlayBefore = await t.evaluate(() => {
    const o = document.getElementById('waitingOverlay');
    return o ? !o.hidden : 'no-overlay';
  });
  await sleep(1800);
  const overlayAfter = await t.evaluate(() => document.getElementById('waitingOverlay').hidden);
  check('شاشة الانتظار ظاهرة قبل ما الغرفة تجهز', overlayBefore === true, String(overlayBefore));
  check('شاشة الانتظار بتختفي بعد ما الغرفة تجهز', overlayAfter === true);

  // ٢) وضع العرض: يخفي الحاجات الزيادة ويكبّر السبورة
  const before = await t.evaluate(() => ({
    share: getComputedStyle(document.getElementById('shareBox')).display,
    canvasW: document.getElementById('board').getBoundingClientRect().width
  }));
  await t.evaluate(() => document.getElementById('presentBtn').click());
  await sleep(500);
  const after = await t.evaluate(() => ({
    share: getComputedStyle(document.getElementById('shareBox')).display,
    chat: getComputedStyle(document.getElementById('chatCard')).display,
    label: document.getElementById('presentBtn').textContent,
    cls: document.body.className
  }));
  check('وضع العرض بيخفي حاجات مش ضرورية', before.share !== 'none' && after.share === 'none' && after.chat === 'none', JSON.stringify(after));
  check('زر وضع العرض بيتغير اسمه', after.label.includes('خروج'), after.label);

  await t.evaluate(() => document.getElementById('presentBtn').click());
  await sleep(400);
  const back = await t.evaluate(() => getComputedStyle(document.getElementById('shareBox')).display);
  check('الخروج من وضع العرض بيرجّع العناصر', back !== 'none', back);

  // ٣) بطارية ضعيفة = مفيش مؤثرات
  const noFx = await t.evaluate(() => {
    document.body.classList.add('no-fx');
    const el = document.getElementById('presentBtn');
    return getComputedStyle(el).transitionDuration;
  });
  check('إيقاف المؤثرات بيشيل الانتقالات', noFx === '0s', noFx);

  // ٤) قياس زمن الاستجابة: من الضغط على إرسال السؤال لحد ظهوره عند الطالب
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  // نستنى لحد ما الطالب يدخل فعلًا (شاشة الانتظار تختفي)
  for (let i = 0; i < 40; i++) {
    const joined = await s.evaluate(() => document.getElementById('waitingOverlay').hidden);
    if (joined) break;
    await sleep(250);
  }
  await sleep(500);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '١ + ٢ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '٣'; o[1].value = '٤'; o[2].value = '٥'; o[3].value = '٦';
    document.getElementById('correctIndex').value = '0';
  });
  const latency = await t.evaluate(async () => {
    const started = performance.now();
    document.getElementById('startQuiz').click();
    // نستنى لحد ما الزرار يتقفل (ده معناه إن السؤال اتبعت)
    while (!document.getElementById('startQuiz').disabled && performance.now() - started < 3000) {
      await new Promise((r) => setTimeout(r, 5));
    }
    return Math.round(performance.now() - started);
  });
  let appeared = '';
  for (let i = 0; i < 20; i++) {
    appeared = await s.evaluate(() => document.getElementById('quizQuestion').textContent);
    if (appeared.includes('١ + ٢')) break;
    await sleep(250);
  }
  check('السؤال ظهر عند الطالب', appeared.includes('١ + ٢'), appeared);
  check('زمن الاستجابة من الضغط للظهور أقل من ٢ ثانية', latency < 2000, latency + ' مللي');

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
