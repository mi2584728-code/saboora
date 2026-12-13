// بند ٤٤٢: اختبار حمل بسيط — ٥٠ اتصال في غرفة واحدة وقياس زمن وصول الرسم
const WebSocket = require('ws');
const { spawn } = require('child_process');
const path = require('path');
const PORT = 3243;
const BASE = 'http://127.0.0.1:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));

(async () => {
  const server = spawn('node', [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await sleep(1500);
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);

  const url = 'ws://127.0.0.1:' + PORT + '/ws';
  const clients = [];
  let received = 0;
  let firstAt = 0;
  const N = 50;

  for (let i = 0; i < N; i += 1) {
    const ws = new WebSocket(url);
    clients.push(ws);
    await new Promise((resolve) => ws.on('open', resolve));
    ws.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'طالب ' + (i + 1), clientId: 'load' + i }));
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'draw-start') {
        received += 1;
        if (!firstAt) firstAt = Date.now();
      }
    });
  }
  await sleep(1200);
  check('٥٠ طالب دخلوا الغرفة', clients.every((c) => c.readyState === 1), String(clients.filter((c) => c.readyState === 1).length));

  // المعلم يرسم: نقيس كام واحد وصله الرسم وفي قد إيه
  const teacher = new WebSocket(url);
  await new Promise((resolve) => teacher.on('open', resolve));
  teacher.send(JSON.stringify({ type: 'join', role: 'teacher', code, teacherId: 'load-teacher' }));
  await sleep(800);
  await fetch(BASE + '/api/rooms'); // تأكيد إن السيرفر لسه صاحي

  const t0 = Date.now();
  teacher.send(JSON.stringify({ type: 'draw-start', stroke: { id: 'loadstroke', kind: 'pen', points: [[0.1, 0.1], [0.2, 0.2]], color: '#000', width: 2 } }));
  await sleep(1500);
  const ms = firstAt ? firstAt - t0 : -1;
  check('الرسم وصل لكل الطلبة الـ٥٠', received >= N, received + '/' + N);
  check('الرسم وصل في أقل من ثانية', ms >= 0 && ms < 1000, ms + 'ms');

  // السيرفر لسه بيرد بعد الحمل
  const health = await fetch(BASE + '/api/health').then((r) => r.json()).catch(() => null);
  check('السيرفر لسه صاحي بعد الحمل', health && health.ok === true, JSON.stringify(health));

  clients.forEach((c) => c.close());
  teacher.close();
  server.kill('SIGKILL');
})();
