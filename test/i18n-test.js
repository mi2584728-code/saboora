// اختبار: النسخة الإنجليزية (الصفحة الرئيسية وصفحة الطالب) + خطة اللمس الواحد
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();

  // ١) الصفحة الرئيسية بالعربي افتراضيًا
  await t.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await sleep(400);
  const ar = await t.evaluate(() => ({
    dir: document.documentElement.dir,
    create: document.getElementById('createRoom').textContent.trim(),
    lang: document.documentElement.lang
  }));
  check('الصفحة الرئيسية عربي افتراضيًا', ar.dir === 'rtl' && ar.create.includes('إنشاء'), JSON.stringify(ar));

  // ٢) التبديل للإنجليزي
  await t.evaluate(() => document.getElementById('langToggle').click());
  await sleep(900);
  const en = await t.evaluate(() => ({
    dir: document.documentElement.dir,
    create: document.getElementById('createRoom').textContent.trim(),
    join: document.getElementById('joinRoom').textContent.trim(),
    title: document.querySelector('h2').textContent.trim(),
    lang: document.documentElement.lang,
    placeholder: document.getElementById('name').placeholder
  }));
  check('بعد التبديل الصفحة إنجليزي واتجاهها LTR', en.dir === 'ltr' && en.lang === 'en', JSON.stringify(en));
  check('الأزرار اتترجمت', en.create === 'Create a new room' && en.join === 'Join the class', en.create + ' / ' + en.join);
  check('العناوين و placeholders اتترجموا', en.title === 'For the teacher' && en.placeholder === 'Type your name', en.title + ' / ' + en.placeholder);

  // ٣) صفحة الطالب بالإنجليزي
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=Sarah', { waitUntil: 'networkidle2' });
  await sleep(1200);
  // كل متصفح ليه تخزينه، فبنبدّل اللغة من الزرار بتاع الصفحة نفسها
  await s.evaluate(() => document.getElementById('langToggle').click());
  await sleep(1400);
  const st = await s.evaluate(() => ({
    dir: document.documentElement.dir,
    hand: document.getElementById('raiseHand').textContent.trim(),
    confused: document.getElementById('confusedBtn').textContent.trim(),
    notes: document.querySelector('label[for="notes"]').textContent.trim()
  }));
  check('صفحة الطالب اتترجمت', st.dir === 'ltr' && st.hand.includes('Hand up') && st.confused === 'I do not get it', JSON.stringify(st));
  check('عنوان الملاحظات اتترجم', st.notes === 'My notes', st.notes);

  // ٤) الرجوع للعربي
  await s.evaluate(() => document.getElementById('langToggle').click());
  await sleep(1200);
  const back = await s.evaluate(() => ({ dir: document.documentElement.dir, hand: document.getElementById('raiseHand').textContent.trim() }));
  check('الرجوع للعربي شغال', back.dir === 'rtl' && back.hand.includes('إيد مرفوعة'), JSON.stringify(back));

  // ٥) جهاز بلمسة واحدة: تظهر ملاحظة توضيحية
  const s2b = await launch({ width: 390, height: 844 });
  const s2 = await s2b.newPage();
  await s2.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 1 });
  });
  await s2.goto(BASE + '/student.html?code=' + code + '&name=Ali', { waitUntil: 'networkidle2' });
  await sleep(1200);
  const hint = await s2.evaluate(() => document.getElementById('boardHint').textContent);
  check('جهاز بلمسة واحدة بياخد توضيح', hint.includes('لمسة واحدة'), hint.slice(0, 80));

  await bt.close(); await sb.close(); await s2b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
