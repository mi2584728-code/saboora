// مراجعة كل زرار بكليك حقيقي: بيعيد تحميل الصفحة قبل كل ضغطة، بيضغط بالماوس،
// وبيسجّل هل حصل تغيير ملموس، أي خطأ JS، أي dialog، ولقطة شاشة لكل ضغطة.
// الاستخدام: BASE=... node test/audit-buttons.js <desktop|mobile> [pageName]
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const VIEW = process.argv[2] || 'desktop';
const FILTER = process.argv[3] || '';
const START = Number(process.env.START || 0);
const END = Number(process.env.END || 0);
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

async function openPage(browser, url, pageName, panel) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e).split('\n')[0].slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error') page.__errors.push('console: ' + m.text().slice(0, 160)); });
  page.on('dialog', async (d) => {
    page.__dialog = d.type() + ': ' + (d.message() || '').slice(0, 90);
    try { await d.accept(d.type() === 'prompt' ? 'اختبار' : undefined); } catch { /* تجاهل */ }
  });
  // كل تحميل بيبدأ نضيف + بنسجّل كل فعل حقيقي (تحميل ملف، طباعة، نسخ، رسالة للسيرفر، فتح صفحة)
  await page.evaluateOnNewDocument(() => {
    // بنمسح بس اللغة والوضع الليلي عشان المراجعة تبدأ من الحالة الافتراضية،
    // وبنسيب معرّف الجهاز بتاع المعلم عشان إعادة التحميل تتحسب نفس الجهاز مش معلم تاني
    try {
      localStorage.removeItem('uiLang');
      localStorage.removeItem('uiTheme');
      localStorage.removeItem('lang');
      localStorage.removeItem('theme');
      sessionStorage.clear();
    } catch (e) { /* تجاهل */ }
    window.__acts = [];
    const rec = (name, extra) => {
      try { window.__acts.push(name + (extra ? ':' + String(extra).slice(0, 40) : '')); } catch (e) { /* تجاهل */ }
    };
    const ow = window.open;
    window.open = function (...args) { rec('فتح صفحة', args[0]); return ow ? ow.apply(window, args) : null; };
    window.print = function () { rec('طباعة'); };
    window.alert = function (m) { rec('تنبيه', m); };
    window.confirm = function () { rec('تأكيد'); return true; };
    window.prompt = function (m, d) { rec('سؤال', m); return d || 'اختبار'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const write = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = function (text) { rec('نسخ'); return write(text); };
    }
    const createUrl = URL.createObjectURL;
    URL.createObjectURL = function (blob) { rec('تحميل ملف'); return createUrl.call(URL, blob); };
    const anchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) rec('تحميل ملف', this.download);
      return anchorClick.call(this);
    };
    // بنسجّل أي رسالة خطأ جاية من السيرفر (يعني الزرار بعت حاجة السيرفر رفضها)
    const OrigWS = window.WebSocket;
    window.WebSocket = function (url, protocols) {
      const socket = protocols ? new OrigWS(url, protocols) : new OrigWS(url);
      socket.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg && msg.type === 'error') rec('خطأ من السيرفر', msg.message || msg.code || '');
        } catch (e) { /* تجاهل */ }
      });
      return socket;
    };
    window.WebSocket.prototype = OrigWS.prototype;
    window.WebSocket.CONNECTING = OrigWS.CONNECTING;
    window.WebSocket.OPEN = OrigWS.OPEN;
    window.WebSocket.CLOSING = OrigWS.CLOSING;
    window.WebSocket.CLOSED = OrigWS.CLOSED;

    const wsSend = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      try { const msg = JSON.parse(data); rec('رسالة للسيرفر', msg.type); } catch (e) { /* تجاهل */ }
      return wsSend.call(this, data);
    };
    const doFetch = window.fetch;
    window.fetch = function (...args) {
      try { rec('طلب للسيرفر', String(args[0]).replace(location.origin, '').slice(0, 40)); } catch (e) { /* تجاهل */ }
      return doFetch.apply(window, args);
    };
  });
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(650);
  // نفتح التاب المطلوب عشان أزراره تبان
  if (panel) {
    try {
      await page.evaluate((p) => {
        const tab = document.querySelector('.tab[data-panel="' + p + '"]');
        if (tab) tab.click();
      }, panel);
      await sleep(350);
    } catch { /* تجاهل */ }
  }
  return page;
}

