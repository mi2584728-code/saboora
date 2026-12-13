// اختبار بند ٢٣٦: كويز بين الفرق — الفرق بتتقسم، النقط بتتجمع لكل فريق، والترتيب بيظهر
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const launch = () => puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844 }
});

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1200);
  // عدد المجموعات في الاختبار = ٢
  await t.evaluate(() => { window.prompt = () => '2'; });

  const students = [];
  for (const name of ['سلمى', 'يوسف', 'نور']) {
    const b = await launch();
    const p = await b.newPage();
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2' });
    await sleep(1100);
    students.push({ b, p, name });
  }

  await t.evaluate(() => { document.getElementById('teamQuiz').checked = true; document.getElementById('makeGroups').click(); });
  await sleep(1200);

  const groupsText = await t.evaluate(() => document.getElementById('groupsBox').textContent);
  check('الفرق اتقسمت وظهرت للمعلم', /فريق 1/.test(groupsText) && /فريق 2/.test(groupsText), groupsText.slice(0, 80));

  const badges = [];
  for (const st of students) {
    badges.push(await st.p.evaluate(() => {
      const el = document.getElementById('teamBadge');
      return el && !el.hidden ? el.textContent : '';
    }));
  }
  check('كل طالب عارف فريقه', badges.every((b) => /أنت في فريق/.test(b)), JSON.stringify(badges));
  const teamNames = new Set(badges.map((b) => (b.match(/فريق \d/) || [''])[0]).filter(Boolean));
  check('الطلاب اتوزعوا على فريقين', teamNames.size === 2, JSON.stringify([...teamNames]));

  // سؤال أول: الكل يجاوب صح
  const ask = async (label) => {
    await t.evaluate(() => {
      document.querySelector('.tab[data-panel="quizPanel"]').click();
      document.getElementById('qText').value = '١ + ١ = ؟';
      const o = document.querySelectorAll('.opt');
      o[0].value = '٢'; o[1].value = '٣'; o[2].value = '٤'; o[3].value = '٥';
      document.getElementById('correctIndex').value = '0';
      document.getElementById('startQuiz').click();
    });
    await sleep(1400);
    for (const st of students) {
      await st.p.evaluate(() => { document.querySelectorAll('#quizOptions button')[0].click(); });
    }
    await sleep(900);
    await t.evaluate(() => { const b = document.getElementById('revealQuiz'); if (b) b.click(); });
    await sleep(1300);
  };

  await ask('سؤال ١');
  const afterFirst = await t.evaluate(() => {
    const box = document.getElementById('teamBox');
    return { shown: box && !box.hidden, text: box ? box.textContent : '' };
  });
  check('ترتيب الفرق ظهر للمعلم بعد الكشف', afterFirst.shown === true && /ترتيب الفرق/.test(afterFirst.text), afterFirst.text.slice(0, 90));
  const totals1 = (afterFirst.text.match(/— (\d+) صح/g) || []).map((x) => Number(x.replace(/\D/g, '')));
  check('مجموع الفريق = عدد إجاباته الصح', totals1.length === 2 && totals1.reduce((a, b) => a + b, 0) === 3, JSON.stringify(totals1));

  const studentView = await students[0].p.evaluate(() => {
    const fb = document.getElementById('teamScores');
    return fb && !fb.hidden ? fb.textContent : '';
  });
  check('الطالب شايف ترتيب الفرق بعد الكشف', /ترتيب الفرق/.test(studentView), studentView.slice(0, 80));

  // سؤال تاني: المجاميع بتزيد
  await t.evaluate(() => { document.getElementById('endQuiz').click(); });
  await sleep(900);
  await ask('سؤال ٢');
  const afterSecond = await t.evaluate(() => document.getElementById('teamBox').textContent);
  const totals2 = (afterSecond.match(/— (\d+) صح/g) || []).map((x) => Number(x.replace(/\D/g, '')));
  check('المجاميع بتتراكم عبر الأسئلة', totals2.length === 2 && totals2.reduce((a, b) => a + b, 0) === 6, JSON.stringify(totals2));

  await t.evaluate(() => { const box = document.getElementById('teamBox'); if (box) box.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await t.screenshot({ path: '/downloads/team-quiz-teacher.png' });
  await students[0].p.evaluate(() => { const box = document.getElementById('teamScores'); if (box) box.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await students[0].p.screenshot({ path: '/downloads/team-quiz-student.png' });
  for (const st of students) await st.b.close();
  await bt.close();
})();
