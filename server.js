// ============================================================
// خادم الفصل المباشر
// Node.js + مكتبة ws فقط (بدون Express ولا أي إطار عمل ثقيل).
// الفكرة: المعلم يفتح غرفة فيأخذ كودًا، والطلاب يدخلون بالكود والاسم.
// كل التزامن المباشر (السبورة، الكويز، الحضور) عبر WebSocket.
// ============================================================

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const ROOM_LIFETIME_MS = 12 * 60 * 60 * 1000; // الغرفة تعيش 12 ساعة ثم تُحذف

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// كل الغرف في الذاكرة: الكود -> بيانات الغرفة
const rooms = new Map();

// حروف الكود بدون المتشابهة (0/O و 1/I) حتى لا يخطئ الطالب في الكتابة
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
  let code;
  do {
    code = Array.from(crypto.randomBytes(5))
      .map((b) => CODE_CHARS[b % CODE_CHARS.length])
      .join('');
  } while (rooms.has(code));
  return code;
}

function createRoom() {
  const code = makeCode();
  const room = {
    code,
    createdAt: Date.now(),
    teacher: null,            // اتصال المعلم
    students: new Map(),      // معرف الطالب -> بيانات الطالب
    strokes: [],              // كل خطوط السبورة (حتى يراها من يدخل متأخرًا)
    allowStudentDraw: false,  // هل سمح المعلم للطلاب بالرسم؟
    quiz: null                // سؤال الكويز الحالي إن وُجد
  };
  rooms.set(code, room);
  return room;
}

// ---------- HTTP: الملفات الثابتة + إنشاء غرفة ----------

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store'
  });
  res.end(data);
}

function serveStatic(pathname, res) {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, relative);

  if (!filePath.startsWith(PUBLIC_DIR)) { // لا نسمح بالخروج خارج مجلد public
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('غير موجود');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  // إنشاء غرفة جديدة
  if (req.method === 'POST' && url.pathname === '/api/rooms') {
    const room = createRoom();
    return sendJson(res, 200, { code: room.code });
  }

  // التأكد من وجود غرفة قبل دخول الطالب
  const match = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{4,8})$/);
  if (req.method === 'GET' && match) {
    const room = rooms.get(match[1]);
    if (!room) return sendJson(res, 404, { error: 'room_not_found' });
    return sendJson(res, 200, { code: room.code, students: room.students.size });
  }

  serveStatic(url.pathname, res);
});

// ---------- WebSocket: كل التزامن المباشر ----------

const wss = new WebSocketServer({ server, path: '/ws' });

function send(ws, message) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(message));
}

// إرسال لكل من في الغرفة ما عدا المرسل
function broadcast(room, message, exceptSocket) {
  if (room.teacher && room.teacher !== exceptSocket) send(room.teacher, message);
  for (const student of room.students.values()) {
    if (student.socket && student.socket !== exceptSocket) send(student.socket, message);
  }
}

// قائمة الحضور كما تظهر للمعلم
function studentList(room) {
  return [...room.students.values()].map((s) => ({
    id: s.id,
    name: s.name,
    joinedAt: s.joinedAt,
    connected: s.connected
  }));
}

function broadcastPresence(room) {
  send(room.teacher, { type: 'presence', students: studentList(room) });
}

// الحالة الكاملة عند الدخول: سبورة + كويز + حضور
function sendState(ws, room) {
  const base = {
    type: 'state',
    code: room.code,
    strokes: room.strokes,
    allowStudentDraw: room.allowStudentDraw
  };

  if (ws.role === 'teacher') {
    send(ws, {
      ...base,
      students: studentList(room),
      quiz: room.quiz ? {
        text: room.quiz.text,
        options: room.quiz.options,
        counts: room.quiz.counts,
        answered: room.quiz.answers.size,
        revealed: room.quiz.revealed,
        correct: room.quiz.revealed ? room.quiz.correct : null
      } : null
    });
  } else {
    send(ws, {
      ...base,
      quiz: room.quiz ? {
        text: room.quiz.text,
        options: room.quiz.options,
        myAnswer: room.quiz.answers.has(ws.clientId) ? room.quiz.answers.get(ws.clientId) : null,
        revealed: room.quiz.revealed,
        correct: room.quiz.revealed ? room.quiz.correct : null
      } : null
    });
  }
}

// هل يحق لهذا الاتصال أن يرسم الآن؟
function canDraw(room, ws) {
  if (ws.role === 'teacher') return true;
  return ws.role === 'student' && room.allowStudentDraw;
}

