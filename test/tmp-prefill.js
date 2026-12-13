const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const BASE = process.env.BASE;
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1200, height: 900 } });
  const p = await b.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR:', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE:', m.text()); });
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  await p.evaluate((c) => {
    localStorage.setItem('prefill:' + c, JSON.stringify({ questions: [{ text: 'سؤال قديم', options: ['أ', 'ب'], correct: 0 }], notes: 'ملاحظة قديمة', homework: 'واجب قديم' }));
  }, code);
  await p.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);
  console.log('queue:', await p.evaluate(() => document.querySelectorAll('#queueList li').length));
  console.log('notes:', await p.evaluate(() => document.getElementById('teacherNotes').value));
  console.log('queueCardHidden:', await p.evaluate(() => document.getElementById('queueCard').hidden));
  await b.close();
})();
