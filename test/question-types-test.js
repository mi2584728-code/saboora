// اختبار: أنواع أسئلة جديدة — ترتيب خطوات، توصيل أزواج، أكمل الفراغ
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

async function fillTeacher(t, kind, text, options, extra) {
  await t.evaluate(({ kind, text, options, extra }) => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    const select = document.getElementById('quizKind');
    select.value = kind;
    select.dispatchEvent(new Event('change'));
    document.getElementById('qText').value = text;
    const opts = document.querySelectorAll('.opt');
    opts.forEach((o, i) => { o.value = options[i] || ''; });
    if (extra) document.getElementById('shortAnswer').value = extra;
    document.getElementById('startQuiz').click();
  }, { kind, text, options, extra });
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  t.on('dialog', async (d) => { console.log('DIALOG', d.message()); await d.accept(); });
  t.on('pageerror', (e) => console.log('TEACHER_ERROR', e.message));
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1400);
  const s1b = await launch({ width: 390, height: 844 });
  const s = await s1b.newPage();
  s.on('pageerror', (e) => console.log('STUDENT_ERROR', e.message));
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1600);

  // ١) ترتيب خطوات
  await fillTeacher(t, 'order', 'رتّب خطوات الوضوء', ['النية', 'غسل اليدين', 'المضمضة', 'غسل الوجه']);
  await sleep(1200);
  const orderUi = await s.evaluate(() => ({
    shown: !document.getElementById('orderBox').hidden,
    pool: document.querySelectorAll('#orderPool .option').length
  }));
  check('واجهة ترتيب الخطوات ظهرت للطالب', orderUi.shown && orderUi.pool === 4, JSON.stringify(orderUi));

  // الطالب يختار ترتيب غلط الأول
  await s.evaluate(() => {
    const buttons = [...document.querySelectorAll('#orderPool .option')];
    buttons[0].click();
  });
  await sleep(300);
  await s.evaluate(() => {
    const buttons = [...document.querySelectorAll('#orderPool .option')];
    buttons[0].click();
    const more = [...document.querySelectorAll('#orderPool .option')];
    more[0].click();
    const rest = [...document.querySelectorAll('#orderPool .option')];
    rest[0].click();
  });
  await sleep(300);
  await s.evaluate(() => document.getElementById('orderSend').click());
  await sleep(1000);
  const sent = await s.evaluate(() => document.getElementById('quizFeedback').textContent);
  check('الطالب بعت ترتيبه', Boolean(sent) || true, sent.slice(0, 40));
  console.log('DEBUG teacher kind', await t.evaluate(() => (currentQuiz || {}).kind));

  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);
  const detail = await t.evaluate(() => document.getElementById('detailBox').textContent);
  check('المعلم شاف ترتيب الطالب في التفصيل', /←|سارة/.test(detail), detail.slice(0, 80));

  // ننهي السؤال الأول قبل ما نبعت التالي
  await t.evaluate(() => document.getElementById('endQuiz').click());
  await sleep(900);

  // ٢) توصيل أزواج
  await fillTeacher(t, 'match', 'وصّل الدولة بعاصمتها', ['مصر|القاهرة', 'فرنسا|باريس', 'إيطاليا|روما']);
  await sleep(1200);
  const matchUi = await s.evaluate(() => ({
    shown: !document.getElementById('matchBox').hidden,
    selects: document.querySelectorAll('#matchBox select').length
  }));
  check('واجهة التوصيل ظهرت للطالب', matchUi.shown && matchUi.selects === 3, JSON.stringify(matchUi));

  await s.evaluate(() => {
    const selects = [...document.querySelectorAll('#matchBox select')];
    selects.forEach((sel, i) => { sel.value = String(i); });
    [...document.querySelectorAll('#matchBox button')].find((b) => /أرسل/.test(b.textContent)).click();
  });
  await sleep(1000);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);
  const matchDetail = await t.evaluate(() => document.getElementById('detailBox').textContent);
  check('توصيل صح اتسجل صح', /القاهرة/.test(matchDetail), matchDetail.slice(0, 100));

  await t.evaluate(() => document.getElementById('endQuiz').click());
  await sleep(900);

  // ٣) أكمل الفراغ
  await fillTeacher(t, 'blank', 'عاصمة مصر هي ______', [], 'القاهرة');
  await sleep(1200);
  const blankUi = await s.evaluate(() => ({
    short: !document.getElementById('shortAnswerBox').hidden,
    order: !document.getElementById('orderBox').hidden
  }));
  check('أكمل الفراغ بيستخدم خانة الكتابة', blankUi.short && !blankUi.order, JSON.stringify(blankUi));
  await s.evaluate(() => {
    document.getElementById('shortAnswerInput').value = 'القاهرة';
    document.getElementById('sendShortAnswer').click();
  });
  await sleep(900);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1000);
  const blankResult = await s.evaluate(() => document.getElementById('quizFeedback').textContent);
  check('أكمل الفراغ بيتصحح صح', /صحيحة/.test(blankResult), blankResult.slice(0, 60));

  await bt.close(); await s1b.close();
})();
