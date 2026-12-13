// عدّ عربي واحد لكل الأرقام في الواجهة.
// ٠ → «٠ دقيقة» · ١ → «دقيقة واحدة» · ٢ → «دقيقتين» · ٣-١٠ → «٣ دقايق» · ١١+ → «١١ دقيقة»
(function () {
  var D = '٠١٢٣٤٥٦٧٨٩';
  function digits(v) {
    return String(v == null ? '' : v).replace(/[0-9]/g, function (d) { return D[Number(d)]; });
  }
  // family: { one, two, few, many }
  function count(n, family) {
    var v = Number(n) || 0;
    if (v === 0) return family.zero || (digits(0) + ' ' + family.many);
    if (v === 1) return family.one;
    if (v === 2) return family.two;
    if (v >= 3 && v <= 10) return digits(v) + ' ' + family.few;
    return digits(v) + ' ' + family.many;
  }
  var F = {
    minutes: { one: 'دقيقة واحدة', two: 'دقيقتين', few: 'دقايق', many: 'دقيقة' },
    seconds: { one: 'ثانية واحدة', two: 'ثانيتين', few: 'ثواني', many: 'ثانية' },
    hours: { one: 'ساعة واحدة', two: 'ساعتين', few: 'ساعات', many: 'ساعة' },
    online: { zero: '٠ متصل', one: 'متصل واحد', two: '٢ متصلين', few: 'متصلين', many: 'متصلاً' },
    students: { zero: '٠ طالب', one: 'طالب واحد', two: 'طالبين', few: 'طلاب', many: 'طالباً' },
    answers: { one: 'إجابة واحدة', two: 'إجابتين', few: 'إجابات', many: 'إجابة' },
    questions: { one: 'سؤال واحد', two: 'سؤالين', few: 'أسئلة', many: 'سؤالاً' },
    lessons: { one: 'حصة واحدة', two: 'حصتين', few: 'حصص', many: 'حصة' },
    tasks: { one: 'مهمة واحدة', two: 'مهمتين', few: 'مهام', many: 'مهمة' },
    points: { one: 'نقطة واحدة', two: 'نقطتين', few: 'نقاط', many: 'نقطة' }
  };
  window.arDigits = digits;
  window.arCount = count;
  window.AR_FORMS = F;
})();
