// اختبار: إيقاف الحركات عند البطارية الضعيفة، ووضع ملء الشاشة للسبورة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  // بنقلّد بطارية على ١٠٪ قبل ما الصفحة تحمّل
  await t.evaluateOnNewDocument(() => {
    navigator.getBattery = () => Promise.resolve({ level: 0.1, charging: false, addEventListener: () => {} });
  });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1600);
  const lowBattery = await t.evaluate(() => document.body.classList.contains('no-fx'));
  check('البطارية الضعيفة بتوقف الحركات', lowBattery === true);

  // ملء الشاشة: بنراقب نداء requestFullscreen
  const s1b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const s = await s1b.newPage();
  await s.evaluateOnNewDocument(() => {
    window.__fsCalled = 0;
    Element.prototype.requestFullscreen = function () { window.__fsCalled += 1; return Promise.resolve(); };
  });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سلمى'), { waitUntil: 'networkidle2' });
  await sleep(1500);
  const fs = await s.evaluate(() => {
    const btn = document.getElementById('fullscreenBtn');
    if (!btn) return { exists: false };
    btn.click();
    return { exists: true, called: window.__fsCalled };
  });
  check('زر ملء الشاشة بيفتح الشاشة الكاملة', fs.exists && fs.called > 0, JSON.stringify(fs));

  await b.close(); await s1b.close();
})();
