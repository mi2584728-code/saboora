// مراجعة كل زرار بكليك حقيقي: بيعيد تحميل الصفحة قبل كل ضغطة، بيضغط بالماوس،
// وبيسجّل هل حصل تغيير ملموس، أي خطأ JS، أي dialog، ولقطة شاشة لكل ضغطة.
// الاستخدام: BASE=... node test/audit-buttons.js <desktop|mobile> [pageName]
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const VIEW = process.argv[2] || 'desktop';
const FILTER = process.argv[3] || '';
const OUT = '/downloads/audit/' + VIEW;
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const viewport = VIEW === 'mobile'
  ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
  : { width: 1440, height: 900 };

const SELECTOR = 'button, a[href], [role="tab"], select, input[type="checkbox"], input[type="submit"]';

function collect() {
  const SEL = 'button, a[href], [role="tab"], select, input[type="checkbox"], input[type="submit"]';
  return [...document.querySelectorAll(SEL)].map((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const visible = r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
    return {
      id: el.id || '',
      tag: el.tagName.toLowerCase(),
      text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 70),
      href: el.getAttribute('href') || '',
      disabled: Boolean(el.disabled),
      visible
    };
  });
}

async function openPage(browser, url, pageName) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e).split('\n')[0].slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error') page.__errors.push('console: ' + m.text().slice(0, 160)); });
  page.on('dialog', async (d) => {
    page.__dialog = d.type() + ': ' + (d.message() || '').slice(0, 90);
    try { await d.accept(d.type() === 'prompt' ? 'اختبار' : undefined); } catch { /* تجاهل */ }
  });
  await page.goto(BASE + url, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(1200);
  // نفتح كل تابات صفحة المعلم عشان الأزرار اللي جوه التابات تبان
  if (pageName === 'teacher') {
    const tabIds = await page.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.dataset.panel));
    for (const panel of tabIds) {
      try {
        await page.evaluate((p) => {
          const tab = document.querySelector('.tab[data-panel="' + p + '"]');
          if (tab) tab.click();
        }, panel);
        await sleep(250);
      } catch { /* تجاهل */ }
    }
  }
  return page;
}

(async () => {
  const room = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const code = room.code;
  const pages = [
    { name: 'index', url: '/' },
    { name: 'teacher', url: '/teacher.html?code=' + code },
    { name: 'student', url: '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب مراجعة') },
    { name: 'centre', url: '/centre.html' },
    { name: 'status', url: '/status.html' },
    { name: 'delete', url: '/delete.html' },
    { name: 'guide', url: '/guide.html' },
    { name: 'privacy', url: '/privacy.html' },
    { name: 'notfound', url: '/404.html' }
  ].filter((p) => !FILTER || p.name === FILTER);

  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=' + viewport.width + ',' + viewport.height],
    defaultViewport: viewport
  });

  const results = [];
  for (const pageInfo of pages) {
    // نجمع العناصر مرة واحدة من تحميل نضيف
    const probe = await openPage(browser, pageInfo.url, pageInfo.name);
    const all = await probe.evaluate(collect);
    await probe.close();

    const targets = all.filter((t) => t.visible && (t.tag === 'button' || t.tag === 'a' || t.tag === 'select' || t.tag === 'input'));
    let n = 0;
    for (const target of targets) {
      n += 1;
      const page = await openPage(browser, pageInfo.url, pageInfo.name);
      page.__errors = [];
      page.__dialog = '';

      const located = await page.evaluate((want) => {
        const list = [...document.querySelectorAll('button, a[href], [role="tab"], select, input[type="checkbox"], input[type="submit"]')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
          });
        const el = want.id
          ? list.find((e) => e.id === want.id && (e.innerText || e.value || '').trim().slice(0, 70) === want.text)
          : list.find((e) => (e.innerText || e.value || '').trim().slice(0, 70) === want.text);
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return {
          disabled: Boolean(el.disabled),
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          before: { url: location.href, len: document.body.innerText.length, html: document.body.innerHTML.length }
        };
      }, target);

      if (!located) {
        results.push({ page: pageInfo.name, view: VIEW, n, id: target.id, text: target.text, tag: target.tag, state: 'missing', note: 'العنصر مش موجود بعد التحميل' });
        await page.close();
        continue;
      }
      if (located.disabled) {
        results.push({ page: pageInfo.name, view: VIEW, n, id: target.id, text: target.text, tag: target.tag, state: 'disabled', note: 'معطّل لحد ما تستخدم حاجة قبله' });
        await page.close();
        continue;
      }

      const before = located.before;
      let clickError = '';
      try {
        await page.mouse.click(located.x, located.y);
      } catch (err) {
        clickError = String(err).slice(0, 120);
      }
      await sleep(800);
      let after = { url: page.url(), len: 0, html: 0 };
      try {
        after = await page.evaluate(() => ({ url: location.href, len: document.body.innerText.length, html: document.body.innerHTML.length }));
      } catch { /* الصفحة اتنقلت */ }

      if (process.env.DEBUG_CLICK) {
        console.log('DBG', pageInfo.name, target.id || target.text, 'xy', Math.round(located.x), Math.round(located.y),
          'before', before.url, before.len, '-> after', after.url, after.len, 'dialog', page.__dialog || '-');
      }
      const navigated = after.url !== before.url;
      const changed = navigated || after.len !== before.len || Math.abs(after.html - before.html) > 40;
      const shotName = pageInfo.name + '-' + String(n).padStart(3, '0') + '-' + (target.id || 'x').replace(/[^\w-]/g, '') + '.jpg';
      const shot = path.join(OUT, shotName);
      try { await page.screenshot({ path: shot, type: 'jpeg', quality: 55 }); } catch { /* تجاهل */ }

      const errors = page.__errors.slice(0, 2);
      results.push({
        page: pageInfo.name,
        view: VIEW,
        n,
        id: target.id,
        text: target.text,
        tag: target.tag,
        href: target.href,
        state: clickError ? 'click_error' : (changed ? 'ok' : 'no_change'),
        errors,
        dialog: page.__dialog || '',
        navigated,
        shot: changed ? shot : shot
      });
      await page.close();
    }
  }

  await browser.close();
  const outFile = '/tmp/audit-' + VIEW + '.json';
  fs.writeFileSync(outFile, JSON.stringify(results, null, 1));
  const bad = results.filter((r) => r.state === 'no_change' || r.state === 'click_error' || r.state === 'missing');
  console.log('clicks:', results.length, '| ok:', results.filter((r) => r.state === 'ok').length,
    '| no_change:', bad.length, '| disabled:', results.filter((r) => r.state === 'disabled').length);
  console.log('saved:', outFile);
  for (const r of bad) console.log('BAD', r.page, r.n, r.id || '-', '|', r.text.slice(0, 40), '|', (r.errors || []).join(';'));
})();
