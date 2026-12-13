// صورة لكارت الـQR في صفحة المعلم (دليل بصري)
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 900, height: 1200 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1800);
  await t.evaluate(() => { const tab = document.querySelector('.tab[data-panel="quizPanel"]'); if (tab) tab.click(); });
  await sleep(600);
  const card = await t.$('#qrCard');
  if (card) await card.screenshot({ path: '/downloads/saboora-qr.png' });
  console.log('shot saved for room', code);
  await b.close();
})();