wss.on('connection', (ws) => {
  ws.room = null;
  ws.role = null;
  ws.clientId = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    // ---- الدخول إلى غرفة ----
    if (msg.type === 'join') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'error', message: 'room_not_found' });

      const name = String(msg.name || '').trim().slice(0, 30) || 'طالب';

      if (msg.role === 'teacher') {
        room.teacher = ws;
        ws.role = 'teacher';
        ws.room = room;
        send(ws, { type: 'joined', role: 'teacher', code: room.code });
        sendState(ws, room);
      } else {
        const clientId = String(msg.clientId || crypto.randomUUID());
        let student = room.students.get(clientId);

        if (!student) {
          // طالب جديد: يُسجَّل في الحضور
          student = { id: clientId, name, joinedAt: Date.now(), connected: true, socket: ws };
          room.students.set(clientId, student);
        } else {
          // نفس الطالب عاد بعد انقطاع أو تحديث الصفحة: لا نكرره في الحضور
          student.name = name;
          student.connected = true;
          student.socket = ws;
        }

        ws.role = 'student';
        ws.room = room;
        ws.clientId = clientId;

        send(ws, { type: 'joined', role: 'student', code: room.code, studentId: clientId });
        sendState(ws, room);
        broadcastPresence(room);
      }
      return;
    }

    const room = ws.room;
    if (!room) return;

    // ---- السبورة ----
    if (msg.type === 'draw-start' && msg.stroke && canDraw(room, ws)) {
      const stroke = {
        id: String(msg.stroke.id),
        tool: msg.stroke.tool === 'eraser' ? 'eraser' : 'pen',
        color: typeof msg.stroke.color === 'string' ? msg.stroke.color : '#111827',
        width: Number(msg.stroke.width) || 4,
        points: Array.isArray(msg.stroke.points) ? msg.stroke.points.slice(0, 1) : []
      };
      room.strokes.push(stroke);
      if (room.strokes.length > 4000) room.strokes.splice(0, 500); // حد للذاكرة
      broadcast(room, { type: 'draw-start', stroke }, ws);
      return;
    }

    if (msg.type === 'draw-move') {
      const stroke = room.strokes.find((s) => s.id === msg.id);
      if (stroke && Array.isArray(msg.points)) {
        stroke.points.push(...msg.points);
        broadcast(room, { type: 'draw-move', id: msg.id, points: msg.points }, ws);
      }
      return;
    }

    if (msg.type === 'draw-end') {
      broadcast(room, { type: 'draw-end', id: msg.id }, ws);
      return;
    }

    if (msg.type === 'clear' && ws.role === 'teacher') {
      room.strokes = [];
      broadcast(room, { type: 'clear' }, ws);
      return;
    }

    if (msg.type === 'undo' && ws.role === 'teacher') {
      room.strokes.pop();
      // بعد الحذف نرسل السبورة كاملة: أبسط وأضمن طريقة للتزامن
      broadcast(room, { type: 'redraw', strokes: room.strokes }, ws);
      send(ws, { type: 'redraw', strokes: room.strokes });
      return;
    }

    if (msg.type === 'set-draw' && ws.role === 'teacher') {
      room.allowStudentDraw = Boolean(msg.allow);
      broadcast(room, { type: 'draw-permission', allow: room.allowStudentDraw });
      return;
    }

    // ---- الكويز ----
    if (msg.type === 'quiz-start' && ws.role === 'teacher') {
      const options = Array.isArray(msg.options) ? msg.options.slice(0, 4).map(String) : [];
      if (!msg.text || options.length < 2) return;

      room.quiz = {
        id: crypto.randomUUID(),
        text: String(msg.text).slice(0, 300),
        options,
        correct: Number.isInteger(msg.correct) ? msg.correct : 0,
        counts: options.map(() => 0),
        answers: new Map(),
        revealed: false
      };

      broadcast(room, { type: 'quiz-start', text: room.quiz.text, options });
      send(ws, { type: 'quiz-counts', counts: room.quiz.counts, answered: 0 });
      return;
    }

    if (msg.type === 'quiz-answer' && ws.role === 'student') {
      const quiz = room.quiz;
      if (!quiz || quiz.revealed) return;
      if (quiz.answers.has(ws.clientId)) return; // إجابة واحدة فقط لكل طالب
      const choice = Number(msg.choice);
      if (!Number.isInteger(choice) || choice < 0 || choice >= quiz.options.length) return;

      quiz.answers.set(ws.clientId, choice);
      quiz.counts[choice] += 1;

      send(ws, { type: 'quiz-answered', choice });
      send(room.teacher, { type: 'quiz-counts', counts: quiz.counts, answered: quiz.answers.size });
      return;
    }

    if (msg.type === 'quiz-reveal' && ws.role === 'teacher' && room.quiz) {
      room.quiz.revealed = true;
      broadcast(room, {
        type: 'quiz-reveal',
        correct: room.quiz.correct,
        counts: room.quiz.counts
      });
      send(ws, { type: 'quiz-counts', counts: room.quiz.counts, answered: room.quiz.answers.size });
      return;
    }

    if (msg.type === 'quiz-end' && ws.role === 'teacher') {
      room.quiz = null;
      broadcast(room, { type: 'quiz-end' });
      return;
    }

    // ---- خروج الطالب ----
    if (msg.type === 'leave' && ws.role === 'student') {
      const student = room.students.get(ws.clientId);
      if (student) student.connected = false;
      broadcastPresence(room);
      return;
    }
  });

  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;

    if (ws.role === 'teacher' && room.teacher === ws) {
      room.teacher = null;
      return;
    }

    if (ws.role === 'student') {
      const student = room.students.get(ws.clientId);
      // نعلّمه غير متصل فقط إذا لم يكن قد دخل من اتصال جديد
      if (student && student.socket === ws) {
        student.connected = false;
        student.socket = null;
        broadcastPresence(room);
      }
    }
  });
});

// فحص دوري للاتصالات الميتة (ping/pong)
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

// تنظيف الغرف القديمة كل ساعة
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.createdAt > ROOM_LIFETIME_MS) rooms.delete(code);
  }
}, 60 * 60 * 1000);

server.listen(PORT, () => {
  console.log('الفصل المباشر يعمل على المنفذ ' + PORT);
});
