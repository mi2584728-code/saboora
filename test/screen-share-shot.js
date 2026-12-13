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
  t.on('pageerror', (e) => console.log('PAGEERROR', String(e.message).slice(0, 300)));
  t.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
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
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, 640, 60);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('Slide 1: Photosynthesis', 20, 42);
      ctx.fillStyle = '#111827';
      ctx.font = '20px sans-serif';
      ctx.fillText('Plants use light to make food.', 20, 120);
      ctx.fillText('6CO2 + 6H2O -> C6H12O6 + 6O2', 20, 170);
      // نعيد الرسم كل شوية عشان المتصفح يبعت فريمات فعلية
      let tick = 0;
      setInterval(() => {
        tick += 1;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(40 + (tick * 6) % 560, 260, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.font = '18px sans-serif';
        ctx.fillText('Live: ' + tick, 480, 300);
      }, 120);
      window.__fakeStream = canvas.captureStream(10);
      return window.__fakeStream;
    };
  });

  await t.evaluate(() => document.getElementById('shareScreen').click());
  await sleep(2500);

  const dbg = await t.evaluate(() => ({ hasStream: typeof shareStream !== 'undefined' ? Boolean(shareStream) : 'undef', btnFound: Boolean(document.getElementById('shareScreen')), mediaDevices: Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) }));
  console.log('DBG', JSON.stringify(dbg));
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

  await sleep(2000);
  await s.screenshot({ path: '/downloads/screen-share-mobile.png' });
  await t.evaluate(() => document.getElementById('shareScreen').scrollIntoView({ block: 'center' }));
  await t.screenshot({ path: '/downloads/screen-share-teacher.png' });
  await bs.close();
  await bt.close();
})();
