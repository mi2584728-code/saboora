// اختبار: استفتاء بدون إجابة صحيحة + سؤال مفتوح يجمع الإجابات + سحابة كلمات
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

async function sendQuiz(t, kind, text, options, extra) {
  await t.evaluate(({ kind, text, options, extra }) => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    const sel = document.getElementById('quizKind');
    sel.value = kind;
    sel.dispatchEvent(new Event('change'));
    document.getElementById('qText').value = text;
    document.querySelectorAll('.opt').forEach((o, i) => { o.value = options[i] || ''; });
    if (extra) document.getElementById('shortAnswer').value = extra;
    document.getElementById('startQuiz').click();
  }, { kind, text, options, extra });
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1600);
  const s1b = await launch({ width: 390, height: 844 });
  const s1 = await s1b.newPage();
  await s1.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  const s2b = await launch({ width: 390, height: 844 });
  const s2 = await s2b.newPage();
  await s2.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'networkidle2' });
  await sleep(1700);

  // ١) استفتاء
  await sendQuiz(t, 'poll', 'هل الشرح واضح؟', ['أيوه', 'لأ']);
  await sleep(1200);
  await s1.evaluate(() => [...document.querySelectorAll('.option')].find((b) => /أيوه/.test(b.textContent)).click());
  await sleep(800);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);
  const poll = await s1.evaluate(() => document.getElementById('quizFeedback').textContent);
  check('الاستفتاء بيقبل إجابة من غير تصحيح', /مشاركتك/.test(poll), poll.slice(0, 60));

  await t.evaluate(() => document.getElementById('endQuiz').click());
  await sleep(900);

  // ٢) سؤال مفتوح
  await sendQuiz(t, 'open', 'اكتب كلمة عن الدرس', [], '');
  await sleep(1200);
  await s1.evaluate(() => {
    document.getElementById('shortAnswerInput').value = 'النحو سهل';
    document.getElementById('sendShortAnswer').click();
  });
  await s2.evaluate(() => {
    document.getElementById('shortAnswerInput').value = 'النحو ممتع والنحو مهم';
    document.getElementById('sendShortAnswer').click();
  });
  await sleep(1200);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1500);
  const result = await t.evaluate(() => ({
    detail: document.getElementById('detailBox').textContent,
    cloud: document.getElementById('wordCloud').textContent
  }));
  check('إجابات السؤال المفتوح ظاهرة للمعلم', /النحو سهل/.test(result.detail) && /النحو ممتع/.test(result.detail), result.detail.slice(0, 80));
  check('سحابة الكلمات اتجمعت', /النحو/.test(result.cloud), result.cloud.slice(0, 80));

  await bt.close(); await s1b.close(); await s2b.close();
})();
