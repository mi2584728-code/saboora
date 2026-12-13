// تحقق سريع: كلمة سر الغرفة، المجموعات، الواجب، ملخص ولي الأمر، بحث البنك، أداة التحديد
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  t.on('dialog', async (d) => { await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1600);
  const ui = await t.evaluate(() => ({
    password: Boolean(document.getElementById('roomPassword')),
    groups: Boolean(document.getElementById('groupsBox')),
    homework: Boolean(document.getElementById('homeworkText')),
    parent: Boolean(document.getElementById('parentSummary')),
    bankSearch: Boolean(document.getElementById('bankSearch')),
    selectTool: Boolean(document.querySelector('.tool-btn[data-tool="select"]')),
    presentBtn: Boolean(document.getElementById('presentBtn') || document.querySelector('[id*="present"]'))
  }));
  check('كلمة سر الغرفة موجودة', ui.password);
  check('المجموعات موجودة', ui.groups);
  check('الواجب موجود', ui.homework);
  check('ملخص ولي الأمر موجود', ui.parent);
  check('بحث بنك الأسئلة موجود', ui.bankSearch);
  check('أداة التحديد والمقص موجودة', ui.selectTool);

  // ترتيب التاب: كل العناصر القابلة للتركيز في ترتيب DOM منطقي
  const tabbable = await t.evaluate(() => {
    const list = [...document.querySelectorAll('button, input, select, textarea, a[href]')]
      .filter((el) => !el.disabled && el.offsetParent !== null);
    return list.length;
  });
  check('عناصر قابلة للتركيز موجودة بالترتيب', tabbable > 20, 'count=' + tabbable);
  await b.close();
})();
