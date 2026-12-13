// اختبار وضع الشبكة الضعيفة: إجابة الطالب بتتحفظ وبتتبعت لوحدها لما الشبكة ترجع،
// والصور الكبيرة بتتخطى مع زرار تحميل.
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, x) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (x ? ' :: ' + x : ''));

(async () => {
  const b = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true }
  });
  const room = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const t = await b.newPage();
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + room.code, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  const s = await b.newPage();
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + room.code + '&name=' + encodeURIComponent('سلمى'), { waitUntil: 'domcontentloaded' });
  await sleep(2500);

  await t.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  await sleep(400);
  await t.evaluate(() => {
    document.getElementById('qText').value = 'سؤال الشبكة الضعيفة';
    const o = [...document.querySelectorAll('#optionsList .opt')];
    o[0].value = 'أ'; o[1].value = 'ب';
    document.getElementById('startQuiz').disabled = false;
    document.getElementById('startQuiz').click();
  });
  await sleep(2000);

  const cdp = await s.target().createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await sleep(400);
  await s.evaluate(() => { const btn = document.querySelectorAll('#quizOptions button')[0]; if (btn) btn.click(); });
  await sleep(1500);
  const off = await s.evaluate((code) => ({
    pending: JSON.parse(localStorage.getItem('pendingAnswers:' + code) || '[]').length,
    badge: (document.getElementById('sendBadge') || {}).textContent || ''
  }), room.code);
  check('الأوفلاين: الإجابة اتخزنت على الجهاز', off.pending >= 1, JSON.stringify(off));

  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await sleep(7000);
  const on = await t.evaluate(() => document.getElementById('answeredLine').textContent);
  check('الشبكة رجعت: الإجابة وصلت لوحدها', /أجاب 1/.test(on), on);
  const done = await s.evaluate((code) => ({
    badge: (document.getElementById('sendBadge') || {}).textContent || '',
    pending: JSON.parse(localStorage.getItem('pendingAnswers:' + code) || '[]').length
  }), room.code);
  check('الطالب شاف تأكيد الوصول', /وصلت/.test(done.badge) && done.pending === 0, JSON.stringify(done));

  // الصور الكبيرة على الشبكة الضعيفة
  await s.evaluate(() => { window.shouldSkipHeavyItems = () => true; });
  await t.evaluate(() => {
    const big = 'data:image/png;base64,' + 'A'.repeat(30000);
    send({ type: 'item-add', item: { id: 'img-weak', kind: 'image', x: 0.2, y: 0.2, w: 0.5, h: 0.3, src: big } });
  });
  await sleep(2500);
  const skip = await s.evaluate(() => ({
    images: window.board ? board.items.filter((i) => i.kind === 'image').length : -1,
    note: Boolean(document.getElementById('heavySkipNote'))
  }));
  check('الصورة الكبيرة اتخطت مع تنبيه', skip.images === 0 && skip.note === true, JSON.stringify(skip));
  if (skip.note) {
    await s.click('#loadHeavyBtn');
    await sleep(900);
  }
  const loaded = await s.evaluate(() => (window.board ? board.items.filter((i) => i.kind === 'image').length : -1));
  check('زرار «حمّلها برضه» بينزّلها', loaded >= 1, String(loaded));

  await b.close();
})();
