// البوابة نفسها لازم تفشل لما مفتاح يبقى بلا قارئ — مش بس تعدّي
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const rows = [];
function row(name, ok, detail) { rows.push(ok); console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + ' :: ' + detail); }

function run(root) {
  try {
    const out = execFileSync('node', [path.join(__dirname, '..', 'scripts', 'check-storage-keys.js'), '--root', root], { encoding: 'utf8' });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status || 1, out: (e.stdout || '') + (e.stderr || '') };
  }
}

// ١) مشروع سليم: كاتب وقارئ
const ok = fs.mkdtempSync(path.join(os.tmpdir(), 'keys-ok-'));
fs.mkdirSync(path.join(ok, 'public/js'), { recursive: true });
fs.writeFileSync(path.join(ok, 'public/js/a.js'), "localStorage.setItem('thing', '1'); localStorage.getItem('thing');");
const good = run(ok);
row('مشروع سليم بيعدّي', good.code === 0 && /PASS/.test(good.out), good.out.trim().split('\n').pop());

// ٢) كاتب من غير قارئ: لازم يفشل
const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'keys-bad-'));
fs.mkdirSync(path.join(bad, 'public/js'), { recursive: true });
fs.writeFileSync(path.join(bad, 'public/js/a.js'), "localStorage.setItem('orphan', '1');");
const broken = run(bad);
row('مفتاح بيتكتب ومحدش بيقرا منه بيفشّل البوابة', broken.code === 1 && /orphan/.test(broken.out), broken.out.trim().split('\n').slice(-1)[0]);

// ٣) قارئ من غير كاتب: لازم يفشل كمان
const bad2 = fs.mkdtempSync(path.join(os.tmpdir(), 'keys-bad2-'));
fs.mkdirSync(path.join(bad2, 'public/js'), { recursive: true });
fs.writeFileSync(path.join(bad2, 'public/js/a.js'), "const v = localStorage.getItem('ghost');");
const broken2 = run(bad2);
row('مفتاح بيتقرا ومحدوش بيكتب فيه بيفشّل البوابة', broken2.code === 1 && /ghost/.test(broken2.out), broken2.out.trim().split('\n').slice(-1)[0]);

fs.rmSync(ok, { recursive: true, force: true });
fs.rmSync(bad, { recursive: true, force: true });
fs.rmSync(bad2, { recursive: true, force: true });
const pass = rows.filter(Boolean).length;
console.log('SUMMARY ' + pass + '/' + rows.length);
process.exit(pass === rows.length ? 0 : 1);
