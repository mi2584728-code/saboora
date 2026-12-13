// العدّ العربي: كل الصيغ من الجذر في مكان واحد
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../public/js/ar-count.js', 'utf8');
const sandbox = { window: {} };
new Function('window', src)(sandbox.window);
const { arCount, arDigits, AR_FORMS: F } = sandbox.window;
const cases = [
  [0, F.minutes, '٠ دقيقة'],
  [1, F.minutes, 'دقيقة واحدة'],
  [2, F.minutes, 'دقيقتين'],
  [3, F.minutes, '٣ دقايق'],
  [10, F.minutes, '١٠ دقايق'],
  [11, F.minutes, '١١ دقيقة'],
  [0, F.online, '٠ متصل'],
  [1, F.online, 'متصل واحد'],
  [2, F.online, '٢ متصلين'],
  [3, F.online, '٣ متصلين'],
  [11, F.online, '١١ متصلاً'],
  [1, F.hours, 'ساعة واحدة'],
  [2, F.hours, 'ساعتين'],
  [5, F.hours, '٥ ساعات'],
  [1, F.students, 'طالب واحد'],
  [4, F.students, '٤ طلاب'],
  [1, F.answers, 'إجابة واحدة'],
  [7, F.answers, '٧ إجابات']
];
let bad = 0;
for (const [n, f, want] of cases) {
  const got = arCount(n, f);
  if (got !== want) { bad++; console.log('FAIL ' + n + ' -> «' + got + '» متوقع «' + want + '»'); }
}
console.log('arDigits(12) =', arDigits(12));
console.log('SUMMARY ' + (cases.length - bad) + '/' + cases.length);
process.exit(bad ? 1 : 0);
