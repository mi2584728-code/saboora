// رفع رقم الإصدار في كل مكان مرة واحدة
// الاستخدام: node scripts/bump.js 1.6.4
const fs = require('fs');
const path = require('path');

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('اكتب رقم الإصدار بالشكل 1.2.3');
  process.exit(1);
}

// ١) package.json
const pkgPath = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = version;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

// ٢) كل صفحات HTML: ميتا الإصدار + نسخة الملفات في الرابط
const dir = path.join(__dirname, '..', 'public');
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
  const full = path.join(dir, file);
  let html = fs.readFileSync(full, 'utf8');
  html = html.replace(/<meta name="app-version" content="[^"]*">/, '<meta name="app-version" content="' + version + '">');
  html = html.replace(/\/css\/style\.css(\?v=[^"]*)?/g, '/css/style.css?v=' + version);
  html = html.replace(/\/js\/(board|teacher|student)\.js(\?v=[^"]*)?/g, (m, name) => '/js/' + name + '.js?v=' + version);
  fs.writeFileSync(full, html);
}

console.log('الإصدار بقى ' + version + ' في package.json وكل الصفحات');
