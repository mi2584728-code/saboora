// فحص صحة الواجهة على الحي: عناصر مخفية ظاهرة، وأزرار متغطية في كل تبويب
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const { code } = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const targets = [
    { name: 'teacher', url: '/teacher.html?code=' + code, viewport: { width: 1280, height: 800 } },
    { name: 'teacher-mobile', url: '/teacher.html?code=' + code, viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } },
    { name: 'student', url: '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } },
    { name: 'index', url: '/', viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } }
  ];
  for (const t of targets) {
    const page = await b.newPage();
    await page.setViewport(t.viewport);
    page.on('pageerror', (e) => problems.push(t.name + ' pageerror: ' + e.message.slice(0, 100)));
    await page.goto(BASE + t.url, { waitUntil: 'networkidle2', timeout: 90000 }).catch((e) => problems.push(t.name + ' goto: ' + e.message.slice(0, 80)));
    await sleep(2500);
    const tabs = await page.$$eval('.tab', (els) => els.map((e) => e.dataset.panel)).catch(() => []);
    const views = tabs.length ? tabs : ['default'];
    for (const view of views) {
      if (view !== 'default') {
        await page.evaluate((v) => { const el = document.querySelector(`.tab[data-panel="${v}"]`); if (el) el.click(); }, view);
        await sleep(700);
      }
      const found = await page.evaluate((viewName) => {
        const out = [];
        document.querySelectorAll('[hidden]').forEach((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (cs.display !== 'none' && r.width > 0 && r.height > 0) {
            out.push('hidden-visible: ' + el.tagName + '#' + (el.id || '') + '.' + (el.className || ''));
          }
        });
        // أزرار متغطية: منتصف الزرار بيرجع عنصر تاني
        document.querySelectorAll('button, a[href], select, input').forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return;
          const midY = r.top + r.height / 2;
          if (midY < 0 || midY > innerHeight) return;
          const hit = document.elementFromPoint(r.left + r.width / 2, midY);
          if (hit && !el.contains(hit) && hit !== el && !hit.contains(el)) {
            const tag = hit.tagName + '#' + (hit.id || '') + '.' + (hit.className || '');
            if (!/canvas|board/i.test(tag)) out.push('covered: ' + (el.id || el.textContent.trim().slice(0, 20)) + ' by ' + tag);
          }
        });
        return out.map((x) => viewName + ' ' + x);
      }, view);
      problems.push(...found);
    }
    await page.close();
  }
  await b.close();
  const uniq = [...new Set(problems)];
  console.log(uniq.length ? 'PROBLEMS (' + uniq.length + '):\n' + uniq.slice(0, 40).join('\n') : 'CLEAN');
})();
