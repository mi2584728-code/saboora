// اختبار بند ٩: مشاركة شاشة المعلم توصل للطالب، وتقف لما المعلم يوقفها
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

const args = [
  '--no-sandbox', '--disable-dev-shm-usage',
  '--use-fake-ui-for-media-stream',
  '--auto-select-desktop-capture-source=Entire screen',
  '--enable-usermedia-screen-capturing',
  '--allow-http-screen-capture'
];

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args, defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);

  const bs = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args, defaultViewport: { width: 390, height: 844 } });
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('هدى'), { waitUntil: 'networkidle2' });
  await sleep(1400);

  // لو المتصفح ماعندهوش شاشة حقيقية في وضع الاختبار، بنحط شاشة وهمية من كانفس
  await t.evaluate(() => {
    const original = navigator.mediaDevices.getDisplayMedia
      ? navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
      : null;
    window.__realDisplay = Boolean(original);
    navigator.mediaDevices.getDisplayMedia = async (constraints) => {
      try {
        if (original) {
          // في وضع الاختبار من غير شاشة حقيقية النداء ممكن يعلّق، فبنستنى ثانية ونكمل بالوهمية
          const real = await Promise.race([
            original(constraints),
            new Promise((resolve) => setTimeout(() => resolve(null), 1500))
          ]);
          if (real) return real;
        }
      } catch (err) { /* نكمل بالوهمية */ }
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 360;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#123';
      ctx.fillRect(0, 0, 640, 360);
      window.__fakeStream = canvas.captureStream(10);
      return window.__fakeStream;
    };
  });

  await t.evaluate(() => document.getElementById('shareScreen').click());
  await sleep(2500);

  const teacherState = await t.evaluate(() => ({
    btn: document.getElementById('shareScreen').textContent,
    preview: !document.getElementById('sharePreviewBox').hidden,
    real: window.__realDisplay
  }));
  check('زر المعلم بقى «إيقاف مشاركة الشاشة»', /إيقاف/.test(teacherState.btn), teacherState.btn);
  check('المعلم شايف معاينة لشاشته', teacherState.preview === true, String(teacherState.preview));

  const studentState = await s.evaluate(async () => {
    const box = document.getElementById('screenShareBox');
    const video = document.getElementById('teacherScreen');
    return {
      box: Boolean(box) && !box.hidden,
      hasStream: Boolean(video && video.srcObject),
      tracks: video && video.srcObject ? video.srcObject.getTracks().map((tr) => tr.kind) : [],
      label: box ? box.textContent.trim() : ''
    };
  });
  check('الطالب شايف بانل شاشة المعلم', studentState.box === true, JSON.stringify(studentState));
  check('الطالب مستلم فيديو فعلاً', studentState.hasStream === true && studentState.tracks.includes('video'), JSON.stringify(studentState.tracks));

  // زرار التصغير
  const compacted = await s.evaluate(() => {
    const btn = document.getElementById('screenShareToggle');
    if (!btn) return { ok: false };
    btn.click();
    const box = document.getElementById('screenShareBox');
    const hiddenVideo = getComputedStyle(document.getElementById('teacherScreen')).display === 'none';
    const hasClass = box.classList.contains('compact');
    const text = btn.textContent;
    btn.click();
    return { ok: hasClass && hiddenVideo, text, back: btn.textContent };
  });
  check('الطالب يقدر يصغّر شاشة المعلم', compacted.ok === true && /تكبير/.test(compacted.text || '') && /تصغير/.test(compacted.back || ''), JSON.stringify(compacted));

  // إيقاف المشاركة
  await t.evaluate(() => document.getElementById('shareScreen').click());
  await sleep(1500);
  const afterStop = await s.evaluate(() => {
    const box = document.getElementById('screenShareBox');
    return { hidden: !box || box.hidden, src: document.getElementById('teacherScreen') ? Boolean(document.getElementById('teacherScreen').srcObject) : false };
  });
  check('شاشة الطالب اتقفلت بعد الإيقاف', afterStop.hidden === true && afterStop.src === false, JSON.stringify(afterStop));

  // مشاركة تانية: الطالب يرجع يشوف
  await t.evaluate(() => document.getElementById('shareScreen').click());
  await sleep(2500);
  const again = await s.evaluate(() => {
    const box = document.getElementById('screenShareBox');
    return Boolean(box) && !box.hidden && Boolean(document.getElementById('teacherScreen').srcObject);
  });
  check('المشاركة التانية وصلت كمان', again === true, String(again));

  await bs.close();
  await bt.close();
})();
