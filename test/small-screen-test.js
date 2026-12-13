// بند ٤٤٨: اختبار على شاشة ٣٢٠ بكسل (أصغر موبايل شائع)
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
  });

  // الصفحة الرئيسية
  const home = await b.newPage();
  await home.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await sleep(800);
  const homeOverflow = await home.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth
  }));
  check('الصفحة الرئيسية مافيهاش سكرول أفقي', homeOverflow.scrollW <= homeOverflow.clientW + 1, JSON.stringify(homeOverflow));

  // صفحة الطالب
  const s = await b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب صغير'), { waitUntil: 'networkidle2' });
  await sleep(1200);
  const student = await s.evaluate(() => {
    const overflow = document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;
    const small = [...document.querySelectorAll('button')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height > 0 && r.height < 40);
    return { overflow, smallTargets: small.length };
  });
  check('صفحة الطالب مافيهاش سكرول أفقي', student.overflow === true, String(student.overflow));
  check('كل الأزرار الظاهرة ٤٠ بكسل أو أكتر', student.smallTargets === 0, String(student.smallTargets));

  // صفحة المعلم
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  // في صفحة المعلم فيه جداول جوّاها سكرول بنفسها، فالمعيار هنا:
  // مفيش عنصر بيطلع بره عرض الشاشة
  const teacher = await t.evaluate(() => {
    const wide = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0) return false;
      // العناصر اللي جوّاها سكرول أفقي مقصود مش مشكلة
      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        if (getComputedStyle(parent).overflowX === 'auto' || getComputedStyle(parent).overflowX === 'scroll') return false;
        parent = parent.parentElement;
      }
      return r.right > window.innerWidth + 2;
    });
    return { offenders: wide.length, canvas: Boolean(document.getElementById('board')) };
  });
  check('مفيش عنصر طالع بره شاشة ٣٢٠ في صفحة المعلم', teacher.offenders === 0, String(teacher.offenders));
  check('السبورة موجودة على ٣٢٠', teacher.canvas === true, String(teacher.canvas));

  await b.close();
})();
