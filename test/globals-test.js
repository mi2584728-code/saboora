// بند ٤٤٥: مراجعة المتغيرات العالمية — مفيش حاجة بتتسرّب على window بالغلط
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

// الأسماء اللي إحنا قاصدين نحطها على window (واجهات بتستخدمها السكربتات مع بعض)
const ALLOWED = new Set(['board', 'renderMath', 'hasMath', 'qrSvg', 'makeQr', 'i18n', 'applyI18n', 'setLang', 'applyTheme', 'toggleTheme', 'showSlide', 'SabooraQR']);

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });

  for (const page of ['/', '/student.html?code=' + code + '&name=x', '/teacher.html?code=' + code]) {
    const p = await b.newPage();
    // خط الأساس: صفحة ٤٠٤ من نفس الموقع (مفيش فيها سكربتات التطبيق)
    await p.goto(BASE + '/404.html', { waitUntil: 'networkidle2' });
    const before = await p.evaluate(() => Object.keys(window));
    await p.goto(BASE + page, { waitUntil: 'networkidle2' });
    await sleep(1200);
    const after = await p.evaluate(() => Object.keys(window));
    // دوال المستوى الأعلى في سكربت عادي بتبقى على window وده مقصود (بتستخدمها أزرار الصفحة).
    // اللي مش مقصود: متغير بيتسرّب من غير let/const — بيبان كقيمة مش دالة.
    const leaked = await p.evaluate((base, allowedList) => {
      const allow = new Set(allowedList);
      return Object.keys(window).filter((k) => {
        if (base.includes(k) || k.startsWith('__') || allow.has(k)) return false;
        const v = window[k];
        return typeof v !== 'function';
      });
    }, before, [...ALLOWED]);
    check('مفيش متغيرات بتتسرّب على window في ' + page.split('?')[0], leaked.length === 0, leaked.slice(0, 8).join(', '));
    await p.close();
  }

  await b.close();
})();
