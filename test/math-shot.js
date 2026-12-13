// صورة للتحقق البصري من عرض المعادلة على شاشة الطالب
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const bs = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 } });
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('كريم'), { waitUntil: 'networkidle2' });
  await sleep(1400);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'احسب: x^2 + \\frac{1}{2} = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = 'x^2 + 0.5'; o[1].value = 'x_1'; o[2].value = '\\sqrt{9}'; o[3].value = '٧';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1800);
  await s.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab, [role=tab], button')].find((b) => /الكويز|Quiz/i.test(b.textContent) && b.offsetParent !== null);
    if (tab) tab.click();
  });
  await sleep(600);
  await s.evaluate(() => { const el = document.getElementById('quizQuestion'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await s.screenshot({ path: '/downloads/math-quiz-mobile.png' });
  await bs.close(); await bt.close();
  console.log('saved');
})();
