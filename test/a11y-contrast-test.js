// اختبار: تباين الألوان، ترتيب العناوين، ودعم قارئ الشاشة في واجهة الطالب
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

// حساب نسبة التباين حسب WCAG
const contrastScript = () => {
  const parse = (color) => {
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (!m) return [0, 0, 0, 1];
    const parts = m[1].split(',').map((v) => parseFloat(v));
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  };
  const lum = (rgb) => {
    const a = rgb.slice(0, 3).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  };
  const bgOf = (el) => {
    let node = el;
    while (node) {
      const bg = parse(getComputedStyle(node).backgroundColor);
      if (bg[3] > 0.5) return bg;
      node = node.parentElement;
    }
    return [255, 255, 255, 1];
  };
  const results = [];
  const els = [...document.querySelectorAll('p, span, label, h1, h2, button, .hint, .small')].slice(0, 120);
  for (const el of els) {
    if (!el.textContent.trim()) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const fg = parse(style.color);
    const bg = bgOf(el);
    const l1 = lum(fg) + 0.05;
    const l2 = lum(bg) + 0.05;
    const ratio = Math.max(l1, l2) / Math.min(l1, l2);
    const size = parseFloat(style.fontSize);
    const bold = parseInt(style.fontWeight, 10) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    const need = large ? 3 : 4.5;
    if (ratio < need) results.push({ text: el.textContent.trim().slice(0, 24), ratio: Math.round(ratio * 100) / 100, need });
  }
  return results;
};

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1440, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) تباين الألوان على شاشة كبيرة
  const teacherBad = await t.evaluate(contrastScript);
  const studentBad = await s.evaluate(contrastScript);
  check('تباين الألوان عند المعلم كافي', teacherBad.length === 0, JSON.stringify(teacherBad.slice(0, 4)));
  check('تباين الألوان عند الطالب كافي', studentBad.length === 0, JSON.stringify(studentBad.slice(0, 4)));

  // ٢) ترتيب العناوين: مفيش h2 قبل h1، ومفيش قفزة من h1 لـ h3
  const headingOrder = async (page, url) => {
    await page.goto(url, { waitUntil: 'networkidle2' });
    await sleep(600);
    return page.evaluate(() => {
      const levels = [...document.querySelectorAll('h1,h2,h3,h4')].map((h) => Number(h.tagName[1]));
      const problems = [];
      if (!levels.length) return ['مفيش عناوين'];
      if (levels[0] !== 1) problems.push('أول عنوان مش h1');
      if (levels.filter((l) => l === 1).length !== 1) problems.push('عدد h1 مش واحد');
      for (let i = 1; i < levels.length; i++) {
        if (levels[i] - levels[i - 1] > 1) problems.push('قفزة من h' + levels[i - 1] + ' لـ h' + levels[i]);
      }
      return problems;
    });
  };
  const tProblems = await headingOrder(t, BASE + '/teacher.html?code=' + code);
  const sProblems = await headingOrder(s, BASE + '/student.html?code=' + code + '&name=x');
  const iProblems = await headingOrder(t, BASE + '/');
  check('ترتيب العناوين في صفحة المعلم', tProblems.length === 0, JSON.stringify(tProblems));
  check('ترتيب العناوين في صفحة الطالب', sProblems.length === 0, JSON.stringify(sProblems));
  check('ترتيب العناوين في الصفحة الرئيسية', iProblems.length === 0, JSON.stringify(iProblems));

  // ٣) قارئ الشاشة: أدوار التبويبات والحقول
  await s.goto(BASE + '/student.html?code=' + code + '&name=x', { waitUntil: 'networkidle2' });
  await sleep(900);
  const roles = await s.evaluate(() => ({
    tablist: Boolean(document.querySelector('[role="tablist"]')),
    tabs: document.querySelectorAll('[role="tab"]').length,
    panels: document.querySelectorAll('[role="tabpanel"]').length,
    selected: [...document.querySelectorAll('[role="tab"]')].filter((x) => x.getAttribute('aria-selected') === 'true').length,
    notesLabel: Boolean(document.querySelector('label[for="notes"]')),
    live: document.getElementById('liveAnnounce') ? document.getElementById('liveAnnounce').getAttribute('aria-live') : null,
    optionsGroup: document.getElementById('quizOptions').getAttribute('role')
  }));
  check('التبويبات ليها role=tab و tablist', roles.tablist && roles.tabs === 2 && roles.panels === 2, JSON.stringify(roles));
  check('تبويب واحد بس aria-selected=true', roles.selected === 1, 'selected=' + roles.selected);
  check('خانة الملاحظات ليها label', roles.notesLabel);
  check('منطقة إعلان aria-live موجودة', roles.live === 'polite', String(roles.live));
  check('اختيارات السؤال في group مسمّى', roles.optionsGroup === 'group', String(roles.optionsGroup));

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
