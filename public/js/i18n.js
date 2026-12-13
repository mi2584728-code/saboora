// نسخة إنجليزية كاملة (بند ٢٩٢)
// الطريقة: قاموس عربي → إنجليزي في en-dict.js، وبنلف على كل عناصر الصفحة
// (نصوص، أزرار، عناوين، placeholders، aria-label، title) وبنبدّل اللي موجود في القاموس.
// النص العربي الأصلي محفوظ في dataset.ar فبيرجع زي ما هو لما نبدّل للعربي.
(function () {
  const KEY = 'uiLang';
  const lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
  const dict = window.SABOORA_EN || {};

  // بنترجم عنصر واحد لو النص بتاعه موجود في القاموس
  function translateTextNode(node) {
    const raw = node.nodeValue;
    const text = raw.trim();
    if (!text) return;
    const english = dict[text];
    if (!english) return;
    // بنحافظ على المسافات اللي حوالين النص
    node.nodeValue = raw.replace(text, english);
  }

  function translateAttributes(el) {
    ['placeholder', 'aria-label', 'title'].forEach((attr) => {
      const value = el.getAttribute(attr);
      if (!value) return;
      // بنجرّب النص زي ما هو، وبعدين بشكل منظّم (المسافات والأسطر الجديدة)
      const direct = '[attr] ' + value.trim();
      const normalized = '[attr] ' + value.replace(/\s+/g, ' ').trim();
      const english = dict[direct] || dict[normalized];
      if (!english) return;
      el.setAttribute('data-' + attr.replace('aria-', 'aria') + '-ar', value);
      el.setAttribute(attr, english.replace('[attr] ', ''));
    });
  }

  // بنلف على كل النصوص في الصفحة (من غير سكربتات وستايل)
  function walk(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE') return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(translateTextNode);
  }

  function prepare() {
    // أول مرة: بنحفظ النص العربي الأصلي
    document.querySelectorAll('[data-en], [data-placeholder-en]').forEach((el) => {
      if (!el.dataset.ar) el.dataset.ar = el.textContent;
      if (el.placeholder !== undefined && el.dataset.placeholderAr === undefined) {
        el.dataset.placeholderAr = el.placeholder || '';
      }
      if (el.dataset.placeholderEn) {
        el.placeholder = lang === 'en' ? el.dataset.placeholderEn : el.dataset.placeholderAr;
      }
      if (el.dataset.en && el.children.length === 0) {
        el.textContent = lang === 'en' ? el.dataset.en : el.dataset.ar;
      }
    });

    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';

    if (lang === 'en') {
      walk(document.body);
      document.querySelectorAll('body *').forEach(translateAttributes);
      // النصوص اللي بتتغير بعدين (رسائل الحالة) بتترجم برضه
      const observer = new MutationObserver(() => {
        walk(document.body);
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }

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
