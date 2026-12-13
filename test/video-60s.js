// فيديو ٦٠ ثانية للحصة (بند ١٩٧): بنلتقط شاشات حقيقية من الموقع الحي
// + كروت شرح بالعربي، وبعدين ffmpeg بيعمل الفيديو.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const FRAMES = '/tmp/video-frames';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(FRAMES, { recursive: true });

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 720 }
  });

  // 1) كروت الشرح بالعربي (بتترندر في المتصفح فالتشكيل مظبوط)
  const slides = await browser.newPage();
  await slides.setViewport({ width: 1280, height: 720 });
  await slides.goto('file:///downloads/slides.html', { waitUntil: 'load' });
  for (let i = 0; i < 7; i += 1) {
    await slides.evaluate((n) => window.showSlide(n), i);
    await sleep(250);
    await slides.screenshot({ path: FRAMES + '/slide-' + i + '.png' });
  }

  // 2) شاشات حقيقية من الموقع
  const teacher = await browser.newPage();
  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1400);
  await teacher.evaluate(() => { const cb = document.getElementById('allowDraw'); if (cb && !cb.checked) cb.click(); });

  const student = await browser.newPage();
  await student.setViewport({ width: 420, height: 720 });
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب الديمو'), { waitUntil: 'networkidle2' });
  await sleep(1500);

  // رسم على السبورة
  await teacher.evaluate(() => {
    const c = document.querySelector('canvas');
    c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ clientX: r.x + r.width * x, clientY: r.y + r.height * y, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true });
    board.setTool('pen');
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.15, 0.35)));
    for (let i = 1; i <= 20; i += 1) c.dispatchEvent(new PointerEvent('pointermove', at(0.15 + i * 0.03, 0.35 + Math.sin(i / 3) * 0.08)));
    c.dispatchEvent(new PointerEvent('pointerup', at(0.75, 0.35)));
    // شكل هندسي كمان
    board.setTool('rect');
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.3, 0.55)));
    c.dispatchEvent(new PointerEvent('pointermove', at(0.5, 0.75)));
    c.dispatchEvent(new PointerEvent('pointerup', at(0.5, 0.75)));
  });
  await sleep(1000);
  await teacher.screenshot({ path: FRAMES + '/live-board-teacher.png' });
  await student.evaluate(() => { const c = document.querySelector('canvas'); if (c) c.scrollIntoView({ block: 'center' }); });
  await sleep(500);
  await student.screenshot({ path: FRAMES + '/live-board-student.png' });

  // سؤال + إجابة + كشف
  await teacher.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'احسب: x^2 + \\frac{1}{2} لما x = ٢';
    const o = document.querySelectorAll('.opt');
    o[0].value = '4.5'; o[1].value = '3.5'; o[2].value = '2'; o[3].value = '5';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1600);
  await student.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab')].find((b) => /الكويز/.test(b.textContent));
    if (tab) tab.click();
    document.querySelectorAll('#quizOptions button')[0].click();
  });
  await sleep(900);
  await student.evaluate(() => { const el = document.getElementById('quizQuestion'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await student.screenshot({ path: FRAMES + '/live-quiz-student.png' });

  await teacher.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);
  await teacher.evaluate(() => { const el = document.getElementById('liveResults'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await teacher.screenshot({ path: FRAMES + '/live-results-teacher.png' });

  // تقرير الحصة
  await teacher.evaluate(() => { const el = document.getElementById('printAttendance'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await teacher.screenshot({ path: FRAMES + '/live-report-teacher.png' });

  await browser.close();
  console.log('frames ready in', FRAMES, 'room', code);
})();
