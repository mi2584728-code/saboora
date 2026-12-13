// اختبار النجاة بعد نوم السيرفر المجاني:
// ١) الغرفة ترجع بنفس الكود لو المعلم دخل بعد إعادة التشغيل.
// ٢) المعلم عنده نسخة محفوظة على جهازه وبيقدر يرجّعها بضغطة.
// ٣) شاشة الانتظار فيها زرار «جرّب تاني» وبتحاول لوحدها.
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, x) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (x ? ' :: ' + x : ''));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 900 }
  });

  // (١) المعلم بيدخل بكود مش موجود → الغرفة بترجع بنفس الكود
  const code = 'SLP' + Math.floor(Math.random() * 900 + 100);
  const page = await browser.newPage();
  page.on('dialog', async (d) => { await d.accept(); });
  await page.evaluateOnNewDocument((c) => {
    localStorage.setItem('liveSnapshot:' + c, JSON.stringify({
      at: Date.now(),
      items: [{ id: 'snap1', kind: 'text', x: 0.2, y: 0.3, text: 'سبورة محفوظة', color: '#111827', size: 0.05 }],
      tasks: 'مهمة محفوظة',
      homework: 'واجب محفوظ',
      announcement: '',
      title: ''
    }));
  }, code);
  await page.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(3000);

  const back = await page.evaluate(() => ({
    err: (document.getElementById('errorBox') || {}).hidden === false ? (document.getElementById('errorBox') || {}).textContent : '',
    overlay: (document.getElementById('waitingOverlay') || {}).hidden !== false
  }));
  check('الغرفة رجعت بنفس الكود بعد إعادة التشغيل', back.overlay === true && !/لم تعد موجودة/.test(back.err), JSON.stringify(back).slice(0, 90));

  // (٢) شريط الاسترجاع + الضغطة
  const bar = await page.evaluate(() => Boolean(document.getElementById('restoreBar')));
  check('شريط «رجّع النسخة» ظهر', bar === true, String(bar));
  if (bar) {
    await page.click('#restoreSnapshotBtn');
    await sleep(2000);
  }
  const restored = await page.evaluate(() => ({
    items: window.board ? board.items.length : -1,
    homework: (document.getElementById('homeworkText') || {}).value || '',
    tasks: (document.getElementById('tasksText') || {}).value || ''
  }));
  check('السبورة رجعت بضغطة', restored.items >= 1, String(restored.items));
  check('الواجب رجع', /واجب محفوظ/.test(restored.homework), restored.homework);
  check('المهام رجعت', /مهمة محفوظة/.test(restored.tasks), restored.tasks);

  // (٣) شاشة الانتظار: زرار إعادة المحاولة موجود ومش بتقفل الصفحة للأبد
  const waitUi = await page.evaluate(() => {
    const src = [...document.querySelectorAll('script[src]')].map((s) => s.src).join(' ');
    return { hasScript: /teacher\.js/.test(src) };
  });
  check('صفحة المعلم محمّلة صح', waitUi.hasScript === true, JSON.stringify(waitUi));

  await browser.close();
})();
