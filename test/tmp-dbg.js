const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const BASE = process.env.BASE;
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844 } });
  const p = await b.newPage();
  await p.goto(BASE + '/student.html?code=' + code + '&name=x', { waitUntil: 'networkidle2' });
  await sleep(1500);
  await p.setOfflineMode(true);
  for (const t of [300, 1000, 2500]) {
    await sleep(t);
    console.log(t, await p.evaluate(() => ({ onLine: navigator.onLine, cls: document.body.className, bar: (document.getElementById('readOnlyBar') || {}).hidden })));
  }
  await b.close();
})();
