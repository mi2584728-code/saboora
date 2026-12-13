// اختبار: مؤشر الليزر — بيبان عند الطالب من غير ما يرسم على السبورة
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
  await sleep(1600);
  const s1b = await launch({ width: 390, height: 844 });
  const s = await s1b.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1600);

  const before = await s.evaluate(() => board.items.length);
  const laser = await t.evaluate(() => {
    board.setTool('laser');
    board.onCursor(0.4, 0.5, true);
    return { tool: board.tool, laser: board.laser };
  });
  await sleep(900);
  const atStudent = await s.evaluate(() => {
    const cursor = [...board.remoteCursors.values()][0];
    return { cursor, items: board.items.length };
  });
  check('الليزر بيتبعت للطالب من غير رسم', Boolean(atStudent.cursor) && atStudent.cursor.laser === true && atStudent.items === before,
    JSON.stringify(atStudent).slice(0, 120));

  await bt.close(); await s1b.close();
})();
