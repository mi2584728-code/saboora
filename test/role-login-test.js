// اختبار أزرار الأدوار في صفحة الدخول (ديمو): كل زرار بيدخّل فعلًا على الشاشة الصح
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });

  // ---------- الصفحة الرئيسية فيها الأزرار والصلاحيات ----------
  const home = await b.newPage();
  await home.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await sleep(800);
  const roles = await home.evaluate(() => {
    const ids = ['roleTeacher', 'roleStudent', 'roleListener'];
    const card = document.getElementById('rolesCard');
    return {
      buttons: ids.map((id) => (document.getElementById(id) || {}).textContent || null),
      text: card ? card.textContent : ''
    };
  });
  check('فيها ٣ أزرار أدوار', roles.buttons.every(Boolean), JSON.stringify(roles.buttons));
  check('جنب الأزرار شرح صلاحيات كل دور', /معلم:/.test(roles.text) && /طالب:/.test(roles.text) && /مستمع:/.test(roles.text), roles.text.slice(0, 80));

  // ---------- زرار المعلم ----------
  const teacherPage = await b.newPage();
  await teacherPage.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await Promise.all([
    teacherPage.waitForNavigation({ waitUntil: 'networkidle2' }),
    teacherPage.evaluate(() => document.getElementById('roleTeacher').click())
  ]);
  // نستنى لحد ما السبورة توصل (السيرفر المجاني بيعمل إقلاع بارد أحيانًا)
  for (let i = 0; i < 12; i++) {
    const items = await teacherPage.evaluate(() => (window.board ? board.items.length : 0));
    if (items >= 2) break;
    await sleep(700);
  }
  const teacherView = await teacherPage.evaluate(() => ({
    url: location.pathname + location.search,
    hasBoard: Boolean(document.getElementById('board')),
    hasQuiz: Boolean(document.querySelector('.tab[data-panel="quizPanel"]')),
    hasAttendance: Boolean(document.querySelector('.tab[data-panel="attendPanel"]')),
    title: (document.querySelector('header') || {}).textContent || '',
    strokes: window.board ? board.items.length : -1
  }));
  check('زرار المعلم بيدخل صفحة المعلم', /teacher\.html/.test(teacherView.url) && teacherView.hasBoard, JSON.stringify(teacherView.url));
  check('شاشة المعلم فيها كويز وحضور', teacherView.hasQuiz && teacherView.hasAttendance, String(teacherView.hasQuiz && teacherView.hasAttendance));
  check('غرفة الديمو فيها سبورة جاهزة', teacherView.strokes >= 2, String(teacherView.strokes));

  // ---------- زرار الطالب ----------
  const studentPage = await b.newPage();
  await studentPage.setViewport({ width: 390, height: 844 });
  await studentPage.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await Promise.all([
    studentPage.waitForNavigation({ waitUntil: 'networkidle2' }),
    studentPage.evaluate(() => document.getElementById('roleStudent').click())
  ]);
  await sleep(1800);
  const studentView = await studentPage.evaluate(() => ({
    url: location.pathname + location.search,
    name: (document.getElementById('studentName') || {}).textContent || '',
    hasBoard: Boolean(document.getElementById('board')),
    strokes: window.board ? board.items.length : -1,
    roleBar: Boolean(document.getElementById('roleBar')) && !document.getElementById('roleBar').hidden
  }));
  check('زرار الطالب بيدخل صفحة الطالب باسم ديمو', /student\.html/.test(studentView.url) && /طالب ديمو/.test(studentView.name), studentView.name);
  check('الطالب شايف سبورة الديمو', studentView.hasBoard && studentView.strokes >= 2, String(studentView.strokes));
  check('الطالب العادي مش مستمع', studentView.roleBar === false, String(studentView.roleBar));

  // ---------- زرار المستمع ----------
  const listenerPage = await b.newPage();
  await listenerPage.setViewport({ width: 390, height: 844 });
  await listenerPage.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await Promise.all([
    listenerPage.waitForNavigation({ waitUntil: 'networkidle2' }),
    listenerPage.evaluate(() => document.getElementById('roleListener').click())
  ]);
  await sleep(1800);
  const listenerView = await listenerPage.evaluate(() => ({
    url: location.pathname + location.search,
    name: (document.getElementById('studentName') || {}).textContent || '',
    roleBar: document.getElementById('roleBar') ? !document.getElementById('roleBar').hidden : false,
    canDraw: window.board ? board.canDraw() : null
  }));
  check('زرار المستمع بيدخل باسم مستمع', /student\.html/.test(listenerView.url) && /مستمع/.test(listenerView.name), listenerView.name);
  check('المستمع شايف شريط «أنت مستمع»', listenerView.roleBar === true, String(listenerView.roleBar));
  check('المستمع مش قادر يرسم', listenerView.canDraw === false, String(listenerView.canDraw));

  await b.close();
})();
