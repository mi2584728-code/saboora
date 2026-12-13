// اختبار: استرجاع غرفة من الأرشيف (غرفة جديدة بأسئلة وملاحظات الحصة القديمة)
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await launch({ width: 1280, height: 900 });
  const t = await bt.newPage();
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);

  // سؤال + إجابة + كشف + ملاحظات، وبعدين نحفظ الحصة
  const sb = await launch({ width: 390, height: 844 });
  const s = await sb.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سارة'), { waitUntil: 'networkidle2' });
  await sleep(1400);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '٤ + ٤ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '٨'; o[1].value = '٩'; o[2].value = '١٠'; o[3].value = '١١';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1300);
  await s.evaluate(() => document.querySelectorAll('#quizOptions .option')[0].click());
  await sleep(600);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(800);
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="attendPanel"]').click();
    document.getElementById('teacherNotes').value = 'مراجعة الجمع';
    document.getElementById('saveSession').click();
  });
  await sleep(700);

  // نضغط زر الاسترجاع
  const newPagePromise = new Promise((resolve) => {
    const onTarget = async (target) => {
      if (target.type() !== 'page') return;
      const page = await target.page();
      if (!page) return;
      bt.off('targetcreated', onTarget);
      resolve(page);
    };
    bt.on('targetcreated', onTarget);
  });
  await t.evaluate(() => document.querySelector('[data-restore]').click());
  const newPage = await newPagePromise;
  await newPage.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {});
  await sleep(2000);

  const newUrl = newPage.url();
  const newCode = new URL(newUrl).searchParams.get('code');
  check('اتفتحت غرفة جديدة بكود مختلف', Boolean(newCode) && newCode !== code, newCode + ' vs ' + code);

  const restored = await newPage.evaluate(() => ({
    queue: document.querySelectorAll('#queueList li').length,
    notes: document.getElementById('teacherNotes').value
  }));
  check('أسئلة الحصة القديمة اتحمّلت في الطابور', restored.queue >= 1, 'queue=' + restored.queue);
  check('ملاحظات الحصة القديمة رجعت', restored.notes.includes('مراجعة الجمع'), restored.notes);

  await bt.close(); await sb.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
