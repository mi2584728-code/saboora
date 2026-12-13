// الطالب الساكت: المعلم بيشوفه في القائمة من غير ما يفتح حاجة، ويقدر ينبّهه بضغطة
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, detail) { results.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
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
  // عتبة السكون ٤ ثواني بدل ٥ دقايق عشان التست مايقعدش ٥ دقايق
  await t.evaluate(() => { window.QUIET_MS_OVERRIDE = 4000; });

  const join = async (name) => {
    const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    p.on('dialog', async (d) => { await d.accept(); });
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 }).catch(() => {});
    await sleep(800);
    return p;
  };
  const quiet = await join('سارة');
  const active = await join('محمد');

  // محمد بيرفع إيده، سارة ساكتة
  await active.evaluate(() => document.getElementById('raiseHand').click());
  await sleep(17000);

  const chip = await t.evaluate(() => {
    const c = document.getElementById('onlineChip');
    return { text: c.textContent.replace(/\s+/g, ' ').trim(), amber: c.classList.contains('has-quiet'), title: c.title };
  });
  log('الشيب بيبقى كهرماني لما فيه طالب ساكت', chip.amber, JSON.stringify(chip));

  await clickReal(t, '#onlineChip');
  await sleep(900);
  const rows = await t.evaluate(() => [...document.querySelectorAll('#onlineList .who')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  log('الساكت مكتوب جنبه «ساكت من»', rows.some((r) => /ساكت من/.test(r)), JSON.stringify(rows));
  log('الساكت الأول في القائمة', /ساكت من/.test(rows[0] || ''), JSON.stringify(rows[0] || ''));
  const hasNudge = await t.evaluate(() => Boolean(document.querySelector('#onlineList .who .nudge')));
  log('جنب الساكت زرار «نبّه»', hasNudge, String(hasNudge));

  await clickReal(t, '#onlineList .who .nudge');
  await sleep(1200);
  const nudgeState = await t.evaluate(() => { const n = document.querySelector('#onlineList .who .nudge'); return n ? n.textContent : 'gone'; });
  log('النبّه بيتسجل كـ«اتبعت»', /اتبعت/.test(nudgeState), nudgeState);
  const studentSaw = await quiet.evaluate(() => document.body.innerText.includes('متابع معانا')).catch(() => false);
  log('الطالب الساكت وصله التنبيه', studentSaw, String(studentSaw));

  await b.close();
  const pass = results.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + results.length);
  process.exit(pass === results.length ? 0 : 1);
})();
