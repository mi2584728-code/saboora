// اختبار: تنبيه المعلم عند محاولات تلاعب متكررة + نص بديل لكل زرار
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);

  const sb = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844 } });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('مشاغب'), { waitUntil: 'networkidle2' });
  await sleep(1600);

  // الطالب يبعت ٥ أوامر من حق المعلم
  await s.evaluate(() => {
    for (let i = 0; i < 5; i += 1) send({ type: 'kick-all' });
  });
  await sleep(1500);
  const alertText = await t.evaluate(() => document.body.innerText);
  check('المعلم اتنبّه بمحاولات التلاعب', /محاولات|بيحاول يبعت أوامر/.test(alertText), alertText.match(/تنبيه:[^\n]{0,60}/)?.[0] || '');

  // نص بديل لكل زرار في الصفحات
  const names = await t.evaluate(() => {
    const bad = [];
    document.querySelectorAll('button').forEach((b) => {
      const text = (b.textContent || '').trim();
      const label = b.getAttribute('aria-label') || '';
      const title = b.getAttribute('title') || '';
      if (!text && !label && !title) bad.push(b.id || b.className || 'button');
    });
    return bad;
  });
  check('كل زرار في صفحة المعلم له نص أو aria-label', names.length === 0, JSON.stringify(names).slice(0, 120));

  const studentNames = await s.evaluate(() => {
    const bad = [];
    document.querySelectorAll('button').forEach((b) => {
      const text = (b.textContent || '').trim();
      const label = b.getAttribute('aria-label') || '';
      const title = b.getAttribute('title') || '';
      if (!text && !label && !title) bad.push(b.id || b.className || 'button');
    });
    return bad;
  });
  check('كل زرار في صفحة الطالب له نص أو aria-label', studentNames.length === 0, JSON.stringify(studentNames).slice(0, 120));

  await bt.close(); await sb.close();
})();
