// اختبار إدراج جدول على السبورة ووصوله للطالب
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  const answers = ['4', '5'];
  t.on('dialog', async (d) => { await d.accept(answers.shift() || '3'); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const bs = await launch({ width: 390, height: 844 });
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1400);

  await t.evaluate(() => document.getElementById('insertTableBtn').click());
  await sleep(1200);
  const tbl = await s.evaluate(() => board.items.find((i) => i.kind === 'table'));
  check('الجدول وصل للطالب', Boolean(tbl), JSON.stringify(tbl && { rows: tbl.rows, cols: tbl.cols }));
  check('الجدول بالصفوف والأعمدة الصح', Boolean(tbl && tbl.rows === 4 && tbl.cols === 5), tbl && (tbl.rows + 'x' + tbl.cols));
  const ink = await s.evaluate(() => {
    const c = document.getElementById('board'); const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 200) n++;
    return n;
  });
  check('الجدول مرسوم فعلًا على كانفس الطالب', ink > 500, 'ink=' + ink);
  await bt.close(); await bs.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
