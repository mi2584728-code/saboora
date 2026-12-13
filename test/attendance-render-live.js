// إعادة رسم الحضور: كام مرة بيتنده لتغيير واحد، وكم بياخد من الدوسة للرسم
const WebSocket = require('ws');
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const N = Number(process.env.N) || 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
const wsUrl = BASE.replace(/^http/, 'ws') + '/ws';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 900 });
  t.on('dialog', async (d) => { try { await d.accept('2'); } catch { await d.dismiss(); } });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  const box = await t.evaluate(() => { const el = document.getElementById('createRoom'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await t.mouse.click(box.x, box.y);
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();

  // عدّاد على دالة الرسم
  await t.evaluate(() => {
    window.__renders = 0;
    const orig = window.renderAttendance;
    window.renderAttendance = function (...args) { window.__renders += 1; return orig.apply(this, args); };
  });

  const students = [];
  for (let i = 0; i < N; i++) {
    const ws = new WebSocket(wsUrl);
    const rec = { ws };
    await new Promise((res) => ws.on('open', res));
    ws.send(JSON.stringify({ type: 'join', code, name: 'طالب' + (i + 1), role: 'student' }));
    students.push(rec);
  }
  await sleep(2500);
  const afterJoin = await t.evaluate(() => window.__renders);
  console.log('إعادات الرسم بعد دخول ' + N + ' طالب: ' + afterJoin);

  // تغيير واحد: طالب يرفع إيده
  await t.evaluate(() => { window.__renders = 0; });
  students[0].ws.send(JSON.stringify({ type: 'hand', up: true }));
  await sleep(1500);
  const oneChange = await t.evaluate(() => window.__renders);
  row('تغيير واحد = رسم واحد', oneChange <= 1, oneChange + ' رسمة');
  // على الحي كل دخول بيوصل لوحده (شبكة)، فالمهم إن كل دخول = رسمة واحدة على الأكثر،
  // وإن الدفعة الواحدة (اللي بتوصل في نفس اللحظة) بتتجمع في رسمة.
  row('كل دخول = رسمة واحدة على الأكثر', afterJoin <= N, afterJoin + ' رسمة للـ' + N + ' دخول');

  // قياس «تسجيل الحضور» من الدوسة لحد ما الصفوف ترسم «حاضر»
  const present = await t.evaluate(async () => {
    const list = document.getElementById('attendanceList') || document.getElementById('attendPanel');
    const start = performance.now();
    const done = new Promise((res) => {
      const obs = new MutationObserver(() => {
        const rows2 = [...list.querySelectorAll('*')].filter((el) => el.children.length === 0 && /حاضر/.test(el.textContent));
        if (rows2.length >= 1) { obs.disconnect(); res(Math.round(performance.now() - start)); }
      });
      obs.observe(list, { childList: true, subtree: true, characterData: true });
      setTimeout(() => { obs.disconnect(); res(-1); }, 4000);
    });
    document.getElementById('quickPresent').click();
    const ms = await done;
    const marks = [...list.querySelectorAll('*')].filter((el) => el.children.length === 0 && /حاضر/.test(el.textContent)).length;
    return { ms, marks };
  });
  row('«تسجيل الحضور» بيرسم في أقل من ١٠٠٠ms', present.ms > 0 && present.ms < 1000, present.ms + 'ms / صفوف حاضر=' + present.marks);

  // قياس كلفة الرسم الواحد
  const cost = await t.evaluate(() => {
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) window.renderAttendance();
    return Math.round((performance.now() - t0) / 5);
  });
  row('كلفة رسمة كاملة أقل من ٦٠ms', cost < 60, cost + 'ms للرسمة الواحدة');

  for (const s of students) { try { s.ws.close(); } catch { /* تجاهل */ } }
  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
