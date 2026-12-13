// اختبار: مؤقت الحصة + تنبيه قبل النهاية بـ٥ دقايق + تبديل سريع بين الغرف
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await launch({ width: 1280, height: 900 });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) مؤقت الحصة
  await t.evaluate(() => {
    document.getElementById('lessonMinutes').value = '30';
    document.getElementById('startLessonTimer').click();
  });
  await sleep(600);
  const clock = await t.evaluate(() => {
    const box = document.getElementById('lessonClock');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('مؤقت الحصة بيظهر بالوقت الباقي', clock.hidden === false && /باقي في الحصة/.test(clock.text), clock.text);

  // ٢) تنبيه الخمس دقايق: بنقلّل الوقت المتبقي في التخزين
  const warn = await t.evaluate(async () => {
    localStorage.setItem('lessonEnd:' + code, String(Date.now() + 4 * 60000));
    renderLessonClock();
    await new Promise((r) => setTimeout(r, 300));
    const box = document.getElementById('lessonClock');
    return { cls: box.className, text: box.textContent };
  });
  check('التنبيه بيبان في آخر ٥ دقايق', /notice error/.test(warn.cls) && /باقي في الحصة/.test(warn.text), JSON.stringify(warn));

  // ٣) نهاية الحصة
  const ended = await t.evaluate(async () => {
    localStorage.setItem('lessonEnd:' + code, String(Date.now() - 1000));
    renderLessonClock();
    await new Promise((r) => setTimeout(r, 300));
    return document.getElementById('lessonClock').textContent;
  });
  check('نهاية الحصة برسالة واضحة', /خلصت الحصة/.test(ended), ended);

  // ٤) تبديل سريع بين الغرف من الصفحة الرئيسية
  const home = await b.newPage();
  await home.goto(BASE + '/?n=' + Date.now(), { waitUntil: 'networkidle2' });
  await sleep(700);
  const rooms = await home.evaluate(() => {
    const box = document.getElementById('roomsBox');
    return { hidden: box ? box.hidden : true, text: box ? box.textContent : '' };
  });
  check('غرفك الأخيرة ظاهرة في الصفحة الرئيسية', rooms.hidden === false && rooms.text.includes(code), rooms.text.slice(0, 100));

  await b.close();
})();
