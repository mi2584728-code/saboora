// اختبار: ٤١٦ مقارنة نسختين، ٤٣١ ملاحظة صوتية بعد الحصة، ٤٣٥ الرجوع لصفحة الشرح
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1400);

  // ---------- ٤١٦: مقارنة نسختين ----------
  const compare = await t.evaluate(() => {
    // نسخة فيها عنصرين
    board.items = [
      { id: 'a1', kind: 'text', x: 0.1, y: 0.1, text: 'أ', color: '#111', size: 0.05 },
      { id: 'a2', kind: 'text', x: 0.2, y: 0.2, text: 'ب', color: '#111', size: 0.05 }
    ];
    board.redraw();
    localStorage.setItem('boardSaves', JSON.stringify([{ name: 'نسخة أولى', at: Date.now(), items: JSON.parse(JSON.stringify(board.items)) }]));
    // نغيّر السبورة: نشيل واحد ونضيف واحد
    board.items = [
      { id: 'a1', kind: 'text', x: 0.1, y: 0.1, text: 'أ', color: '#111', size: 0.05 },
      { id: 'a3', kind: 'text', x: 0.4, y: 0.4, text: 'ج', color: '#111', size: 0.05 }
    ];
    board.redraw();
    document.getElementById('compareBoardCopy').click();
    return document.getElementById('compareBox').textContent;
  });
  check('المقارنة بتوري العناصر الجديدة', /عناصر جديدة: 1/.test(compare), compare.slice(0, 90));
  check('المقارنة بتوري اللي اتشال', /اتشالت: 1/.test(compare), compare.slice(0, 90));
  check('المقارنة بتوري اللي زي ما هو', /زي ما هي: 1/.test(compare), compare.slice(0, 90));

  // ---------- ٤٣١: ملاحظة صوتية بعد الحصة ----------
  const notes = await t.evaluate(() => {
    // بنحاكي اللي بيحصل بعد التسجيل
    const fake = 'data:audio/wav;base64,' + 'A'.repeat(2000);
    localStorage.setItem('postLessonVoice', JSON.stringify([{ at: Date.now(), seconds: 12, src: fake }]));
    renderVoiceNotes();
    const box = document.getElementById('voiceNotesBox');
    return { hidden: box.hidden, text: box.textContent, buttons: box.querySelectorAll('[data-voice]').length };
  });
  check('الملاحظات الصوتية بتظهر في التقرير', notes.hidden === false && notes.buttons === 1, JSON.stringify(notes).slice(0, 120));
  check('الملاحظة معاها وقتها ومدتها', /12ث/.test(notes.text), notes.text.slice(0, 60));

  // ---------- ٤٣٥: الرجوع لصفحة الشرح ----------
  // صفحة تانية، سؤال على الأولى، نروح للتانية، وبعد الكشف الزرار يرجعنا
  await t.evaluate(() => send({ type: 'page-add' }));
  await sleep(900);
  await t.evaluate(() => send({ type: 'page-select', index: 0 }));
  await sleep(900);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'سؤال على صفحة الشرح';
    const o = document.querySelectorAll('.opt');
    o[0].value = 'أ'; o[1].value = 'ب'; o[2].value = 'ج'; o[3].value = 'د';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1200);
  await t.evaluate(() => send({ type: 'page-select', index: 1 }));
  await sleep(900);
  const beforeReveal = await t.evaluate(() => document.getElementById('pageLabel').textContent);
  check('احنا على الصفحة التانية وقت الكشف', /صفحة\s*2/.test(beforeReveal), beforeReveal);

  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);
  const shown = await t.evaluate(() => {
    const btn = document.getElementById('backToExplain');
    return { hidden: btn.hidden, text: btn.textContent };
  });
  check('زرار الرجوع ظهر بعد الكشف', shown.hidden === false && /صفحة\s*1/.test(shown.text), JSON.stringify(shown));

  await t.evaluate(() => document.getElementById('backToExplain').click());
  await sleep(1200);
  const afterClick = await t.evaluate(() => document.getElementById('pageLabel').textContent);
  check('الزرار رجّعنا لصفحة الشرح', /صفحة\s*1\s*من/.test(afterClick), afterClick);

  // ---------- ٤٣٨: تذكير قبل الحصة بـ١٥ دقيقة ----------
  const reminder = await t.evaluate(() => {
    // حصة بعد ١٠ دقايق
    lessonStartAt = Date.now() + 10 * 60 * 1000;
    checkLessonReminder();
    const box = document.getElementById('lessonReminderBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('تذكير ١٥ دقيقة بيظهر', reminder.hidden === false && /تبدأ بعد/.test(reminder.text), JSON.stringify(reminder).slice(0, 90));

  const noReminder = await t.evaluate(() => {
    // حصة بعد ساعتين: مفيش تذكير
    lessonStartAt = Date.now() + 2 * 60 * 60 * 1000;
    lessonRemindedFor = 0;
    const box = document.getElementById('lessonReminderBox');
    box.hidden = true;
    checkLessonReminder();
    return box.hidden;
  });
  check('مفيش تذكير لو الحصة بعيدة', noReminder === true, String(noReminder));

  await b.close();
})();
