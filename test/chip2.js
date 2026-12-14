const puppeteer = require('puppeteer-core');
const BASE = 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { code } = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const t = await b.newPage();
  await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1200);
  await t.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  await sleep(400);
  await t.evaluate(() => { const q = document.getElementById('qText'); q.value = 'سؤال'; q.dispatchEvent(new Event('input', { bubbles: true })); const btn = [...document.querySelectorAll('#quizPanel button')].find((x) => /أرسل|ارسل/.test(x.textContent)); if (btn) btn.click(); });
  await sleep(1200);
  const info = await t.evaluate(() => {
    const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width) }; };
    const row = document.querySelector('.tabs-row');
    return { tabs: r('.tabs'), quiz: r('#quizChip'), online: r('#onlineChip'), rowW: Math.round(row.getBoundingClientRect().width), overflow: row.scrollWidth - row.clientWidth };
  });
  console.log(JSON.stringify(info));
  await b.close();
  process.exit(0);
})();
