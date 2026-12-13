# حجم الصفحة والملفات (بند ٤٤٦)

القياس بتاريخ آخر تحديث، مضغوط بـ gzip (اللي المتصفح بيستلمه فعليًا من Render):

| الملف | الحجم الخام | بعد gzip |
| --- | --- | --- |
| index.html | 8.5 KB | 3.0 KB |
| student.html | 7.9 KB | 2.7 KB |
| teacher.html | 30.6 KB | 7.4 KB |
| css/style.css | 13.2 KB | 4.1 KB |
| js/board.js | 36.8 KB | 10.0 KB |
| js/student.js | 43.6 KB | 11.8 KB |
| js/teacher.js | 122.3 KB | 31.3 KB |
| js/i18n.js | 1.8 KB | 0.8 KB |
| js/math.js | 2.8 KB | 1.2 KB |
| js/qr.js | 7.2 KB | 2.6 KB |

## اللي بيحمّله الطالب فعليًا
`student.html` + `style.css` + `board.js` + `student.js` + `i18n.js` + `math.js` + `theme.js`
≈ **٣١ كيلوبايت مضغوط** — يعني على نت موبايل ضعيف (١ ميجا/ث) الصفحة بتفتح في أقل من ثانية بعد ما السيرفر يرد.

## اللي بيحمّله المعلم
`teacher.html` + نفس الملفات + `teacher.js` + `qr.js` ≈ **٥٨ كيلوبايت مضغوط**.

## ملاحظات
- مفيش أي مكتبة خارجية على المتصفح، فمفيش تحميل من CDN ومفيش طلبات لسيرفرات تانية.
- ملفات JS بتتحمّل بـ `?v=<الإصدار>` فالتحديث بيوصل فورًا والتخزين المؤقت مايلخبطش.
- الخادم بيبعت gzip تلقائيًا للملفات النصية.

## إعادة القياس
```bash
cd ~/live-classroom
for f in public/index.html public/js/board.js; do echo "$f $(wc -c < $f) $(gzip -9 -c $f | wc -c)"; done
```
