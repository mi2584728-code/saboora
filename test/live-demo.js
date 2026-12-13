// ديمو حي بمتصفحين (بند ١٨٩): المعلم والطالب جنب بعض في نفس اللحظة
// بيفتح صفحتين، الطالب يدخل، المعلم يرسم ويسأل سؤال، الطالب يجاوب،
// وبعدين بياخد صورة لكل صفحة ويلزقهم جنب بعض في صورة واحدة.
const puppeteer = require('puppeteer-core');
const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const OUT = process.env.OUT || '/downloads/live-demo-two-browsers.png';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 860 }
  });

  const teacher = await browser.newPage();
  await teacher.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  await teacher.evaluate(() => { const cb = document.getElementById('allowDraw'); if (!cb.checked) cb.click(); });

  const student = await browser.newPage();
  await student.setViewport({ width: 420, height: 860 });
  await student.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('طالب الديمو'), { waitUntil: 'networkidle2' });
  await sleep(1400);

  // المعلم يرسم على السبورة
  await teacher.evaluate(() => {
    const c = document.querySelector('canvas');
    c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ clientX: r.x + r.width * x, clientY: r.y + r.height * y, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true });
    board.setTool('pen');
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.2, 0.3)));
    for (let i = 1; i <= 12; i += 1) {
      c.dispatchEvent(new PointerEvent('pointermove', at(0.2 + i * 0.03, 0.3 + Math.sin(i / 2) * 0.05)));
    }
    c.dispatchEvent(new PointerEvent('pointerup', at(0.56, 0.3)));
  });
  await sleep(900);

  // سؤال سريع والطالب يجاوب
  await teacher.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '٢ × ٣ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '٦'; o[1].value = '٥'; o[2].value = '٤'; o[3].value = '٧';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1500);
  await student.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab')].find((b) => /الكويز/.test(b.textContent));
    if (tab) tab.click();
    document.querySelectorAll('#quizOptions button')[0].click();
  });
  await sleep(900);
  await teacher.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1200);

  await teacher.evaluate(() => { const el = document.getElementById('liveResults'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await teacher.screenshot({ path: '/tmp/demo-teacher.png' });
  await student.evaluate(() => { const el = document.getElementById('quizQuestion'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await student.screenshot({ path: '/tmp/demo-student.png' });
  // نلزق الصورتين جنب بعض
  execSync(`python3 - <<'PY'
from PIL import Image
a = Image.open('/tmp/demo-teacher.png'); b = Image.open('/tmp/demo-student.png')
h = max(a.height, b.height)
out = Image.new('RGB', (a.width + b.width + 16, h), (15, 23, 42))
out.paste(a, (0, 0)); out.paste(b, (a.width + 16, 0))
out.save('${OUT}')
print('saved', out.size)
PY`, { stdio: 'inherit' });

  await browser.close();
  console.log('demo room', code, '->', OUT);
})();
