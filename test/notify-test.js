// اختبار: إشعار المعلم بمحاولات دخول فاشلة + تنبيه الغرفة الطويلة
const { spawn } = require('child_process');
const puppeteer = require('puppeteer-core');
const path = require('path');
const PORT = process.env.PORT || 3322;
const BASE = 'http://127.0.0.1:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

function startServer(env) {
  return spawn('node', ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), ...env },
    stdio: 'ignore'
  });
}
async function waitForServer(tries = 30) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(BASE + '/api/stats'); if (r.ok) return true; } catch {}
    await sleep(300);
  }
  return false;
}

(async () => {
  // الغرفة الطويلة: نخلي المدة دقيقة واحدة والفحص كل ثانية
  let server = startServer({ LONG_ROOM_MINUTES: '0.02', LONG_ROOM_CHECK_MS: '800' });
  await waitForServer();
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);

  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) الغرفة الطويلة
  await sleep(3500);
  const oldNotice = await t.evaluate(() => {
    const box = document.getElementById('errorBox');
    return box && !box.hidden ? box.textContent : '';
  });
  check('المعلم اتنبّه إن الغرفة فاضلة مفتوحة من مدة', oldNotice.includes('الغرفة فاضلة'), oldNotice);

  // ٢) ثلاث محاولات دخول بكلمة سر غلط
  await t.evaluate(() => send({ type: 'set-password', password: 'سري' }));
  await sleep(500);
  for (let i = 0; i < 3; i++) {
    await t.evaluate((code) => {
      // محاولة دخول طالب بكلمة سر غلط من نفس الصفحة (اتصال وهمي)
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'محاول', clientId: 'fail-' + Date.now() }));
        setTimeout(() => ws.close(), 300);
      });
    }, code);
    await sleep(700);
  }
  await sleep(800);
  const notice = await t.evaluate(() => {
    const box = document.getElementById('statusBox');
    return box && !box.hidden ? box.textContent : '';
  });
  check('المعلم اتنبّه بمحاولات دخول فاشلة', notice.includes('فشل يدخل'), notice);

  await bt.close();
  server.kill('SIGKILL');
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
