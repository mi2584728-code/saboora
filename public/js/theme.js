// الوضع الليلي: زرار جنب زرار اللغة، والاختيار محفوظ على الجهاز
(function () {
  const KEY = 'uiTheme';

  function isDark() { return localStorage.getItem(KEY) === 'dark'; }

  function apply() {
    document.body.classList.toggle('dark', isDark());
    const btn = document.getElementById('themeToggle');
    if (btn) {
      // من غير إيموجي: الرمز كان بيطلع مربع فاضي في بعض الخطوط
      btn.textContent = isDark() ? 'نهاري' : 'ليلي';
      btn.setAttribute('aria-pressed', isDark() ? 'true' : 'false');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    // بنحط الزرار جنب زرار اللغة لو موجود
    const lang = document.getElementById('langToggle');
    if (lang && !document.getElementById('themeToggle')) {
      const btn = document.createElement('button');
      btn.id = 'themeToggle';
      btn.className = 'btn ghost';
      btn.style.cssText = 'width:auto;padding:6px 10px;font-size:13px';
      btn.type = 'button';
      lang.parentNode.insertBefore(btn, lang.nextSibling);
      btn.addEventListener('click', () => {
        localStorage.setItem(KEY, isDark() ? 'light' : 'dark');
        apply();
      });
    }
    apply();
  });
})();
