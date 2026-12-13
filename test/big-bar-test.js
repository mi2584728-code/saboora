// اختبار شريط الأزرار الكبيرة: بيبان في تبويب السبورة بس، وكل زرار بيعمل حاجة حقيقية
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
  t.on('dialog', async (d) => { await d.accept('إعلان من الشريط'); });
  await t.goto(BASE + '/teacher.html?code=' + room.code, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  // طالب حاضر عشان نتأكد إن الإعلان والقفل وصلوه
  const st = await b.newPage();
  await st.goto(BASE + '/student.html?code=' + room.code + '&name=' + encodeURIComponent('سلمى'), { waitUntil: 'domcontentloaded' });
  await sleep(2500);

  const visible = await t.evaluate(() => {
    const bar = document.getElementById('bigActionBar');
    const rect = bar.getBoundingClientRect();
    return { hidden: bar.hidden, height: Math.round(rect.height), buttons: [...bar.querySelectorAll('.big-action')].map((x) => ({ text: x.textContent, h: Math.round(x.getBoundingClientRect().height) })) };
  });
  check('الشريط ظاهر في تبويب السبورة', visible.hidden === false, JSON.stringify(visible.height));
  check('كل زرار ٤٨px على الأقل', visible.buttons.every((x) => x.h >= 48), JSON.stringify(visible.buttons.map((x) => x.h)));
  check('في ٤ أزرار', visible.buttons.length === 4, String(visible.buttons.length));

  // قفل السبورة
  await t.evaluate(() => document.querySelector('[data-do="lock"]').click());
  await sleep(700);
  const locked = await t.evaluate(() => ({ checked: document.getElementById('lockToggle').checked, label: document.querySelector('[data-do="lock"]').textContent }));
  check('زرار القفل بيقفل السبورة فعلاً', locked.checked === true && /افتح/.test(locked.label), JSON.stringify(locked));

  // كويز سريع
  await t.evaluate(() => document.querySelector('[data-do="poll"]').click());
  await sleep(1500);
  const poll = await t.evaluate(() => document.getElementById('answeredLine').textContent);
  check('زرار الكويز السريع بيبعت سؤال', /لم يجب أحد|أجاب/.test(poll), poll);

  // إعلان: لازم يوصل للطالب
  await t.evaluate(() => document.querySelector('[data-do="announce"]').click());
  await sleep(1800);
  const seen = await st.evaluate(() => document.body.innerText.includes('إعلان من الشريط'));
  check('زرار الإعلان بيوصل للطالب', seen === true, String(seen));

  // القفل لازم يبان عند الطالب كمان
  const studentLocked = await st.evaluate(() => (window.board ? board.locked : null));
  check('قفل السبورة من الشريط بيوصل للطالب', studentLocked === true, String(studentLocked));

  // الشريط بيختفي في تبويب الحضور
  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(600);
  const hiddenInAttend = await t.evaluate(() => document.getElementById('bigActionBar').hidden);
  check('الشريط بيختفي بره تبويب السبورة', hiddenInAttend === true, String(hiddenInAttend));

  await b.close();
})();
