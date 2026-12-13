// حمل ٤٠ طالب على السيرفر + صفحة معلم حقيقية واحدة
// (٤٠ تاب في متصفح واحد بيقتل المتصفح في البيئة دي، فبنحاكي الطلاب بسوكيت حقيقي)
const WebSocket = require('ws');
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const N = Number(process.env.N) || 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
const wsUrl = BASE.replace(/^http/, 'ws') + '/ws';

(async () => {
  // ١) صفحة معلم حقيقية
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 900 });
  t.on('dialog', async (d) => { try { await d.accept('2'); } catch { await d.dismiss(); } });
  const t0 = Date.now();
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  const box = await t.evaluate(() => { const el = document.getElementById('createRoom'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await t.mouse.click(box.x, box.y);
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const teacherReady = Date.now() - t0;
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  row('صفحة المعلم بتحمّل', teacherReady < 8000, teacherReady + 'ms');

  // ٢) نعدّ حجم اللي المعلم بيستقبله
  await t.evaluate(() => {
    window.__bytes = 0; window.__msgs = 0;
    const sock = window.socket;
    if (sock) sock.addEventListener('message', (e) => { window.__bytes += String(e.data || '').length; window.__msgs += 1; });
  });

  // ٣) ٤٠ طالب بسوكيت حقيقي
  const students = [];
  const joinStart = Date.now();
  for (let i = 0; i < N; i++) {
    const ws = new WebSocket(wsUrl);
    const rec = { ws, got: [], name: 'طالب' + (i + 1) };
    ws.on('message', (raw) => { rec.got.push(String(raw)); });
    await new Promise((res) => ws.on('open', res));
    ws.send(JSON.stringify({ type: 'join', code, name: rec.name, role: 'student' }));
    students.push(rec);
  }
  const joinMs = Date.now() - joinStart;
  await sleep(2500);
  row('٤٠ طالب دخلوا', students.filter((s) => s.got.length > 0).length === N, joinMs + 'ms لإجمالي ' + N + ' طالب');

  const teacherStats = await t.evaluate(() => ({
    nodes: document.querySelectorAll('*').length,
    attendNodes: document.querySelectorAll('#attendPanel *').length,
    online: document.getElementById('onlineCount').textContent,
    bytes: window.__bytes || 0, msgs: window.__msgs || 0,
    heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1
  }));
  console.log('المعلم: عناصر=' + teacherStats.nodes + ' حضور=' + teacherStats.attendNodes + ' متصل=' + teacherStats.online +
    ' رسائل=' + teacherStats.msgs + ' حجم=' + Math.round(teacherStats.bytes / 1024) + 'KB heap=' + teacherStats.heap + 'MB');
  row('المعلم بيشوف ٤٠ متصل', /٤٠|40/.test(teacherStats.online), teacherStats.online);

  // ٤) زمن تبديل تبويب مع ٤٠ طالب
  const tab = await t.evaluate(() => {
    const el = document.querySelector('.tab[data-panel="quizPanel"]');
    const start = performance.now(); el.click();
    return { ms: Math.round(performance.now() - start), ok: document.getElementById('quizPanel').classList.contains('active') };
  });
  row('تبديل التبويب أسرع من ثانية', tab.ms < 1000 && tab.ok, tab.ms + 'ms');

  // ٥) مهمة قصيرة: من الدوسة لحد وصولها لكل الـ٤٠
  const sendAt = Date.now();
  await t.evaluate(() => document.getElementById('quickTask').click());
  let arrived = 0;
  for (let i = 0; i < 40; i++) {
    await sleep(100);
    arrived = students.filter((s) => s.got.some((m) => m.includes('task-start'))).length;
    if (arrived === N) break;
  }
  const fanMs = Date.now() - sendAt;
  row('المهمة وصلت للـ٤٠', arrived === N, arrived + '/' + N + ' في ' + fanMs + 'ms');
  row('البث لـ٤٠ طالب أسرع من ثانية', fanMs < 1000, fanMs + 'ms');

  // ٦) الرسم مع ٤٠ طالب — الصفحة بتفضل عايشة؟
  const bx = await t.evaluate(() => { const c = document.getElementById('board'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.x + 60, y: r.y + 80 }; });
  const drawStart = Date.now();
  await t.mouse.move(bx.x, bx.y); await t.mouse.down();
  for (let i = 0; i < 30; i++) await t.mouse.move(bx.x + i * 8, bx.y + i * 4);
  await t.mouse.up();
  const drawMs = Date.now() - drawStart;
  const alive = await t.evaluate(() => ({ nodes: document.querySelectorAll('*').length, hasBoard: Boolean(document.getElementById('board')) })).catch(() => null);
  row('الرسم مع ٤٠ طالب سريع والصفحة عايشة', Boolean(alive) && alive.hasBoard && drawMs < 3000, drawMs + 'ms / عناصر=' + (alive ? alive.nodes : 'الصفحة قفلت'));

  // ٧) حضور الكل مع ٤٠
  const presentStart = Date.now();
  await t.evaluate(() => document.getElementById('quickPresent').click());
  await sleep(1200);
  const presentMs = Date.now() - presentStart;
  const presentState = await t.evaluate(() => ({ count: (document.getElementById('attendCount') || {}).textContent, nodes: document.querySelectorAll('#attendPanel *').length })).catch(() => null);
  row('«تسجيل الحضور» لـ٤٠ طالب', Boolean(presentState) && /٤٠|40/.test(presentState.count || ''), presentMs + 'ms / عدّاد=' + (presentState ? presentState.count : '؟'));

  for (const s of students) { try { s.ws.close(); } catch { /* تجاهل */ } }
  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
