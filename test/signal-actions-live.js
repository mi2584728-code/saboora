// إجراءات من شريط الإشارات: الطالب يرفع إيده → المعلم يسجّله حاضر ويكتمه من نفس الشريحة
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const OUT = '/downloads/flow';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, detail) { results.push({ name, ok, detail }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); }, sel).catch(() => {});
  await sleep(200);
  const box = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, d: Boolean(el.disabled) }; }, sel);
  if (!box || !box.w || box.d) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 1280, height: 800 });
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  const s = await b.newPage(); await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
  await sleep(1200);

  await clickReal(s, '#raiseHand');
  await sleep(2000);
  const chip = await t.evaluate(() => {
    const item = document.querySelector('#signalsBar .signal-item');
    if (!item) return null;
    const r = item.getBoundingClientRect();
    return { text: item.textContent.replace(/\s+/g, ' ').trim(), onScreen: r.top >= 0 && r.top < innerHeight, hasPresent: Boolean(item.querySelector('[data-present]')), hasMute: Boolean(item.querySelector('[data-mute]')) };
  });
  log('شريحة الإشارة فيها حاضر وكتم', Boolean(chip) && chip.hasPresent && chip.hasMute && chip.onScreen, chip ? chip.text : 'مفيش شريحة');
  await t.screenshot({ path: OUT + '/66-signal-actions.png' }).catch(() => {});

  // حاضر من الشريحة
  await clickReal(t, '#signalsBar [data-present]');
  await sleep(1800);
  const present = await t.evaluate(() => {
    const rows = [...document.querySelectorAll('#attendanceList .attendee')].map((r) => r.textContent.replace(/\s+/g, ' '));
    return rows.join(' | ');
  });
  log('«حاضر» من الشريحة سجّل الحضور', /حاضر/.test(present), present.slice(0, 70) || 'مفيش صفوف');

  // كتم من الشريحة
  await clickReal(t, '#signalsBar [data-mute]');
  await sleep(1800);
  const muted = await t.evaluate(() => {
    const rows = [...document.querySelectorAll('#attendanceList .attendee')].map((r) => r.textContent.replace(/\s+/g, ' '));
    return rows.join(' | ');
  });
  log('«كتم» من الشريحة كتم الطالب', /مكتوم/.test(muted), muted.slice(0, 70) || 'مفيش صفوف');

  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
