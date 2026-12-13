// اختبار لوحة المركز: إنشاء مركز، انضمام بكود الدعوة، أدوار، أرقام المعلمين، وفتح حصة من المركز
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (label, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' :: ' + extra : ''));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 900 }
  });

  // ---------- (١٢ و١٣) إنشاء مركز + كود دعوة ----------
  const centreName = 'مركز اختبار ' + Math.floor(Math.random() * 1000);
  const created = await (await fetch(BASE + '/api/centre', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: centreName, adminName: 'مدير الاختبار' })
  })).json();
  check('المركز اتعمل بكود دعوة', Boolean(created.centre && created.centre.inviteCode), JSON.stringify(created.centre || {}));
  check('المدير أخد توكن ودور admin', Boolean(created.token) && created.role === 'admin', created.role);

  // ---------- انضمام معلم ومساعد ----------
  const teacher = await (await fetch(BASE + '/api/centre/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviteCode: created.centre.inviteCode, name: 'معلم أول', role: 'teacher' })
  })).json();
  const assistant = await (await fetch(BASE + '/api/centre/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviteCode: created.centre.inviteCode, name: 'مساعد أول', role: 'assistant' })
  })).json();
  check('المعلم انضم بكود الدعوة', teacher.role === 'teacher' && Boolean(teacher.token), teacher.role);
  check('المساعد انضم بكود الدعوة', assistant.role === 'assistant' && Boolean(assistant.token), assistant.role);

  const wrong = await fetch(BASE + '/api/centre/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviteCode: 'ZZZZZZ', name: 'حد', role: 'teacher' })
  });
  check('كود دعوة غلط بيترفض', wrong.status === 404, String(wrong.status));

  // ---------- المعلم بيفتح حصة من المركز ----------
  const room = await (await fetch(BASE + '/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ centreToken: teacher.token })
  })).json();
  check('الحصة اتفتحت من المركز', Boolean(room.code), room.code);

  // ---------- اللوحة: المدير بيشوف الكل ----------
  const dash = await (await fetch(BASE + '/api/centre/dashboard?token=' + created.token)).json();
  check('لوحة المدير فيها ٣ أعضاء', dash.rows && dash.rows.length === 3, String(dash.rows && dash.rows.length));
  const teacherRow = (dash.rows || []).find((row) => row.name === 'معلم أول');
  check('عدد حصص المعلم اتسجل', teacherRow && teacherRow.sessions === 1, JSON.stringify(teacherRow || {}));
  check('إجمالي المركز ظاهر', dash.totals && dash.totals.sessions === 1, JSON.stringify(dash.totals || {}));

  // ---------- المعلم بيشوف سطره بس ----------
  const teacherDash = await (await fetch(BASE + '/api/centre/dashboard?token=' + teacher.token)).json();
  check('المعلم بيشوف سطره هو بس', teacherDash.rows && teacherDash.rows.length === 1, String(teacherDash.rows && teacherDash.rows.length));

  // ---------- توكن غلط بيترفض ----------
  const denied = await fetch(BASE + '/api/centre/dashboard?token=wrong');
  check('توكن غلط بيترفض', denied.status === 401, String(denied.status));

  // ---------- الصفحة نفسها ----------
  const page = await browser.newPage();
  await page.goto(BASE + '/centre.html', { waitUntil: 'networkidle2' });
  await sleep(600);
  const ui = await page.evaluate(() => ({
    create: !document.getElementById('createCard').hidden,
    join: !document.getElementById('joinCard').hidden,
    roles: document.getElementById('memberRole').options.length,
    permLines: document.querySelectorAll('#joinCard .small div').length
  }));
  check('صفحة المركز فيها إنشاء وانضمام', ui.create && ui.join, JSON.stringify(ui));
  check('فيها دورين للانضمام (معلم/مساعد)', ui.roles === 2, String(ui.roles));
  check('جنب الأدوار شرح صلاحيات', ui.permLines >= 3, String(ui.permLines));

  // دخول كمدير في الصفحة وعرض اللوحة
  await page.evaluate((data) => {
    localStorage.setItem('centreSession', JSON.stringify(data));
    location.reload();
  }, { token: created.token, role: 'admin', name: 'مدير الاختبار', centreName, inviteCode: created.centre.inviteCode });
  await sleep(2500);
  const dashUi = await page.evaluate(() => ({
    visible: !document.getElementById('dashCard').hidden,
    invite: document.getElementById('inviteShown').textContent,
    rows: document.getElementById('rowsBox').textContent,
    totals: document.getElementById('totalsBox').textContent
  }));
  check('لوحة المركز ظاهرة بعد الدخول', dashUi.visible === true, String(dashUi.visible));
  check('كود الدعوة معروض للمدير', dashUi.invite.length >= 6, dashUi.invite);
  check('اللوحة فيها أسماء المعلمين', /معلم أول/.test(dashUi.rows), dashUi.rows.slice(0, 80));
  check('اللوحة فيها إجمالي الحصص', /حصة/.test(dashUi.totals), dashUi.totals.slice(0, 80));

  await browser.close();
})();
