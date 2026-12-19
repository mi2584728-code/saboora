// منيو الموبايل: زرار هامبرجر بيفتح قائمة فيها كل صفحات الموقع.
// بتتحقن في أي صفحة فيها .topbar، فمفيش صفحة من غير طريقة توصّل لباقي الصفحات.
(function () {
  const bar = document.querySelector('.topbar');
  if (!bar) return;

  const links = [
    { href: '/', label: 'الرئيسية', en: 'Home' },
    { href: '/centre.html', label: 'لوحة المركز', en: 'Centre' },
    { href: '/tools.html', label: 'أدوات الحصة', en: 'Lesson tools' },
    { href: '/guide.html', label: 'دليل الاستخدام', en: 'Guide' },
    { href: '/status.html', label: 'حالة الخدمة', en: 'Status' },
    { href: '/privacy.html', label: 'الخصوصية', en: 'Privacy' },
    { href: '/delete.html', label: 'حذف بياناتي', en: 'Delete data' }
  ];

  const button = document.createElement('button');
  button.className = 'btn ghost menu-btn';
  button.id = 'menuBtn';
  button.type = 'button';
  button.setAttribute('aria-label', 'القائمة');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<span aria-hidden="true">☰</span>';
  bar.appendChild(button);

  const drawer = document.createElement('nav');
  drawer.className = 'menu-drawer';
  drawer.id = 'menuDrawer';
  drawer.hidden = true;
  drawer.setAttribute('aria-label', 'صفحات الموقع');
  drawer.innerHTML = links.map((link) =>
    '<a href="' + link.href + '" data-en="' + link.en + '">' + link.label + '</a>'
  ).join('') + '<button type="button" class="menu-close" id="menuClose">إغلاق ✕</button>';
  document.body.appendChild(drawer);

  const scrim = document.createElement('div');
  scrim.className = 'menu-scrim';
  scrim.id = 'menuScrim';
  scrim.hidden = true;
  document.body.appendChild(scrim);

  function open() {
    drawer.hidden = false;
    scrim.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    document.body.classList.add('menu-open');
  }
  function close() {
    drawer.hidden = true;
    scrim.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
  }

  // على الموبايل: زراير اللغة والوضع الليلي والعرض بتتنقل جوه القائمة
  // عشان الشريط العلوي ما يبقاش مزنوق والكلام يتقص.
  if (window.matchMedia('(max-width: 900px)').matches) {
    const movable = ['langToggle', 'themeToggle', 'presentBtn'];
    const holder = document.createElement('div');
    holder.className = 'menu-actions';
    holder.id = 'menuActions';
    drawer.insertBefore(holder, drawer.querySelector('.menu-close'));
    movable.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.add('menu-action-btn');
      holder.appendChild(el);
    });
  }

  button.addEventListener('click', () => (drawer.hidden ? open() : close()));
  scrim.addEventListener('click', close);
  document.getElementById('menuClose').addEventListener('click', close);
  drawer.addEventListener('click', (event) => {
    if (event.target.tagName === 'A') close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
})();
