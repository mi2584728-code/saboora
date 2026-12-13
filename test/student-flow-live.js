// ناحية الطالب في فصل حقيقي: رفع الإيد، «مش فاهم»، «بطّل الشرح»، الواجب، وانقطاع الشبكة
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const OUT = '/downloads/flow';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail);
}
async function shot(page, name) { try { await page.screenshot({ path: OUT + '/' + name + '.png' }); } catch {} }
async function clickReal(page, sel) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  }, sel);
  if (!box || !box.w) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}

(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage();
  await t.setViewport({ width: 1280, height: 800 });
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/?n=' + Math.random(), { waitUntil: 'networkidle2', timeout: 90000 });
  await clickReal(t, '#createRoom');
  await t.waitForFunction(() => /teacher\.html\?code=/.test(location.href), { timeout: 45000 });
  await t.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  const code = (await t.$eval('#codeChip', (e) => e.textContent)).trim();
  log('غرفة جاهزة', /^[A-Z0-9]{4,8}$/.test(code), code);

  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  s.on('dialog', async (d) => { await d.accept(); });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2', timeout: 90000 });
  await s.waitForFunction(() => { const o = document.getElementById('waitingOverlay'); return !o || o.hidden; }, { timeout: 45000 });
  await sleep(1200);

  await sleep(2500);   // نستنى الاتصال يستقر قبل أول ضغطة
  // ١) رفع الإيد — لازم يبان عند المعلم في تبويب السبورة
  await clickReal(s, '#raiseHand');
  let handShown = false;
  for (let i = 0; i < 50; i += 1) {
    const st = await t.evaluate(() => {
      const bar = document.getElementById('signalsBar');
      return bar ? { hidden: bar.hidden, text: bar.textContent } : { hidden: true, text: '' };
    }).catch(() => ({ hidden: true, text: '' }));
    if (!st.hidden && /سارة/.test(st.text)) { handShown = true; break; }
    await sleep(500);
  }
  log('رفع الإيد وصل لشريط إشارات المعلم', handShown, handShown ? await t.$eval('#signalsBar', (e) => e.textContent.trim()) : 'مفيش إشارة');
  await shot(t, '11-signals-hand');

  // ٢) مش فاهم + بطّل الشرح
  await clickReal(s, '#confusedBtn');
  await sleep(900);
  await clickReal(s, '#slowBtn');
  let both = false;
  for (let i = 0; i < 50; i += 1) {
    const txt = await t.$eval('#signalsBar', (e) => e.textContent).catch(() => '');
    if (/مش فاهم/.test(txt) && /بطّل الشرح/.test(txt)) { both = true; break; }
    await sleep(500);
  }
  log('«مش فاهم» و«بطّل الشرح» ظاهرين للمعلم', both, both ? await t.$eval('#signalsBar', (e) => e.textContent.replace(/\s+/g, ' ').trim()) : 'ناقص');
  await shot(t, '12-signals-both');
  await shot(s, '13-student-signals');

  // ٣) المعلم يشيل إشارة بضغطة
  const before = await t.$$eval('#signalsBar [data-clear]', (els) => els.length);
  await t.evaluate(() => { const chip = document.querySelector('#signalsBar [data-clear]'); if (chip) chip.click(); });
  await sleep(1200);
  const after = await t.$$eval('#signalsBar [data-clear]', (els) => els.length);
  log('المعلم بيشيل الإشارة بضغطة', after < before, before + ' → ' + after);

  // ٤) الواجب: المعلم يبعته والطالب يعلّم إنه خلّصه
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(800);
  await t.$eval('#homeworkText', (e) => { e.value = 'حل تمارين صفحة ٤٢'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await clickReal(t, '#sendHomework');
  const hwShown = await s.waitForFunction(() => {
    const card = document.getElementById('homeworkCard');
    return card && !card.hidden && /صفحة ٤٢/.test(card.textContent);
  }, { timeout: 15000 }).then(() => true).catch(() => false);
  log('الواجب وصل لموبايل الطالب', hwShown, hwShown ? await s.$eval('#homeworkText', (e) => e.textContent.trim()) : 'مفيش واجب');
  if (hwShown) {
    await s.evaluate(() => { const box = document.getElementById('homeworkDone'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); });
    let seen = false;
    for (let i = 0; i < 40; i += 1) {
      const txt = await t.$eval('#homeworkWho', (e) => e.textContent).catch(() => '');
      if (/1 من 1/.test(txt)) { seen = true; break; }
      await sleep(250);
    }
    log('المعلم شاف إن الطالب خلّص الواجب', seen, await t.$eval('#homeworkWho', (e) => e.textContent.trim()));
    await shot(s, '14-student-homework');
  }

  // ٥) الشبكة تقطع والطالب يرجع: لازم يستقبل السؤال اللي اتبعت وهو بره
  const cdp = await s.createCDPSession();
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await sleep(1000);
  await clickReal(t, '.tab[data-panel="quizPanel"]');
  await sleep(500);
  await t.$eval('#qText', (e) => { e.value = 'سؤال والشبكة مقطوعة: ٩ + ١؟'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await t.$$eval('#optionsList .opt', (els) => { ['١٠', '١١', '١٢', '١٣'].forEach((v, i) => { if (els[i]) { els[i].value = v; els[i].dispatchEvent(new Event('input', { bubbles: true })); } }); });
  await clickReal(t, '#startQuiz');
  await sleep(2500);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const gotAfterReconnect = await s.waitForFunction(() => {
    const card = document.getElementById('quizCard');
    return card && !card.hidden && /٩ \+ ١/.test(card.textContent);
  }, { timeout: 30000 }).then(() => true).catch(() => false);
  log('بعد رجوع الشبكة الطالب استلم السؤال اللي فاته', gotAfterReconnect, gotAfterReconnect ? 'السؤال ظاهر' : 'السؤال ضاع');
  await shot(s, '15-student-reconnected');

  fs.writeFileSync(OUT + '/student-results.json', JSON.stringify(results, null, 1));
  const fails = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + (results.length - fails) + '/' + results.length);
  await b.close();
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
