// اختبار الإتاحة: أزرار ٤٤ بكسل، تباين عالي، خط كبير، تقليل الحركة، منع تمرير الصفحة أثناء الرسم
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4200';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const p = await b.newPage();
  await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('ليلى'), { waitUntil: 'domcontentloaded' });
  await sleep(1500);

  const minBtn = await p.evaluate(() => {
    const visible = [...document.querySelectorAll('.btn, .tool-btn, .tab, .option')]
      .filter((e) => e.offsetParent !== null && e.getBoundingClientRect().height > 0);
    return Math.min(...visible.map((e) => Math.round(e.getBoundingClientRect().height)));
  });
  check('every button is at least 44px tall', minBtn >= 44, 'min=' + minBtn);

  const touch = await p.evaluate(() => getComputedStyle(document.getElementById('board')).touchAction);
  check('drawing on the board does not scroll the page', touch === 'none', touch);

  await p.evaluate(() => document.getElementById('contrastBtn').click());
  await sleep(300);
  const contrast = await p.evaluate(() => ({ cls: document.body.className, bg: getComputedStyle(document.body).backgroundColor }));
  check('high contrast mode applies', contrast.cls.includes('contrast'), JSON.stringify(contrast));

  await p.evaluate(() => document.getElementById('bigTextBtn').click());
  await sleep(300);
  const big = await p.evaluate(() => ({ cls: document.body.className, size: getComputedStyle(document.body).fontSize }));
  check('big text mode applies', big.cls.includes('big-text'), JSON.stringify(big));

  await p.reload({ waitUntil: 'domcontentloaded' });
  await sleep(1200);
  const persisted = await p.evaluate(() => document.body.className);
  check('view settings are remembered on the device', persisted.includes('contrast') && persisted.includes('big-text'), persisted);

  const reduced = await p.evaluate(() => {
    const sheet = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } });
    return sheet.some((r) => r.conditionText && r.conditionText.includes('prefers-reduced-motion'));
  });
  check('reduced-motion media query exists', reduced);

  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
