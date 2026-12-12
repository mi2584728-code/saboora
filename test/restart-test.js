// اختبار: إغلاق السيرفر في نص الحصة وإعادة تشغيله — إيه اللي بيحصل للطالب؟
// (بنشغّل السيرفر من جوه الاختبار عشان نقدر نقفله ونرجّعه)
const { spawn } = require('child_process');
const puppeteer = require('puppeteer-core');
const path = require('path');
const PORT = process.env.PORT || 3311;
const BASE = 'http://127.0.0.1:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

function startServer() {
  const child = spawn('node', ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore'
  });
  return child;
}

async function waitForServer(tries = 30) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(BASE + '/api/stats');
      if (r.ok) return true;
    } catch { /* لسه بيقوم */ }
    await sleep(300);
  }
  return false;
}

(async () => {
  let server = startServer();
  await waitForServer();

  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const sb = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844 } });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // رسم قبل الإغلاق
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.4);
  await t.mouse.down();
  for (let i = 0; i <= 12; i++) { await t.mouse.move(box.x + box.w * (0.2 + 0.4 * i / 12), box.y + box.h * 0.4); await sleep(12); }
  await t.mouse.up();
  await sleep(900);
  check('قبل الإغلاق الطالب شايف الرسم', (await s.evaluate(() => board.items.length)) >= 1);

  // نقفل السيرفر
  server.kill('SIGKILL');
  await sleep(3000);
  const offlineBar = await s.evaluate(() => {
    const bar = document.getElementById('readOnlyBar');
    return { shown: Boolean(bar && !bar.hidden), text: bar ? bar.textContent : '' };
  });
  check('الطالب بيعرف إن الاتصال قطع', offlineBar.shown, offlineBar.text);
  const boardWhileDown = await s.evaluate(() => board.items.length);
  check('السبورة لسه معروضة والنت واقع', boardWhileDown >= 1, 'items=' + boardWhileDown);

  // نرجّع السيرفر
  server = startServer();
  await waitForServer();
  await sleep(6000);

  const after = await s.evaluate(() => {
    const err = document.getElementById('errorBox');
    return {
      error: err && !err.hidden ? err.textContent : '',
      items: board.items.length
    };
  });
  // الغرفة كانت في الذاكرة، فبعد إعادة التشغيل بتبقى مش موجودة — المهم إن الرسالة واضحة والسبورة ماتضيعش من عنده
  check('بعد رجوع السيرفر الغرفة انتهت ورسالة واضحة', after.error.includes('انتهت') || after.error.includes('الكود'), after.error);
  check('السبورة فضلت معروضة عند الطالب من الكاش', after.items >= 1, 'items=' + after.items);

  await bt.close(); await sb.close();
  server.kill('SIGKILL');
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
