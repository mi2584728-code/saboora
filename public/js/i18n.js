// نسخة إنجليزية بسيطة: العناصر اللي عليها data-en بتتبدل لما اللغة تبقى en
// اللغة محفوظة على جهاز المستخدم، والتبديل بيحصل من زرار في الشريط العلوي.
(function () {
  const KEY = 'uiLang';
  const lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';

  // بنحفظ النص العربي الأصلي أول مرة عشان نرجّعه بضغطة
  function prepare() {
    document.querySelectorAll('[data-en], [data-placeholder-en]').forEach((el) => {
      if (!el.dataset.ar) el.dataset.ar = el.textContent;
      if (el.placeholder !== undefined && el.dataset.placeholderAr === undefined) {
        el.dataset.placeholderAr = el.placeholder || '';
      }
      if (el.dataset.placeholderEn) {
        el.placeholder = lang === 'en' ? el.dataset.placeholderEn : el.dataset.placeholderAr;
      }
      // بنغيّر النص بس لو العنصر مفيهوش عناصر جواه، عشان مانمسحش شارات زي «جديد»
      if (el.dataset.en && el.children.length === 0) {
        el.textContent = lang === 'en' ? el.dataset.en : el.dataset.ar;
      }
    });

    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';

    const button = document.getElementById('langToggle');
    if (button) button.textContent = lang === 'en' ? 'العربية' : 'English';
  }

  function toggle() {
    localStorage.setItem(KEY, lang === 'en' ? 'ar' : 'en');
    location.reload();
  }

  document.addEventListener('DOMContentLoaded', () => {
    prepare();
    const button = document.getElementById('langToggle');
    if (button) button.addEventListener('click', toggle);
  });
})();
