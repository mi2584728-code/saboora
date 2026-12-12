// اختبار: دردشة الغرفة + خطة الحصة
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
  await sleep(1300);
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // ١) الطالب يبعت سؤال، المعلم يشوفه
  await s.evaluate(() => {
    document.getElementById('chatInput').value = 'ممكن توضيح المسألة التانية؟';
    document.getElementById('chatSend').click();
  });
  await sleep(800);
  const teacherChat = await t.evaluate(() => document.getElementById('chatList').textContent);
  check('رسالة الطالب وصلت للمعلم', teacherChat.includes('توضيح المسألة'), teacherChat.slice(0, 60));

  // ٢) المعلم يرد، الطالب يشوف
  await t.evaluate(() => {
    document.getElementById('chatInput').value = 'أكيد، هشرحها تاني';
    document.getElementById('chatSend').click();
  });
  await sleep(800);
  const studentChat = await s.evaluate(() => document.getElementById('chatList').textContent);
  check('رد المعلم وصل للطالب', studentChat.includes('هشرحها تاني'), studentChat.slice(0, 60));
  check('رد المعلم مكتوب باسم المعلم', studentChat.includes('المعلم:'), studentChat.slice(0, 40));

  // ٣) خطة الحصة: علامة الخطوة بتتحفظ
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.querySelector('.plan-step[data-step="1"]').click();
  });
  await sleep(400);
  await t.reload({ waitUntil: 'networkidle2' });
  await sleep(1200);
  const saved = await t.evaluate(() => document.querySelector('.plan-step[data-step="1"]').checked);
  check('علامة خطة الحصة محفوظة بعد إعادة التحميل', saved);

  // ٤) زر «روح للكويز» بينقل التبويب
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.querySelector('[data-goto="quizPanel"]').click();
  });
  await sleep(400);
  const activePanel = await t.evaluate(() => document.querySelector('.panel.active').id);
  check('زر خطة الحصة ينقل للتبويب الصح', activePanel === 'quizPanel', activePanel);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
