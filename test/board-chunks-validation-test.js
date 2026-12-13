// اختبار: ٢٩٩ تحميل السبورة على دفعات + ٣١٥ تحقق من صحة كل حدث
const puppeteer = require('puppeteer-core');
const WebSocket = require('ws');
const { spawn } = require('child_process');
const path = require('path');
const PORT = 3245;
const BASE = 'http://127.0.0.1:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const server = spawn('node', [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), LOG_TOKEN: 'tkn' },
    stdio: 'ignore'
  });
  await sleep(1500);
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);

  // ---------- ٢٩٩: نضيف ٤٠٠ عنصر على السبورة ونشوف الطالب بيستقبلهم على دفعات ----------
  const url = 'ws://127.0.0.1:' + PORT + '/ws';
  const teacher = new WebSocket(url);
  await new Promise((res) => teacher.on('open', res));
  teacher.send(JSON.stringify({ type: 'join', role: 'teacher', code, teacherId: 'chunk-teacher' }));
  await sleep(500);
  for (let i = 0; i < 400; i += 1) {
    teacher.send(JSON.stringify({
      type: 'draw-start',
      stroke: { id: 's' + i, kind: 'stroke', tool: 'pen', color: '#111', width: 0.002, points: [[0.1 + (i % 10) * 0.05, 0.1 + Math.floor(i / 10) * 0.01], [0.2, 0.2]] }
    }));
    teacher.send(JSON.stringify({ type: 'draw-end', id: 's' + i }));
    // السيرفر بيسمح بـ ١٢٠ رسالة في الثانية، فبنبعت على مهل
    if (i % 30 === 0) await sleep(600);
  }
  await sleep(1500);

  const student = new WebSocket(url);
  const parts = [];
  let stateStrokes = 0;
  let stateTotal = 0;
  student.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === 'state') {
      stateStrokes = msg.strokes.length;
      stateTotal = msg.strokesTotal || 0;
    }
    if (msg.type === 'strokes-chunk') parts.push(msg.strokes.length);
  });
  await new Promise((res) => student.on('open', res));
  student.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'طالب الدفعات', clientId: 'chunk-student' }));
  await sleep(2000);

  check('أول رسالة فيها دفعة صغيرة بس', stateStrokes > 0 && stateStrokes <= 150, String(stateStrokes));
  check('السيرفر بيقول إجمالي العناصر', stateTotal >= 400, String(stateTotal));
  check('باقي العناصر وصلت على دفعات', parts.length >= 2, JSON.stringify(parts));
  const sum = stateStrokes + parts.reduce((a, b) => a + b, 0);
  check('مجموع الدفعات = كل العناصر', sum >= 400, String(sum));

  // ---------- ٣٠٨: الملفات التقيلة بتيجي بعد العناصر الخفيفة ----------
  const imgStroke = { id: 'heavy-img', kind: 'image', x: 0.1, y: 0.1, w: 0.3, h: 0.3, src: 'data:image/png;base64,' + 'A'.repeat(60000) };
  teacher.send(JSON.stringify({ type: 'item-add', item: imgStroke }));
  await sleep(800);
  const heavyStudent = new WebSocket(url);
  let firstHasHeavy = null;
  let laterHasHeavy = false;
  heavyStudent.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === 'state') firstHasHeavy = (msg.strokes || []).some((it) => it.id === 'heavy-img');
    if (msg.type === 'strokes-chunk' && (msg.strokes || []).some((it) => it.id === 'heavy-img')) laterHasHeavy = true;
  });
  await new Promise((res) => heavyStudent.on('open', res));
  heavyStudent.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'طالب الملفات', clientId: 'heavy-student' }));
  await sleep(2000);
  check('الصورة التقيلة مش في أول رسالة', firstHasHeavy === false, String(firstHasHeavy));
  check('الصورة التقيلة وصلت في دفعة بعد كده', laterHasHeavy === true, String(laterHasHeavy));
  heavyStudent.close();

  // ---------- ٣١٥: رسائل غلط بتترفض والسيرفر بيفضل شغال ----------
  const bad = new WebSocket(url);
  await new Promise((res) => bad.on('open', res));
  bad.send('مش JSON خالص');
  bad.send(JSON.stringify({ type: 123 }));
  bad.send(JSON.stringify({ type: 'نوع-مش-موجود' }));
  bad.send(JSON.stringify({ type: 'draw-start', stroke: { id: 'x', points: [[0, 0]] }, x: 'ن'.repeat(500000) }));
  bad.send(JSON.stringify({ type: 'quiz-answer', choice: 'abc' }));
  bad.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'طالب رسائل غلط', clientId: 'bad-1' }));
  await sleep(1500);

  const health = await fetch(BASE + '/api/health').then((r) => r.json()).catch(() => null);
  check('السيرفر لسه شغال بعد الرسائل الغلط', health && health.ok === true, JSON.stringify(health));
  const logs = await fetch(BASE + '/api/logs', { headers: { 'x-log-token': 'tkn' } }).then((r) => r.json());
  const rejected = (logs.errors || []).filter((e) => /رسالة مرفوضة/.test(e.where));
  check('الرسائل الغلط اتسجلت في السجل', rejected.length >= 2, JSON.stringify(rejected.map((r) => r.where)).slice(0, 140));
  const types = rejected.map((r) => r.where).join(' | ');
  check('سبب الرفض واضح (نوع مش معروف / طول)', /unknown_type|string_too_long|no_type/.test(types), types.slice(0, 140));

  // الطالب الغلط لسه قادر يدخل ويشتغل عادي بعد الرفض
  const afterJoin = await new Promise((res) => {
    const probe = new WebSocket(url);
    probe.on('open', () => probe.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'طالب عادي', clientId: 'good-1' })));
    probe.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'joined') { probe.close(); res(true); }
    });
    setTimeout(() => res(false), 3000);
  });
  check('طالب جديد لسه يقدر يدخل بعد الرفض', afterJoin === true, String(afterJoin));

  // ---------- حماية من نفس الغلطة: كل نوع رسالة بيبعته العميل لازم يكون معروف للسيرفر ----------
  const fs = require('fs');
  const path2 = require('path');
  const serverSrc = fs.readFileSync(path2.join(__dirname, '..', 'server.js'), 'utf8');
  const knownBlock = serverSrc.match(/const KNOWN_TYPES = new Set\(\[([\s\S]*?)\]\);/)[1];
  const known = new Set([...knownBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]));
  const clientTypes = new Set();
  ['teacher.js', 'student.js', 'board.js'].forEach((file) => {
    const src = fs.readFileSync(path2.join(__dirname, '..', 'public', 'js', file), 'utf8');
    [...src.matchAll(/type:\s*'([a-z-]+)'/g)].forEach((m) => clientTypes.add(m[1]));
  });
  const missing = [...clientTypes].filter((t) => !known.has(t));
  check('كل أنواع رسائل العميل مسموحة في السيرفر', missing.length === 0, missing.join(', '));

  student.close();
  teacher.close();
  bad.close();
  server.kill('SIGKILL');
})();
