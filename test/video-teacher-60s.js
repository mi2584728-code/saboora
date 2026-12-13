// فيديو شرح ٦٠ ثانية للمعلم (بند ٤٥٦)
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'https://saboora.onrender.com';
const FRAMES = '/tmp/video-teacher-frames';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(FRAMES, { recursive: true });

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 720 }
  });

  const slides = await browser.newPage();
  await slides.setViewport({ width: 1280, height: 720 });
  await slides.goto('file:///downloads/slides-teacher.html', { waitUntil: 'load' });
  for (let i = 0; i < 7; i += 1) {
    await slides.evaluate((n) => window.showSlide(n), i);
    await sleep(250);
    await slides.screenshot({ path: FRAMES + '/slide-' + i + '.png' });
  }

  const t = await browser.newPage();
  await t.setViewport({ width: 1280, height: 720 });
  await t.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await t.screenshot({ path: FRAMES + '/home.png' });

  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1400);
  await t.evaluate(() => { const cb = document.getElementById('allowDraw'); if (cb && !cb.checked) cb.click(); });

  // طالب يدخل عشان الأرقام تبان
  const s = await browser.newPage();
  await s.setViewport({ width: 420, height: 720 });
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب الديمو'), { waitUntil: 'networkidle2' });
  await sleep(1400);

  await t.evaluate(() => {
    const c = document.querySelector('canvas');
    c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ clientX: r.x + r.width * x, clientY: r.y + r.height * y, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true });
    board.setTool('pen');
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.18, 0.3)));
    for (let i = 1; i <= 16; i += 1) c.dispatchEvent(new PointerEvent('pointermove', at(0.18 + i * 0.03, 0.3 + Math.sin(i / 3) * 0.06)));
    c.dispatchEvent(new PointerEvent('pointerup', at(0.66, 0.3)));
  });
  await sleep(900);
  await t.evaluate(() => { const el = document.querySelector('canvas'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await t.screenshot({ path: FRAMES + '/board.png' });

  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = 'احسب: ٣ × ٤ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '١٢'; o[1].value = '١٠'; o[2].value = '٩'; o[3].value = '١٤';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1400);
  await s.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab')].find((b) => /الكويز/.test(b.textContent));
    if (tab) tab.click();
    document.querySelectorAll('#quizOptions button')[0].click();
  });
  await sleep(800);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);
  await t.evaluate(() => { const el = document.getElementById('liveResults'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await t.screenshot({ path: FRAMES + '/results.png' });

  await t.evaluate(() => { const el = document.getElementById('printAttendance'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await t.screenshot({ path: FRAMES + '/report.png' });

  await browser.close();
  console.log('teacher frames ready in', FRAMES);
})();
