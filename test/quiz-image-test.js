// اختبار: صورة داخل السؤال تظهر عند الطالب
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // صورة بسيطة فيها مستطيل ومثلث
  const png = await t.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 480; c.height = 320;
    const x = c.getContext('2d');
    x.fillStyle = '#f1f5f9'; x.fillRect(0, 0, 480, 320);
    x.fillStyle = '#1d4ed8'; x.beginPath(); x.moveTo(60, 260); x.lineTo(240, 60); x.lineTo(420, 260); x.closePath(); x.fill();
    return c.toDataURL('image/png');
  });
  fs.writeFileSync('/tmp/quiz-img.png', Buffer.from(png.split(',')[1], 'base64'));

  await t.evaluate(() => document.querySelector('.tab[data-panel="quizPanel"]').click());
  const input = await t.$('#quizImageFile');
  await input.uploadFile('/tmp/quiz-img.png');
  await t.evaluate(() => document.getElementById('quizImageFile').dispatchEvent(new Event('change', { bubbles: true })));
  await sleep(1500);
  const previewShown = await t.evaluate(() => !document.getElementById('quizImagePreview').hidden);
  check('معاينة الصورة ظهرت عند المعلم', previewShown);

  // نجهّز سؤال ونبعته
  await t.evaluate(() => {
    document.getElementById('qText').value = 'إيه مساحة المثلث ده تقريبًا؟';
    const opts = document.querySelectorAll('.opt');
    opts[0].value = 'نص'; opts[1].value = 'ضعف'; opts[2].value = 'تلاتة'; opts[3].value = 'أربعة';
    document.getElementById('correctIndex').value = '1';
    document.getElementById('startQuiz').click();
  });
  await sleep(1600);

  const state = await s.evaluate(() => {
    const el = document.getElementById('quizImage');
    return { hidden: el.hidden, src: el.src.slice(0, 30), w: el.naturalWidth };
  });
  check('الصورة وصلت مع السؤال للطالب', !state.hidden && state.src.startsWith('data:image/'), JSON.stringify(state));
  check('الصورة اتحمّلت فعلًا (عرض طبيعي)', state.w > 0, 'w=' + state.w);

  // صورة كبيرة تترفض؟ (سقف الحجم على السيرفر)
  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
