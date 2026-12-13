// ============================================================
// خادم سبورة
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

// محاولات دخول بكود غير موجود (للعرض في سجل المعلم)
const failedAttempts = [];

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

// عدد الغرف اللي كل جهاز عملها في آخر ١٠ دقايق (حماية من الإغراق)
const roomCreations = new Map();

// سجل أخطاء مركزي: آخر ٥٠ خطأ في الذاكرة (بيتقرأ بتوكن من متغير بيئة)
const errorLog = [];

function logError(where, error) {
  errorLog.push({
    at: new Date().toISOString(),
    where: String(where || ''),
    message: String((error && error.message) || error || '').slice(0, 500)
  });
  if (errorLog.length > 50) errorLog.shift();
  console.error('[خطأ] ' + where + ' — ' + ((error && error.stack) || error));
}

function createRoom(fixedCode) {
  const code = fixedCode || makeCode();
  const room = {
    code,
    createdAt: Date.now(),
    teacher: null,            // اتصال المعلم
    students: new Map(),      // معرف الطالب -> بيانات الطالب
    strokes: [],              // كل عناصر السبورة (حتى يراها من يدخل متأخرًا)
    future: [],               // عناصر محذوفة للتراجع عنها (إعادة)
    grid: false,              // شبكة خلفية على السبورة
    gridSize: 16,             // عدد المربعات في عرض السبورة (بند ٤٠٠)
    locked: false,            // السبورة مقفولة مؤقتًا وقت الشرح
    allowStudentDraw: false,  // هل سمح المعلم للطلاب بالرسم؟
    understanding: null,      // آخر سؤال «هل وصلت الفكرة؟» ونتايجه
    teams: [],                // فرق الفصل: [{ name, members: [معرّف الطالب] }]
    teamTotals: new Map(),    // مجموع نقاط كل فريق عبر الأسئلة
    spotlight: { on: false, x: 0.5, y: 0.5, radius: 0.18 }, // تظليل للتركيز
    quiz: null,               // سؤال الكويز الحالي إن وُجد
    announcement: '',         // إعلان مثبت للطلاب
    notes: '',                // ملاحظات المعلم على الحصة
    homework: '',             // واجب آخر الحصة
    summary: [],              // ملخص الحصة اللي اتبعت للطلبة
    chat: [],                 // آخر رسائل الدردشة
    waitingMode: false,       // هل الطلاب يستنوا موافقة المعلم قبل الدخول؟
    pending: new Map(),       // طلاب مستنيين الموافقة
    title: '',                // اسم السنتر/المدرسة اللي يظهر للطلاب
    accent: '#2563eb',        // لون المكان
    seq: 0,                   // ترتيب رسائل السبورة (لمنع القديم اللي بيوصل متأخر)
    pageIndex: 0,             // صفحة السبورة الحالية
    pages: null,              // صفحات السبورة (كل صفحة مصفوفة عناصر)
    events: [],               // سجل أحداث مختصر (للمعلم)
    closed: false,            // قفل الدخول بعد بدء الحصة
    password: '',             // كلمة سر اختيارية للغرفة
    startAt: 0,               // موعد بداية الحصة (للإشعار اللي قبلها)
    startNotice: '',          // نص الإشعار اللي بيظهر للطلاب قبل البداية
    attempts: [],             // محاولات دخول فاشلة (للمعلم)
    quizHistory: [],          // كل الأسئلة اللي اتعرضت في الحصة
    scores: new Map()         // نتيجة كل طالب: إجابات صح
  };
  // أول صفحة بتشاور على نفس مصفوفة العناصر، فأي رسم جديد بيتحفظ فيها تلقائيًا
  room.pages = [room.strokes];
  rooms.set(code, room);
  return room;
}

// تقريب الإحداثيات لـ ٤ أرقام عشرية: نفس الشكل على الشاشة وحجم بيانات أقل
function roundPoint(p) {
  return [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000];
}

// بنزوّد رقم تسلسل على رسائل السبورة، فالعميل يقدر يرفض اللي يوصل متأخر
function withSeq(room, msg) {
  room.seq += 1;
  return { ...msg, seq: room.seq };
}

// دخول طالب فعلي للغرفة (بيتستخدم في الدخول العادي وبعد موافقة المعلم)
function handleStudentEntry(room, ws, name, clientId, deviceId, studentRole) {
  // غرفة الديمو: نفس الاسم بيرجع لنفس السجل، فالأسماء ماتتراكمش (طالب ديمو (2) (3)…)
  if (room.code === 'DEMO1') {
    const existing = [...room.students.values()].find((st) => st.name === name);
    if (existing) clientId = existing.id;
  }
  let student = room.students.get(clientId);

  // نفس الطالب من جهاز/تاب تاني: بنعرفها من بصمة الجهاز + نفس الاسم،
  // فبنقفل التبويب القديم وبنكمّل بنفس السجل (نفس النقط والملاحظات)
  if (!student && deviceId) {
    const twin = [...room.students.values()].find(
      (st) => st.deviceId === deviceId && st.name === name && st.connected
    );
    if (twin) {
      student = twin;
      if (twin.socket && twin.socket !== ws) {
        send(twin.socket, { type: 'session_moved' });
        try { twin.socket.close(); } catch { /* تجاهل */ }
      }
      logEvent(room, name + ' فتح الفصل من تبويب تاني — التبويب القديم اتقفل');
    }
  }

  if (!student) {
    // بالِتة أوسع (بند ٤٨٧): ١٢ لون عشان الألوان ما تتكررش بسرعة في الفصل الكبير
    const palette = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2',
      '#db2777', '#65a30d', '#ea580c', '#0d9488', '#4f46e5', '#b45309'];
    let uniqueName = name;
    let counter = 2;
    const taken = () => [...room.students.values()].some((st) => st.name === uniqueName);
    while (taken()) {
      uniqueName = name + ' (' + counter + ')';
      counter += 1;
      if (counter > 50) break;
    }
    student = {
      id: clientId,
      name: uniqueName,
      joinedAt: Date.now(),
      connected: true,
      socket: ws,
      deviceId: deviceId || '',
      color: palette[room.students.size % palette.length]
    };
    room.students.set(clientId, student);
  } else {
    student.name = name;
    student.connected = true;
    // نفس الطالب رجع من تاب/جهاز تاني (نفس المعرّف): التاب القديم لازم يقف
    // ويقول له إيه اللي حصل، بدل ما يفضل شايف سبورة قديمة ساكتة.
    if (student.socket && student.socket !== ws && student.socket.readyState === 1) {
      send(student.socket, { type: 'session_moved' });
      try { student.socket.close(); } catch { /* تجاهل */ }
    }
    student.socket = ws;
  }

  ws.role = 'student';
  ws.room = room;
  ws.clientId = clientId;

  // الدور بيتخزن مع الطالب، فلو الصفحة اتعملها تحديث بيرجع مستمع زي ما كان
  if (studentRole) student.role = studentRole;

  send(ws, { type: 'joined', role: 'student', code: room.code, studentId: clientId, color: student.color, name: student.name });
  sendState(ws, room);
  broadcastPresence(room);
  logEvent(room, name + ' دخل الفصل');
  if (room.teacher && room.teacher.readyState === 1) {
    send(room.teacher, { type: 'toast', text: name + ' دخل الفصل' });
  }
}

// باقي عناصر السبورة بعد أول دفعة (بند ٢٩٩): كل رسالة ١٥٠ عنصر،
// وكل واحدة معاها رقمها عشان العميل يعرف لو وصلت متأخرة.
function sendStrokeChunks(ws, room, from) {
  const CHUNK = 150;
  const isHeavy = (item) => typeof item.src === 'string' && item.src.length > 20000;
  const all = [...room.strokes.filter((item) => !isHeavy(item)), ...room.strokes.filter((item) => isHeavy(item))];
  for (let i = from, part = 0; i < all.length; i += CHUNK, part += 1) {
    const slice = all.slice(i, i + CHUNK);
    const last = i + CHUNK >= all.length;
    send(ws, { type: 'strokes-chunk', strokes: slice, part, last });
  }
}

// ---------- تحقق مركزي من كل رسالة (بند ٣١٥) ----------
// قبل أي تنفيذ، بنتأكد إن الرسالة بشكل صحيح: نوع معروف، وطول النصوص معقول،
// والأرقام أرقام فعلية. أي رسالة مش مطابقة بتترمي وبتتسجل، والسيرفر بيكمل.
const KNOWN_TYPES = new Set([
  'announce',
  'answer',
  'approve-student',
  'attendance-mark',
  'behavior',
  'behavior-note',
  'board-flag',
  'board-restore',
  'chat',
  'clear',
  'clear-student-ink',
  'close-room',
  'coverage',
  'cursor',
  'cursor-off',
  'dm',
  'draw-end',
  'draw-move',
  'draw-start',
  'export-room',
  'get-attempts',
  'get-events',
  'get-pages',
  'groups',
  'homework',
  'homework-from-quiz',
  'item-add',
  'item-delete',
  'item-order',
  'item-update',
  'join',
  'join-token',
  'kick',
  'kick-all',
  'lesson-schedule',
  'lesson-timer',
  'mark-attendance',
  'mark-all-attendance',
  'new-lesson',
  'mute',
  'notes',
  'offer',
  'page-add',
  'page-delete',
  'page-select',
  'page-switch',
  'pending-approve',
  'pending-reject',
  'ping',
  'points',
  'pong',
  'quiz-answer',
  'quiz-bank',
  'quiz-end',
  'quiz-reveal',
  'quiz-start',
  'raise',
  'redo',
  'redraw',
  'reject-student',
  'reset-lesson',
  'restore-board',
  'resync',
  'room-brand',
  'room-password',
  'rtc-answer',
  'rtc-ice',
  'rtc-offer',
  'rtc-stop',
  'save-board',
  'save-notes',
  'set-draw',
  'set-password',
  'set-role',
  'set-teams',
  'signal',
  'spotlight',
  'stroke-replace',
  'summary',
  'task-end',
  'task-start',
  'tasks-set',
  'understanding-answer',
  'understanding-check',
  'undo',
  'view',
  'waiting-mode',
  'quiz-lock',
  'anon-question',
  'temp-leave',
  'get-quality',
  'restore-attendance',
  'homework-done',
  'clear-signals'
]);

// أقصى طول مسموح لأي نص جوه رسالة
const MAX_STRING = 400000;

function validateMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return 'not_object';
  if (typeof msg.type !== 'string') return 'no_type';
  if (msg.type.length > 40) return 'type_too_long';
  if (!KNOWN_TYPES.has(msg.type)) return 'unknown_type';
  for (const [key, value] of Object.entries(msg)) {
    if (typeof value === 'string' && value.length > MAX_STRING) return 'string_too_long:' + key;
    if (typeof value === 'number' && !Number.isFinite(value)) return 'bad_number:' + key;
  }
  return null;
}

// ---------- HTTP: الملفات الثابتة + إنشاء غرفة ----------

// ---------- المراكز (لوحة مدير المركز) ----------
const centres = new Map();   // كود الدعوة -> المركز

function makeCentreCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 200; attempt++) {
    let out = '';
    for (let i = 0; i < 6; i++) out += alphabet[crypto.randomInt(alphabet.length)];
    if (!centres.has(out)) return out;
  }
  return 'C' + Date.now().toString(36).slice(-5).toUpperCase();
}

function findCentreMember(token) {
  if (!token) return null;
  for (const centre of centres.values()) {
    const member = centre.members.find((m) => m.token === token);
    if (member) return { centre, member };
  }
  return null;
}

// بنحفظ المراكز في ملف لو الإعدادات بتسمح (الخطة المجانية بتفقد الملفات عند إعادة التشغيل)
function saveCentres() {
  try {
    const fs = require('fs');
    const dir = require('path').join(__dirname, 'data');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      require('path').join(dir, 'centres.json'),
      JSON.stringify([...centres.values()], null, 2)
    );
  } catch { /* التخزين على القرص مش متاح — بنكمل في الذاكرة */ }
}

function loadCentres() {
  try {
    const fs = require('fs');
    const file = require('path').join(__dirname, 'data', 'centres.json');
    if (!fs.existsSync(file)) return;
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const centre of list) {
      if (centre && centre.inviteCode) centres.set(centre.inviteCode, centre);
    }
  } catch { /* تجاهل */ }
}

