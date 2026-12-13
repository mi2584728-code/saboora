#!/bin/sh
# بوابة قبل أي كوميت/نشر: بتمنع الأخطاء اللي مابيتشافش بالكليك.
set -e
cd "$(dirname "$0")/.."
echo "== فحص مفاتيح التخزين"
node scripts/check-storage-keys.js
echo "== فحص صياغة الملفات"
for f in server.js public/js/*.js test/*.js scripts/*.js; do node --check "$f" >/dev/null; done
echo "PASS كل الملفات سليمة"
