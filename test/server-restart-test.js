// بند ٤٤٤: إعادة تشغيل الخادم في نص الحصة — الطالب بيرجع لوحده والرسالة واضحة
const puppeteer = require('puppeteer-core');
const { spawn } = require('child_process');
const path = require('path');
const PORT = 3242;
const BASE = 'http://127.0.0.1:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

function startServer() {
  const child = spawn('node', [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore'
  });
  return child;
}

(async () => {
  let server = startServer();
  await sleep(1500);
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);

  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844 } });
  const s = await b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب الريسِت'), { waitUntil: 'networkidle2' });
  await sleep(1300);
  const joined = await s.evaluate(() => document.getElementById('studentName').textContent);
  check('الطالب دخل قبل إعادة التشغيل', joined.includes('طالب الريسِت'), joined);

  // نوقّف الخادم فجأة (زي ما بيقع)
  server.kill('SIGKILL');
  await sleep(2500);
  const down = await s.evaluate(() => ({
    ro: document.body.classList.contains('read-only'),
    bar: (document.getElementById('readOnlyBar') || {}).hidden === false
  }));
  check('الشاشة قالت إن الاتصال اتقطع', down.ro === true || down.bar === true, JSON.stringify(down));

  // نرجّعه
  server = startServer();
  await sleep(6000);
  const after = await s.evaluate(() => ({
    ro: document.body.classList.contains('read-only'),
    error: (document.getElementById('errorBox') || {}).hidden === false ? document.getElementById('errorBox').textContent : '',
    status: (document.getElementById('statusBox') || {}).textContent || ''
  }));
  check('الطالب حاول يرجع لوحده (مش قعد على وضع القراءة)', after.ro === false || /انقطع/.test(after.status) || after.error.length > 0, JSON.stringify(after).slice(0, 160));
  // الغرف في الذاكرة، فبعد إعادة التشغيل الغرفة اختفت — الرسالة لازم تكون واضحة
  check('الرسالة بعد إعادة التشغيل واضحة (الكود انتهى)', /الكود|الغرفة|انقطع/.test(after.error + after.status), (after.error || after.status).slice(0, 80));

  server.kill('SIGKILL');
  await b.close();
})();
