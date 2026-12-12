const puppeteer = require('puppeteer-core');
const BASE = 'https://live-classroom-yqp3.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const p = await b.newPage();
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await p.click('#createRoom');
  await p.waitForFunction(() => location.pathname.endsWith('teacher.html') && location.search.includes('code='), { timeout: 20000 });
  console.log('teacher entry ->', await p.evaluate(() => location.href));
  console.log('code chip:', await p.$eval('#codeChip', (e) => e.textContent.trim()));
  await p.screenshot({ path: '/downloads/demo-landing-teacher-mobile.png' });
  // كود غلط للطالب
  const s = await b.newPage();
  await s.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await s.type('#code', 'ZZZZZ');
  await s.type('#name', 'تجربة');
  await s.click('#joinRoom');
  await s.waitForFunction(() => location.pathname.endsWith('student.html'), { timeout: 15000 });
  await s.waitForFunction(() => !document.getElementById('errorBox').hidden, { timeout: 15000 });
  console.log('wrong code message:', await s.$eval('#errorBox', (e) => e.textContent.trim()));
  await b.close();
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
