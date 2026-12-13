// اختبار الدفعة: ٤٢٤ سرعة الإجابة، ٤٣٢ «هل وصلت الفكرة؟»، ٤٣٣ نسبة آخر ٣ أسئلة، ٤٣٤ تنبيه <٥٠٪، ٤٣٦ واجب من السؤال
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

  // ٣ طلاب
  const students = [];
  for (const name of ['أحمد', 'بسمة', 'تامر']) {
    const b = await launch();
    const p = await b.newPage();
    await p.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent(name), { waitUntil: 'networkidle2' });
    await sleep(1000);
    students.push({ b, p, name });
  }

  // سؤال: واحد صح واتنين غلط (عشان التنبيه يظهر)
  await t.evaluate(() => {
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('qText').value = '٣ + ٤ = ؟';
    const o = document.querySelectorAll('.opt');
    o[0].value = '٧'; o[1].value = '٦'; o[2].value = '٨'; o[3].value = '٥';
    document.getElementById('correctIndex').value = '0';
    document.getElementById('startQuiz').click();
  });
  await sleep(1500);
  await students[0].p.evaluate(() => document.querySelectorAll('#quizOptions button')[0].click());
  await sleep(700);
  await students[1].p.evaluate(() => document.querySelectorAll('#quizOptions button')[1].click());
  await students[2].p.evaluate(() => document.querySelectorAll('#quizOptions button')[1].click());
  await sleep(900);
  await t.evaluate(() => document.getElementById('revealQuiz').click());
  await sleep(1400);

  // ٤٢٤: الزمن في التفصيل + زر الترتيب
  const detail = await t.evaluate(() => {
    const box = document.getElementById('detailBox');
    return { text: box.textContent, hasSort: Boolean(document.getElementById('sortBySpeed')) };
  });
  check('تفصيل الإجابات فيه الزمن بالثواني', /\d+\.\dث|\d+ث/.test(detail.text), detail.text.slice(0, 80));
  check('فيه زر ترتيب حسب سرعة الإجابة', detail.hasSort === true, String(detail.hasSort));
  const sorted = await t.evaluate(() => {
    document.getElementById('sortBySpeed').click();
    const rows = [...document.querySelectorAll('#detailBox .attendee')].map((r) => r.textContent);
    return { rows, label: document.getElementById('sortBySpeed').textContent };
  });
  check('الترتيب حسب السرعة بيشتغل', /الأسرع/.test(sorted.label) && sorted.rows.length === 3, sorted.label + ' | ' + sorted.rows.join(' / ').slice(0, 90));

  // ٤٣٤: تنبيه لو النسبة أقل من ٥٠٪ (١ من ٣ = ٣٣٪)
  const alert = await t.evaluate(() => {
    const box = document.getElementById('lowScoreAlert');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('تنبيه النسبة الضعيفة ظهر', alert.hidden === false && /أقل من نص الفصل/.test(alert.text), alert.text.slice(0, 70));

  // ٤٣٣: نسبة الفهم في آخر ٣ أسئلة
  const lastThree = await t.evaluate(() => {
    const box = document.getElementById('lastThreeBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('إحصائية آخر ٣ أسئلة ظاهرة', lastThree.hidden === false && /نسبة الفهم/.test(lastThree.text), lastThree.text.slice(0, 80));

  // ٤٣٦: واجب من السؤال
  await t.evaluate(() => document.getElementById('homeworkFromQuiz').click());
  await sleep(1200);
  const hw = await students[0].p.evaluate(() => {
    const card = document.getElementById('homeworkCard');
    const box = document.getElementById('homeworkText');
    return { hidden: card.hidden, text: box.textContent };
  });
  check('الواجب من السؤال وصل للطالب', hw && /٣ \+ ٤|راجع السؤال/.test(hw.text), JSON.stringify(hw).slice(0, 120));

  // ٤٣٢: هل وصلت الفكرة؟
  await t.evaluate(() => document.getElementById('checkUnderstanding').click());
  await sleep(1200);
  const shown = await students[0].p.evaluate(() => {
    const box = document.getElementById('understandingBox');
    return { visible: box && !box.hidden };
  });
  check('سؤال «هل وصلت الفكرة؟» وصل للطالب', shown.visible === true, JSON.stringify(shown));

  await students[0].p.evaluate(() => document.getElementById('understoodYes').click());
  await students[1].p.evaluate(() => document.getElementById('understoodYes').click());
  await students[2].p.evaluate(() => document.getElementById('understoodNo').click());
  await sleep(1300);
  const counts = await t.evaluate(() => {
    const box = document.getElementById('understandingBox');
    return { hidden: box.hidden, text: box.textContent };
  });
  check('عدّاد نعم/لا وصل للمعلم', counts.hidden === false && /نعم: 2/.test(counts.text) && /لا: 1/.test(counts.text), counts.text.slice(0, 80));
  check('نسبة الفهم محسوبة صح', /67٪/.test(counts.text), counts.text.slice(0, 90));

  for (const st of students) await st.b.close();
  await bt.close();
})();
