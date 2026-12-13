// بند ٤٥٠: خطأ في المتصفح بيوصل لسجل الأخطاء المركزي
const puppeteer = require('puppeteer-core');
const { spawn } = require('child_process');
const path = require('path');
const PORT = 3244;
const BASE = 'http://127.0.0.1:' + PORT;
const TOKEN = 'test-token-123';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const server = spawn('node', [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), LOG_TOKEN: TOKEN },
    stdio: 'ignore'
  });
  await sleep(1500);
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);

  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844 } });
  const s = await b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب خطأ'), { waitUntil: 'networkidle2' });
  await sleep(1200);

  // نعمل خطأ متعمد في الصفحة
  await s.evaluate(() => {
    window.dispatchEvent(new ErrorEvent('error', { message: 'خطأ اختبار متعمد', filename: 'student.js', lineno: 42 }));
  });
  await sleep(1500);

  const logs = await fetch(BASE + '/api/logs', { headers: { 'x-log-token': TOKEN } }).then((r) => r.json());
  const hit = (logs.errors || []).find((e) => /خطأ اختبار متعمد/.test(e.message));
  check('خطأ المتصفح وصل للسجل المركزي', Boolean(hit), JSON.stringify(logs.errors.slice(0, 2)).slice(0, 160));
  check('السجل بيقول إنه جاي من المتصفح', Boolean(hit) && /متصفح/.test(hit.where), hit ? hit.where : 'لا');

  // من غير توكن مفيش وصول
  const noToken = await fetch(BASE + '/api/logs');
  check('السجل محمي بتوكن', noToken.status === 401, String(noToken.status));

  await b.close();
  server.kill('SIGKILL');
})();
