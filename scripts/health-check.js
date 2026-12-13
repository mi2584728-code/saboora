// فحص بسيط: هل الموقع شغال؟ (ينفع يتشغل من أي مراقبة خارجية أو cron)
// الاستخدام: node scripts/health-check.js https://saboora.onrender.com
const base = process.argv[2] || process.env.BASE || 'https://saboora.onrender.com';

(async () => {
  const started = Date.now();
  try {
    const response = await fetch(base + '/api/health');
    const data = await response.json();
    const ms = Date.now() - started;
    console.log((data.ok ? 'شغال' : 'مش شغال') + ' — الرد في ' + ms + ' مللي — مدة التشغيل ' + Math.round((data.uptimeSeconds || 0) / 60) + ' دقيقة');
    process.exit(data.ok ? 0 : 1);
  } catch (error) {
    console.error('الموقع مش بيرد: ' + error.message);
    process.exit(1);
  }
})();
