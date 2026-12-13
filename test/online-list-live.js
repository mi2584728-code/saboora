// مين متصل دلوقتي: العدد والقائمة في أي تبويب، وأسماء الطلاب وحالتهم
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
  const t = await b.newPage(); await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 60000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();

  const join = async (name) => {
    const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
    await sleep(1000);
    return p;
  };
  const s1 = await join('سارة');
  const s2 = await join('محمد');
  await s1.evaluate(() => document.getElementById('raiseHand').click());
  await sleep(2000);

  const chip = await t.evaluate(() => {
    const c = document.getElementById('onlineChip');
    const r = c.getBoundingClientRect();
    const ov = document.getElementById('waitingOverlay');
    return { text: c.textContent.replace(/\s+/g, ' ').trim(), onScreen: r.top >= 0 && r.top < innerHeight && !(ov && !ov.hidden) };
  });
  log('شيب المتصلين بيبان على ٣٩٠ والعدد صح', chip.onScreen && /٢/.test(chip.text), chip.text);

  await clickReal(t, '#onlineChip');
  await sleep(800);
  const list = await t.evaluate(() => {
    const l = document.getElementById('onlineList');
    if (!l || l.hidden) return { ok: false, text: '' };
    const r = l.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { ok: r.width > 0 && Boolean(hit && l.contains(hit)), text: l.innerText.replace(/\s+/g, ' ').trim().slice(0, 120) };
  });
  log('القائمة بتفتح وفيها الأسماء والحالة', list.ok && /سارة/.test(list.text) && /محمد/.test(list.text) && /رافع إيده/.test(list.text), (list.ok ? '' : 'مش ظاهرة — ') + list.text);
  await t.screenshot({ path: OUT + '/77-online-list.png' }).catch(() => {});

  // على تبويب الكويز برضه ظاهر
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(700);
  const onQuiz = await t.evaluate(() => {
    const c = document.getElementById('onlineChip');
    const r = c.getBoundingClientRect();
    return { ok: r.top >= 0 && r.top < innerHeight && r.width > 0 };
  });
  log('المؤشر ظاهر والتبويب على الكويز', onQuiz.ok, onQuiz.ok ? 'ظاهر' : 'مش ظاهر');

  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
