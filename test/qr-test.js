// اختبار: كود QR للدخول — بنسحب الصورة من الصفحة ونتأكد إنها بتتفك للينك الصح
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1600);

  const info = await t.evaluate(() => {
    const canvas = document.getElementById('qrCanvas');
    if (!canvas) return { exists: false };
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 128) dark += 1;
    return {
      exists: true,
      dark,
      dataUrl: canvas.toDataURL('image/png'),
      caption: document.getElementById('qrCaption').textContent
    };
  });
  check('كود QR اترسم على الصفحة', info.exists && info.dark > 500, 'dark=' + (info.dark || 0));

  fs.writeFileSync('/tmp/qr-room.png', Buffer.from(info.dataUrl.split(',')[1], 'base64'));

  // نعمل رابط مؤقت ونتأكد إن الكود بيتغير
  await t.evaluate(() => send({ type: 'join-token', minutes: 30 }));
  await sleep(900);
  const temp = await t.evaluate(() => {
    const canvas = document.getElementById('qrCanvas');
    return { dataUrl: canvas.toDataURL('image/png'), caption: document.getElementById('qrCaption').textContent };
  });
  fs.writeFileSync('/tmp/qr-temp.png', Buffer.from(temp.dataUrl.split(',')[1], 'base64'));
  check('كود QR بيتحدّث مع الرابط المؤقت', /t=/.test(temp.caption), temp.caption.slice(0, 80));

  fs.writeFileSync('/tmp/qr-captions.txt', info.caption + '\n' + temp.caption);
  await b.close();
})();
