// حمل حصة حقيقية: كام طالب، والصفحة بتستجيب إزاي
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const N = Number(process.env.N) || 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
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
  console.log('المعلم جاهز في ' + teacherReady + 'ms — كود ' + code);

  // نقيس حجم رسائل الpresence اللي المعلم بيستقبلها
  await t.evaluate(() => {
    window.__wsBytes = 0; window.__wsCount = 0;
    const origAdd = WebSocket.prototype.addEventListener;
    // بنلفّ onmessage بعد ما السوكيت اتعمل
    const sock = window.socket || null;
    if (sock) {
      sock.addEventListener('message', (e) => { window.__wsBytes += String(e.data || '').length; window.__wsCount += 1; });
    }
  });

  const joinStart = Date.now();
  const pages = [];
  for (let i = 0; i < N; i++) {
    const p = await b.newPage();
    await p.setViewport({ width: 360, height: 640 });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب' + (i + 1)), { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
    pages.push(p);
    if (i % 10 === 9) console.log('  دخل ' + (i + 1) + ' طالب في ' + (Date.now() - joinStart) + 'ms');
  }
  const joinDone = Date.now() - joinStart;
  await sleep(3000);
  const stats = await t.evaluate(() => {
    const nodes = document.querySelectorAll('*').length;
    const attendNodes = document.querySelectorAll('#attendPanel *').length;
    const online = document.getElementById('onlineCount').textContent;
    return { nodes, attendNodes, online, wsBytes: window.__wsBytes || 0, wsCount: window.__wsCount || 0 };
  });
  console.log('دخول ' + N + ' طالب في ' + joinDone + 'ms');
  console.log('المعلم: عناصر DOM=' + stats.nodes + ' عناصر الحضور=' + stats.attendNodes + ' متصل=' + stats.online + ' رسائل=' + stats.wsCount + ' حجم=' + Math.round(stats.wsBytes / 1024) + 'KB');

  // زمن استجابة الكليك: تبديل تبويب
  const tabLatency = await t.evaluate(() => {
    const el = document.querySelector('.tab[data-panel="quizPanel"]');
    const r = el.getBoundingClientRect();
    const start = performance.now();
    el.click();
    const visible = document.getElementById('quizPanel').classList.contains('active');
    return { ms: Math.round(performance.now() - start), visible };
  });
  console.log('تبديل التبويب: ' + tabLatency.ms + 'ms (ظهر: ' + tabLatency.visible + ')');

  // زمن وصول مهمة قصيرة لأول ٥ طلاب
  const taskStart = Date.now();
  await t.evaluate(() => document.getElementById('quickTask').click());
  let arrived = 0;
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    arrived = 0;
    for (const p of pages.slice(0, 5)) {
      const seen = await p.evaluate(() => { const b2 = document.getElementById('studentTaskBox'); return b2 && !b2.hidden; }).catch(() => false);
      if (seen) arrived++;
    }
    if (arrived === 5) break;
  }
  console.log('المهمة وصلت لـ' + arrived + '/5 في ' + (Date.now() - taskStart) + 'ms');

  // رسم على السبورة مع ٤٠ طالب
  const drawStart = Date.now();
  const bx = await t.evaluate(() => { const c = document.getElementById('board'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.x + 40, y: r.y + 60 }; });
  await t.mouse.move(bx.x, bx.y); await t.mouse.down();
  for (let i = 0; i < 20; i++) await t.mouse.move(bx.x + i * 12, bx.y + i * 5);
  await t.mouse.up();
  console.log('رسمة ٢٠ نقطة: ' + (Date.now() - drawStart) + 'ms');

  const after = await t.evaluate(() => ({ nodes: document.querySelectorAll('*').length, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1 }));
  console.log('بعد الرسم: عناصر=' + after.nodes + ' heap=' + after.heap + 'MB');

  await b.close();
})();
