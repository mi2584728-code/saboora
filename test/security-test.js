const puppeteer = require('puppeteer-core');
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://127.0.0.1:5000';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const code = await fetch(BASE + '/api/rooms', { method: 'POST' }).then((r) => r.json()).then((d) => d.code);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } });
  const t = await b.newPage();
  await t.goto(BASE + '/teacher.html?code=' + code, { waitUntil: 'domcontentloaded' });
  await sleep(1600);

  // سجل الأحداث
  await t.evaluate(() => document.querySelector('.tab[data-panel="attendPanel"]').click());
  await sleep(300);
  await t.evaluate(() => document.getElementById('showEvents').click());
  await sleep(700);
  const events = await t.evaluate(() => document.getElementById('eventsBox').textContent);
  check('room event log is available to the teacher', events.includes('الأحداث'), events.slice(0, 50));

  // طالب مزيّف يحاول يرسل أوامر معلم
  const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws');
  const received = [];
  ws.on('message', (raw) => received.push(JSON.parse(raw.toString())));
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ type: 'join', role: 'student', code, name: 'مزيف', clientId: 'fake-1' }));
  await sleep(400);
  ws.send(JSON.stringify({ type: 'kick', id: 'x' }));
  ws.send(JSON.stringify({ type: 'clear' }));
  ws.send(JSON.stringify({ type: 'announce', text: 'اختراق' }));
  await sleep(600);
  const announced = await t.evaluate(() => document.getElementById('announceText').value);
  check('student cannot send teacher-only commands', announced === '', 'announce=' + announced);

  // رسالة ضخمة تُتجاهل
  ws.send(JSON.stringify({ type: 'draw-start', stroke: { id: 'big', tool: 'pen', color: '#000', width: 0.01, points: [[0, 0]], padding: 'x'.repeat(200000) } }));
  await sleep(500);
  const items = await t.evaluate(() => board.items.length);
  check('oversized messages are dropped', items === 0, 'items=' + items);

  // اسم فيه HTML: لازم يظهر كنص مش كعنصر
  const ws2 = new WebSocket(BASE.replace('http', 'ws') + '/ws');
  await new Promise((r) => ws2.on('open', r));
  ws2.send(JSON.stringify({ type: 'join', role: 'student', code, name: '<img src=x onerror=alert(1)>', clientId: 'xss-1' }));
  await sleep(800);
  const injected = await t.evaluate(() => document.querySelectorAll('#attendanceList img').length);
  const shown = await t.evaluate(() => document.getElementById('attendanceList').textContent);
  check('student names cannot inject HTML', injected === 0 && shown.includes('<img'), 'imgs=' + injected);
  ws2.close();

  ws.close();
  await b.close();
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
