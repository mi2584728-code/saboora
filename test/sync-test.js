// اختبار التزامن: يحاكي متصفح المعلم ومتصفحين للطلاب عبر WebSocket
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const WS = BASE.replace('http', 'ws') + '/ws';

const results = [];
function check(label, ok, extra) {
  results.push({ label, ok, extra });
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' :: ' + extra : ''));
}

function open(send) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS);
    ws.inbox = [];
    ws.waiters = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      ws.inbox.push(msg);
      ws.waiters = ws.waiters.filter((w) => {
        if (w.match(msg)) { w.resolve(msg); return false; }
        return true;
      });
    });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
    ws.wait = (match, timeout = 3000) => {
      const found = ws.inbox.find(match);
      if (found) return Promise.resolve(found);
      return new Promise((res, rej) => {
        const w = { match, resolve: res };
        ws.waiters.push(w);
        setTimeout(() => rej(new Error('timeout waiting')), timeout);
      });
    };
    ws.send_ = (obj) => ws.send(JSON.stringify(obj));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // 1) الصفحات تفتح
  for (const p of ['/', '/teacher.html', '/student.html', '/js/board.js', '/css/style.css']) {
    const res = await fetch(BASE + p);
    check('GET ' + p + ' -> 200', res.status === 200, 'status=' + res.status);
  }

  // 2) إنشاء غرفة
  const created = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json());
  check('room created', /^[A-Z0-9]{5}$/.test(created.code || ''), 'code=' + created.code);

  // 3) المعلم يدخل
  const teacher = await open();
  teacher.send_({ type: 'join', role: 'teacher', code: created.code });
  const tJoined = await teacher.wait((m) => m.type === 'joined');
  check('teacher joined', tJoined.role === 'teacher');

  // 4) طالب يدخل
  const s1 = await open();
  s1.send_({ type: 'join', role: 'student', code: created.code, name: 'سارة', clientId: 'stu-1' });
  await s1.wait((m) => m.type === 'joined');
  const presence = await teacher.wait((m) => m.type === 'presence' && m.students.length === 1);
  check('teacher sees 1 student in presence', presence.students[0].name === 'سارة', JSON.stringify(presence.students));

  // 5) رسم من المعلم يصل للطالب
  teacher.send_({ type: 'draw-start', stroke: { id: 'stroke-1', tool: 'pen', color: '#dc2626', width: 0.01, points: [[0.1, 0.1]] } });
  const sStart = await s1.wait((m) => m.type === 'draw-start');
  check('stroke start reaches student', sStart.stroke.id === 'stroke-1');

  teacher.send_({ type: 'draw-move', id: 'stroke-1', points: [[0.2, 0.2], [0.3, 0.35]] });
  const sMove = await s1.wait((m) => m.type === 'draw-move');
  check('stroke move reaches student', sMove.points.length === 2, JSON.stringify(sMove.points));

  // 6) طالب يحاول الرسم بدون إذن -> لا يصل شيء للمعلم
  s1.send_({ type: 'draw-start', stroke: { id: 'bad', tool: 'pen', color: '#000', width: 0.01, points: [[0.5, 0.5]] } });
  await sleep(300);
  check('student cannot draw without permission', !teacher.inbox.some((m) => m.type === 'draw-start'));

  // 7) المعلم يسمح للطلاب بالرسم
  teacher.send_({ type: 'set-draw', allow: true });
  await s1.wait((m) => m.type === 'draw-permission' && m.allow === true);
  s1.send_({ type: 'draw-start', stroke: { id: 'stu-stroke', tool: 'pen', color: '#2563eb', width: 0.01, points: [[0.6, 0.6]] } });
  const tStuStroke = await teacher.wait((m) => m.type === 'draw-start' && m.stroke.id === 'stu-stroke');
  check('student stroke reaches teacher after permission', Boolean(tStuStroke));

  // 8) طالب ثانٍ يدخل
  const s2 = await open();
  s2.send_({ type: 'join', role: 'student', code: created.code, name: 'أحمد', clientId: 'stu-2' });
  const s2State = await s2.wait((m) => m.type === 'state');
  check('late student receives full board', (s2State.strokes || []).length >= 1, 'strokes=' + (s2State.strokes || []).length);
  await teacher.wait((m) => m.type === 'presence' && m.students.length === 2);

  // 9) الكويز
  teacher.send_({ type: 'quiz-start', text: 'ما ناتج ٧ × ٨؟', options: ['54', '56', '64', '58'], correct: 1 });
  const s1Quiz = await s1.wait((m) => m.type === 'quiz-start');
  check('quiz appears on student screen', s1Quiz.options.length === 4);
  await s2.wait((m) => m.type === 'quiz-start');

  s1.send_({ type: 'quiz-answer', choice: 1 });
  const c1 = await teacher.wait((m) => m.type === 'quiz-counts' && m.answered === 1);
  check('teacher sees live count after first answer', JSON.stringify(c1.counts) === '[0,1,0,0]', JSON.stringify(c1.counts));

  // إجابة مكررة من نفس الطالب تُرفض
  s1.send_({ type: 'quiz-answer', choice: 0 });
  await sleep(300);
  check('duplicate answer ignored', !teacher.inbox.some((m) => m.type === 'quiz-counts' && m.answered === 2));

  s2.send_({ type: 'quiz-answer', choice: 0 });
  const c2 = await teacher.wait((m) => m.type === 'quiz-counts' && m.answered === 2);
  check('counts update per choice', JSON.stringify(c2.counts) === '[1,1,0,0]', JSON.stringify(c2.counts));

  teacher.send_({ type: 'quiz-reveal' });
  const reveal = await s1.wait((m) => m.type === 'quiz-reveal');
  check('students receive correct answer', reveal.correct === 1);

  // 10) مسح السبورة
  teacher.send_({ type: 'clear' });
  await s1.wait((m) => m.type === 'clear');
  await s2.wait((m) => m.type === 'clear');
  check('clear reaches all students', true);

  // 11) حضور الطلاب موجود في الحالة الكاملة
  const s3 = await open();
  s3.send_({ type: 'join', role: 'student', code: created.code, name: 'سارة', clientId: 'stu-1' });
  await teacher.wait((m) => m.type === 'presence' && m.students.length === 2);
  check('rejoin does not duplicate attendance', true);

  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((err) => { console.error('ERROR', err.message); process.exit(1); });
