# دليل التسليم — سبورة

## إيه اللي بيتسلم
1. الكود كامل على GitHub: `mi2584728-code/saboora`.
2. الموقع شغال على Render (خدمة `saboora`، خطة Free).
3. الاختبارات في `test/` (أكتر من ٦٥ اختبار Puppeteer بتشتغل على الموقع الشغال).
4. التوثيق في `docs/` (الأمان، النشر، العرض، الأسئلة، الأخطاء).

## إزاي تشغّله على جهازك
```
git clone https://github.com/mi2584728-code/saboora
cd saboora
npm install
npm start           # http://localhost:3000
```

## إزاي تنشره من جديد
- الطريقة اليدوية على Render مشروحة بالتفصيل في `docs/render-free.md`.
- فيه `Dockerfile` لو حبيت تنشره على أي استضافة تانية.

## إزاي تتأكد إنه شغال
- `GET /api/health` بيرجّع `{ok:true, uptimeSeconds}`.
- `GET /api/stats` بيرجّع عدد الغرف والطلاب.
- سكربت جاهز: `node scripts/health-check.js`.

## الملفات المهمة
| الملف | وظيفته |
|---|---|
| `server.js` | السيرفر: غرف، رسائل WebSocket، كويز، حضور |
| `public/js/board.js` | السبورة والرسم |
| `public/js/teacher.js` | لوحة المعلم |
| `public/js/student.js` | صفحة الطالب |
| `public/js/qr.js` | مولد QR مكتوب من الصفر |
| `public/js/i18n.js` | العربي/الإنجليزي |

## تحويل الدليل لـ PDF
افتح الملف في أي محرر Markdown واطبعه (Print → Save as PDF)، أو استخدم `docs/project-report.html` الجاهز للطباعة.
