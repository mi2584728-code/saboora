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
  // ONLY=teacher,student لتقسيم الشريحة على أكتر من تشغيل
  const ONLY = (process.env.ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
  for (const t of targets.filter((x) => !ONLY.length || ONLY.includes(x.name))) {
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
        // نستنى السكرول يستقر قبل ما نقيس (تبديل التبويب بينزّل لأول التبويب)
        await sleep(400);
        await page.evaluate(() => new Promise((resolve) => {
          let last = -1;
          let stable = 0;
          const tick = () => {
            if (window.scrollY === last) stable += 1; else { stable = 0; last = window.scrollY; }
            if (stable >= 3) resolve(); else setTimeout(tick, 100);
          };
          tick();
        })).catch(() => {});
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
        // أزرار متغطية: منتصف الزرار بيرجع عنصر تاني.
        // الرأس الثابت (الشريط العلوي + رأس الحصة) بيغطي أي حاجة بتعدي تحته وهو ثابت،
        // وده مش عيب. العيب الحقيقي إن الزرار يفضل متغطي حتى بعد ما ننزله لنص الشاشة.
        const stickyBottom = (() => {
          const head = document.querySelector('.lesson-head');
          const topbar = document.querySelector('.topbar');
          const hb = head ? head.getBoundingClientRect().bottom : 0;
          const tb = topbar ? topbar.getBoundingClientRect().bottom : 0;
          return Math.max(hb, tb);
        })();
        // عناصر جوه صندوق بيسكرول لوحده (زي لوحة الرموز) مالهاش علاقة بالسكرول العام
        const inOwnScroller = (el) => {
          let node = el.parentElement;
          while (node && node !== document.body) {
            const oy = getComputedStyle(node).overflowY;
            if (oy === 'auto' || oy === 'scroll') return true;
            node = node.parentElement;
          }
          return false;
        };
        // أي <details> مقفول بنفتحه ونقيس اللي جواه، وبعدين نقفله تاني —
        // استثناء الأزرار جوه <details> معناه إن لو حاجة غطتها ماحدش هيعرف.
        const closedDetails = [...document.querySelectorAll('details:not([open])')];
        closedDetails.forEach((d) => { d.open = true; });
        document.querySelectorAll('button, a[href], select, input').forEach((el) => {
          if (inOwnScroller(el)) return;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return;
          const midY = r.top + r.height / 2;
          if (midY < 0 || midY > innerHeight) return;
          const hit = document.elementFromPoint(r.left + r.width / 2, midY);
          if (hit && !el.contains(hit) && hit !== el && !hit.contains(el)) {
            const tag = hit.tagName + '#' + (hit.id || '') + '.' + (hit.className || '');
            // أي تغطية: نجرب ننزل الزرار لنص الشاشة ونعيد الفحص —
            // العيب الحقيقي هو زرار مايتوصلش له بالسكرول، مش زرار عابر تحت شريط ثابت
            if (true) {
              el.scrollIntoView({ block: 'center' });
              const r2 = el.getBoundingClientRect();
              const hit2 = document.elementFromPoint(r2.left + r2.width / 2, r2.top + r2.height / 2);
              const stillCovered = hit2 && !el.contains(hit2) && hit2 !== el && !hit2.contains(el);
              if (!stillCovered) return;
              const tag2 = hit2.tagName + '#' + (hit2.id || '') + '.' + (hit2.className || '');
              if (!/canvas|board/i.test(tag2)) out.push('covered: ' + (el.id || el.textContent.trim().slice(0, 20)) + ' by ' + tag2);
              return;
            }
            if (!/canvas|board/i.test(tag)) out.push('covered: ' + (el.id || el.textContent.trim().slice(0, 20)) + ' by ' + tag);
          }
        });
        closedDetails.forEach((d) => { d.open = false; });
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