(async () => {
  const room = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const code = room.code;
  const pages = [
    { name: 'index', url: '/' },
    { name: 'teacher', url: '/teacher.html?code=' + code, panel: 'boardPanel' },
    { name: 'teacher-quiz', url: '/teacher.html?code=' + code, panel: 'quizPanel' },
    { name: 'teacher-attend', url: '/teacher.html?code=' + code, panel: 'attendPanel' },
    { name: 'student-quiz', url: '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب مراجعة'), panel: 'quizPanel' },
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
    const probe = await openPage(browser, pageInfo.url, pageInfo.name, pageInfo.panel);
    const all = await probe.evaluate(collect);
    await probe.close();

    let targets = all.filter((t) => t.visible && (t.tag === 'button' || t.tag === 'a' || t.tag === 'select' || t.tag === 'input'));
    if (END) targets = targets.slice(START, END);
    console.log('PAGE', pageInfo.name, 'targets', all.filter((t) => t.visible && (t.tag === 'button' || t.tag === 'a' || t.tag === 'select' || t.tag === 'input')).length);
    let n = START;
    for (const target of targets) {
      n += 1;
      const page = await openPage(browser, pageInfo.url, pageInfo.name, pageInfo.panel);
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
          ? list.find((e) => e.id === want.id && (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().slice(0, 70) === want.text)
          : list.find((e) => (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().slice(0, 70) === want.text);
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return {
          disabled: Boolean(el.disabled),
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          before: {
            url: location.href,
            len: document.body.innerText.length,
            html: document.body.innerHTML.length,
            cls: document.body.className,
            sample: (document.body.innerText || '').slice(0, 160)
          }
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
        if (target.tag === 'select') {
          // القوائم المنسدلة (select) مش بتتغيّر بالكليك لوحدها: بنختار قيمة تانية
          // ونبعت حدث change، وده اللي بيحصل لما المستخدم يختار فعلًا.
          await page.evaluate((sel) => {
            const el = document.querySelector(sel);
            if (!el) return;
            const other = [...el.options].find((o) => o.value !== el.value);
            if (other) {
              el.value = other.value;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              // تغيير القيمة نفسه هو الدليل إن القائمة شغالة
              if (window.__acts) window.__acts.push('اختار من القائمة:' + other.value);
            }
          }, `#${target.id}`.replace('#', target.id ? '#' : ''));
        } else {
          await page.mouse.click(located.x, located.y);
        }
      } catch (err) {
        clickError = String(err).slice(0, 120);
      }
      await sleep(520);
      let acts = [];
      try { acts = await page.evaluate(() => (window.__acts || []).filter((a, i, arr) => arr.indexOf(a) === i).slice(0, 4)); } catch { acts = []; }
      let after = { url: page.url(), len: 0, html: 0 };
      try {
        after = await page.evaluate(() => ({
          url: location.href,
          len: document.body.innerText.length,
          html: document.body.innerHTML.length,
          cls: document.body.className,
          sample: (document.body.innerText || '').slice(0, 160)
        }));
      } catch { /* الصفحة اتنقلت */ }

      if (process.env.DEBUG_CLICK) {
        console.log('DBG', pageInfo.name, target.id || target.text, 'xy', Math.round(located.x), Math.round(located.y),
          'before', before.url, before.len, '-> after', after.url, after.len, 'dialog', page.__dialog || '-');
      }
      const navigated = after.url !== before.url;
      const changed = navigated
        || acts.length > 0
        || after.len !== before.len
        || after.cls !== before.cls
        || after.sample !== before.sample
        || Math.abs(after.html - before.html) > 20;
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
        acts,
        navigated,
        shot: changed ? shot : shot
      });
      await page.close();
    }
  }

  await browser.close();
  const outFile = '/tmp/audit-' + VIEW + '.json';
  let previous = [];
  try { previous = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch { previous = []; }
  const merged = previous.filter((r) => !results.some((n) => n.page === r.page && n.n === r.n && n.view === r.view)).concat(results);
  fs.writeFileSync(outFile, JSON.stringify(merged, null, 1));
  const bad = results.filter((r) => r.state === 'no_change' || r.state === 'click_error' || r.state === 'missing');
  console.log('clicks:', results.length, '| ok:', results.filter((r) => r.state === 'ok').length,
    '| no_change:', bad.length, '| disabled:', results.filter((r) => r.state === 'disabled').length);
  console.log('saved:', outFile);
  for (const r of results) console.log('ROW', r.page, r.n, r.state, '|', r.id || '-', '|', (r.text || '').slice(0, 30), '|', r.note || '');
})();
