// اختبار: غرفة الانتظار (موافقة المعلم) + صفحة واجبات الطالب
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
  await sleep(1400);

  // نشغّل غرفة الانتظار
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('waitingToggle').click();
  });
  await sleep(700);

  // طالب جديد بيدخل → يستنى
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1800);
  const waitingShown = await s.evaluate(() => !document.getElementById('approvalCard').hidden);
  check('الطالب شاف شاشة انتظار الموافقة', waitingShown);

  const pending = await t.evaluate(() => document.getElementById('pendingBox').textContent);
  check('المعلم شاف الطالب في قائمة الانتظار', pending.includes('سارة'), pending.slice(0, 60));

  // المعلم يوافق
  await t.evaluate(() => {
    const btn = [...document.querySelectorAll('#pendingBox .tool-btn')].find((b) => b.textContent === 'موافقة');
    btn.click();
  });
  await sleep(1500);
  const entered = await s.evaluate(() => ({
    approval: document.getElementById('approvalCard').hidden,
    status: document.getElementById('statusBox').textContent
  }));
  check('الطالب دخل بعد الموافقة', entered.approval === true, JSON.stringify(entered));
  const list = await t.evaluate(() => document.getElementById('attendanceList').textContent);
  check('الطالب ظهر في الحضور بعد الموافقة', list.includes('سارة'), list.slice(0, 60));

  // واجب → يتحفظ في صفحة واجباتي
  await t.evaluate(() => {
    document.getElementById('homeworkText').value = 'حل صفحة ٥٠';
    document.getElementById('sendHomework').click();
  });
  await sleep(1200);
  const hw = await s.evaluate(() => ({
    card: document.getElementById('homeworkCard').hidden,
    listCard: document.getElementById('myHomeworkCard').hidden,
    list: document.getElementById('myHomeworkList').textContent
  }));
  check('الواجب وصل واتحفظ في واجباتي', hw.card === false && hw.listCard === false && hw.list.includes('صفحة ٥٠'), JSON.stringify(hw).slice(0, 140));

  // بعد إعادة تحميل الصفحة الواجب لسه موجود
  await s.reload({ waitUntil: 'networkidle2' });
  await sleep(2000);
  const afterReload = await s.evaluate(() => ({
    listCard: document.getElementById('myHomeworkCard').hidden,
    list: document.getElementById('myHomeworkList').textContent
  }));
  check('واجباتي بتفضل بعد إعادة التحميل', afterReload.listCard === false && afterReload.list.includes('صفحة ٥٠'), JSON.stringify(afterReload).slice(0, 100));

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
