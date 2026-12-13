# قائمة المتطلبات وأين اتنفذت

| المتطلب | فين في الكود | إزاي أتأكدت |
|---|---|---|
| سبورة مشتركة لحظية | `public/js/board.js` + `server.js` (رسائل draw-*) | `test/board-test.js`, `test/sync-test.js` |
| ترتيب الرسائل ومنع القديم | `seq` في `server.js` + `acceptSeq` في board.js | `test/sync-robust-test.js` |
| ممحاة جزئية | `board.js` (hitTest + item-delete) | `test/board-test.js` |
| صفحات سبورة (١-٢٠) | `server.js` (pages) + أزرار المعلم | `test/new-tools-test.js` |
| كويز: اختيار/صح وغلط/قصير | `server.js` (quiz-*) + `teacher.js`/`student.js` | `test/quiz-test.js`, `test/types-test.js` |
| كويز: ترتيب خطوات/توصيل/أكمل فراغ | `server.js` (kind: order/match/blank) | `test/question-types-test.js` |
| مؤقت السؤال والكشف التلقائي | `server.js` (endsAt) + مؤقت الطالب | `test/quiz-test.js` |
| لوحة نتائج ونقاط | `leaderboard()` + `scores` | `test/quiz-batch-test.js` |
| بنك أسئلة بتصنيف | `teacher.js` (readBank/writeBank/bankFiltered) | `test/bank-filter-test.js` |
| حضور تلقائي ويدوي | `server.js` (students/manual) | `test/class-test.js`, `test/records-test.js` |
| غرفة انتظار | `server.js` (waitingMode/pending) | `test/waiting-homework-test.js` |
| طرد/كتم/دور مستمع | `server.js` (kick/kick-all/mute/set-role) | `test/shortcuts-theme-test.js`, `test/link-role-test.js` |
| رابط دخول مؤقت | `server.js` (joinToken) + `student.js` | `test/link-role-test.js` |
| كود QR للدخول | `public/js/qr.js` + `drawQr` في teacher.js | `test/qr-test.js` + فك الكود بمفكك مستقل |
| تقارير وتصدير CSV/Excel/PDF | `teacher.js` (exportQuiz/buildExcelXml/تقرير A4) | `test/csv-test.js`, `test/pdf-test.js` |
| أرشيف الحصص ومقارنتها | `teacher.js` (sessionArchive) | `test/archive-test.js`, `test/compare-test.js` |
| أمان: تحقق من الدور والحجم | `server.js` (TEACHER_ONLY، حدود الحجم) | `test/security-test.js`, `test/tamper-test.js` |
| وصول: أزرار ٤٤px، تباين، قارئ شاشة | `public/css/style.css` + aria-live | `test/a11y-test.js`, `test/a11y-board-plan-test.js` |
| نسخة إنجليزية | `public/js/i18n.js` (data-en) | `test/i18n-test.js` |
| نشر مجاني | `Dockerfile` + `docs/render-free.md` | نشر فعلي على Render |
