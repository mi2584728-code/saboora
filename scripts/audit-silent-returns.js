#!/usr/bin/env node
// تدقيق: كل `return;` في مسار زرار لازم يقول للمستخدم حاجة، أو يبقى رجوع مشروع
// (عنصر مش موجود / مفيش بيانات / الزرار متعطل). السكوت = المعلم فاكر إنه عمل حاجة.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const FILES = fs.readdirSync(path.join(ROOT, 'public/js')).filter((f) => f.endsWith('.js'));

const USER_FACING = /(alert|confirm|prompt|showStatus|showError|showJoinProblem|setStatus|announce|toast)\s*\(/;
const LEGIT_COND = /(getElementById|querySelector|\.length\s*===?\s*0|!\s*el\b|!\s*box\b|!\s*btn\b|!\s*badge\b|!this\.|readyState|Number\.isNaN|isNaN|typeof|window\.|__)/;

const findings = [];
for (const f of FILES) {
  const rel = 'public/js/' + f;
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const m = line.match(/^\s*return(\s+[^;]+)?;\s*$/);
    if (!m) return;
    if (m[1]) return;                      // return <value> مش مسار زرار
    // السطر نفسه فيه نداء للمستخدم؟
    if (USER_FACING.test(line)) return;
    const cond = line.replace(/return\s*;/, '');
    if (LEGIT_COND.test(cond)) return;     // رجوع مشروع (عنصر مش موجود…)
    // بنبص على ٦ سطور قبل: لو فيه رسالة للمستخدم أو حوار، يبقى مقصود
    const back = lines.slice(Math.max(0, i - 6), i).join('\n');
    if (USER_FACING.test(back)) return;
    if (/(prompt|confirm)\s*\(/.test(back)) return;
    findings.push({ file: rel, line: i + 1, code: line.trim() });
  });
}

console.log(`سكوت محتمل: ${findings.length}`);
for (const x of findings) console.log(`  ${x.file}:${x.line}  ${x.code}`);
process.exit(process.argv.includes('--fail') && findings.length ? 1 : 0);
