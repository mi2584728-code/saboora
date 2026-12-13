// سجل أخطاء المتصفح (بند ٤٥٠): أي خطأ في الصفحة بيتبعت للسيرفر عشان المعلم يشوفه
// في /api/logs. بنبعت ٥ أخطاء كتير عشان ما نزحمش الشبكة.
(function () {
  let sent = 0;
  const page = location.pathname.replace('/', '') || 'index.html';

  function report(message, stack) {
    if (sent >= 5) return;
    sent += 1;
    try {
      fetch('/api/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page, message: String(message).slice(0, 300), stack: String(stack || '').slice(0, 500) }),
        keepalive: true
      }).catch(() => {});
    } catch (err) { /* لو الفيتش نفسه فشل مفيش حاجة نعملها */ }
  }

  window.addEventListener('error', (event) => {
    report((event.message || 'خطأ') + ' @ ' + (event.filename || '').split('/').pop() + ':' + (event.lineno || 0), event.error && event.error.stack);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    report('وعد مرفوض: ' + ((reason && reason.message) || reason), reason && reason.stack);
  });
})();
