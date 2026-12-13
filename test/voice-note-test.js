// اختبار بند ٤٠٨: تعليق صوتي على السبورة — التسجيل، الوصول للطالب، والتشغيل
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

// تسجيل صوتي وهمي صغير (WAV بصمت) عشان نقدر نختبر من غير ميكروفون
const fakeWav = () => {
  const sampleRate = 8000;
  const seconds = 1;
  const samples = sampleRate * seconds;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  return 'data:audio/wav;base64,' + buffer.toString('base64');
};

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const bt = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1280, height: 900 } });
  const t = await bt.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'networkidle2' });
  await sleep(1300);

  const bs = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 390, height: 844 } });
  const s = await bs.newPage();
  await s.goto(BASE + '/student.html?code=' + code + '&name=' + encodeURIComponent('سامي'), { waitUntil: 'networkidle2' });
  await sleep(1300);

  // المعلم يبعت تعليق صوتي (بنحاكي اللي بيعمله زرار التسجيل بعد ما يسجل)
  const src = fakeWav();
  await t.evaluate((audioSrc) => {
    send({
      type: 'item-add',
      item: { id: 'voice-test', kind: 'audio', x: 0.2, y: 0.2, w: 0.16, h: 0.09, src: audioSrc, seconds: 1, label: 'تعليق صوتي' }
    });
  }, src);
  await sleep(1300);

  const onStudent = await s.evaluate(() => {
    const item = board.items.find((i) => i.kind === 'audio');
    return item ? { id: item.id, hasSrc: item.src.startsWith('data:audio/'), seconds: item.seconds } : null;
  });
  check('التعليق الصوتي وصل للطالب', Boolean(onStudent) && onStudent.hasSrc, JSON.stringify(onStudent).slice(0, 100));
  check('مدة التعليق محفوظة', onStudent && onStudent.seconds === 1, String(onStudent && onStudent.seconds));

  // الطالب يدوس على التعليق فيشتغل
  const played = await s.evaluate(async () => {
    const c = document.querySelector('canvas');
    c.scrollIntoView({ block: 'center' });
    const item = board.items.find((i) => i.kind === 'audio');
    // نضغط في نص العنصر بأداة التحديد
    board.setTool('item');
    const r = c.getBoundingClientRect();
    const px = r.x + r.width * (item.x + (item.w || 0.12) / 2);
    const py = r.y + r.height * (item.y + (item.h || 0.08) / 2);
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: px, clientY: py, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    await new Promise((res) => setTimeout(res, 500));
    return {
      playing: Boolean(item.playing),
      hasAudioEl: Boolean(board.audioEl),
      paused: board.audioEl ? board.audioEl.paused : null,
      duration: board.audioEl ? board.audioEl.duration : null
    };
  });
  check('الضغط على التعليق بيشغّله', played.hasAudioEl === true && played.paused === false, JSON.stringify(played));

  // المعلم كمان بيشغّله
  const teacherPlays = await t.evaluate(async () => {
    const item = board.items.find((i) => i.kind === 'audio');
    board.onPlayAudio(item);
    await new Promise((res) => setTimeout(res, 400));
    return { playing: Boolean(item.playing), paused: board.audioEl ? board.audioEl.paused : null };
  });
  check('المعلم يقدر يسمع التعليق', teacherPlays.paused === false, JSON.stringify(teacherPlays));

  // حد أقصى للحجم: تسجيل كبير بيترفض
  const rejected = await t.evaluate(() => {
    const before = board.items.filter((i) => i.kind === 'audio').length;
    send({ type: 'item-add', item: { id: 'voice-big', kind: 'audio', x: 0.5, y: 0.5, src: 'data:audio/wav;base64,' + 'A'.repeat(300000), seconds: 30 } });
    return before;
  });
  await sleep(1200);
  const afterBig = await s.evaluate(() => board.items.filter((i) => i.kind === 'audio').length);
  check('التسجيل الكبير بيترفض', afterBig === rejected, afterBig + ' صوت على السبورة');

  await bs.close();
  await bt.close();
})();
