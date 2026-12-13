// اختبار حمل: فصل فيه ٣٠ طالب (اتصالات حقيقية) + معلم حقيقي، وسؤال واحد
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const WS = BASE.replace('http', 'ws') + '/ws';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const N = Number(process.env.N || 30);

(async () => {
  const { code } = await (await fetch(BASE + '/api/rooms', { method: 'POST' })).json();
  const teacher = new WebSocket(WS);
  await new Promise((r) => teacher.on('open', r));
  const teacherMsgs = [];
  teacher.on('message', (d) => teacherMsgs.push(JSON.parse(d)));
  teacher.send(JSON.stringify({ type: 'join', role: 'teacher', code }));
  await sleep(400);

  const students = [];
  for (let i = 0; i < N; i += 1) {
    const ws = new WebSocket(WS);
    await new Promise((r) => ws.on('open', r));
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'quiz-start') ws.quiz = m; });
    ws.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'طالب' + (i + 1), clientId: 'load-' + i }));
    students.push(ws);
    await sleep(25);
  }
  await sleep(1200);
  const presence = teacherMsgs.filter((m) => m.type === 'presence').pop();
  console.log('طلاب دخلوا:', presence ? presence.students.length : 0);

  const t0 = Date.now();
  teacher.send(JSON.stringify({
    type: 'quiz-start', kind: 'mcq', text: 'اختبار حمل: ٢ + ٢؟', options: ['٣', '٤', '٥', '٦'],
    correct: 1, seconds: 60, points: 1
  }));
  await sleep(1500);
  const started = students.filter((s) => s.quiz).length;
  console.log('وصلهم السؤال:', started, 'من', N);

  students.forEach((s, i) => s.send(JSON.stringify({ type: 'quiz-answer', choice: i % 4 })));
  let last = null;
  for (let i = 0; i < 40; i += 1) {
    last = teacherMsgs.filter((m) => m.type === 'quiz-counts').pop();
    if (last && last.answered >= N) break;
    await sleep(250);
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log('إجابات وصلت للمعلم:', last ? last.answered : 0, 'من', N, '— بعد', secs, 'ثانية');
  if (last && last.waiting) console.log('لسه ما جاوبوش:', last.waiting.length);
  console.log('توزيع الإجابات:', last ? JSON.stringify(last.counts) : '-');

  students.forEach((s) => s.close());
  teacher.close();
})();
