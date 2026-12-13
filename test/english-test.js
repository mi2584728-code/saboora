// اختبار بند ٢٩٢: النسخة الإنجليزية الكاملة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

const ARABIC = /[\u0621-\u064A]/;

async function openInEnglish(browser, path, code) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('uiLang', 'en'));
  await page.goto(BASE + path + (code ? (path.includes('?') ? '&' : '?') + 'code=' + code : ''), { waitUntil: 'networkidle2' });
  await sleep(1500);
  return page;
}

async function stats(page) {
  return page.evaluate((arabicSource) => {
    const arabic = new RegExp(arabicSource);
    const interactive = [...document.querySelectorAll('button, a, h1, h2, h3, label, option, th')]
      .filter((el) => el.offsetParent !== null || el.tagName === 'OPTION')
      // زرار تبديل اللغة مقصود إنه يفضل بالعربي (بيدعوك للعربي)
      .filter((el) => el.id !== 'langToggle' && el.id !== 'themeToggle')
      .map((el) => el.textContent.trim())
      .filter(Boolean);
    const arabicInteractive = interactive.filter((t) => arabic.test(t));
    const placeholders = [...document.querySelectorAll('[placeholder]')]
      .map((el) => el.placeholder).filter(Boolean);
    const arabicPlaceholders = placeholders.filter((t) => arabic.test(t));
    return {
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
      total: interactive.length,
      arabicCount: arabicInteractive.length,
      arabicSamples: arabicInteractive.slice(0, 8),
      arabicPlaceholders: arabicPlaceholders.slice(0, 5)
    };
  }, ARABIC.source);
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 }
  });

  // الصفحة الرئيسية
  const home = await openInEnglish(browser, '/index.html');
  const homeStats = await stats(home);
  check('الصفحة الرئيسية بقت LTR', homeStats.dir === 'ltr' && homeStats.lang === 'en', homeStats.dir + '/' + homeStats.lang);
  check('أزرار الرئيسية إنجليزي', homeStats.arabicCount === 0, JSON.stringify(homeStats.arabicSamples));
  const createBtn = await home.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.textContent.trim()));
  check('زرار إنشاء الغرفة إنجليزي', createBtn.some((t) => /Create a new room/i.test(t)), createBtn.slice(0, 4).join(' | '));

  // صفحة المعلم
  const teacher = await openInEnglish(browser, '/teacher.html', code);
  const teacherStats = await stats(teacher);
  check('صفحة المعلم إنجليزي (أقل من ٣ نصوص عربية)', teacherStats.arabicCount <= 3, teacherStats.arabicCount + ' من ' + teacherStats.total + ' :: ' + JSON.stringify(teacherStats.arabicSamples));
  check('placeholders المعلم إنجليزي', teacherStats.arabicPlaceholders.length === 0, JSON.stringify(teacherStats.arabicPlaceholders));
  const toolNames = await teacher.evaluate(() => [...document.querySelectorAll('.tool-btn')].map((b) => b.textContent.trim()));
  check('أسماء أدوات السبورة إنجليزي', toolNames.filter((t) => /[\u0621-\u064A]/.test(t)).length === 0, toolNames.slice(0, 6).join(' | '));

  // صفحة الطالب
  const student = await openInEnglish(browser, '/student.html', code);
  const studentStats = await stats(student);
  check('صفحة الطالب إنجليزي (أقل من ٣ نصوص عربية)', studentStats.arabicCount <= 3, studentStats.arabicCount + ' من ' + studentStats.total + ' :: ' + JSON.stringify(studentStats.arabicSamples));

  // دليل الاستخدام والخصوصية
  for (const path of ['/guide.html', '/privacy.html', '/404.html']) {
    const page = await openInEnglish(browser, path);
    const pageStats = await stats(page);
    check('صفحة ' + path + ' إنجليزي', pageStats.arabicCount === 0, JSON.stringify(pageStats.arabicSamples));
    await page.close();
  }

  // التبديل للعربي بيرجّع النصوص
  const back = await teacher.evaluate(async () => {
    localStorage.setItem('uiLang', 'ar');
    return true;
  });
  await teacher.reload({ waitUntil: 'networkidle2' });
  await sleep(1200);
  const arabicAgain = await teacher.evaluate(() => ({
    dir: document.documentElement.dir,
    first: [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 6)
  }));
  check('الرجوع للعربي بيرجّع الاتجاه', arabicAgain.dir === 'rtl', arabicAgain.dir);
  check('النصوص العربية رجعت زي ما كانت', arabicAgain.first.some((t) => /[\u0621-\u064A]/.test(t)), arabicAgain.first.join(' | '));

  await browser.close();
})();
