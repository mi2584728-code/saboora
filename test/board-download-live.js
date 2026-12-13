// «حفظ السبورة»: مش بس الدوسة — الملف نفسه اللي اتنزّل لازم يكون صورة فيها اللي على الشاشة
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const DL = '/tmp/dl-board';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  }, sel);
  if (!box || box.w < 2) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
(async () => {
  fs.rmSync(DL, { recursive: true, force: true });
  fs.mkdirSync(DL, { recursive: true });
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  let pendingText = '';
  t.on('dialog', async (d) => { const v = pendingText; pendingText = ''; await d.accept(v || undefined); });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();

  const s = await b.newPage(); await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  const client = await s.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(1500);

  // المعلم بيرسم خط على السبورة عشان الملف يبقى فيه حاجة
  await t.waitForSelector('#board', { timeout: 30000 }).catch(() => {});
  await sleep(1200);
  // ننزّل السبورة لنص الشاشة الأول عشان الرسم ما يروحش تحت الشريط الثابت
  await t.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
  await sleep(800);
  const boardBox = await t.evaluate(() => {
    const c = document.getElementById('board');
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await t.mouse.move(boardBox.x + 60, boardBox.y + 80);
  await t.mouse.down();
  for (let i = 0; i < 12; i++) await t.mouse.move(boardBox.x + 60 + i * 12, boardBox.y + 80 + i * 6);
  await t.mouse.up();
  await sleep(1800);
  const teacherInk = await t.evaluate(() => {
    const c = document.getElementById('board');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let ink = 0;
    for (let i = 0; i < d.length; i += 4 * 37) {
      if (d[i + 3] > 10 && (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240)) ink++;
    }
    return ink;
  });
  row('الرسم وصل لسبورة المعلم', teacherInk > 5, 'بكسلات حبر على سبورة المعلم: ' + teacherInk);

  // نكتب نص بأداة النص الحقيقية عشان نقيس وضوح الكتابة في الملف
  pendingText = 'السبورة: ٢ + ٢ = ٤';
  await t.evaluate(() => document.querySelector('.tool-btn[data-tool="text"]').click());
  await sleep(300);
  await t.mouse.click(boardBox.x + 120, boardBox.y + 200);
  await sleep(1200);

  // اللي على شاشة الطالب: نسبة البكسلات غير البيضاء في الكانفس
  const onScreen = await s.evaluate(() => {
    const c = document.querySelector('#boardShell canvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let ink = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 37) {
      n++;
      if (d[i + 3] > 10 && (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240)) ink++;
    }
    return { w: c.width, h: c.height, ink, frac: ink / Math.max(1, n), cssW: c.getBoundingClientRect().width };
  });

  // الضغطة لازم تعمل لينك تنزيل فعلاً — وبنفتح نفس البايتات اللي هتتنزّل
  const wiring = await s.evaluate(() => {
    let captured = null;
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { captured = { href: this.href, name: this.download }; };
    document.getElementById('downloadBoard').click();
    HTMLAnchorElement.prototype.click = orig;
    return captured ? { prefix: captured.href.slice(0, 22), bytes: captured.href.length, name: captured.name } : null;
  });
  row('الزرار بيعمل لينك تنزيل', Boolean(wiring) && wiring.prefix.startsWith('data:image/png'), JSON.stringify(wiring));
  row('اسم الملف ASCII وبصيغة png', Boolean(wiring) && /\.png$/i.test(wiring.name || '') && !/[\u0600-\u06FF]/.test(wiring.name || ''), wiring ? wiring.name : '-');

  // نفتح البايتات نفسها ونقارنها بالشاشة
  const dataUrl = await s.evaluate(() => document.querySelector('#board') && window.board ? board.toPng() : '');
  const buf = Buffer.from(String(dataUrl).split(',')[1] || '', 'base64');
  const file = '/tmp/dl-board/board.png';
  fs.mkdirSync('/tmp/dl-board', { recursive: true });
  fs.writeFileSync(file, buf);
  row('ملف الصورة مش فاضي', buf.length > 2000, buf.length + ' بايت');

  const check = await b.newPage();
  await check.goto('file://' + file, { waitUntil: 'load' });
  const img = await check.evaluate(() => {
    const im = document.querySelector('img');
    if (!im) return null;
    const c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(im, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let ink = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 37) {
      n++;
      if (d[i + 3] > 10 && (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240)) ink++;
    }
    return { w: im.naturalWidth, h: im.naturalHeight, ink, frac: ink / Math.max(1, n) };
  });
  await check.close();

  row('الملف صورة سليمة', Boolean(img) && img.w > 100 && img.h > 100, img ? img.w + '\u00d7' + img.h : 'مش صورة');
  row('فيه رسم فعلاً مش أبيض', Boolean(img) && img.ink > 5, img ? 'بكسلات حبر: ' + img.ink : '-');
  const ratio = img && onScreen.frac ? (img.frac / onScreen.frac) : 0;
  row('الملف فيه نفس اللي على الشاشة', ratio > 0.6 && ratio < 1.6, 'نسبة الحبر في الملف للشاشة: ' + ratio.toFixed(2) + ' (شاشة ' + (onScreen.frac * 100).toFixed(1) + '% / ملف ' + (img ? (img.frac * 100).toFixed(1) : 0) + '%)');
  row('دقة الملف أعلى من الشاشة', Boolean(img) && img.w >= onScreen.w * 2, 'ملف ' + (img ? img.w : 0) + ' مقابل شاشة ' + onScreen.w + ' (×' + (img ? (img.w / onScreen.w).toFixed(1) : 0) + ')');
  const sameShape = img ? Math.abs((img.w / img.h) - (onScreen.w / onScreen.h)) < 0.2 : false;
  row('نفس شكل السبورة', sameShape, img ? 'ملف ' + img.w + '\u00d7' + img.h + ' / شاشة ' + onScreen.w + '\u00d7' + onScreen.h : '-');

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
