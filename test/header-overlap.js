const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { code } = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  const probe = async (label) => {
    const info = await p.evaluate(() => {
      const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
      const cs = getComputedStyle(document.documentElement);
      const panel = document.querySelector('.panel:not([hidden])');
      const firstCard = panel ? panel.querySelector('.card, section, h2') : null;
      const fc = firstCard ? firstCard.getBoundingClientRect() : null;
      return {
        scrollY: Math.round(window.scrollY),
        topbar: r('.topbar'), head: r('.lesson-head'), tabsRow: r('.tabs-row'), tabs: r('.tabs'),
        online: r('#onlineChip'), quiz: r('#quizChip'),
        firstCard: fc ? { top: Math.round(fc.top), bottom: Math.round(fc.bottom), text: (firstCard.innerText || '').slice(0, 30) } : null,
        scrollPadTop: cs.getPropertyValue('scroll-padding-top'),
        topbarH: cs.getPropertyValue('--topbar-h'), headH: cs.getPropertyValue('--head-h')
      };
    });
    console.log(label, JSON.stringify(info));
  };
  await probe('board');
  await p.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(900);
  await probe('attend');
  await p.screenshot({ path: '/downloads/audit/live/probe-attend-390.png' });
  await b.close();
})();
