// فحص سريع: كل صفحة + كل تبويب من غير أخطاء JS أو طلبات فاشلة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const { code } = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const pages = [
    { url: '/', name: 'index' },
    { url: '/teacher.html?code=' + code, name: 'teacher' },
    { url: '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), name: 'student' },
    { url: '/centre.html', name: 'centre' },
    { url: '/status.html', name: 'status' },
    { url: '/guide.html', name: 'guide' },
    { url: '/privacy.html', name: 'privacy' }
  ];
  for (const p of pages) {
    const page = await b.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    page.on('pageerror', (e) => problems.push(p.name + ' pageerror: ' + e.message.slice(0, 120)));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(p.name + ' console: ' + m.text().slice(0, 120)); });
    page.on('response', (r) => { if (r.status() >= 400) problems.push(p.name + ' HTTP ' + r.status() + ' ' + r.url().slice(0, 90)); });
    await page.goto(BASE + p.url, { waitUntil: 'networkidle2', timeout: 90000 }).catch((e) => problems.push(p.name + ' goto: ' + e.message.slice(0, 80)));
    await sleep(1500);
    const tabs = await page.$$eval('.tab', (els) => els.map((e) => e.dataset.panel)).catch(() => []);
    for (const tab of tabs) {
      await page.evaluate((t) => { const el = document.querySelector(`.tab[data-panel="${t}"]`); if (el) el.click(); }, tab);
      await sleep(400);
    }
    await page.close();
  }
  await b.close();
  console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'NO ERRORS');
})();
