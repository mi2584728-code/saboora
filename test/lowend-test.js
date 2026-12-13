// اختبار جهاز ضعيف وشبكة بطيئة: محاكاة معالج بطيء (٢ جيجا رام) وشبكة 3G
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);

  // ===== ١) معالج بطيء (محاكاة موبايل ٢ جيجا رام) =====
  const bt = await launch({ width: 390, height: 844 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);

  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  const cdp = await s.target().createCDPSession();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });   // أبطأ ٤ مرات
  const started = Date.now();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  for (let i = 0; i < 60; i++) {
    const ready = await s.evaluate(() => document.getElementById('waitingOverlay').hidden);
    if (ready) break;
    await sleep(250);
  }
  const loadMs = Date.now() - started;
  check('جهاز بطيء: الصفحة فتحت في أقل من ١٥ ثانية', loadMs < 15000, loadMs + ' مللي');

  // رسم عند الطالب وقياس زمن ظهوره
  await s.evaluate(() => { const c = document.getElementById('allowDraw'); if (c) c.click(); });
  await t.evaluate(() => { const c = document.getElementById('allowDraw'); if (!c.checked) c.click(); });
  await sleep(500);
  await s.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await s.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const drawStart = Date.now();
  await s.mouse.move(box.x + box.w * 0.3, box.y + box.h * 0.4);
  await s.mouse.down();
  for (let i = 0; i <= 15; i++) { await s.mouse.move(box.x + box.w * (0.3 + 0.35 * i / 15), box.y + box.h * 0.4); await sleep(16); }
  await s.mouse.up();
  for (let i = 0; i < 40; i++) {
    const n = await t.evaluate(() => board.items.filter((x) => x.kind === 'stroke').length);
    if (n > 0) break;
    await sleep(100);
  }
  const drawMs = Date.now() - drawStart;
  check('جهاز بطيء: الرسم وصل للمعلم في أقل من ٣ ثواني', drawMs < 3000, drawMs + ' مللي');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  // ===== ٢) شبكة 3G بطيئة =====
  const s3b = await launch({ width: 390, height: 844 });
  const s3 = await s3b.newPage();
  const cdp3 = await s3.target().createCDPSession();
  await cdp3.send('Network.enable');
  await cdp3.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,                     // ٤٠٠ مللي تأخير
    downloadThroughput: 400 * 1024 / 8,  // ~٤٠٠ كيلوبت/ث
    uploadThroughput: 400 * 1024 / 8
  });
  const start3 = Date.now();
  await s3.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('علي'), { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 80; i++) {
    const ready = await s3.evaluate(() => document.getElementById('waitingOverlay').hidden).catch(() => false);
    if (ready) break;
    await sleep(250);
  }
  const load3 = Date.now() - start3;
  check('شبكة 3G: الصفحة فتحت في أقل من ٣٠ ثانية', load3 < 30000, load3 + ' مللي');

  // إرسال إجابة على 3G
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '٣ × ٢ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '٦'; o[1].value = '٧'; o[2].value = '٨'; o[3].value = '٩';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  for (let i = 0; i < 40; i++) {
    const has = await s3.evaluate(() => !document.getElementById('quizCard').hidden).catch(() => false);
    if (has) break;
    await sleep(250);
  }
  const quizVisible = await s3.evaluate(() => !document.getElementById('quizCard').hidden);
  check('شبكة 3G: السؤال وصل للطالب', quizVisible);

  await bt.close(); await sb.close(); await s3b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
