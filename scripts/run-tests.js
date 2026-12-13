// مشغّل الاختبارات (بند ٤٤١): بيشغّل الاختبارات كلها على سيرفر واحد ويطلع ملخص
// الاستخدام: BASE=https://saboora.onrender.com node scripts/run-tests.js
//            node scripts/run-tests.js --only board,quiz
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const TEST_DIR = path.join(__dirname, '..', 'test');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const only = (() => {
  const i = process.argv.indexOf('--only');
  return i > -1 ? process.argv[i + 1].split(',') : null;
})();

// الاختبارات اللي بتشغّل سيرفرها بنفسها مش بتدخل هنا
const SELF_SERVED = ['server-restart-test.js', 'load-50-test.js', 'math-shot.js', 'screen-share-shot.js', 'team-quiz-shot.js', 'live-demo.js', 'video-60s.js', 'doc-shots.js', 'brand-shot.js'];

const files = fs.readdirSync(TEST_DIR)
  .filter((f) => f.endsWith('-test.js') && !SELF_SERVED.includes(f))
  .filter((f) => !only || only.some((k) => f.includes(k)))
  .sort();

let pass = 0;
let fail = 0;
const failed = [];

for (const file of files) {
  const started = Date.now();
  const res = spawnSync('node', [path.join(TEST_DIR, file)], {
    env: { ...process.env, BASE },
    encoding: 'utf8',
    timeout: 180000
  });
  const out = (res.stdout || '') + (res.stderr || '');
  const p = (out.match(/^PASS /gm) || []).length;
  const f = (out.match(/^FAIL /gm) || []).length;
  pass += p;
  fail += f;
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  if (f > 0 || res.status !== 0) failed.push(file);
  console.log((f === 0 && res.status === 0 ? '✓ ' : '✗ ') + file + ' — ' + p + ' ناجح، ' + f + ' فاشل (' + seconds + 'ث)');
}

console.log('\nالمجموع: ' + pass + ' ناجح، ' + fail + ' فاشل، من ' + files.length + ' ملف اختبار');
if (failed.length) {
  console.log('ملفات فيها مشاكل: ' + failed.join(', '));
  process.exit(1);
}
