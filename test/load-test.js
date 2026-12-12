// اختبار حمل: ٥٠ طالب في غرفة واحدة + قياس زمن وصول الرسم
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://127.0.0.1:5100';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function open() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws');
    ws.inbox = [];
    ws.on('message', (raw) => ws.inbox.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const teacher = await open();
  teacher.send(JSON.stringify({ type: 'join', role: 'teacher', code }));
  await sleep(400);

  const students = [];
  const t0 = Date.now();
  for (let i = 0; i < 50; i++) {
    const ws = await open();
    ws.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'طالب ' + i, clientId: 's' + i }));
    students.push(ws);
  }
  const joinMs = Date.now() - t0;
  await sleep(1500);
  const presence = teacher.inbox.filter((m) => m.type === 'presence').pop();
  check('50 students joined one room', presence && presence.students.length === 50, 'joined in ' + joinMs + 'ms');

  // زمن وصول أول نقطة رسم لآخر طالب
  const target = students[students.length - 1];
  const before = target.inbox.length;
  const sentAt = Date.now();
  teacher.send(JSON.stringify({ type: 'draw-start', stroke: { id: 'load-1', tool: 'pen', color: '#111827', width: 0.004, points: [[0.5, 0.5]] } }));
  let latency = -1;
  for (let i = 0; i < 50; i++) {
    if (target.inbox.slice(before).some((m) => m.type === 'draw-start' && m.stroke.id === 'load-1')) { latency = Date.now() - sentAt; break; }
    await sleep(20);
  }
  check('stroke reaches the last student quickly', latency >= 0 && latency < 500, latency + 'ms');

  teacher.close(); students.forEach((s) => s.close());
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
