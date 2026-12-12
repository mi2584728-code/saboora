// اختبار: الطالب يقدر ينزّل السبورة صورة على جهازه
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // المعلم يرسم حاجة عشان الصورة تبقى فيها محتوى
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const box = await t.$eval('#board', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await t.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.4);
  await t.mouse.down();
  for (let i = 0; i <= 12; i++) { await t.mouse.move(box.x + box.w * (0.2 + 0.4 * i / 12), box.y + box.h * 0.4); await sleep(12); }
  await t.mouse.up();
  await sleep(800);

  // بنعترض تحميل الملف عند الطالب
  await s.evaluate(() => {
    window.__download = null;
    const origCreate = document.createElement.bind(document);
    document.createElement = (tag) => {
      const el = origCreate(tag);
      if (tag === 'a') {
        el.click = () => { window.__download = { href: el.href, name: el.download }; };
      }
      return el;
    };
    document.getElementById('downloadBoard').click();
  });
  await sleep(900);
  const dl = await s.evaluate(() => window.__download);
  check('زر «حفظ السبورة» عند الطالب ينزّل صورة', Boolean(dl && dl.href && dl.href.startsWith('data:image/png')), dl ? dl.name : 'none');
  check('الصورة فيها رسم فعلي (مش فاضية)', Boolean(dl && dl.href.length > 5000), dl ? 'len=' + dl.href.length : '');

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
