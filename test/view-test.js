// اختبار تكبير السبورة للطالب وملء الشاشة وحفظ الصورة، وحفظ إعدادات القلم للمعلم
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3300';
const results = [];
const check = (l, ok, extra) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  const s = await b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('يوسف'), { waitUntil: 'networkidle2' });
  await sleep(1200);

  const w1 = await s.$eval('#board', (el) => Math.round(el.getBoundingClientRect().width));
  await s.click('#zoomIn');
  await sleep(600);
  const w2 = await s.$eval('#board', (el) => Math.round(el.getBoundingClientRect().width));
  check('zoom enlarges the board for the student', w2 > w1, w1 + ' -> ' + w2);
  await s.click('#zoomOut');
  await sleep(500);
  const w3 = await s.$eval('#board', (el) => Math.round(el.getBoundingClientRect().width));
  check('zoom out returns to normal', w3 === w1, w1 + ' -> ' + w3);

  const png = await s.evaluate(() => board.toPng().slice(0, 22));
  check('student can save the board as an image', png.startsWith('data:image/png'), png);

  // حفظ إعدادات القلم
  const t = await b.newPage();
  await t.setViewport({ width: 1280, height: 900 });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(900);
  await t.click('.swatch[data-color="#dc2626"]');
  await t.click('.tool-btn[data-size="10"]');
  await sleep(300);
  await t.reload({ waitUntil: 'networkidle2' });
  await sleep(1200);
  const restored = await t.evaluate(() => ({ color: board.color, size: board.size }));
  check('pen colour and width are remembered on the device', restored.color === '#dc2626' && restored.size === 10, JSON.stringify(restored));

  await b.close();
  const failed = results.filter((r) => !r).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' view checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(1); });
