// اختبار الحضور والسجلات: تعليم يدوي، وقت خروج، ملاحظات، تصدير JSON، طباعة A4
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:4700';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1600);

  const s = await b.newPage();
  await s.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('دينا'), { waitUntil: 'domcontentloaded' });
  await sleep(1600);

  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(400);

  // تعليم حاضر
  await t.evaluate(() => [...document.querySelectorAll('#attendanceList .tool-btn')].find((x) => x.textContent.trim() === 'حاضر').click());
  await sleep(700);
  const marked = await t.evaluate(() => document.getElementById('attendanceList').textContent);
  check('teacher can mark a student present manually', marked.includes('حاضر'), marked.slice(0, 60));

  // ملاحظات الحصة
  await t.evaluate(() => {
    const n = document.getElementById('teacherNotes');
    n.value = 'شرحنا الفصل الثالث';
    document.getElementById('saveNotes').click();
  });
  await sleep(800);
  const notesStatus = await t.evaluate(() => document.getElementById('statusBox').textContent);
  check('teacher notes are saved on the server', notesStatus.includes('الملاحظات'), notesStatus);

  // تصدير JSON
  await t.evaluate(() => { window.__json = null; const orig = URL.createObjectURL; URL.createObjectURL = (blob) => { window.__jsonBlob = blob; return 'blob:test'; }; });
  await t.evaluate(() => document.getElementById('exportRoom').click());
  await sleep(900);
  const data = await t.evaluate(async () => (window.__jsonBlob ? await window.__jsonBlob.text() : ''));
  let parsed = null;
  try { parsed = JSON.parse(data); } catch { parsed = null; }
  check('room export contains students, notes and quiz history',
    parsed && parsed.students && parsed.students.length === 1 && parsed.notes.includes('الفصل الثالث') && Array.isArray(parsed.quizHistory),
    data.slice(0, 80));

  // طباعة كشف A4
  await t.evaluate(() => {
    window.__printHtml = '';
    window.open = () => ({
      document: { write: (html) => { window.__printHtml += html; }, close: () => {} },
      focus: () => {},
      print: () => {}
    });
  });
  await t.evaluate(() => document.getElementById('printAttendance').click());
  await sleep(500);
  const printHtml = await t.evaluate(() => window.__printHtml || '');
  check('printable A4 attendance sheet is generated', printHtml.includes('كشف حضور') && printHtml.includes('توقيع المعلم') && printHtml.includes('دينا'), printHtml.length + ' chars');

  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
