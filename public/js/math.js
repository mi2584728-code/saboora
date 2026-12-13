// معادلات رياضية بسيطة في نص السؤال — من غير أي مكتبة خارجية.
// بنكتب بالشكل ده: x^2 أو x^{2} للأس، x_1 أو x_{1} للدليل،
// \frac{1}{2} للكسر، \sqrt{9} للجذر. أي حاجة تانية بتفضل زي ما هي.
(function () {
  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // بنحوّل النص لـ HTML آمن: الأول بنهرّب كل حاجة، بعدين بنبني الشكل الرياضي.
  // كل قطعة رياضية بتتحط جوه span باتجاه LTR، عشان في صفحة عربية (RTL)
  // الأس والدليل والجذر مايتقلبوش.
  const mathWrap = (inner) => '<span class="math" dir="ltr">' + inner + '</span>';

  function renderMath(input) {
    let text = escapeHtml(input === null || input === undefined ? '' : input);

    // الكسور: \frac{بسط}{مقام}
    text = text.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (m, num, den) =>
      mathWrap('<span class="frac"><span class="num">' + num + '</span><span class="den">' + den + '</span></span>')
    );

    // الجذر التربيعي: \sqrt{تحت الجذر}
    text = text.replace(/\\sqrt\{([^{}]*)\}/g, (m, inner) =>
      mathWrap('<span class="sqrt"><span class="radical">√</span><span class="rad">' + inner + '</span></span>')
    );

    // الأس: x^{2+1} أو x^2 — بنضم الحرف اللي قبل الأس جوه نفس القطعة
    text = text.replace(/([A-Za-z0-9\u0621-\u064A])\^\{([^{}]*)\}/g, (m, base, exp) => mathWrap(base + '<sup>' + exp + '</sup>'));
    text = text.replace(/([A-Za-z0-9\u0621-\u064A])\^(-?\w+)/g, (m, base, exp) => mathWrap(base + '<sup>' + exp + '</sup>'));

    // الدليل: x_{1} أو x_1
    text = text.replace(/([A-Za-z0-9\u0621-\u064A])_\{([^{}]*)\}/g, (m, base, sub) => mathWrap(base + '<sub>' + sub + '</sub>'));
    text = text.replace(/([A-Za-z0-9\u0621-\u064A])_(\w+)/g, (m, base, sub) => mathWrap(base + '<sub>' + sub + '</sub>'));

    // علامة الضرب
    text = text.replace(/\s*\*\s*/g, ' × ');

    // لو النص كله معادلة من غير عربي (زي "x^2 + 0.5")، بنخليه LTR بالكامل
    // عشان ترتيب الحدود مايتقلبش في صفحة عربية
    if (!/[\u0621-\u064A]/.test(text) && /class="math"/.test(text)) {
      return mathWrap(text);
    }
    return text;
  }

  // هل النص فيه أي شكل رياضي؟ (عشان مانغيّرش سلوك النص العادي)
  function hasMath(input) {
    return /[\^_]|\\frac|\\sqrt|\*/.test(String(input || ''));
  }

  window.renderMath = renderMath;
  window.hasMath = hasMath;
})();
