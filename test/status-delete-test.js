// اختبار صفحة حالة الخدمة + حذف الغرفة وشهادة الحذف + زر النسخة الاحتياطية
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (label, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' :: ' + extra : ''));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 900 }
  });

  // (15) صفحة حالة الخدمة
  const status = await browser.newPage();
  await status.goto(BASE + '/status.html', { waitUntil: 'networkidle2' });
  await sleep(1500);
  const state = await status.evaluate(() => ({
    title: document.getElementById('stateTitle').textContent,
    box: document.getElementById('stateBox').textContent,
    numbers: document.getElementById('numbers').textContent
  }));
  check('صفحة الحالة بتقول الخدمة شغالة', /شغالة/.test(state.title), state.title);
  check('صفحة الحالة بتعرض الإصدار', /الإصدار \d+\.\d+/.test(state.box), state.box);
  check('صفحة الحالة بتعرض عدد الغرف', /غرف مفتوحة/.test(state.numbers), state.numbers);

  // /api/health بيرجّع نسخة
  const health = await (await fetch(BASE + '/api/health')).json();
  check('فحص الصحة بيرجّع نسخة ووقت تشغيل', Boolean(health.version) && typeof health.uptimeSeconds === 'number', JSON.stringify(health));

  // (17) حذف الغرفة وشهادة الحذف
  const room = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const del = await (await fetch(BASE + '/api/delete-room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: room.code })
  })).json();
  check('الحذف بيرجّع شهادة فيها بصمة', Boolean(del.certificate && del.certificate.fingerprint && del.certificate.deletedAt), JSON.stringify(del.certificate || {}));
  const again = await fetch(BASE + '/api/delete-room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: room.code })
  });
  check('الغرفة اتمسحت فعلًا (الحذف التاني بيرجّع 404)', again.status === 404, String(again.status));

  // صفحة الحذف بتشتغل من المتصفح
  const delPage = await browser.newPage();
  // هنا بنوافق على تأكيد الحذف (هو اللي بيكمّل العملية)
  delPage.on('dialog', async (d) => { await d.accept(); });
  const room2 = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  await delPage.goto(BASE + '/delete.html?code=' + room2.code, { waitUntil: 'networkidle2' });
  await delPage.evaluate(() => document.getElementById('deleteBtn').click());
  await sleep(1200);
  const cert = await delPage.evaluate(() => {
    const box = document.getElementById('certBox');
    return { hidden: box.hidden, text: document.getElementById('certContent').textContent };
  });
  check('صفحة الحذف بتعرض الشهادة', cert.hidden === false && /بصمة/.test(cert.text), cert.text.slice(0, 80));

  // (16) زر النسخة الاحتياطية موجود وبيحمّل ملف
  const room3 = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const teacher = await browser.newPage();
  teacher.on('dialog', async (d) => { await d.dismiss(); });
  await teacher.goto(BASE + '/teacher.html?code=' + room3.code, { waitUntil: 'networkidle2' });
  await sleep(1500);
  const hasBackup = await teacher.evaluate(() => Boolean(document.getElementById('backupJson')));
  check('زر النسخة الاحتياطية JSON موجود', hasBackup === true, String(hasBackup));

  // (14) أزرار تقرير ولي الأمر
  const parentBtns = await teacher.evaluate(() => ({
    pdf: Boolean(document.getElementById('parentPdf')),
    wa: Boolean(document.getElementById('parentWhatsapp'))
  }));
  check('زر تقرير ولي الأمر PDF موجود', parentBtns.pdf === true, String(parentBtns.pdf));
  check('زر إرسال واتساب موجود', parentBtns.wa === true, String(parentBtns.wa));

  await browser.close();
})();
