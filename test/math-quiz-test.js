// اختبار ٢٠٦: معادلة رياضية داخل السؤال + الأمان (HTML مهرّب)
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const launch = () => puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844 }
});

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);

  const bs = await launch();
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('كريم'), { waitUntil: 'networkidle2' });
  await sleep(1400);

  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'احسب: x^2 + \\frac{1}{2}';
    const opts = document.querySelectorAll('.opt');
    opts[0].value = 'x^2 + 0.5'; opts[1].value = 'x_1'; opts[2].value = '\\sqrt{9}'; opts[3].value = '٧';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1600);

  const q = await s.evaluate(() => {
    const el = document.getElementById('quizQuestion');
    return {
      html: el.innerHTML,
      sup: el.querySelectorAll('sup').length,
      frac: el.querySelectorAll('.frac').length,
      text: el.textContent
    };
  });
  check('الأس اتعرض بشكل مرتفع', q.sup >= 1, String(q.sup));
  check('الكسر اتعرض بسط على مقام', q.frac === 1, String(q.frac));
  check('النص الأصلي لسه مقروء', q.text.includes('x') && q.text.includes('احسب'), q.text);

  const opts = await s.evaluate(() => [...document.querySelectorAll('#quizOptions button')].map((b) => ({ html: b.innerHTML, sup: b.querySelectorAll('sup').length, sub: b.querySelectorAll('sub').length, sqrt: b.querySelectorAll('.sqrt').length })));
  check('الخيار الأول فيه أس', opts[0] && opts[0].sup >= 1, JSON.stringify(opts[0]));
  check('الخيار الثاني فيه دليل', opts[1] && opts[1].sub >= 1, JSON.stringify(opts[1]));
  check('الخيار الثالث فيه جذر', opts[2] && opts[2].sqrt === 1, JSON.stringify(opts[2]));

  // الأمان: نص فيه HTML مايتنفذش
  const safe = await s.evaluate(() => {
    const box = document.getElementById('quizQuestion');
    const out = window.renderMath('<img src=x onerror=alert(1)>');
    box.innerHTML = out;
    return { html: box.innerHTML, imgs: box.querySelectorAll('img').length };
  });
  check('HTML في النص بيطلع نص عادي مش عنصر', safe.imgs === 0 && safe.html.includes('&lt;img'), safe.html.slice(0, 60));

  // الإجابة بتوصل للمعلم
  await s.evaluate(() => { document.querySelectorAll('#quizOptions button')[0].click(); });
  await sleep(1200);
  const answered = await t.evaluate(() => document.getElementById('answeredLine').textContent);
  check('إجابة الطالب وصلت للمعلم', /1/.test(answered), answered);

  await bs.close();
  await bt.close();
})();
