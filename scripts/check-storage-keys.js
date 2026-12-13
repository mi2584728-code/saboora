#!/usr/bin/env node
// بوابة: كل مفتاح في localStorage لازم يكون ليه كاتب وقارئ.
// عيب «بنك الأسئلة» (حفظ في questionBank وقراية من quizBank) و«علامة الواجب»
// (homeworkDone / hwDone) ماكانش بيتشاف بالكليك، لأن كل جزء لوحده «شغال».
const fs = require('fs');
const path = require('path');

// --root يسمح بفحص مجلد تاني (بيستخدمه تست البوابة نفسها)
const rootArg = process.argv.indexOf('--root');
const ROOT = rootArg > -1 ? path.resolve(process.argv[rootArg + 1]) : path.join(__dirname, '..');
const FILES = [];
for (const rel of ['public/index.html', 'public/teacher.html', 'public/student.html']) {
  if (fs.existsSync(path.join(ROOT, rel))) FILES.push(rel);
}
const jsDir = path.join(ROOT, 'public/js');
if (fs.existsSync(jsDir)) {
  for (const f of fs.readdirSync(jsDir).filter((x) => x.endsWith('.js'))) FILES.push('public/js/' + f);
}

// مفاتيح مسموح إنها تتقرا بس (ترحيل بيانات قديمة) أو تتكتب بس (تُقرا من ملف تاني مش هنا)
const ALLOW_READ_ONLY = new Set(['quizBank']);   // مسار ترحيل للمفتاح الموحّد
const ALLOW_WRITE_ONLY = new Set([]);
// مفاتيح بتتبني في متغير وبتتقرا من ملف تاني (board.js بيقرا this.cacheKey)
const VIA_VARIABLE = new Set(['boardCache:']);

const read = new Map();
const write = new Map();
const OP = { getItem: 'read', setItem: 'write', removeItem: 'write' };

for (const rel of FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) continue;
  const src = fs.readFileSync(full, 'utf8');
  const re = /localStorage\.(getItem|setItem|removeItem)\(\s*([^,)]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const kind = OP[m[1]];
    // 'lessonEnd:' + code  →  'lessonEnd:'   |   `k:${x}` → k:*
    let key = m[2].trim().replace(/'[^']*'\s*\+\s*[^,)]*$/, (s) => s.split('+')[0].trim());
    key = key.replace(/`[^`]*`/, (s) => s.replace(/\$\{[^}]*\}/g, '*'));
    key = key.replace(/^['"]|['"]$/g, '');
    if (!key || /^[A-Za-z_$][\w$]*$/.test(key) && !/^[a-z]/.test(key)) {
      // مفتاح جاي من متغير/ثابت (KEY, PENDING_KEY, notesKey...) — سيبها، بتتفحص في مكان تعريفها
    }
    const target = kind === 'read' ? read : write;
    if (!target.has(key)) target.set(key, new Set());
    target.get(key).add(rel);
  }
}

const keys = new Set([...read.keys(), ...write.keys()]);
const problems = [];
for (const key of [...keys].sort()) {
  if (VIA_VARIABLE.has(key)) continue;
  const r = read.get(key);
  const w = write.get(key);
  if (w && !r && !ALLOW_WRITE_ONLY.has(key)) problems.push(`«${key}» بيتكتب في ${[...w].join(', ')} ومحدش بيقرا منه`);
  if (r && !w && !ALLOW_READ_ONLY.has(key)) problems.push(`«${key}» بيتقرا في ${[...r].join(', ')} ومحدش بيكتب فيه`);
}

if (problems.length) {
  console.error('FAIL مفاتيح تخزين ناقصة طرف:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`PASS مفاتيح التخزين سليمة (${keys.size} مفتاح: كل واحد ليه كاتب وقارئ)`);