// قراءة جسم JSON صغير (بنستخدمها في مسارات المراكز)
function readJsonBody(req, done) {
  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 4000) req.destroy();
  });
  req.on('end', () => {
    let parsed = {};
    try { parsed = JSON.parse(body || '{}'); } catch { parsed = {}; }
    done(parsed);
  });
}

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
  // لو رد تاني اتبعت بالفعل (مسار API ما لقاش حالته) مينفعش نكتب هيدرز تانية
  if (res.headersSent || res.writableEnded) return;
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, relative);

  if (!filePath.startsWith(PUBLIC_DIR)) { // لا نسمح بالخروج خارج مجلد public
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (res.headersSent || res.writableEnded) return;
    if (err) {
      // صفحة 404 بالهوية بدل نص عادي
      return fs.readFile(path.join(PUBLIC_DIR, '404.html'), (e2, page) => {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(e2 ? 'غير موجود' : page);
      });
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      // تخزين مؤقت قصير للملفات الثابتة (CSS/JS) لتسريع التحميل
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    res.end(data);
  });
}

// نسخة التطبيق ووقت التشغيل — بيستخدموا في صفحة حالة الخدمة
const APP_VERSION = (() => {
  try {
    return JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'package.json'), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();
const STARTED_AT = new Date().toISOString();

// غرفة الديمو: بتتعمل مرة واحدة وبتبقى جاهزة على طول (أزرار الأدوار في الصفحة الرئيسية)
function ensureDemoRoom() {
  let room = rooms.get('DEMO1');
  if (!room) {
      room = createRoom('DEMO1');
      room.title = 'غرفة ديمو — سبورة';
      room.notes = 'غرفة تجريبية: بياناتها وهمية ومش بتوصل لأي بيانات حقيقية.';
      room.homework = 'جرّب: ارسم حاجة على السبورة، وبعدها ابعت سؤال للطالب الديمو.';
      room.strokes.push({
        id: 'demo-text',
        kind: 'text',
        x: 0.08,
        y: 0.12,
        text: 'أهلًا في غرفة الديمو 👋',
        color: '#1d4ed8',
        size: 0.06,
        author: 'teacher'
      });
      room.strokes.push({
        id: 'demo-stroke',
        kind: 'stroke',
        tool: 'pen',
        color: '#16a34a',
        width: 0.004,
        points: [[0.1, 0.3], [0.25, 0.35], [0.4, 0.3], [0.55, 0.36]],
        author: 'teacher'
      });
      room.tasks = [
        { id: 'task0', text: 'شرح الفكرة الأولى', done: true },
        { id: 'task1', text: 'سؤال سريع على الفصل', done: false }
      ];
      room.announcement = 'دي غرفة ديمو: جرّب فيها براحتك.';
  }
  // ننضّف الزوار القدام اللي مش متصلين، عشان الأسماء ماتتراكمش (طالب ديمو (2) (3)…)
  for (const [id, student] of room.students) {
    if (!student.connected) room.students.delete(id);
  }
  return room;
}

// مسار غرفة الديمو: بيرجّع روابط الأدوار التلاتة
function demoRoomResponse(room) {
  return {
    code: room.code,
    teacherUrl: '/teacher.html?code=' + room.code,
    studentUrl: '/student.html?code=' + room.code + '&name=' + encodeURIComponent('طالب ديمو'),
    listenerUrl: '/student.html?code=' + room.code + '&name=' + encodeURIComponent('مستمع ديمو') + '&role=listener'
  };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  // إنشاء غرفة جديدة
  // فحص سريع: هل السيرفر شغال؟ (بيستخدمه أي مراقبة خارجية)
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      version: APP_VERSION,
      startedAt: STARTED_AT,
      uptimeSeconds: Math.round(process.uptime())
    });
  }

  // حذف غرفة بطلب صاحبها + شهادة حذف (بند «شهادة حذف البيانات»)
  if (req.method === 'POST' && url.pathname === '/api/delete-room') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2000) req.destroy();
    });
    req.on('end', () => {
      let code = '';
      try { code = String(JSON.parse(body || '{}').code || '').trim().toUpperCase(); } catch { code = ''; }
      if (!code) return sendJson(res, 400, { error: 'code_required' });
      const room = rooms.get(code);
      if (!room) return sendJson(res, 404, { error: 'room_not_found' });
      // نقفل أي اتصال شغال على الغرفة، وبعدها نمسحها من الذاكرة
      try { if (room.teacher) room.teacher.close(); } catch { /* تجاهل */ }
      for (const student of room.students.values()) {
        try { if (student.socket) student.socket.close(); } catch { /* تجاهل */ }
      }
      rooms.delete(code);
      const certificate = {
        code,
        deletedAt: new Date().toISOString(),
        items: 'كل محتوى الغرفة (سبورة، أسئلة، إجابات، حضور)',
        // بصمة قصيرة عشان الشهادة تبقى قابلة للتحقق إنها من نفس الطلب
        fingerprint: crypto.createHash('sha256')
          .update(code + ':' + Date.now() + ':' + Math.random())
          .digest('hex')
          .slice(0, 24)
      };
      console.log('[حذف غرفة] ' + code);
      return sendJson(res, 200, { ok: true, certificate });
    });
    return;
  }

  // إحصاءات بسيطة للسيرفر (عدد الغرف والطلاب والذاكرة) — من غير أي بيانات شخصية
  // سجل الأخطاء: محمي بتوكن في متغير بيئة (LOG_TOKEN)، ولو مش متظبط بيرجّع 404
  if (req.method === 'GET' && url.pathname === '/api/logs') {
    const token = process.env.LOG_TOKEN;
    if (!token) return sendJson(res, 404, { error: 'not_found' });
    const given = req.headers['x-log-token'] || url.searchParams.get('token');
    if (given !== token) return sendJson(res, 401, { error: 'unauthorized' });
    return sendJson(res, 200, { count: errorLog.length, errors: errorLog.slice().reverse() });
  }

  // أخطاء المتصفح عند الطالب أو المعلم: بتتجمع في نفس سجل الأخطاء المركزي
  if (req.method === 'POST' && url.pathname === '/api/client-error') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 4000) req.destroy();
    });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        const page = String(data.page || '').slice(0, 40);
        const message = String(data.message || '').slice(0, 300);
        if (message) {
          errorLog.push({
            at: new Date().toISOString(),
            where: 'متصفح: ' + page,
            message
          });
          if (errorLog.length > 50) errorLog.shift();
          console.error('[خطأ متصفح] ' + page + ' — ' + message);
        }
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, 400, { ok: false });
      }
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/stats') {
    let students = 0;
    for (const room of rooms.values()) students += room.students.size;
    const mem = process.memoryUsage();
    return sendJson(res, 200, {
      rooms: rooms.size,
      students,
      memoryMB: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      uptimeMinutes: Math.round(process.uptime() / 60)
    });
  }

  // ---------- حساب المركز (لوحة المدير + أدوار + كود دعوة) ----------
  // مركز = مجموعة معلمين. كل عضو ليه دور: مدير / معلم / مساعد، وكل واحد ليه توكن.
  // الغرف اللي بتتعمل بعضوية المركز بتتسجل باسم صاحبها، فاللوحة تقدر تجمع الأرقام.
  if (req.method === 'POST' && url.pathname === '/api/centre') {
    return readJsonBody(req, (body) => {
      const name = String(body.name || '').trim().slice(0, 60);
      const adminName = String(body.adminName || '').trim().slice(0, 30);
      if (!name || !adminName) return sendJson(res, 400, { error: 'name_required' });
      if (centres.size >= 200) return sendJson(res, 503, { error: 'too_many_centres' });
      const inviteCode = makeCentreCode();
      const admin = { id: crypto.randomUUID(), name: adminName, role: 'admin', token: crypto.randomBytes(16).toString('hex'), joinedAt: Date.now() };
      const centre = { id: crypto.randomUUID(), name, inviteCode, createdAt: Date.now(), members: [admin], sessions: [] };
      centres.set(inviteCode, centre);
      saveCentres();
      return sendJson(res, 200, {
        token: admin.token,
        role: 'admin',
        name: adminName,
        centre: { name: centre.name, inviteCode: centre.inviteCode }
      });
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/centre/join') {
    return readJsonBody(req, (body) => {
      const inviteCode = String(body.inviteCode || '').trim().toUpperCase();
      const name = String(body.name || '').trim().slice(0, 30);
      const role = body.role === 'assistant' ? 'assistant' : 'teacher';
      if (!inviteCode || !name) return sendJson(res, 400, { error: 'missing_fields' });
      const centre = centres.get(inviteCode);
      if (!centre) return sendJson(res, 404, { error: 'centre_not_found' });
      if (centre.members.length >= 60) return sendJson(res, 429, { error: 'centre_full' });
      // نفس الاسم في نفس المركز بيرجع لنفس العضوية بدل ما نكرر
      let member = centre.members.find((m) => m.name === name && m.role === role);
      if (!member) {
        member = { id: crypto.randomUUID(), name, role, token: crypto.randomBytes(16).toString('hex'), joinedAt: Date.now() };
        centre.members.push(member);
        saveCentres();
      }
      return sendJson(res, 200, {
        token: member.token,
        role: member.role,
        name: member.name,
        centre: { name: centre.name, inviteCode: centre.inviteCode }
      });
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/centre/dashboard') {
    const token = String(url.searchParams.get('token') || '');
    const found = findCentreMember(token);
    if (!found) return sendJson(res, 401, { error: 'unauthorized' });
    const { centre, member } = found;
    // المدير بيشوف المركز كله، المعلم والمساعد بيشوفوا سطرهم بس
    const visible = member.role === 'admin' ? centre.members : centre.members.filter((m) => m.id === member.id);
    const rows = visible.map((m) => {
      const sessions = centre.sessions.filter((session) => session.memberId === m.id);
      // عدد الطلاب الحالي بيتقرأ من الغرف الشغالة دلوقتي
      const liveStudents = sessions.reduce((sum, session) => {
        const room = rooms.get(session.code);
        return sum + (room ? room.students.size : 0);
      }, 0);
      return {
        id: m.id,
        name: m.name,
        role: m.role,
        sessions: sessions.length,
        lastSessionAt: sessions.length ? sessions[sessions.length - 1].at : null,
        liveStudents,
        attendanceTotal: sessions.reduce((sum, session) => sum + (session.students || 0), 0)
      };
    });
    const totalSessions = rows.reduce((sum, row) => sum + row.sessions, 0);
    const totalAttendance = rows.reduce((sum, row) => sum + row.attendanceTotal, 0);
    const average = rows.length ? Math.round((totalAttendance / Math.max(1, totalSessions)) * 10) / 10 : 0;
    return sendJson(res, 200, {
      centre: { name: centre.name, inviteCode: centre.inviteCode, createdAt: centre.createdAt },
      me: { name: member.name, role: member.role },
      rows,
      totals: { members: centre.members.length, sessions: totalSessions, attendance: totalAttendance, averagePerSession: average },
      // تنبيه: المراكز محفوظة في ذاكرة الخدمة، فإعادة التشغيل بتمسحها
      storageNote: 'المراكز محفوظة في ذاكرة الخدمة؛ إعادة تشغيل الخدمة المجانية بتمسحها.'
    });
  }

  // غرفة الديمو (أزرار الأدوار في الصفحة الرئيسية)
  if (req.method === 'POST' && url.pathname === '/api/demo-room') {
    return sendJson(res, 200, demoRoomResponse(ensureDemoRoom()));
  }

  if (req.method === 'POST' && url.pathname === '/api/rooms') {
    // حد أقصى لعدد الغرف المتزامنة (حماية الذاكرة على الخطة المجانية)
    if (rooms.size >= 200) return sendJson(res, 503, { error: 'too_many_rooms' });
    // حد لعدد الغرف اللي نفس الجهاز يقدر يعملها في وقت قصير (حماية من الإغراق)
    const ip = String(req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const recent = (roomCreations.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (recent.length >= 20) return sendJson(res, 429, { error: 'too_many_rooms_from_you' });
    recent.push(now);
    roomCreations.set(ip, recent);
    const room = createRoom();
    // لو الغرفة اتعملت من عضو مركز، بنسجل الحصة في المركز
    readJsonBody(req, (body) => {
      const found = findCentreMember(String(body.centreToken || ''));
      if (found) {
        found.centre.sessions.push({
          code: room.code,
          memberId: found.member.id,
          memberName: found.member.name,
          at: Date.now(),
          students: 0
        });
        if (found.centre.sessions.length > 500) found.centre.sessions.shift();
        saveCentres();
      }
      return sendJson(res, 200, { code: room.code });
    });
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
    connected: s.connected,
    leftAt: s.leftAt || null,
    manual: s.manual || null,
    color: s.color,
    muted: Boolean(s.muted),
    handUp: Boolean(s.handUp),
    away: Boolean(s.away),
    points: s.points || 0,
    role: s.role || 'speaker',
    hands: s.hands || 0,
    answers: s.answers || 0,
    signals: s.signals || {},
    lastActive: s.lastActive || s.joinedAt || null,
    homeworkDone: s.homeworkDone || null,
    behavior: s.behavior || []
  }));
}

// نضيف حدثًا لسجل الغرفة (آخر ٥٠ حدث)
function logEvent(room, text) {
  room.events.push({ at: Date.now(), text });
  if (room.events.length > 50) room.events.shift();
}

// أسماء الطلاب المتصلين اللي لسه ما جاوبوش السؤال الحالي
function notAnsweredYet(room) {
  const quiz = room.quiz;
  if (!quiz) return [];
  return [...room.students.values()]
    .filter((s) => s.connected && !quiz.answers.has(s.id))
    .map((s) => s.name)
    .slice(0, 40);
}

function broadcastPresence(room) {
  send(room.teacher, { type: 'presence', students: studentList(room) });
}

// الحالة الكاملة عند الدخول: سبورة + كويز + حضور
function sendState(ws, room) {
  // السبورة الكبيرة بتتبعت على دفعات (بند ٢٩٩): أول رسالة فيها أول ١٥٠ عنصر
  // والباقي بييجي في رسائل صغيرة، فالطالب بيشوف السبورة بسرعة بدل ما يستنى كل حاجة.
  // بند ٣٠٨: العناصر الخفيفة (خطوط ونصوص) بتيجي الأول، والملفات التقيلة
  // (صور وتعليقات صوتية) بتتبعت في الدفعات اللي بعدها، فالسبورة تبان بسرعة.
  const CHUNK = 150;
  const isHeavy = (item) => typeof item.src === 'string' && item.src.length > 20000;
  const light = room.strokes.filter((item) => !isHeavy(item));
  const heavy = room.strokes.filter((item) => isHeavy(item));
  const all = [...light, ...heavy];
  const firstChunk = all.slice(0, CHUNK);
  const restCount = Math.max(0, all.length - firstChunk.length);

  const base = {
    type: 'state',
    code: room.code,
    strokes: firstChunk,
    strokesTotal: all.length,
    strokesMore: restCount,
    pageIndex: room.pageIndex,
    pageCount: room.pages.length,
    grid: room.grid,
    gridSize: room.gridSize,
    locked: room.locked,
    announcement: room.announcement,
    startAt: room.startAt || 0,
    startNotice: room.startNotice || '',
    closed: room.closed,
    view: room.view || null,
    notes: room.notes || '',
    homework: room.homework || '',
    summary: room.summary || [],
    chat: room.chat.slice(-30),
    title: room.title || '',
    accent: room.accent || '#2563eb',
    hasPassword: Boolean(room.password),
    allowStudentDraw: room.allowStudentDraw,
    spotlight: room.spotlight,
    // وقت نهاية الحصة (مؤقت الحصة) — بيتشاف للمعلم والطالب ويفضل بعد الريفريش
    lessonEnd: room.lessonEnd || 0,
    lessonStart: room.lessonStart || 0,
    // مهمة مؤقتة شغالة دلوقتي (بند ٤٢٧): اللي يدخل أو يعمل تحديث وسط المهمة يلاقيها
    task: (room.task && room.task.endsAt > Date.now())
      ? { text: room.task.text, endsAt: room.task.endsAt }
      : null
  };

  if (ws.role === 'teacher') {
    send(ws, {
      ...base,
      students: studentList(room),
      participation: [...room.students.values()].map((st) => ({
        name: st.name,
        points: st.points || 0,
        answers: st.answers || 0,
        participated: (st.points || 0) > 0 || (st.answers || 0) > 0
      })),
      quiz: room.quiz ? {
        kind: room.quiz.kind,
        text: room.quiz.text,
        options: room.quiz.options,
        counts: room.quiz.counts,
        answered: room.quiz.answers.size,
        revealed: room.quiz.revealed,
        correct: room.quiz.revealed ? room.quiz.correct : null,
        classSize: room.students.size,
        points: room.quiz.points || 2
      } : null,
      leaderboard: leaderboard(room),
      history: room.quizHistory
    });
  } else {
    const me = room.students.get(ws.clientId);
    send(ws, {
      ...base,
      // نقط الطالب نفسه (بند ٤٩٥)
      role: me ? (me.role || 'speaker') : 'speaker',
      myPoints: me ? (me.points || 0) : 0,
      quiz: room.quiz ? {
        kind: room.quiz.kind,
        text: room.quiz.text,
        options: room.quiz.options,
        myAnswer: room.quiz.answers.has(ws.clientId) ? room.quiz.answers.get(ws.clientId) : null,
        revealed: room.quiz.revealed,
        correct: room.quiz.revealed ? room.quiz.correct : null
      } : null
    });
  }

  // لو فيه عناصر أكتر من أول دفعة، نبعتها ورا الحالة على طول
  if (room.strokes.length > 150) {
    sendStrokeChunks(ws, room, 150);
  }
}

// تفاصيل إجابات الطلاب: الاسم والخيار (للمعلم فقط)
// هل الإجابة صح؟ (نستخدمها في الكشف وإعادة السؤال للغلطانيين)
function isAnswerRight(quiz, answer) {
  if (quiz.kind === 'poll' || quiz.kind === 'open') return true;   // مفيش إجابة صح، دي مشاركة
  if (quiz.kind === 'short' || quiz.kind === 'blank') {
    return String(answer).trim() === String(quiz.options[0] || '').trim();
  }
  if (quiz.kind === 'order' || quiz.kind === 'match') {
    if (!Array.isArray(answer)) return false;
    return answer.every((value, index) => value === index);
  }
  return answer === quiz.correct;
}

function quizDetail(room, quiz) {
  return [...quiz.answers.entries()].map(([id, answer]) => {
    // الترتيب والتوصيل: بنحوّل أرقام الإجابة لنصوص الخيارات
    // في التوصيل بنحوّل الزوج لنص «شمال → يمين»، وفي الترتيب بنعرض الخطوات بالترتيب
    const orderText = Array.isArray(answer)
      ? answer.map((n) => {
        const value = quiz.options[n] || '';
        return quiz.kind === 'match'
          ? String(value).split('|').map((part) => part.trim()).join(' → ')
          : value;
      }).join(' ← ')
      : null;
    return {
      id,
      name: (room.students.get(id) || {}).name || 'طالب',
      choice: typeof answer === 'number' ? answer : null,
      text: typeof answer === 'string' ? answer : orderText,
      correct: isAnswerRight(quiz, answer),
      // زمن الإجابة بالثواني (بند ٤٢٤): بترتيب مين أسرع
      seconds: Math.round((quiz.answerTimes.get(id) || 0) / 100) / 10
    };
  });
}

// لوحة النتائج: الطلاب مرتبين حسب عدد الإجابات الصح
function leaderboard(room) {
  return [...room.scores.entries()]
    .map(([id, score]) => ({ name: score.name, correct: score.correct, answered: score.answered }))
    .sort((a, b) => b.correct - a.correct || b.answered - a.answered)
    .slice(0, 10);
}

// هل يحق لهذا الاتصال أن يرسم الآن؟
function canDraw(room, ws) {
  if (room.locked) return false;              // القفل يمنع الجميع
  if (ws.role === 'teacher') return true;
  if (ws.role !== 'student' || !room.allowStudentDraw) return false;
  const me = room.students.get(ws.clientId);
  return !me || me.role !== 'listener';   // المستمع بيشوف بس
}

wss.on('connection', (ws) => {
  ws.room = null;
  ws.role = null;
  ws.clientId = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.messageCount = 0;
  ws.messageWindow = Date.now();

  ws.on('message', (raw) => {
    // حد أقصى لحجم الرسالة الواحدة (حماية من رسائل ضخمة)
    if (raw.length > 400000) return;   // سقف أعلى شوية عشان صور السبورة
    // حد أقصى للرسائل في الثانية لكل اتصال
    const now = Date.now();
    if (now - ws.messageWindow > 1000) { ws.messageWindow = now; ws.messageCount = 0; }
    if (++ws.messageCount > 120) return;

    let msg;
    try { msg = JSON.parse(raw.toString()); } catch {
      ws.badMessages = (ws.badMessages || 0) + 1;
      return;
    }

    // تحقق مركزي قبل أي تنفيذ (بند ٣١٥)
    const invalid = validateMessage(msg);
    if (invalid) {
      ws.badMessages = (ws.badMessages || 0) + 1;
      if (ws.badMessages <= 5) {
        logError('رسالة مرفوضة: ' + invalid, 'نوع: ' + String(msg && msg.type).slice(0, 30));
      }
      return;
    }

    // ---- الدخول إلى غرفة ----
    if (msg.type === 'join') {
      const code = String(msg.code || '').trim().toUpperCase();
      let room = rooms.get(code);
      // لو السيرفر المجاني اتعاد تشغيله، الغرفة بتبقى مش موجودة.
      // المعلم يقدر يرجّعها بنفس الكود بدل ما يفتح غرفة جديدة ويكتب كود جديد على السبورة.
      if (!room && msg.role === 'teacher' && /^[A-Z0-9]{4,8}$/.test(code) && rooms.size < 200) {
        room = createRoom(code);
        logEvent(room, 'الغرفة اترجعت بنفس الكود بعد إعادة تشغيل السيرفر');
      }
      if (!room) {
        send(ws, { type: 'error', message: 'room_not_found' });
        // نسجّل المحاولة عند أي معلم موجود بنفس البادئة؟ لا يوجد معلم معروف هنا،
        // فنسجّلها في قائمة عامة تُعرض للمعلم عند أول دخول بكود صحيح لاحقًا.
        failedAttempts.push({ code, at: Date.now() });
        if (failedAttempts.length > 200) failedAttempts.shift();
        return;
      }

      const name = String(msg.name || '').trim().slice(0, 30) || 'طالب';

      // نعدّ محاولات الدخول الفاشلة لكل غرفة، ونبلّغ المعلم لو وصلت ٣
      const noteFailedJoin = (reason) => {
        room.failedJoins = (room.failedJoins || 0) + 1;
        if (room.failedJoins % 3 === 0 && room.teacher && room.teacher.readyState === 1) {
          send(room.teacher, {
            type: 'join-failures',
            count: room.failedJoins,
            reason,
            name
          });
        }
      };

      // رابط دخول مؤقت: لو الطالب داخل بلينك، لازم التوكن يكون صح ولسه شغال
      if (msg.role !== 'teacher' && msg.token) {
        const tok = room.joinToken;
        if (!tok || tok.token !== String(msg.token)) {
          return send(ws, { type: 'error', message: 'link_invalid' });
        }
        if (tok.expiresAt && Date.now() > tok.expiresAt) {
          return send(ws, { type: 'error', message: 'link_expired' });
        }
      }

      // كلمة سر الغرفة (لو المعلم حطها)
      if (msg.role !== 'teacher' && room.password && String(msg.password || '') !== room.password) {
        noteFailedJoin('كلمة سر غلط');
        send(ws, { type: 'error', message: 'room_password' });
        return;
      }

      // قفل الدخول: الطلاب الجدد ممنوعين، والمعلم يدخل عادي
      if (msg.role !== 'teacher' && room.closed && !room.students.has(String(msg.clientId || ''))) {
        noteFailedJoin('الدخول مقفول');
        return send(ws, { type: 'error', message: 'room_closed' });
      }

      if (msg.role === 'teacher') {
        // معلم واحد بس: نفس الجهاز يعمل تحديث عادي، وجهاز تاني بياخد رسالة واضحة
        const teacherId = String(msg.teacherId || '');
        if (room.teacher && room.teacher !== ws && room.teacher.readyState === 1) {
          const sameDevice = teacherId && room.teacher.teacherId === teacherId;
          if (!sameDevice) {
            send(ws, { type: 'error', message: 'teacher_taken' });
            return;
          }
          // نفس الجهاز: نقفل الاتصال القديم ونكمّل بالجديد
          try { room.teacher.close(); } catch { /* تجاهل */ }
        }
        room.teacher = ws;
        ws.teacherId = teacherId;
        ws.role = 'teacher';
        ws.room = room;
        send(ws, { type: 'joined', role: 'teacher', code: room.code });
        sendState(ws, room);
      } else {
        const clientId = String(msg.clientId || crypto.randomUUID());
        const deviceId = String(msg.deviceId || '').slice(0, 40);
        let student = room.students.get(clientId);

        // وضع الانتظار: الطالب الجديد بيستنى لحد ما المعلم يوافق
        if (!student && room.waitingMode) {
          room.pending.set(clientId, { id: clientId, name, socket: ws, at: Date.now() });
          ws.role = 'student';
          ws.room = room;
          ws.clientId = clientId;
          send(ws, { type: 'waiting', name });
          if (room.teacher && room.teacher.readyState === 1) {
            send(room.teacher, {
              type: 'pending-list',
              list: [...room.pending.values()].map((p) => ({ id: p.id, name: p.name, at: p.at }))
            });
          }
          return;
        }

        // دخول عادي (أو رجوع بعد انقطاع)
        // دور الطالب من الرابط (زرار «مستمع» في صفحة الدخول)
        const studentRole = msg.studentRole === 'listener' ? 'listener' : 'speaker';
        handleStudentEntry(room, ws, name, clientId, deviceId, studentRole);
      }
      return;
    }

    const room = ws.room;

    // (498) بنسجل آخر لحظة جت مننا رسالة من الطالب، عشان نقيس جودة اتصاله
    if (ws.role === 'student' && ws.clientId) {
      const self = room.students.get(ws.clientId);
      if (self) {
        self.lastSeen = Date.now();
        // آخر لحظة الطالب عمل فيها حاجة فعلية (مش نبضة الشبكة) — عشان نعرف مين ساكت
        if (msg.type !== 'ping' && msg.type !== 'pong' && msg.type !== 'get-state') {
          self.lastActive = Date.now();
        }
      }
    }

    // تنبيه عند محاولة تلاعب متكررة: طالب بيبعت أوامر من حق المعلم بس
    const TEACHER_ONLY = [
      'quiz-start', 'quiz-reveal', 'quiz-end', 'announce', 'kick', 'kick-all', 'mute',
      'set-draw', 'board-flag', 'set-role', 'join-token', 'lesson-schedule', 'reset-lesson',
      'close-room', 'clear-board', 'undo-all', 'set-password', 'waiting-mode', 'approve', 'reject'
    ];
    if (room && ws.role === 'student' && TEACHER_ONLY.includes(msg.type)) {
      const student = room.students.get(ws.clientId);
      if (student) {
        student.badAttempts = (student.badAttempts || 0) + 1;
        if (student.badAttempts % 5 === 0 && room.teacher && room.teacher.readyState === 1) {
          send(room.teacher, {
            type: 'tamper-alert',
            name: student.name,
            count: student.badAttempts,
            command: msg.type
          });
          logEvent(room, 'محاولات تلاعب من ' + student.name + ': ' + student.badAttempts);
        }
      }
      return;   // الأمر بيترفض أصلًا
    }

    // قياس جودة الاتصال: المتصفح بيبعت ping والسيرفر بيرد pong فورًا
    if (msg.type === 'ping') {
      send(ws, { type: 'pong', t: msg.t });
      return;
    }

    // إعادة إرسال الحالة: لما التاب يرجع للشاشة أو النت ترجع
    if (msg.type === 'resync') {
      if (room) sendState(ws, room);
      return;
    }
    if (!room) return;

    // ---- السبورة ----
    if (msg.type === 'draw-start' && msg.stroke && canDraw(room, ws)) {
      const tools = ['pen', 'eraser', 'line', 'rect', 'ellipse', 'triangle', 'arrow', 'star', 'compass', 'highlighter'];
      const isShape = ['line', 'rect', 'ellipse', 'triangle', 'arrow', 'star', 'compass'].includes(msg.stroke.tool);
      const stroke = {
        id: String(msg.stroke.id),
        kind: 'stroke',
        tool: tools.includes(msg.stroke.tool) ? msg.stroke.tool : 'pen',
        // الطالب يرسم بلونه المخصص، والمعلم باللون اللي اختاره
        color: ws.role === 'student'
          ? (room.students.get(ws.clientId)?.color || '#111827')
          : (typeof msg.stroke.color === 'string' ? msg.stroke.color : '#111827'),
        width: Number(msg.stroke.width) || 0.004,
        points: Array.isArray(msg.stroke.points)
          ? msg.stroke.points.slice(0, isShape ? 2 : 1).map(roundPoint)
          : [],
        author: ws.role === 'student' ? ws.clientId : 'teacher'
      };
      room.strokes.push(stroke);
      if (room.strokes.length > 4000) room.strokes.splice(0, 500); // حد للذاكرة
      broadcast(room, withSeq(room, { type: 'draw-start', stroke }), ws);
      return;
    }

    if (msg.type === 'draw-move') {
      const stroke = room.strokes.find((s) => s.id === msg.id);
      if (stroke && Array.isArray(msg.points) && canDraw(room, ws)) {
        // حد أقصى لنقاط الخط الواحد (item 19): يمنع خطوط ضخمة تبطّئ الهواتف
        const room_ = 2000 - stroke.points.length;
        if (room_ > 0) {
          const points = msg.points.slice(0, room_).map(roundPoint);
          stroke.points.push(...points);
          broadcast(room, withSeq(room, { type: 'draw-move', id: msg.id, points }), ws);
        }
      }
      return;
    }

    // ---- ضغط الخط: بعد الرسم بنستبدل النقاط بنسخة مبسّطة ----
    if (msg.type === 'stroke-replace' && Array.isArray(msg.points)) {
      const stroke = room.strokes.find((s) => s.id === msg.id);
      if (!stroke) return;
      // صاحب الخط أو المعلم بس
      if (ws.role === 'student' && stroke.author !== ws.clientId) return;
      if (ws.role === 'teacher' && room.locked) return;
      const points = msg.points.slice(0, 2000).map((p) => roundPoint([Number(p[0]) || 0, Number(p[1]) || 0]));
      if (points.length < 2) return;
      stroke.points = points;
      broadcast(room, withSeq(room, { type: 'stroke-replace', id: stroke.id, points }), ws);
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

    if (msg.type === 'undo') {
      if (ws.role === 'teacher') {
        const last = room.strokes.pop();
        if (!last) return;
        room.future.push(last);
        broadcast(room, withSeq(room, { type: 'redraw', strokes: room.strokes }));
        return;
      }
      // الطالب يتراجع عن آخر خط رسمه هو فقط
      if (ws.role === 'student' && canDraw(room, ws)) {
        for (let i = room.strokes.length - 1; i >= 0; i--) {
          if (room.strokes[i].author === ws.clientId) {
            room.strokes.splice(i, 1);
            broadcast(room, withSeq(room, { type: 'redraw', strokes: room.strokes }));
            return;
          }
        }
      }
      return;
    }

    if (msg.type === 'redo' && ws.role === 'teacher') {
      const item = room.future.pop();
      if (!item) return;
      room.strokes.push(item);
      broadcast(room, withSeq(room, { type: 'redraw', strokes: room.strokes }));
      return;
    }

    // ---- عنصر نصي على السبورة ----
    if (msg.type === 'item-add' && msg.item && msg.item.kind === 'text' && canDraw(room, ws)) {
      // منع التكرار: لو نفس العنصر وصل تاني (إعادة إرسال) مش بنضيفه مرتين
      if (msg.item.id && room.strokes.some((i) => i.id === String(msg.item.id))) return;
      const item = {
        id: String(msg.item.id || crypto.randomUUID()),
        kind: 'text',
        x: Number(msg.item.x) || 0,
        y: Number(msg.item.y) || 0,
        text: String(msg.item.text || '').slice(0, 200),
        color: typeof msg.item.color === 'string' ? msg.item.color : '#111827',
        size: Number(msg.item.size) || 0.045,
        // رابط أو معادلة (اختياري): بنتحقق إن اللينك آمن
        href: typeof msg.item.href === 'string' && /^https?:\/\//i.test(msg.item.href)
          ? msg.item.href.slice(0, 500)
          : null,
        math: Boolean(msg.item.math),
        underline: Boolean(msg.item.underline),
        author: ws.role === 'student' ? ws.clientId : 'teacher'
      };
      room.strokes.push(item);
      broadcast(room, withSeq(room, { type: 'item-add', item }));
      return;
    }

    // ---- تعليق صوتي على السبورة (المعلم فقط، بند ٤٠٨) ----
    if (msg.type === 'item-add' && msg.item && msg.item.kind === 'audio' && ws.role === 'teacher') {
      const src = String(msg.item.src || '');
      // بنقبل تسجيل صوتي صغير بس (حد أقصى ~٢٠٠ كيلوبايت = دقيقة تقريبًا)
      if (!/^data:audio\//.test(src) || src.length > 260000) return;
      if (msg.item.id && room.strokes.some((i) => i.id === String(msg.item.id))) return;
      const item = {
        id: String(msg.item.id || crypto.randomUUID()),
        kind: 'audio',
        x: Number(msg.item.x) || 0.1,
        y: Number(msg.item.y) || 0.1,
        w: Number(msg.item.w) || 0.12,
        h: Number(msg.item.h) || 0.08,
        src,
        seconds: Math.max(0, Math.min(60, Number(msg.item.seconds) || 0)),
        label: String(msg.item.label || 'تعليق صوتي').slice(0, 40),
        author: 'teacher'
      };
      room.strokes.push(item);
      broadcast(room, withSeq(room, { type: 'item-add', item }));
      logEvent(room, 'تعليق صوتي على السبورة');
      return;
    }

    // ---- صورة على السبورة (المعلم فقط) ----
    if (msg.type === 'item-add' && msg.item && msg.item.kind === 'image' && ws.role === 'teacher') {
      const src = String(msg.item.src || '');
      if (!src.startsWith('data:image/') || src.length > 320000) return;
      if (msg.item.id && room.strokes.some((i) => i.id === String(msg.item.id))) return;
      const item = {
        id: String(msg.item.id || crypto.randomUUID()),
        kind: 'image',
        x: Number(msg.item.x) || 0.1,
        y: Number(msg.item.y) || 0.1,
        w: Number(msg.item.w) || 0.6,
        h: Number(msg.item.h) || 0.4,
        src,
        author: 'teacher'
      };
      room.strokes.push(item);
      broadcast(room, withSeq(room, { type: 'item-add', item }));
      return;
    }

    // ---- جدول على السبورة (المعلم فقط) ----
    if (msg.type === 'item-add' && msg.item && msg.item.kind === 'table' && ws.role === 'teacher') {
      if (msg.item.id && room.strokes.some((i) => i.id === String(msg.item.id))) return;
      const item = {
        id: String(msg.item.id || crypto.randomUUID()),
        kind: 'table',
        x: Number(msg.item.x) || 0.1,
        y: Number(msg.item.y) || 0.1,
        w: Number(msg.item.w) || 0.8,
        h: Number(msg.item.h) || 0.6,
        rows: Math.min(12, Math.max(1, Number(msg.item.rows) || 3)),
        cols: Math.min(8, Math.max(1, Number(msg.item.cols) || 3)),
        color: typeof msg.item.color === 'string' ? msg.item.color : '#111827',
        width: Number(msg.item.width) || 0.004,
        author: 'teacher'
      };
      room.strokes.push(item);
      broadcast(room, withSeq(room, { type: 'item-add', item }));
      return;
    }

    // ---- ممحاة جزئية: حذف عنصر واحد ----
    if (msg.type === 'item-delete') {
      const index = room.strokes.findIndex((i) => i.id === msg.id);
      if (index === -1) return;
      const item = room.strokes[index];
      // الطالب يمسح رسمه هو فقط، وبعد إذن الرسم
      if (ws.role === 'student' && (item.author !== ws.clientId || !canDraw(room, ws))) return;
      if (ws.role === 'teacher' && room.locked) return;
      room.strokes.splice(index, 1);
      broadcast(room, withSeq(room, { type: 'item-delete', id: item.id }));
      return;
    }

    // ---- تكبير جزء من السبورة (المعلم) ----
    if (msg.type === 'view' && ws.role === 'teacher') {
      const view = msg.view;
      if (view && typeof view === 'object') {
        const clean = {
          x: Math.min(1, Math.max(0, Number(view.x) || 0)),
          y: Math.min(1, Math.max(0, Number(view.y) || 0)),
          w: Math.min(1, Math.max(0.05, Number(view.w) || 1)),
          h: Math.min(1, Math.max(0.05, Number(view.h) || 1))
        };
        room.view = clean;
      } else {
        room.view = null;
      }
      broadcast(room, { type: 'view', view: room.view });
      return;
    }

    // ---- استرجاع نسخة محفوظة من السبورة (المعلم) ----
    if (msg.type === 'board-restore' && ws.role === 'teacher' && Array.isArray(msg.items)) {
      const items = msg.items.slice(0, 500).filter((item) => item && item.kind);
      if (JSON.stringify(items).length > 900000) return;
      room.strokes = items.map((item) => ({ ...item, author: item.author || 'teacher' }));
      room.future = [];
      logEvent(room, 'استرجاع نسخة من السبورة (' + room.strokes.length + ' عنصر)');
      sendState(room.teacher, room);
      broadcast(room, { type: 'board-replace', items: room.strokes });
      return;
    }

    // ---- تعديل عنصر موجود (لون/تدوير/نسخة معدّلة) ----
    if (msg.type === 'item-update' && ws.role === 'teacher' && msg.item && msg.item.id) {
      if (JSON.stringify(msg.item).length > 300000) return;
      const index = room.strokes.findIndex((i) => i.id === msg.item.id);
      if (index === -1) return;
      room.strokes[index] = msg.item;
      broadcast(room, withSeq(room, { type: 'item-update', item: msg.item }));
      return;
    }

    // ---- ترتيب طبقات العناصر (قدّام/ورا) ----
    if (msg.type === 'item-order' && ws.role === 'teacher' && Array.isArray(msg.ids)) {
      const map = new Map(room.strokes.map((item) => [item.id, item]));
      const ids = msg.ids.map(String);
      const ordered = ids.map((id) => map.get(id)).filter(Boolean);
      const rest = room.strokes.filter((item) => !ids.includes(item.id));
      room.strokes = ordered.concat(rest);
      broadcast(room, withSeq(room, { type: 'item-order', ids: room.strokes.map((item) => item.id) }));
      return;
    }

    // ---- مسح رسم طالب معيّن ----
    if (msg.type === 'clear-student-ink' && ws.role === 'teacher') {
      const id = String(msg.id || '');
      const student = room.students.get(id);
      room.strokes = room.strokes.filter((stroke) => stroke.author !== id);
      // صفحات السبورة: كل صفحة مصفوفة عناصر
      if (Array.isArray(room.pages)) {
        room.pages = room.pages.map((page) => (Array.isArray(page) ? page.filter((stroke) => stroke.author !== id) : page));
      }
      logEvent(room, 'مسح رسم ' + (student ? student.name : 'طالب'));
      broadcast(room, { type: 'board-clear-author', id });
      return;
    }

    // ---- قفل السبورة والشبكة ----
    if (msg.type === 'board-flag' && ws.role === 'teacher') {
      if (typeof msg.locked === 'boolean') room.locked = msg.locked;
      if (typeof msg.grid === 'boolean') room.grid = msg.grid;
      // حجم الشبكة: ٨ مربعات كبيرة، ١٦ متوسطة، ٣٢ صغيرة (بند ٤٠٠)
      if (msg.gridSize !== undefined) {
        const size = Number(msg.gridSize);
        if ([8, 16, 32].includes(size)) room.gridSize = size;
      }
      broadcast(room, { type: 'board-flags', locked: room.locked, grid: room.grid, gridSize: room.gridSize });
      return;
    }

    // ---- مؤشر الرسم (يوضح مكان قلم المعلم) ----
    if (msg.type === 'cursor') {
      const x = Number(msg.x);
      const y = Number(msg.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const student = room.students.get(ws.clientId);
      broadcast(room, {
        type: 'cursor',
        x: Math.min(1, Math.max(0, x)),
        y: Math.min(1, Math.max(0, y)),
        name: ws.role === 'teacher' ? 'المعلم' : (student ? student.name : 'طالب'),
        laser: Boolean(msg.laser)
      }, ws);
      return;
    }

    // ---- التظليل: المعلم بس اللي بيحركه ----
    if (msg.type === 'spotlight' && ws.role === 'teacher') {
      const x = Number(msg.x);
      const y = Number(msg.y);
      room.spotlight = {
        on: Boolean(msg.on),
        x: Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : room.spotlight.x,
        y: Number.isFinite(y) ? Math.min(1, Math.max(0, y)) : room.spotlight.y,
        radius: Number.isFinite(Number(msg.radius)) ? Math.min(0.6, Math.max(0.05, Number(msg.radius))) : room.spotlight.radius
      };
      broadcast(room, { type: 'spotlight', ...room.spotlight }, ws);
      return;
    }

    // ---- ملخص الحصة على الطلبة ----
    if (msg.type === 'summary' && ws.role === 'teacher') {
      const points = [];
      const history = room.quizHistory;
      if (history.length) {
        const answered = history.reduce((sum, q) => sum + q.answered, 0);
        const correct = history.reduce((sum, q) => sum + q.correctCount, 0);
        const percent = answered ? Math.round((correct / answered) * 100) : 0;
        const ar = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
        points.push('اتسأل ' + ar(history.length) + ' سؤال، ونسبة الإجابات الصح ' + ar(percent) + '٪.');
        // أصعب سؤال: أقل نسبة إجابات صح
        let hardest = null;
        for (const q of history) {
          if (!q.answered) continue;
          const rate = q.correctCount / q.answered;
          if (!hardest || rate < hardest.rate) hardest = { q, rate };
        }
        if (hardest) {
          points.push('أصعب سؤال: «' + hardest.q.text + '» — أعد شرحه قبل الحصة الجاية.');
        }
      } else {
        points.push('الحصة دي ماكانش فيها أسئلة كويز.');
      }
      const notes = String(room.notes || '').trim();
      if (notes) {
        points.push('ملاحظات المعلم: ' + notes.split('\n')[0].slice(0, 120));
      }
      if (room.homework) points.push('الواجب: ' + room.homework.slice(0, 120));
      room.summary = points.slice(0, 3);
      broadcast(room, { type: 'summary', points: room.summary });
      return;
    }

    // ---- صفحات السبورة: المعلم يقلب بينها ----
    if ((msg.type === 'page-switch' || msg.type === 'page-select') && ws.role === 'teacher') {
      const index = Number(msg.index);
      if (!Number.isInteger(index) || index < 0 || index >= room.pages.length) return;
      room.pageIndex = index;
      room.strokes = room.pages[index];
      broadcast(room, {
        type: 'page',
        index: room.pageIndex,
        count: room.pages.length,
        strokes: room.strokes
      });
      return;
    }

    if (msg.type === 'get-pages' && ws.role === 'teacher') {
      send(ws, { type: 'pages', pages: room.pages });
      return;
    }

    if (msg.type === 'page-add' && ws.role === 'teacher') {
      if (room.pages.length >= 20) return; // ٢٠ صفحة كفاية لحصة
      room.pages.push([]);
      room.pageIndex = room.pages.length - 1;
      room.strokes = room.pages[room.pageIndex];
      room.events.push({ at: Date.now(), text: 'صفحة سبورة جديدة (' + room.pages.length + ')' });
      broadcast(room, {
        type: 'page',
        index: room.pageIndex,
        count: room.pages.length,
        strokes: room.strokes
      });
      return;
    }

    // ---- اسم المكان ولونه (باكدج السنتر) ----
    if (msg.type === 'room-brand' && ws.role === 'teacher') {
      room.title = String(msg.title || '').trim().slice(0, 40);
      const accent = String(msg.accent || '').trim();
      room.accent = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#2563eb';
      broadcast(room, { type: 'room-brand', title: room.title, accent: room.accent });
      send(ws, { type: 'room-brand-saved', title: room.title, accent: room.accent });
      return;
    }

    // ---- دردشة قصيرة جوه الغرفة ----
    if (msg.type === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 200);
      if (!text) return;
      const student = room.students.get(ws.clientId);
      if (student && student.muted) return; // المكتوم مايتكلمش
      const entry = {
        name: ws.role === 'teacher' ? 'المعلم' : (student ? student.name : 'طالب'),
        role: ws.role,
        text,
        at: Date.now()
      };
      room.chat.push(entry);
      if (room.chat.length > 100) room.chat = room.chat.slice(-100);
      broadcast(room, { type: 'chat', ...entry });
      return;
    }

    // ---- واجب آخر الحصة ----
    if (msg.type === 'homework' && ws.role === 'teacher') {
      room.homework = String(msg.text || '').slice(0, 300);
      room.events.push({ at: Date.now(), text: 'واجب: ' + room.homework.slice(0, 40) });
      broadcast(room, { type: 'homework', text: room.homework });
      return;
    }

    // ---- وضع الانتظار: موافقة المعلم قبل دخول الطالب ----
    if (msg.type === 'waiting-mode' && ws.role === 'teacher') {
      room.waitingMode = Boolean(msg.on);
      send(ws, {
        type: 'waiting-mode',
        on: room.waitingMode,
        list: [...room.pending.values()].map((p) => ({ id: p.id, name: p.name, at: p.at }))
      });
      return;
    }

    if (msg.type === 'approve-student' && ws.role === 'teacher') {
      const waiting = room.pending.get(String(msg.id || ''));
      if (!waiting) return;
      room.pending.delete(waiting.id);
      const pendingSocket = waiting.socket;
      // نعيد تشغيل نفس مسار الدخول للطالب الموافق عليه
      if (pendingSocket && pendingSocket.readyState === 1) {
        pendingSocket.send(JSON.stringify({ type: 'approved' }));
        handleStudentEntry(room, pendingSocket, waiting.name, waiting.id);
      }
      send(ws, {
        type: 'pending-list',
        list: [...room.pending.values()].map((p) => ({ id: p.id, name: p.name, at: p.at }))
      });
      return;
    }

    if (msg.type === 'reject-student' && ws.role === 'teacher') {
      const waiting = room.pending.get(String(msg.id || ''));
      if (!waiting) return;
      room.pending.delete(waiting.id);
      if (waiting.socket && waiting.socket.readyState === 1) {
        waiting.socket.send(JSON.stringify({ type: 'error', message: 'join_rejected' }));
      }
      send(ws, {
        type: 'pending-list',
        list: [...room.pending.values()].map((p) => ({ id: p.id, name: p.name, at: p.at }))
      });
      return;
    }

    // ---- ملاحظة سلوك على طالب (إيجابية أو سلبية) ----
    if (msg.type === 'behavior' && ws.role === 'teacher') {
      const student = room.students.get(String(msg.id || ''));
      if (!student) return;
      const kind = msg.kind === 'negative' ? 'negative' : 'positive';
      const note = String(msg.note || '').slice(0, 120);
      student.behavior = student.behavior || [];
      student.behavior.push({ kind, note, at: Date.now() });
      if (student.behavior.length > 20) student.behavior.shift();
      if (kind === 'positive') student.points = (student.points || 0) + 2;
      logEvent(room, (kind === 'positive' ? 'ملاحظة إيجابية' : 'ملاحظة سلبية') + ': ' + student.name);
      broadcast(room, { type: 'presence', students: studentList(room) });
      return;
    }

    // ---- كلمة سر الغرفة ----
    if (msg.type === 'set-password' && ws.role === 'teacher') {
      room.password = String(msg.password || '').slice(0, 30);
      send(ws, { type: 'password-set', hasPassword: Boolean(room.password) });
      return;
    }

    // ---- سجل محاولات الدخول الفاشلة ----
    if (msg.type === 'get-attempts' && ws.role === 'teacher') {
      send(ws, { type: 'attempts', list: failedAttempts.slice(-20) });
      return;
    }

    // ---- قفل الدخول بعد بدء الحصة ----
    if (msg.type === 'close-room' && ws.role === 'teacher') {
      room.closed = Boolean(msg.closed);
      send(ws, { type: 'room-closed', closed: room.closed });
      broadcast(room, { type: 'room-closed', closed: room.closed });
      // لما المعلم يقفل الحصة، كل طالب بياخد شاشة نهاية فيها نقطه وواجبه
      // بدل ما الشاشة تفضل واقفة زي ما هي من غير ما يعرف إن الحصة خلصت.
      if (room.closed) {
        for (const student of room.students.values()) {
          if (!student.socket || student.socket.readyState !== 1) continue;
          send(student.socket, {
            type: 'lesson-over',
            points: student.points || 0,
            answers: student.answers || 0,
            homework: room.homework || '',
            code: room.code
          });
        }
      }
      return;
    }

    // ---- سجل الأحداث ----
    if (msg.type === 'get-events' && ws.role === 'teacher') {
      send(ws, { type: 'events', list: room.events.slice(-20) });
      return;
    }

    // ---- تعليم الحضور يدويًا (حاضر/غايب) ----
    // حصة جديدة بنفس الكود: بنفضّي السبورة والكويز والواجب، والطلاب يفضلوا في الغرفة.
    // ده اللي المعلم محتاجه كل يوم: نفس الكود ونفس الطلبة من غير ما يعيدوا الدخول.
    if (msg.type === 'new-lesson' && ws.role === 'teacher') {
      room.strokes = [];
      room.future = [];
      room.pageIndex = 0;
      room.pages = [[]];
      room.quiz = null;
      room.quizHistory = [];
      room.announcement = '';
      room.notes = '';
      room.homework = '';
      room.summary = [];
      room.closed = false;
      room.locked = false;
      room.chat = [];
      room.understanding = null;
      room.teamTotals = new Map();
      for (const student of room.students.values()) {
        student.points = 0;
        student.answers = 0;
        student.handUp = false;
        student.signals = {};
        student.homeworkDone = null;
      }
      room.events.push({ at: Date.now(), text: 'بدأت حصة جديدة بنفس الكود' });
      broadcast(room, { type: 'lesson-reset' });
      broadcastPresence(room);
      send(ws, { type: 'lesson-reset-done' });
      return;
    }

    // تسجيل حضور جماعي: «الكل حاضر» أو «الكل غايب» بضغطة واحدة
    if (msg.type === 'mark-all-attendance' && ws.role === 'teacher') {
      const status = msg.status === 'absent' ? 'absent' : 'present';
      for (const student of room.students.values()) student.manual = status;
      room.events.push({ at: Date.now(), text: status === 'present' ? 'تسجيل حضور الجميع' : 'تسجيل غياب الجميع' });
      broadcastPresence(room);
      return;
    }

    if (msg.type === 'mark-attendance' && ws.role === 'teacher') {
      const student = room.students.get(String(msg.id));
      if (!student) return;
      student.manual = msg.status === 'present' || msg.status === 'absent' ? msg.status : null;
      broadcastPresence(room);
      return;
    }

    // ---- ملاحظات المعلم على الحصة ----
    if (msg.type === 'save-notes' && ws.role === 'teacher') {
      room.notes = String(msg.text || '').slice(0, 1000);
      send(ws, { type: 'notes-saved' });
      return;
    }

    // ---- تصدير كل بيانات الغرفة JSON ----
    if (msg.type === 'export-room' && ws.role === 'teacher') {
      send(ws, {
        type: 'room-export',
        data: {
          code: room.code,
          createdAt: room.createdAt,
          announcement: room.announcement,
          notes: room.notes || '',
          students: studentList(room),
          pages: room.pages ? undefined : undefined,
          itemsCount: room.strokes.length,
          strokes: room.strokes,
          pages: room.pages,
          quizHistory: room.quizHistory,
          attempts: failedAttempts.slice(-50),
          events: room.events.slice(-50)
        }
      });
      return;
    }

    // ---- إشارة من الطالب: مش فاهم / بطّل الشرح ----
    if (msg.type === 'signal' && ws.role === 'student') {
      const student = room.students.get(ws.clientId);
      if (!student) return;
      const kind = msg.kind === 'slow' ? 'slow' : 'confused';
      // بنحفظ الإشارة على الطالب نفسه عشان تفضل ظاهرة عند المعلم
      // لحد ما يشيلها، مش مجرد رسالة بتعدّي وتضيع وسط الفصل.
      student.signals = student.signals || {};
      student.signals[kind] = Date.now();
      send(room.teacher, { type: 'signal', id: student.id, name: student.name, kind });
      broadcastPresence(room);
      return;
    }

    // ---- سؤال مجهول من طالب (بند ٤٦٥) ----
    if (msg.type === 'anon-question' && ws.role === 'student') {
      const text = String(msg.text || '').trim().slice(0, 200);
      if (!text) return;
      room.anonCount = (room.anonCount || 0) + 1;
      if (room.teacher && room.teacher.readyState === 1) {
        send(room.teacher, { type: 'anon-question', text, at: Date.now() });
      }
      room.events.push({ at: Date.now(), text: 'سؤال مجهول من طالب' });
      if (room.events.length > 50) room.events.shift();
      send(ws, { type: 'anon-sent' });
      return;
    }

    // ---- رسالة خاصة لطالب ----
    if (msg.type === 'dm' && ws.role === 'teacher') {
      const student = room.students.get(String(msg.id));
      if (!student || !student.socket) return;
      send(student.socket, { type: 'dm', text: String(msg.text || '').slice(0, 200) });
      return;
    }

    // ---- واجب من السؤال اللي أغلب الفصل غلط فيه (بند ٤٣٦) ----
    if (msg.type === 'homework-from-quiz' && ws.role === 'teacher' && room.quiz) {
      const quiz = room.quiz;
      room.homework = ('راجع السؤال: ' + String(quiz.text || '').slice(0, 200)).slice(0, 300);
      broadcast(room, { type: 'homework', text: room.homework });
      room.events.push({ at: Date.now(), text: 'واجب من سؤال الكويز' });
      send(ws, { type: 'homework-sent', text: room.homework });
      return;
    }

    // ---- قائمة مهام الحصة (بند ٤٢٨) ----
    if (msg.type === 'tasks-set' && ws.role === 'teacher') {
      const list = Array.isArray(msg.tasks) ? msg.tasks.slice(0, 20) : [];
      room.tasks = list
        .map((task, index) => ({
          id: 'task' + index,
          text: String((task && task.text) || task || '').slice(0, 120),
          done: Boolean(task && task.done)
        }))
        .filter((task) => task.text);
      broadcast(room, { type: 'tasks', tasks: room.tasks });
      logEvent(room, 'قائمة المهام اتحدثت (' + room.tasks.filter((t) => t.done).length + '/' + room.tasks.length + ')');
      return;
    }

    // ---- سجل ما تم شرحه في الحصة (بند ٤٣٠) ----
    if (msg.type === 'coverage' && ws.role === 'teacher') {
      send(ws, {
        type: 'coverage',
        pages: room.pages.length,
        currentPage: room.pageIndex + 1,
        strokes: room.strokes.length,
        quizzes: room.quizHistory.map((q) => ({
          text: q.text,
          answered: q.answered,
          correctCount: q.correctCount
        })),
        tasks: room.tasks,
        events: room.events.slice(-30).map((e) => e.text),
        homework: room.homework,
        summary: room.summary
      });
      return;
    }

    // ---- مؤقت الحصة: المعلم بيحدد المدة، والوقت بيتخزن على السيرفر ----
    if (msg.type === 'lesson-timer' && ws.role === 'teacher') {
      const minutes = Math.max(1, Math.min(240, Number(msg.minutes) || 60));
      room.lessonStart = Date.now();
      room.lessonEnd = room.lessonStart + minutes * 60000;
      broadcast(room, { type: 'lesson-timer', endsAt: room.lessonEnd, minutes, startedAt: room.lessonStart });
      logEvent(room, 'مؤقت الحصة: ' + minutes + ' دقيقة');
      return;
    }

    // ---- مهمة مؤقتة بعدّاد (بند ٤٢٧) ----
    if (msg.type === 'task-start' && ws.role === 'teacher') {
      const minutes = Math.max(1, Math.min(60, Number(msg.minutes) || 5));
      const text = String(msg.text || '').slice(0, 200) || 'مهمة سريعة';
      room.task = { text, endsAt: Date.now() + minutes * 60 * 1000 };
      broadcast(room, { type: 'task-start', text, endsAt: room.task.endsAt, minutes });
      logEvent(room, 'مهمة ' + minutes + ' دقايق: ' + text.slice(0, 40));
      // نقفل المهمة تلقائيًا لما الوقت يخلص
      clearTimeout(room.taskTimer);
      room.taskTimer = setTimeout(() => {
        room.task = null;
        broadcast(room, { type: 'task-end' });
      }, minutes * 60 * 1000);
      return;
    }

    if (msg.type === 'task-end' && ws.role === 'teacher') {
      clearTimeout(room.taskTimer);
      room.task = null;
      broadcast(room, { type: 'task-end' });
      return;
    }

    // ---- «هل وصلت الفكرة؟»: سؤال سريع بنعم/لا (بند ٤٣٢) ----
    if (msg.type === 'understanding-check' && ws.role === 'teacher') {
      room.understanding = { yes: new Set(), no: new Set(), open: true, startedAt: Date.now() };
      broadcast(room, { type: 'understanding-check' });
      send(ws, { type: 'understanding-count', yes: 0, no: 0 });
      logEvent(room, 'سؤال: هل وصلت الفكرة؟');
      return;
    }

    if (msg.type === 'understanding-answer' && ws.role === 'student') {
      const check = room.understanding;
      if (!check || !check.open) return;
      const student = room.students.get(ws.clientId);
      if (!student) return;
      check.yes.delete(ws.clientId);
      check.no.delete(ws.clientId);
      if (msg.value === true) check.yes.add(ws.clientId);
      else check.no.add(ws.clientId);
      send(ws, { type: 'understanding-sent', value: msg.value === true });
      if (room.teacher && room.teacher.readyState === 1) {
        send(room.teacher, { type: 'understanding-count', yes: check.yes.size, no: check.no.size });
      }
      return;
    }

    // ---- فرق الفصل (كويز بين الفرق) ----
    if (msg.type === 'set-teams' && ws.role === 'teacher') {
      const raw = Array.isArray(msg.teams) ? msg.teams.slice(0, 20) : [];
      room.teams = raw
        .map((members, index) => ({
          name: 'فريق ' + (index + 1),
          members: (Array.isArray(members) ? members : []).map((id) => String(id)).filter((id) => room.students.has(id))
        }))
        .filter((team) => team.members.length > 0);
      room.teamTotals = new Map();
      room.teams.forEach((team) => room.teamTotals.set(team.name, { correct: 0, answered: 0 }));
      // كل طالب يعرف فريقه
      room.teams.forEach((team) => {
        team.members.forEach((id) => {
          const student = room.students.get(id);
          if (student && student.socket) send(student.socket, { type: 'your-team', name: team.name });
        });
      });
      broadcast(room, {
        type: 'teams',
        teams: room.teams.map((team) => ({
          name: team.name,
          members: team.members.map((id) => (room.students.get(id) || {}).name || 'طالب')
        }))
      });
      logEvent(room, 'المعلم قسّم الفصل ' + room.teams.length + ' فرق');
      return;
    }

    // ---- مشاركة شاشة المعلم (WebRTC) ----
    // السيرفر بيمرّر العرض والجواب وعناوين الاتصال بس؛ الصورة بتمشي مباشرة بين الجهازين
    if (msg.type === 'rtc-offer' && ws.role === 'teacher') {
      const student = room.students.get(String(msg.to || ''));
      if (!student || !student.socket || student.socket.readyState !== 1) return;
      send(student.socket, { type: 'rtc-offer', from: 'teacher', sdp: msg.sdp });
      return;
    }

    if (msg.type === 'rtc-answer' && ws.role === 'student') {
      if (!room.teacher || room.teacher.readyState !== 1) return;
      send(room.teacher, { type: 'rtc-answer', from: ws.clientId, sdp: msg.sdp });
      return;
    }

    if (msg.type === 'rtc-ice') {
      // عناوين الاتصال: من المعلم لطالب محدد، ومن الطالب للمعلم
      if (ws.role === 'teacher') {
        const student = room.students.get(String(msg.to || ''));
        if (!student || !student.socket || student.socket.readyState !== 1) return;
        send(student.socket, { type: 'rtc-ice', from: 'teacher', candidate: msg.candidate });
      } else if (ws.role === 'student' && room.teacher && room.teacher.readyState === 1) {
        send(room.teacher, { type: 'rtc-ice', from: ws.clientId, candidate: msg.candidate });
      }
      return;
    }

    if (msg.type === 'rtc-stop' && ws.role === 'teacher') {
      broadcast(room, { type: 'rtc-stop' });
      logEvent(room, 'المعلم وقف مشاركة الشاشة');
      return;
    }

    // ---- إعلان للطلاب ----
    if (msg.type === 'announce' && ws.role === 'teacher') {
      room.announcement = String(msg.text || '').slice(0, 300);
      broadcast(room, { type: 'announce', text: room.announcement });
      return;
    }

    // ---- كتم طالب أو فك الكتم ----
    if (msg.type === 'mute' && ws.role === 'teacher') {
      const student = room.students.get(String(msg.id));
      if (!student) return;
      student.muted = Boolean(msg.muted);
      if (student.socket) send(student.socket, { type: 'muted', muted: student.muted });
      broadcastPresence(room);
      return;
    }

    // ---- طرد طالب من الغرفة ----
    if (msg.type === 'kick' && ws.role === 'teacher') {
      const id = String(msg.id);
      const student = room.students.get(id);
      if (!student) return;
      if (student.socket) {
        send(student.socket, { type: 'kicked' });
        student.socket.close();
      }
      room.students.delete(id);
      room.scores.delete(id);
      broadcastPresence(room);
      return;
    }

    // ---- طرد كل الطلاب بضغطة ----
    if (msg.type === 'kick-all' && ws.role === 'teacher') {
      let count = 0;
      for (const student of room.students.values()) {
        if (student.socket) {
          send(student.socket, { type: 'kicked' });
          try { student.socket.close(); } catch { /* تجاهل */ }
        }
        count += 1;
      }
      room.students.clear();
      room.scores.clear();
      logEvent(room, 'طرد كل الطلاب (' + count + ')');
      broadcastPresence(room);
      return;
    }

    // ---- حصة جديدة بنفس الكود: بنفضّي السبورة والكويز والنقاط ونسيب الطلاب ----
    if (msg.type === 'reset-lesson' && ws.role === 'teacher') {
      room.strokes = [];
      room.future = [];
      room.pages = null;
      room.pageIndex = 0;
      room.quiz = null;
      room.quizHistory = [];
      room.scores.clear();
      room.notes = '';
      room.homework = '';
      room.summary = [];
      room.chat = [];
      room.announcement = '';
      room.startAt = 0;
      room.startNotice = '';
      room.joinToken = null;
      for (const student of room.students.values()) {
        student.points = 0;
        student.answers = 0;
        student.hands = 0;
        student.handUp = false;
        student.behavior = [];
        student.manual = null;
      }
      logEvent(room, 'حصة جديدة بنفس الكود');
      broadcast(room, { type: 'lesson-reset' });
      sendState(room.teacher, room);
      broadcastPresence(room);
      return;
    }

    if (msg.type === 'set-draw' && ws.role === 'teacher') {
      room.allowStudentDraw = Boolean(msg.allow);
      broadcast(room, { type: 'draw-permission', allow: room.allowStudentDraw });
      return;
    }

    // ---- الكويز ----
    if (msg.type === 'quiz-start' && ws.role === 'teacher') {
      const kind = ['mcq', 'tf', 'short', 'order', 'match', 'blank', 'poll', 'open'].includes(msg.kind)
        ? msg.kind
        : 'mcq';
      let options = Array.isArray(msg.options) ? msg.options.slice(0, 8).map((o) => String(o).slice(0, 120)) : [];
      if (kind === 'tf') options = ['صح', 'غلط'];
      // الإجابة القصيرة وأكمل الفراغ: الخيار الوحيد هو الإجابة الصحيحة نفسها
      if (kind === 'short' || kind === 'blank') options = [String((msg.options && msg.options[0]) || '').slice(0, 120)];
      // استفتاء: خيارات من غير إجابة صحيحة. سؤال مفتوح: مفيش خيارات خالص
      if (kind === 'open') options = [];
      // ترتيب خطوات / توصيل أزواج: الخيارات هي الخطوات أو الأزواج «يمين|يسار»
      if (kind === 'order' || kind === 'match') options = options.filter((o) => o.trim().length > 0).slice(0, 6);
      if (!msg.text) return;
      if (kind !== 'short' && kind !== 'blank' && kind !== 'open' && options.length < 2) return;

      const seconds = Math.max(0, Math.min(600, Number(msg.seconds) || 0));
      // نقاط السؤال: المعلم يقدر يخلي السؤال بصعوبة أعلى (من ١ لـ ١٠ نقاط)
      const points = Math.max(1, Math.min(10, Number(msg.points) || 2));
      // سؤال لناس معيّنة بس (إعادة السؤال للغلطانيين)
      const only = Array.isArray(msg.only)
        ? msg.only.map(String).filter((id) => room.students.has(id)).slice(0, 200)
        : null;
      room.quiz = {
        id: crypto.randomUUID(),
        kind,
        text: String(msg.text).slice(0, 300),
        options,
        // الترتيب والتوصيل: الإجابة الصح هي الترتيب الأصلي زي ما المعلم كتبه
        correct: (kind === 'order' || kind === 'match')
          ? options.map((_, i) => i)
          : (kind === 'poll' || kind === 'open' ? null : (Number.isInteger(msg.correct) ? msg.correct : 0)),
        counts: (kind === 'order' || kind === 'match' || kind === 'open') ? [0] : options.map(() => 0),
        answers: new Map(),
        revealed: false,
        seconds,
        points,
        endsAt: seconds ? Date.now() + seconds * 1000 : 0,
        startedAt: Date.now(),
        // صفحة السبورة اللي كان عليها السؤال (بند ٤٣٥: نرجع لها وقت إعادة الشرح)
        pageIndex: room.pageIndex,
        answerTimes: new Map(),
        // صورة مع السؤال (اختيارية) — بنتحقق إنها صورة وحجمها معقول
        image: typeof msg.image === 'string' && msg.image.startsWith('data:image/') && msg.image.length < 250000
          ? msg.image
          : null,
        only: only && only.length ? only : null,
        // ترتيب الخيارات لكل طالب (بند ٤٢٥): map من معرّف الطالب لترتيبه
        orders: new Map(),
        shuffle: Boolean(msg.shuffle) && (kind === 'mcq' || kind === 'tf' || kind === 'poll'),
        // (463) وضع الامتحان: مفيش نتايج للطلاب، والإجابة بتتقفل بعد أول اختيار، والكشف في الآخر بس
        exam: Boolean(msg.exam),
        // (494) حد أقصى للإجابات المقبولة (٠ = بدون حد)
        maxAnswers: Math.max(0, Math.min(500, Number(msg.maxAnswers) || 0))
      };

      const baseMessage = {
        type: 'quiz-start',
        kind,
        text: room.quiz.text,
        options,
        seconds,
        endsAt: room.quiz.endsAt,
        only: room.quiz.only,
        image: room.quiz.image,
        exam: room.quiz.exam,
        maxAnswers: room.quiz.maxAnswers
      };

      if (room.quiz.shuffle) {
        // كل طالب بياخد ترتيب مختلف، وإحنا بنحفظ الترتيب عشان نترجم إجابته للخيار الأصلي
        for (const student of room.students.values()) {
          if (!student.socket || student.socket.readyState !== 1) continue;
          const order = options.map((_, i) => i);
          for (let i = order.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [order[i], order[j]] = [order[j], order[i]];
          }
          room.quiz.orders.set(student.id, order);
          send(student.socket, { ...baseMessage, order });
        }
      } else {
        broadcast(room, baseMessage);
      }
      send(ws, { type: 'quiz-counts', counts: room.quiz.counts, answered: 0, classSize: room.students.size, waiting: notAnsweredYet(room) });
      return;
    }

    // قفل السؤال (بند ٤٨١): بعد ما المعلم يقفله مفيش إجابات جديدة
    if (msg.type === 'quiz-lock' && ws.role === 'teacher' && room.quiz) {
      room.quiz.locked = Boolean(msg.locked);
      broadcast(room, { type: 'quiz-lock', locked: room.quiz.locked });
      send(ws, { type: 'quiz-counts', counts: room.quiz.counts, answered: room.quiz.answers.size, classSize: room.students.size, waiting: notAnsweredYet(room) });
      return;
    }

    if (msg.type === 'quiz-answer' && ws.role === 'student') {
      const quiz = room.quiz;
      if (!quiz || quiz.revealed) return;
      if (quiz.locked) return;   // السؤال مقفول (بند ٤٨١)
      if (quiz.answers.has(ws.clientId)) return; // إجابة واحدة فقط لكل طالب
      if (quiz.only && !quiz.only.includes(ws.clientId)) return; // السؤال مش موجّه له

      // (494) الحد الأقصى للإجابات المقبولة: بعد ما يوصل، مفيش إجابات جديدة
      if (quiz.maxAnswers && quiz.answers.size >= quiz.maxAnswers) return;

      const answerer = room.students.get(ws.clientId);
      if (answerer && answerer.muted) return; // الطالب المكتوم مايقدرش يجاوب
      if (answerer && answerer.role === 'listener') return; // المستمع مايجاوبش

      let answer;
      if (quiz.kind === 'order' || quiz.kind === 'match') {
        // الترتيب اللي الطالب اختاره (أرقام الخيارات بترتيبه)
        if (!Array.isArray(msg.order)) return;
        const order = msg.order.map((n) => Number(n));
        if (order.length !== quiz.options.length) return;
        if (order.some((n) => !Number.isInteger(n) || n < 0 || n >= quiz.options.length)) return;
        answer = order;
        quiz.counts[0] = (quiz.counts[0] || 0) + 1;
      } else if (quiz.kind === 'open') {
        answer = String(msg.text || '').trim().slice(0, 200);
        if (!answer) return;
        quiz.counts[0] = (quiz.counts[0] || 0) + 1;
      } else if (quiz.kind === 'short' || quiz.kind === 'blank') {
        answer = String(msg.text || '').trim().slice(0, 120);
        if (!answer) return;
      } else {
        let choice = Number(msg.choice);
        if (!Number.isInteger(choice) || choice < 0 || choice >= quiz.options.length) return;
        // لو الخيارات كانت متبعترة للطالب ده، بنرجّع رقم الخيار الأصلي
        const order = quiz.orders && quiz.orders.get(ws.clientId);
        if (order && order[choice] !== undefined) choice = order[choice];
        answer = choice;
        quiz.counts[choice] += 1;
      }

      quiz.answers.set(ws.clientId, answer);
      quiz.answerTimes.set(ws.clientId, Date.now() - quiz.startedAt);
      if (answerer) {
        answerer.answers = (answerer.answers || 0) + 1;
        answerer.points = (answerer.points || 0) + 1;   // نقطة على المشاركة
        room.events.push({ at: Date.now(), text: 'إجابة: ' + answerer.name });
        if (room.events.length > 50) room.events.shift();
      }

      // (480) مؤشر «بيجاوب دلوقتي» للمعلم: الاسم بيظهر لحظة وصول الإجابة
      if (room.teacher && room.teacher.readyState === 1) {
        send(room.teacher, { type: 'answering', name: answerer ? answerer.name : 'طالب' });
      }

      send(ws, { type: 'quiz-answered', choice: typeof answer === 'number' ? answer : null, text: typeof answer === 'string' ? answer : null });
      send(room.teacher, {
        type: 'quiz-counts',
        counts: quiz.counts,
        answered: quiz.answers.size,
        classSize: room.students.size,
        waiting: notAnsweredYet(room),
        detail: quizDetail(room, quiz)
      });
      return;
    }

    // استرجاع الحضور من جهاز الطالب بعد إعادة تشغيل السيرفر:
    // السيرفر المجاني بيمسح الذاكرة، فكل طالب عنده سجل صغير على جهازه بيرجّعه بنفسه.
    if (msg.type === 'restore-attendance' && ws.role === 'student') {
      const log = msg.log && typeof msg.log === 'object' ? msg.log : null;
      if (!log) return;
      let student = room.students.get(ws.clientId);
      if (!student) {
        student = {
          id: ws.clientId,
          name: String(log.name || 'طالب').slice(0, 30),
          joinedAt: Number(log.joinedAt) || Date.now(),
          connected: true,
          socket: ws,
          color: '#2563eb',
          points: Math.max(0, Math.min(999, Number(log.points) || 0)),
          answers: Math.max(0, Math.min(999, Number(log.answers) || 0)),
          restored: true
        };
        room.students.set(ws.clientId, student);
      } else {
        // موجود أصلًا: بنكمّل أعلى قيمة (مش بنقلل حد)
        student.points = Math.max(student.points || 0, Math.min(999, Number(log.points) || 0));
        student.answers = Math.max(student.answers || 0, Math.min(999, Number(log.answers) || 0));
      }
      broadcastPresence(room);
      logEvent(room, student.name + ' رجّع حضوره من جهازه');
      return;
    }

    // (496) خروج مؤقت: بيتسجل في الحضور كخروج مش غياب
    if (msg.type === 'temp-leave' && ws.role === 'student') {
      const student = room.students.get(ws.clientId);
      if (student) {
        student.away = !student.away;
        student.awayAt = student.away ? Date.now() : null;
        logEvent(room, student.name + (student.away ? ' خرج مؤقتًا' : ' رجع للحصة'));
        broadcastPresence(room);
        send(ws, { type: 'temp-leave', away: student.away });
        if (room.teacher && room.teacher.readyState === 1) {
          send(room.teacher, {
            type: 'toast',
            text: student.name + (student.away ? ' خرج مؤقتًا' : ' رجع للحصة')
          });
        }
      }
      return;
    }

    // (498) جودة اتصال كل طالب: بنقيسها من اللي بيتبعت في السوكيت ومن آخر مرة سمعنا منه
    if (msg.type === 'get-quality' && ws.role === 'teacher') {
      const now = Date.now();
      const list = [...room.students.values()].map((student) => {
        const socket = student.socket;
        if (!socket || socket.readyState !== 1) {
          return { id: student.id, name: student.name, quality: 'offline', label: 'مش متصل' };
        }
        const buffered = socket.bufferedAmount || 0;
        const silence = now - (student.lastSeen || now);
        let quality = 'good';
        if (buffered > 200000 || silence > 40000) quality = 'poor';
        else if (buffered > 20000 || silence > 15000) quality = 'fair';
        return {
          id: student.id,
          name: student.name,
          quality,
          label: quality === 'good' ? 'كويس' : (quality === 'fair' ? 'متوسط' : 'ضعيف'),
          buffered,
          silence
        };
      });
      send(ws, { type: 'quality', list });
      return;
    }

    // موعد الحصة + إشعار قبلها بيظهر للطلاب
    if (msg.type === 'lesson-schedule' && ws.role === 'teacher') {
      const at = Number(msg.at) || 0;
      room.startAt = at > 0 ? at : 0;
      room.startNotice = String(msg.text || '').slice(0, 200);
      logEvent(room, room.startAt ? 'موعد الحصة: ' + new Date(room.startAt).toLocaleString('ar-EG') : 'تم مسح موعد الحصة');
      broadcast(room, { type: 'lesson-schedule', at: room.startAt, text: room.startNotice });
      return;
    }

    // رابط دخول مؤقت ينتهي بعد عدد دقايق (٠ = إلغاء الرابط)
    if (msg.type === 'join-token' && ws.role === 'teacher') {
      const minutes = Math.max(0, Math.min(600, Number(msg.minutes) || 0));
      room.joinToken = minutes
        ? { token: crypto.randomBytes(4).toString('hex'), expiresAt: Date.now() + minutes * 60000 }
        : null;
      logEvent(room, minutes ? 'رابط دخول مؤقت (' + minutes + ' دقيقة)' : 'إلغاء الرابط المؤقت');
      send(ws, {
        type: 'join-token',
        token: room.joinToken ? room.joinToken.token : null,
        expiresAt: room.joinToken ? room.joinToken.expiresAt : 0
      });
      return;
    }

    // دور الطالب: متحدث (يرسم ويجاوب) أو مستمع (يشوف بس)
    if (msg.type === 'set-role' && ws.role === 'teacher') {
      const student = room.students.get(String(msg.id || ''));
      if (!student) return;
      student.role = msg.role === 'listener' ? 'listener' : 'speaker';
      logEvent(room, (student.role === 'listener' ? 'مستمع: ' : 'متحدث: ') + student.name);
      if (student.socket && student.socket.readyState === 1) {
        send(student.socket, { type: 'role', role: student.role });
      }
      send(ws, { type: 'presence', students: studentList(room) });
      return;
    }

    if (msg.type === 'quiz-reveal' && ws.role === 'teacher' && room.quiz) {
      const quiz = room.quiz;
      quiz.revealed = true;

      // نحسب مين جاوب صح ونحدّث نتيجة كل طالب
      let correctCount = 0;
      for (const [id, answer] of quiz.answers.entries()) {
        const isCorrect = isAnswerRight(quiz, answer);
        if (isCorrect) correctCount++;
        const score = room.scores.get(id) || { name: (room.students.get(id) || {}).name || 'طالب', correct: 0, answered: 0 };
        score.answered += 1;
        if (isCorrect) score.correct += 1;
        score.name = (room.students.get(id) || {}).name || score.name;
        room.scores.set(id, score);
        const student = room.students.get(id);
        // الاستفتاء والسؤال المفتوح مالهمش نقاط إجابة صح
        const earnsPoints = isCorrect && quiz.kind !== 'poll' && quiz.kind !== 'open';
        if (student && earnsPoints) student.points = (student.points || 0) + (quiz.points || 2);
      }

      // كويز بين الفرق: نجمع صح/غلط كل فريق في السؤال ده
      let teamRound = [];
      if (room.teams.length) {
        teamRound = room.teams.map((team) => {
          let correct = 0;
          let answered = 0;
          team.members.forEach((id) => {
            if (!quiz.answers.has(id)) return;
            answered += 1;
            if (isAnswerRight(quiz, quiz.answers.get(id))) correct += 1;
          });
          const total = room.teamTotals.get(team.name) || { correct: 0, answered: 0 };
          total.correct += correct;
          total.answered += answered;
          room.teamTotals.set(team.name, total);
          return { name: team.name, correct, answered, totalCorrect: total.correct, totalAnswered: total.answered };
        });
        broadcast(room, { type: 'team-scores', round: teamRound });
      }

      // نضيف السؤال لسجل الحصة
      const times = [...quiz.answerTimes.values()];
      const avgMs = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0;
      room.quizHistory.push({
        text: quiz.text,
        kind: quiz.kind,
        options: quiz.options,
        correct: quiz.correct,
        answered: quiz.answers.size,
        correctCount,
        avgSeconds: Math.round(avgMs / 1000)
      });

      broadcast(room, {
        type: 'quiz-reveal',
        correct: quiz.correct,
        counts: quiz.counts,
        classSize: room.students.size,
        points: quiz.points || 2,
        pageIndex: quiz.pageIndex
      });
      send(ws, {
        type: 'quiz-counts',
        counts: quiz.counts,
        answered: quiz.answers.size,
        classSize: room.students.size,
        points: quiz.points || 2,
        detail: quizDetail(room, quiz),
        leaderboard: leaderboard(room),
        history: room.quizHistory,
        teamRound
      });
      // كل طالب يشوف نقطه الجديدة (بند ٤٩٥)
      for (const student of room.students.values()) {
        if (student.socket && student.socket.readyState === 1) {
          send(student.socket, { type: 'my-points', points: student.points || 0 });
        }
      }
      // نحدّث قائمة الطلاب عند المعلم عشان النقاط الجديدة تبان فورًا
      send(ws, { type: 'presence', students: studentList(room) });
      return;
    }

    if (msg.type === 'quiz-end' && ws.role === 'teacher') {
      const quiz = room.quiz;
      // كل طالب ياخد ملخصه هو (كام سؤال جاوب وكام صح) من السؤال الحالي
      for (const student of room.students.values()) {
        if (!student.socket) continue;
        let answered = 0;
        let correct = 0;
        if (quiz && quiz.answers.has(student.id)) {
          answered = 1;
          const answer = quiz.answers.get(student.id);
          const isCorrect = quiz.kind === 'short'
            ? String(answer).trim() === String(quiz.options[quiz.correct] || '').trim()
            : answer === quiz.correct;
          if (isCorrect) correct = 1;
        }
        send(student.socket, { type: 'quiz-end', stats: { correct, answered } });
      }
      room.quiz = null;
      send(ws, { type: 'quiz-end' });
      return;
    }

    // ---- رفع الإيد للمشاركة ----
    // الطالب علّم إنه خلّص الواجب: بنخزّنها عشان المعلم يشوف مين خلّص ومين لأ
    if (msg.type === 'homework-done' && ws.role === 'student') {
      const student = room.students.get(ws.clientId);
      if (!student) return;
      student.homeworkDone = msg.done ? { at: Date.now(), text: String(msg.text || '').slice(0, 200) } : null;
      broadcastPresence(room);
      return;
    }

    if (msg.type === 'clear-signals' && ws.role === 'teacher') {
      const who = String(msg.id || '');
      for (const student of room.students.values()) {
        if (!who || student.id === who) {
          student.signals = {};
          student.handUp = false;
        }
      }
      broadcastPresence(room);
      return;
    }

    if (msg.type === 'raise' && ws.role === 'student') {
      const student = room.students.get(ws.clientId);
      if (!student || student.muted) return;
      // أول ما يرفع الإيد (مش لما ينزّلها) بنحسبها مشاركة
      if (msg.up && !student.handUp) {
        student.hands = (student.hands || 0) + 1;
        student.points = (student.points || 0) + 1;
        room.events.push({ at: Date.now(), text: 'رفع إيد: ' + student.name });
      }
      student.handUp = Boolean(msg.up);
      send(room.teacher, { type: 'raise', id: student.id, name: student.name, up: student.handUp });
      broadcastPresence(room);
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
        student.leftAt = Date.now();
        student.socket = null;
        broadcastPresence(room);
        logEvent(room, student.name + ' خرج من الفصل');
        send(room.teacher, { type: 'toast', text: student.name + ' خرج من الفصل' });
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

// تنبيه المعلم لو الغرفة فاضلة مفتوحة أكتر من ٦ ساعات
// مدة الغرفة الطويلة (افتراضي ٦ ساعات) — قابلة للتظبيط من متغير بيئة للاختبار
const LONG_ROOM_MS = Number(process.env.LONG_ROOM_MINUTES || 360) * 60 * 1000;
const LONG_ROOM_CHECK_MS = Number(process.env.LONG_ROOM_CHECK_MS || 30 * 60 * 1000);
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (now - room.createdAt > LONG_ROOM_MS && room.teacher && room.teacher.readyState === 1) {
      const hours = Math.round((now - room.createdAt) / 3600000);
      send(room.teacher, { type: 'room-old', hours, minutes: Math.round((now - room.createdAt) / 60000) });
    }
  }
}, LONG_ROOM_CHECK_MS);

// تنظيف الغرف القديمة كل ساعة
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.createdAt > ROOM_LIFETIME_MS) rooms.delete(code);
  }
}, 60 * 60 * 1000);

// 169: سجل أخطاء — أي انهيار أو خطأ غير متوقع يتسجل بالوقت والسبب
process.on('uncaughtException', (error) => {
  logError('uncaughtException', error);
});
process.on('unhandledRejection', (reason) => {
  logError('unhandledRejection', reason);
  console.error('[وعد مرفوض] ' + new Date().toISOString() + ' — ' + reason);
});

// نرجّع المراكز المحفوظة (لو فيه ملف) قبل ما نبدأ نستقبل طلبات
loadCentres();
// غرفة الديمو جاهزة من أول ما الخدمة تقوم، فزرار «معلم/طالب/مستمع» بيدخل على طول
ensureDemoRoom();

server.listen(PORT, () => {
  console.log('سبورة تعمل على المنفذ ' + PORT);
  if (centres.size) console.log('مراكز محمّلة: ' + centres.size);
});
