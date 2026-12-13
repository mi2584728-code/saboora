// اختبار: تصنيف بنك الأسئلة بمادة/درس + سحب سؤال عشوائي من التصنيف
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
async function launch(v) { return puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: v }); }

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await launch({ width: 1280, height: 900 });
  const t = await b.newPage();
  t.on('dialog', async (d) => { console.log('DIALOG', d.message()); await d.accept(); });
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1500);

  // بنحط بنك فيه مادتين
  await t.evaluate(() => {
    localStorage.setItem('questionBank', JSON.stringify([
      { text: 'ما المبتدأ؟', kind: 'mcq', options: ['اسم مرفوع', 'فعل', 'حرف'], correct: 0, subject: 'نحو', lesson: 'المبتدأ والخبر' },
      { text: 'ما الخبر؟', kind: 'mcq', options: ['اسم مرفوع', 'فعل'], correct: 0, subject: 'نحو', lesson: 'المبتدأ والخبر' },
      { text: 'عاصمة مصر؟', kind: 'mcq', options: ['القاهرة', 'الجيزة'], correct: 0, subject: 'جغرافيا', lesson: 'مصر' }
    ]));
    renderBank();
  });
  await sleep(500);

  const subjects = await t.evaluate(() => [...document.querySelectorAll('#bankSubjectFilter option')].map((o) => o.value));
  check('الفلتر فيه المواد', subjects.includes('نحو') && subjects.includes('جغرافيا'), JSON.stringify(subjects));

  await t.evaluate(() => {
    const f = document.getElementById('bankSubjectFilter');
    f.value = 'نحو';
    f.dispatchEvent(new Event('change'));
  });
  await sleep(400);
  const rows = await t.evaluate(() => document.querySelectorAll('#bankList .attendee').length);
  check('الفلتر بيعرض أسئلة المادة بس', rows === 2, 'rows=' + rows);

  // سؤال عشوائي من التصنيف
  await t.evaluate(() => document.getElementById('randomBank').click());
  await sleep(500);
  const loaded = await t.evaluate(() => ({
    text: document.getElementById('qText').value,
    subject: document.getElementById('bankSubject').value
  }));
  check('السؤال العشوائي من نفس المادة اتحمّل في الفورم', loaded.subject === 'نحو' && /المبتدأ|الخبر/.test(loaded.text), JSON.stringify(loaded));

  // حفظ سؤال جديد بتصنيف
  await t.evaluate(() => {
    document.getElementById('bankSubject').value = 'نحو';
    document.getElementById('bankLesson').value = 'الفاعل';
    document.querySelector('.tab[data-panel="quizPanel"]').click();
    document.getElementById('quizKind').value = 'mcq';
    document.getElementById('quizKind').dispatchEvent(new Event('change'));
    document.getElementById('qText').value = 'من هو الفاعل؟';
    const opts = document.querySelectorAll('.opt');
    opts.forEach((o, i) => { o.value = ['من قام بالفعل', 'من وقع عليه'][i] || ''; });
    document.getElementById('correctIndex').value = '0';
    document.getElementById('saveToBank').click();
  });
  await sleep(600);
  const saved = await t.evaluate(() => JSON.parse(localStorage.getItem('questionBank')).slice(-1)[0]);
  check('السؤال اتحفظ بمادته ودرسه', saved.subject === 'نحو' && saved.lesson === 'الفاعل', JSON.stringify(saved).slice(0, 120));

  await b.close();
})();
