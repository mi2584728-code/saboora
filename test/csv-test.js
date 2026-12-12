const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://live-classroom-yqp3.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const teacher = await browser.newPage();
  teacher.on('dialog', async (d) => { console.log('DIALOG:', d.message()); await d.dismiss(); });
  const student = await browser.newPage();
  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('محمد علي'), { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  console.log('attendees:', await teacher.$$eval('#attendanceList .attendee', (e) => e.length));
  const client = await teacher.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp/dl2' });
  await teacher.click('.tab[data-panel="attendPanel"]');
  await teacher.click('#exportCsv');
  await sleep(2000);
  const files = fs.existsSync('/tmp/dl2') ? fs.readdirSync('/tmp/dl2') : [];
  console.log('files:', files);
  if (files.length) {
    const txt = fs.readFileSync('/tmp/dl2/' + files[0], 'utf8');
    console.log('csv:', JSON.stringify(txt));
    fs.copyFileSync('/tmp/dl2/' + files[0], '/downloads/attendance-sample.csv');
  }
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
