// باقي أزرار المعلم: الأرشيف، المجموعات، التصدير، «ما الجديد»، الطرد
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function row(name, ok, detail) { rows.push({ name, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }
async function clickReal(page, sel) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, d: Boolean(el.disabled) };
  }, sel);
  if (!box || box.w < 2 || box.d) return false;
  await page.mouse.click(box.x, box.y);
  return true;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t = await b.newPage(); await t.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  let lastDialog = '';
  let dialogAnswer = '2'; // عدد المجموعات في التوزيع
  t.on('dialog', async (d) => { lastDialog = d.message(); try { await d.accept(dialogAnswer); } catch { await d.dismiss(); } });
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
    await sleep(1200);
    return p;
  };
  const s1 = await join('سارة');
  const s2 = await join('يوسف');
  const s3 = await join('مريم');

  // ١) المجموعات
  await clickReal(t, '.tab[data-panel="attendPanel"]');
  await sleep(500);
  // الأول: إجابة غلط («1») لازم تقول للمعلم إيه المطلوب، مش تسكت
  dialogAnswer = '1';
  await clickReal(t, '#makeGroups');
  await sleep(1200);
  const hint = await t.evaluate(() => (document.getElementById('statusBox') || {}).textContent || '');
  row('توزيع برقم غلط بيقول للمعلم إيه الصح', /مجموعتين|٢/.test(hint), hint.slice(0, 60) || 'مفيش رسالة');
  dialogAnswer = '2';
  // بنستنى لحد ٦ ثواني: التوزيع محتاج الطلاب يكونوا مسجلين في الحضور
  const groupsClicked = await clickReal(t, '#makeGroups');
  let groupsText = '';
  for (let i = 0; i < 12; i++) {
    await sleep(500);
    groupsText = await t.evaluate(() => (document.getElementById('groupsBox') || {}).textContent || '');
    if (groupsText.trim()) break;
  }
  const gStatus = await t.evaluate(() => (document.getElementById('statusBox') || {}).textContent || '');
  row('«وزّع الطلاب» بيعمل مجموعات', groupsClicked && /فريق|مجموعة/.test(groupsText), 'clicked=' + groupsClicked + ' / ' + (groupsText.replace(/\s+/g, ' ').slice(0, 50) || 'مفيش مجموعات') + ' / حوار: ' + (lastDialog || 'مفيش').slice(0, 40) + ' / حالة: ' + gStatus.slice(0, 40));
  await clickReal(t, '#clearGroups');
  await sleep(800);
  const cleared = await t.evaluate(() => (document.getElementById('groupsBox') || {}).textContent || '');
  row('«مسح المجموعات» بيفضّيها', cleared.trim() === '', cleared.slice(0, 40) || 'فاضية');

  // ٢) تصدير الحضور CSV: نتحقق من اللينك والاسم
  const csvWiring = await t.evaluate(() => {
    let captured = null;
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { captured = { href: this.href, name: this.download }; };
    document.getElementById('exportCsv').click();
    HTMLAnchorElement.prototype.click = orig;
    return captured ? { prefix: captured.href.slice(0, 24), name: captured.name, bytes: captured.href.length } : null;
  });
  row('تصدير الحضور بيعمل ملف باسم إنجليزي', Boolean(csvWiring) && /\.csv$/i.test(csvWiring.name || '') && !/[\u0600-\u06FF]/.test(csvWiring.name || ''), JSON.stringify(csvWiring));

  // ٣) أرشيف الحصص
  const saved = await t.evaluate(() => {
    const before = Number(localStorage.getItem('sessionArchiveCount') || 0);
    document.getElementById('saveSession').click();
    const after = JSON.parse(localStorage.getItem('sessionArchive') || '[]').length;
    return { before, after };
  });
  await sleep(1200);
  const archive = await t.evaluate(() => {
    const el = document.getElementById('archiveSearch');
    if (el) { el.value = 'سارة'; el.dispatchEvent(new Event('input', { bubbles: true })); }
    const box = document.getElementById('archiveList');
    return { hidden: box ? box.hidden : 'مفيش', text: box ? box.textContent.replace(/\s+/g, ' ').slice(0, 90) : '' };
  });
  row('«احفظ الحصة في الأرشيف» بيحفظ ويبحث', saved.after > saved.before && /سارة/.test(archive.text), JSON.stringify({ saved, archive }));

  // ٤) «ما الجديد»
  lastDialog = '';
  await clickReal(t, '#whatsNew');
  await sleep(900);
  const whatsNewPanel = await t.evaluate(() => {
    const box = document.getElementById('whatsNewBox') || document.querySelector('.whats-new');
    return box ? box.textContent.replace(/\s+/g, ' ').slice(0, 60) : '';
  });
  row('«ما الجديد» بيفتح حاجة', Boolean(whatsNewPanel) || lastDialog.length > 10, whatsNewPanel || lastDialog.slice(0, 60));

  // ٥) طرد طالب
  const kicked = await t.evaluate(() => {
    const btn = [...document.querySelectorAll('#attendPanel button')].find((x) => x.textContent.trim() === 'طرد');
    if (btn) { btn.click(); return true; }
    return false;
  });
  await sleep(1500);
  const states = [];
  for (const p of [s1, s2, s3]) {
    states.push(await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 120)).catch(() => ''));
  }
  const toldOff = states.filter((x) => /أخرجك|خارج الغرفة/.test(x));
  row('طرد طالب بيوصله إشعار', kicked && toldOff.length === 1, 'عدد اللي وصلهم إشعار: ' + toldOff.length + ' / ' + (toldOff[0] || states[0]).slice(0, 70));

  await b.close();
  const pass = rows.filter((r) => r.ok).length;
  console.log('SUMMARY ' + pass + '/' + rows.length);
  process.exit(pass === rows.length ? 0 : 1);
})();
