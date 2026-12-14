const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://localhost:3000';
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
  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(700);
  const info = await t.evaluate(() => {
    const R = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right) }; };
    const card = document.querySelector('#attendPanel .card');
    card.scrollIntoView({ block: 'start' });
    return { cardTop: Math.round(card.getBoundingClientRect().top), title: card.innerText.slice(0, 20), tabsRow: R('.tabs-row'), tabs: R('.tabs'), quiz: R('#quizChip'), gapQuizTabs: R('.tabs').l - R('#quizChip').r, tabsH: getComputedStyle(document.documentElement).getPropertyValue('--tabs-h') };
  });
  console.log(JSON.stringify(info));
  await t.screenshot({ path: '/downloads/audit/live/header-fix-390.png' });
  await b.close();
  process.exit(0);
})();
