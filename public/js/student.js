// ============================================================
// صفحة الطالب
// تدخل الغرفة بالكود والاسم، وتستقبل رسم المعلم والأسئلة مباشرة.
// ============================================================

const params = new URLSearchParams(location.search);
const code = (params.get('code') || '').toUpperCase();
let name = (params.get('name') || localStorage.getItem('studentName') || '').trim();
const roomPassword = (params.get('pass') || '').trim();
let joinPassword = roomPassword;   // بتتغيّر لو الطالب كتبها في شاشة كلمة السر
// رابط دخول مؤقت: التوكن جاي في الرابط وبينتهي بعد الحصة
const joinToken = (params.get('t') || '').trim();

const studentNameEl = document.getElementById('studentName');
const codeChip = document.getElementById('codeChip');
const statusBox = document.getElementById('statusBox');
const errorBox = document.getElementById('errorBox');
const quizBadge = document.getElementById('quizBadge');
const quizEmpty = document.getElementById('quizEmpty');
const quizCard = document.getElementById('quizCard');
const quizQuestion = document.getElementById('quizQuestion');
const quizOptions = document.getElementById('quizOptions');
const quizFeedback = document.getElementById('quizFeedback');
const boardHint = document.getElementById('boardHint');

// معرّف ثابت لهذا الجهاز داخل هذه الغرفة، حتى لا يتكرر الاسم في الحضور
const storageKey = 'studentId:' + code;
// بصمة الجهاز: بتفضل في نفس المتصفح، فبنعرف لو نفس الطالب فتح الفصل من تبويب تاني
let deviceId = localStorage.getItem('saboora-device');
if (!deviceId) {
  deviceId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('saboora-device', deviceId);
}

let clientId = sessionStorage.getItem(storageKey);
if (!clientId) {
  clientId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessionStorage.setItem(storageKey, clientId);
}

let socket = null;
let allowDraw = false;
let myRole = 'speaker';   // speaker = يرسم ويجاوب، listener = يشوف بس
let myAnswer = null;
let currentQuiz = null;
let quizTimer = null;

// جودة الاتصال: كل ٥ ثواني بنقيس زمن الرد
let pingTimer = null;

function startPingWatch() {
  const badge = document.getElementById('connBadge');
  if (!badge) return;
  clearInterval(pingTimer);
  pingTimer = setInterval(() => {
    if (!socket || socket.readyState !== 1) {
      setConnText(badge, 'مفيش اتصال', 'أوفلاين', '#dc2626');
      return;
    }
    send({ type: 'ping', t: Date.now() });
  }, 5000);
}

// حالة الاتصال: على الشاشات الضيقة بنشيل الاسم ونسيب كلمة الجودة كاملة —
// النص مايتقصّش بنقط أبدًا.
function setConnText(badge, full, short, color) {
  badge.textContent = '● ';
  const noun = document.createElement('span');
  noun.className = 'conn-noun';
  noun.textContent = full;
  const shortEl = document.createElement('span');
  shortEl.className = 'conn-short';
  shortEl.textContent = short;
  badge.appendChild(noun);
  badge.appendChild(shortEl);
  badge.style.color = color;
}

function showLatency(ms) {
  const badge = document.getElementById('connBadge');
  if (!badge) return;
  if (ms < 300) setConnText(badge, 'اتصال ممتاز', 'ممتاز', '#86efac');
  else if (ms < 900) setConnText(badge, 'اتصال متوسط', 'متوسط', '#fcd34d');
  else setConnText(badge, 'اتصال ضعيف', 'ضعيف', '#fca5a5');
}

// مؤشر الاتصال لازم يقول الحقيقة: أوفلاين، أو الشبكة واقفة، مش «ممتاز» وهو مقطوع
function setConnBadge(state) {
  const badge = document.getElementById('connBadge');
  if (!badge) return;
  if (state === 'offline') {
    setConnText(badge, 'مفيش اتصال', 'أوفلاين', '#fca5a5');
  } else if (state === 'slow') {
    setConnText(badge, 'الشبكة بطيئة', 'بطيئة', '#fcd34d');
  }
}

window.addEventListener('offline', () => setConnBadge('offline'));
window.addEventListener('online', () => setConnBadge('slow'));

// لو مفيش رد على الـping في ١٠ ثواني، يبقى الاتصال مش سليم
setInterval(() => {
  if (!socket || socket.readyState !== 1 || navigator.onLine === false) {
    setConnBadge('offline');
    return;
  }
  const last = window.__lastPongAt || 0;
  if (last && Date.now() - last > 10000) setConnBadge('slow');
}, 5000);

// لما الطالب يرجع للتاب بنطلب الحالة كلها تاني
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && socket && socket.readyState === 1) {
    send({ type: 'resync' });
  }
});

// دردشة الغرفة
function renderChat(entry) {
  const list = document.getElementById('chatList');
  const row = document.createElement('div');
  row.style.margin = '4px 0';
  row.textContent = entry.name + ': ' + entry.text;
  if (entry.role === 'teacher') row.style.fontWeight = '600';
  list.appendChild(row);
  list.scrollTop = list.scrollHeight;
}

function sendChat() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;
  send({ type: 'chat', text });
  input.value = '';
}

document.getElementById('chatSend').addEventListener('click', sendChat);
document.getElementById('chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });

// اسم المكان ولون المكان (باكدج السنتر)
function applyBrand(title, accent) {
  const chip = document.getElementById('roomTitleChip');
  if (chip) {
    chip.textContent = title || '';
    chip.hidden = !title;
  }
  if (title) document.title = title + ' — سبورة';
  if (/^#[0-9a-fA-F]{6}$/.test(accent || '')) {
    document.documentElement.style.setProperty('--accent', accent);
    // لون المكان بنحطه كقاعدة CSS، مش style على العناصر نفسها:
    // الـstyle المباشر كان بيفضل على التبويب حتى بعد ما يبقى مش مختار،
    // فالتبويب القديم كان يفضل ملوّن والجديد يبان مخفي.
    document.querySelectorAll('.tab').forEach((el) => { el.style.background = ''; });
    let style = document.getElementById('brandAccentStyle');
    if (!style) {
      style = document.createElement('style');
      style.id = 'brandAccentStyle';
      document.head.appendChild(style);
    }
    style.textContent = '.tab.active{background:' + accent + ' !important;color:#0f172a}';
  }
}

// الأجهزة اللي بتدعم لمسة واحدة بس (شاشات قديمة أو ماوس): الرسم بيشتغل عادي
const singleTouch = typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints <= 1;

// نعرض الواجبات المحفوظة أول ما الصفحة تفتح
document.addEventListener('DOMContentLoaded', renderHomeworkList);

// نخفي شاشة الانتظار أول ما الحالة توصل
function hideWaiting() {
  const overlay = document.getElementById('waitingOverlay');
  if (!overlay) return;
  // لو الشاشة اللي فوق بتشرح مشكلة (طرد / تاب تاني / كود غلط)، أول رسالة حالة من
  // السيرفر مكانت بتمسحها ويفضل الطالب قدام سبورة ساكتة من غير أي تفسير.
  if (window.__joinBlocked) return;
  overlay.hidden = true;
}

// لو السيرفر ماردش: زرار «جرّب تاني» بدل شاشة واقفة، وبعدها الصفحة تتفتح على أي حال
(function armWaitingFallback() {
  const overlay = document.getElementById('waitingOverlay');
  if (!overlay) return;
  const hint = overlay.querySelector('.hint');
  const card = overlay.querySelector('.card');

  const addRetry = (text) => {
    if (!card || card.querySelector('#waitingRetry')) return;
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.id = 'waitingRetry';
    btn.textContent = text;
    btn.addEventListener('click', () => location.reload());
    card.appendChild(btn);
  };

  if (hint) {
    hint.textContent = 'بندخل الفصل. أول فتح بعد فترة سكون بياخد لحد دقيقة — سيب الصفحة مفتوحة وهتدخل لوحدها.';
  }

  setTimeout(() => {
    if (overlay.hidden || window.__gotServerMessage) return;
    if (hint) hint.textContent = 'لسه بندخل (السيرفر بيصحى). هتدخل لوحدك أول ما يرد — أو اضغط «جرّب تاني».';
    addRetry('جرّب تاني');
  }, 12000);

  // ريفريش تلقائي محدود: قبل كده كان بيعمل reload كل ٤ ثواني طول ما شاشة الدخول ظاهرة،
  // فلو السيرفر بطيء (أول فتح بعد سكون مثلًا) الصفحة كانت بتلف على نفسها وماتدخلش أبدًا.
  const startedAt = Date.now();
  const reloadAttempts = () => Number(sessionStorage.getItem('waitingReloads') || 0);
  const poll = setInterval(async () => {
    // لو المشكلة مش مشكلة سيرفر (كود غلط أو دخول مقفول) مفيش فايدة من الريفريش،
    // وكان بيعمل لوب ريفريش مالوش آخر. بنقف هنا ونسيب الرسالة للطالب.
    if (window.__joinBlocked || window.__gotServerMessage) { clearInterval(poll); return; }
    if (overlay.hidden) { clearInterval(poll); return; }
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        clearInterval(poll);
        const waited = Date.now() - startedAt;
        // ندي الدخول وقت كافي الأول، وبعد كده محاولتين ريفريش بالكتير
        if (!overlay.hidden && !window.__joinBlocked && waited > 12000 && reloadAttempts() < 2) {
          sessionStorage.setItem('waitingReloads', String(reloadAttempts() + 1));
          location.reload();
        }
      }
    } catch { /* لسه نايم */ }
  }, 4000);

  setTimeout(() => {
    if (overlay.hidden || window.__joinBlocked || window.__gotServerMessage) return;
    overlay.hidden = true;
    const bar = document.createElement('div');
    bar.className = 'notice warn';
    bar.style.margin = '8px';
    bar.innerHTML = 'مفيش اتصال بالسيرفر — الصفحة مفتوحة بس مش هتشوف السبورة. ' +
      '<button class="btn ghost" style="width:auto;margin-inline-start:8px" onclick="location.reload()">حدّث الصفحة</button>';
    const main = document.querySelector('main') || document.body;
    main.prepend(bar);
  }, 30000);
})();

// إعلان صوتي لقارئ الشاشة (aria-live)
function announce(text) {
  const box = document.getElementById('liveAnnounce');
  if (!box) return;
  box.textContent = text;
}

// ملخص الحصة: ٣ نقاط بيبعتها المعلم في آخر الحصة
function showSummary(points) {
  const card = document.getElementById('summaryCard');
  const list = document.getElementById('summaryList');
  if (!Array.isArray(points) || !points.length) { card.hidden = true; return; }
  list.innerHTML = '';
  for (const point of points) {
    const li = document.createElement('li');
    li.textContent = point;
    list.appendChild(li);
  }
  card.hidden = false;
}

// واجباتي: بنحفظ كل واجب بيوصل على جهاز الطالب عشان يرجع له بعدين
function saveHomeworkToList(text, code) {
  try {
    const list = JSON.parse(localStorage.getItem('homeworkList') || '[]');
    if (!list.some((item) => item.text === text)) {
      list.push({ text, code, at: Date.now() });
      localStorage.setItem('homeworkList', JSON.stringify(list.slice(-30)));
    }
    renderHomeworkList();
  } catch { /* مساحة ممتلئة */ }
}

function renderHomeworkList() {
  const card = document.getElementById('myHomeworkCard');
  const box = document.getElementById('myHomeworkList');
  if (!card || !box) return;
  let list = [];
  try { list = JSON.parse(localStorage.getItem('homeworkList') || '[]'); } catch { list = []; }
  if (!list.length) { card.hidden = true; return; }
  card.hidden = false;
  box.innerHTML = '';
  list.slice().reverse().forEach((item) => {
    const row = document.createElement('div');
    row.style.margin = '6px 0';
    const label = document.createElement('label');
    label.className = 'check';
    const box2 = document.createElement('input');
    box2.type = 'checkbox';
    box2.checked = isHomeworkDone(item.text);
    box2.addEventListener('change', () => {
      setHomeworkDone(item.text, box2.checked);
      const cardBox = document.getElementById('homeworkDone');
      const cardText = document.getElementById('homeworkText');
      if (cardBox && cardText && cardText.textContent.trim() === item.text) cardBox.checked = box2.checked;
    });
    const text = document.createElement('span');
    const date = new Date(item.at).toLocaleDateString('ar-EG');
    text.textContent = item.text + ' (' + date + ')';
    label.appendChild(box2);
    label.appendChild(text);
    row.appendChild(label);
    box.appendChild(row);
  });
}

// واجب الحصة: بيظهر في كارت فوق التبويبات
// «الواجب خلص» مفتاح واحد لكل الشاشات: الكارت وقائمة الواجبات.
// قبل كده الكارت كان بيكتب في homeworkDone: والقائمة في hwDone: فالتشيك في مكان
// ماكانش بيبان في التاني.
function isHomeworkDone(text) {
  const now = localStorage.getItem('homeworkDone:' + text);
  if (now !== null) return now === '1';
  return localStorage.getItem('hwDone:' + text) === '1'; // ترحيل العلامات القديمة
}
function setHomeworkDone(text, done) {
  localStorage.setItem('homeworkDone:' + text, done ? '1' : '0');
  localStorage.removeItem('hwDone:' + text);
}

function showHomework(text) {
  const card = document.getElementById('homeworkCard');
  const box = document.getElementById('homeworkText');
  if (!text) { card.hidden = true; return; }
  box.textContent = text;
  card.hidden = false;
  saveHomeworkToList(text, code);
  // علامة «خلصت» محفوظة على جهاز الطالب
  const done = isHomeworkDone(text);
  document.getElementById('homeworkDone').checked = done;
  document.getElementById('homeworkDone').onchange = (event) => {
    setHomeworkDone(text, event.target.checked);
    renderHomeworkList(); // العلامة في القائمة تتحدّث في نفس اللحظة
    // بنبلّغ المعلم كمان، مش بنحفظها على الجهاز بس
    send({ type: 'homework-done', done: event.target.checked, text });
  };
}

// شاشة كلمة سر الغرفة: الطالب يكتبها ويكمّل من غير ما يخرج للصفحة الرئيسية
function askPassword() {
  const overlay = document.getElementById('waitingOverlay');
  if (!overlay) return;
  const card = overlay.querySelector('.card');
  if (!card) return;
  window.__joinBlocked = true;
  overlay.hidden = false;
  card.innerHTML = '';
  const h = document.createElement('h2');
  h.textContent = 'الغرفة محتاجة كلمة سر';
  const pEl = document.createElement('p');
  pEl.className = 'hint';
  pEl.textContent = 'اكتب كلمة السر اللي المعلم ادّاها لك.';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'joinPassInput';
  input.maxLength = 30;
  input.placeholder = 'كلمة السر';
  const btn = document.createElement('button');
  btn.className = 'btn ok';
  btn.textContent = 'دخول';
  const err = document.createElement('div');
  err.className = 'notice error';
  err.hidden = true;
  btn.addEventListener('click', () => {
    const value = input.value.trim();
    if (!value) { err.hidden = false; err.textContent = 'اكتب كلمة السر الأول.'; return; }
    joinPassword = value;
    window.__joinBlocked = false;
    err.hidden = true;
    card.innerHTML = '<h2>بندخل الفصل…</h2><p class="hint">لحظة واحدة…</p>';
    if (socket) { try { socket.close(); } catch { /* تجاهل */ } }
    setTimeout(() => { if (socket && socket.readyState === 1) location.reload(); }, 3000);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
  card.appendChild(h);
  card.appendChild(pEl);
  card.appendChild(input);
  card.appendChild(btn);
  card.appendChild(err);
  input.focus();
}

// شاشة مشكلة دخول واضحة بدل شاشة انتظار واقفة للأبد
function showJoinProblem(title, text, canRetry) {
  const overlay = document.getElementById('waitingOverlay');
  if (!overlay) return;
  window.__joinBlocked = true;   // بلاش ريفريش تلقائي بعد كده
  overlay.hidden = false;
  const card = overlay.querySelector('.card');
  if (!card) return;
  // بنبني العناصر بـtextContent بدل HTML عشان مفيش أي احتمال لحقن أو خطأ
  card.innerHTML = '';
  const h = document.createElement('h2');
  h.textContent = title;
  const pEl = document.createElement('p');
  pEl.className = 'hint';
  pEl.textContent = text;
  card.appendChild(h);
  card.appendChild(pEl);
  if (canRetry) {
    const retry = document.createElement('button');
    retry.className = 'btn';
    retry.id = 'joinRetry';
    retry.textContent = 'جرّب تاني';
    retry.addEventListener('click', () => location.reload());
    card.appendChild(retry);
  }
  const back = document.createElement('a');
  back.className = 'btn ghost';
  back.href = '/';
  back.style.cssText = 'display:inline-block;text-decoration:none;margin-top:8px';
  back.textContent = 'ارجع واكتب الكود';
  card.appendChild(back);
}

// شاشة نهاية الحصة للطالب: نقطه وواجبه، ورسالة واضحة إن الحصة خلصت
function showLessonOver(msg) {
  // بعد نهاية الحصة: نقفل أدوات الحصة والاتصال، والشاشة تبقى لكارت النهاية
  document.body.classList.add('lesson-over');
  clearInterval(pingTimer);
  const badge = document.getElementById('connBadge');
  if (badge) { badge.textContent = '● الحصة انتهت'; badge.style.color = '#cbd5e1'; }
  // شاشة النهاية هي اللي بتاخد الشاشة، فبنشيل كارت الملخص لو كان ظاهر
  showSummary([]);
  // بنسجّل ارتفاع الشريط العلوي عشان السكرول ما يخبّيش عنوان البطاقة تحته
  const topbar = document.querySelector('.topbar');
  if (topbar) document.documentElement.style.setProperty('--topbar-h', Math.round(topbar.getBoundingClientRect().height) + 'px');
  const card = document.getElementById('lessonOverCard');
  if (!card) return;
  const stats = document.getElementById('lessonOverStats');
  if (stats) {
    // الصفر بيتقال بالكلام: «٠» بيتقري نقطة في الحجم ده
    const pointsPart = Number(msg.points) > 0
      ? 'نقطك في الحصة: ' + arNum(msg.points)
      : 'مفيش نقط لسه';
    stats.textContent = pointsPart + (msg.answers ? ' — جاوبت ' + arCount(msg.answers, AR_FORMS.questions) + '.' : '');
  }
  const hw = document.getElementById('lessonOverHomework');
  if (hw) {
    if (msg.homework) { hw.hidden = false; hw.textContent = 'الواجب: ' + msg.homework; }
    else hw.hidden = true;
  }
  card.hidden = false;
  try { card.scrollIntoView({ block: 'start' }); } catch {}
}

// شاشة نهاية الحصة
// مؤقت السؤال على شاشة الطالب
function startQuizTimer(endsAt) {
  clearInterval(quizTimer);
  const el = document.getElementById('quizTimer');
  if (!endsAt) { el.hidden = true; return; }
  el.hidden = false;
  const tick = () => {
    const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    el.textContent = 'باقي ' + arCount(left, AR_FORMS.seconds);
    if (left === 0) {
      clearInterval(quizTimer);
      el.textContent = 'انتهى وقت السؤال.';
      renderQuiz(); // نقفل الخيارات لو لسه مفتوحة
    }
  };
  tick();
  quizTimer = setInterval(tick, 1000);
}

studentNameEl.textContent = name || 'طالب';
codeChip.textContent = code || '—';

// ---------- التبويبات ----------

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => {
      t.classList.remove('active');
      t.setAttribute('aria-selected', 'false');
    });
    tab.setAttribute('aria-selected', 'true');
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(tab.dataset.panel).classList.add('active');
    // إذا رجعنا لتبويب السبورة نعيد ضبط مقاس الكانفس
    if (tab.dataset.panel === 'boardPanel') { board.setupCanvas(); board.redraw(); }
    if (tab.dataset.panel === 'quizPanel') quizBadge.hidden = true;
  });
});

// ---------- السبورة ----------

const board = new Board(document.getElementById('board'), {
  canDraw: () => allowDraw && !board.locked, // الطالب يرسم فقط إذا سمح المعلم
  onStrokeStart: (stroke) => send({ type: 'draw-start', stroke }),
  onStrokeMove: (id, points) => send({ type: 'draw-move', id, points }),
  onStrokeEnd: (id) => send({ type: 'draw-end', id }),
  cacheKey: 'boardCache:' + code + ':student',
  onStrokeReplace: (id, points) => send({ type: 'stroke-replace', id, points }),
  onItemAdd: (item) => send({ type: 'item-add', item }),
  onItemDelete: (id) => send({ type: 'item-delete', id }),
  onCursor: (x, y, laser) => send({ type: 'cursor', x, y, laser: Boolean(laser) })
});

// أدوات الطالب: قلم، ممحاة، نص، وتراجع عن آخر خط رسمه
document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    board.setTool(btn.dataset.tool);
  });
});

document.getElementById('studentUndo').addEventListener('click', () => send({ type: 'undo' }));

// وضع القراءة فقط: لما النت يقطع، السبورة تفضل معروضة لكن الرسم والإجابة متوقفين
function setReadOnly(on) {
  document.body.classList.toggle('read-only', on);
  let bar = document.getElementById('readOnlyBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'readOnlyBar';
    bar.className = 'notice error';
    bar.style.position = 'sticky';
    bar.style.top = '0';
    bar.style.zIndex = '50';
    document.querySelector('main').prepend(bar);
  }
  bar.textContent = 'وضع القراءة فقط: الاتصال مقطوع، بنحاول نرجع.';
  bar.hidden = !on;
}

// أحداث الشبكة من المتصفح نفسه: أسرع من انتظار قطع الـWebSocket
window.addEventListener('offline', () => setReadOnly(true));
window.addEventListener('online', () => setReadOnly(!navigator.onLine));

// إعدادات العرض: تباين عالي وخط كبير (محفوظة على الجهاز)
function applyViewSettings() {
  const contrast = localStorage.getItem('viewContrast') === '1';
  const big = localStorage.getItem('viewBigText') === '1';
  document.body.classList.toggle('contrast', contrast);
  document.body.classList.toggle('big-text', big);
  document.getElementById('contrastBtn').classList.toggle('on', contrast);
  document.getElementById('bigTextBtn').classList.toggle('on', big);
}

document.getElementById('contrastBtn').addEventListener('click', () => {
  const next = localStorage.getItem('viewContrast') === '1' ? '0' : '1';
  localStorage.setItem('viewContrast', next);
  applyViewSettings();
});

document.getElementById('bigTextBtn').addEventListener('click', () => {
  const next = localStorage.getItem('viewBigText') === '1' ? '0' : '1';
  localStorage.setItem('viewBigText', next);
  applyViewSettings();
});

applyViewSettings();

// إشارات سريعة للمعلم
document.getElementById('confusedBtn').addEventListener('click', () => {
  send({ type: 'signal', kind: 'confused' });
  showStatus('تم إبلاغ المعلم إنك مش فاهم.');
});

document.getElementById('slowBtn').addEventListener('click', () => {
  send({ type: 'signal', kind: 'slow' });
  showStatus('تم إبلاغ المعلم إنك عايز شرح أبطأ.');
});

// ملاحظات الطالب محفوظة على جهازه
const notes = document.getElementById('notes');
const notesSaved = document.getElementById('notesSaved');
const notesKey = 'notes:' + code;
notes.value = localStorage.getItem(notesKey) || '';
let notesTimer = null;
notes.addEventListener('input', () => {
  clearTimeout(notesTimer);
  notesTimer = setTimeout(() => {
    localStorage.setItem(notesKey, notes.value);
    notesSaved.hidden = false;
    setTimeout(() => { notesSaved.hidden = true; }, 1500);
  }, 400);
});

// زر رفع الإيد: يبدّل الحالة ويظهر للمعلم
let handUp = false;
let kicked = false;

// إعلان المعلم المثبت
function setAnnouncement(text) {
  const box = document.getElementById('announceBox');
  if (!box) return;
  if (text) { box.textContent = 'إعلان: ' + text; box.hidden = false; }
  else box.hidden = true;
}
const raiseBtn = document.getElementById('raiseHand');
raiseBtn.addEventListener('click', () => {
  handUp = !handUp;
  send({ type: 'raise', up: handUp });
  raiseBtn.textContent = handUp ? 'إيدك مرفوعة ✓' : 'إيد مرفوعة ✋';
  raiseBtn.classList.toggle('ok', handUp);
});

// ---------- تكبير السبورة وملء الشاشة وحفظ صورة ----------

let zoom = 1;

document.getElementById('zoomIn').addEventListener('click', () => {
  zoom = Math.min(3, zoom + 0.5);
  board.canvas.style.width = Math.round(zoom * 100) + '%';
  document.getElementById('boardShell').style.overflow = 'auto';
});

document.getElementById('zoomOut').addEventListener('click', () => {
  zoom = Math.max(1, zoom - 0.5);
  board.canvas.style.width = Math.round(zoom * 100) + '%';
  document.getElementById('boardShell').style.overflow = zoom > 1 ? 'auto' : 'hidden';
});

document.getElementById('fullscreenBtn').addEventListener('click', async () => {
  const shell = document.getElementById('boardShell');
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await shell.requestFullscreen();
  } catch {
    showStatus('المتصفح لا يسمح بملء الشاشة هنا.');
  }
});

document.getElementById('downloadBoard').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = board.toPng();
  link.download = 'saboora-board-' + code + '.png';
  link.click();
});

// ---------- الكويز ----------

// مؤقت الحصة عند الطالب: «باقي 12:30» في الشريط العلوي — عشان يعرف الوقت بيمشي
let lessonLeftTimer = null;
function renderLessonLeft(endsAt) {
  const chip = document.getElementById('lessonLeftChip');
  if (!chip) return;
  if (lessonLeftTimer) { clearInterval(lessonLeftTimer); lessonLeftTimer = null; }
  const end = Number(endsAt) || 0;
  if (!end) { chip.hidden = true; chip.textContent = ''; return; }
  // الوقت خلص من شوية: بنفضل نقول «خلصت الحصة» ١٠ دقايق وبعدها نخفيها،
  // بدل ما الشريط يختفي فجأة كأن مفيش مؤقت أصلًا.
  if (end <= Date.now()) {
    if (Date.now() - end < 10 * 60000) { chip.textContent = 'خلصت الحصة'; chip.hidden = false; }
    else { chip.hidden = true; chip.textContent = ''; }
    return;
  }
  const tick = () => {
    const left = end - Date.now();
    if (left <= 0) {
      chip.textContent = 'خلصت الحصة';
      chip.hidden = false;
      if (lessonLeftTimer) { clearInterval(lessonLeftTimer); lessonLeftTimer = null; }
      return;
    }
    const m = Math.floor(left / 60000);
    const s2 = Math.floor((left % 60000) / 1000);
    // نفس أرقام باقي الشاشة (عربية)
    const digits = '٠١٢٣٤٥٦٧٨٩';
    const ar = (n) => String(n).replace(/[0-9]/g, (d) => digits[Number(d)]);
    chip.textContent = 'باقي ' + ar(m) + ':' + ar(String(s2).padStart(2, '0'));
    chip.hidden = false;
  };
  tick();
  lessonLeftTimer = setInterval(tick, 1000);
}

// مهمة مؤقتة بعدّاد (بند ٤٢٧) — بتترسم كمان لما الطالب يدخل أو يعمل تحديث وسط المهمة
function renderStudentTask(task) {
  const box = document.getElementById('studentTaskBox');
  if (!box) return;
  if (studentTaskTimer) { clearInterval(studentTaskTimer); studentTaskTimer = null; }
  if (!task || !task.endsAt || task.endsAt <= Date.now()) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  const text = task.text || '';
  const tick = () => {
    const left = Math.max(0, Math.round((task.endsAt - Date.now()) / 1000));
    // بند ٤٦٤: العدّاد كبير وواضح
    const digits = '٠١٢٣٤٥٦٧٨٩';
    const ar = (n) => String(n).replace(/[0-9]/g, (d) => digits[Number(d)]);
    box.innerHTML = '<div class="small">مهمة: ' + text + '</div>' +
      '<div class="big-countdown">' + ar(Math.floor(left / 60)) + ':' + ar(String(left % 60).padStart(2, '0')) + '</div>';
    if (left <= 0) {
      clearInterval(studentTaskTimer);
      studentTaskTimer = null;
      box.textContent = 'المهمة خلصت: ' + text;
    }
  };
  tick();
  studentTaskTimer = setInterval(tick, 1000);
}

function renderQuiz() {
  // صندوق السؤال المجهول بقى في كارت مستقل في تبويب السبورة، فمش محتاج يتخفي وقت السؤال.

  if (!currentQuiz) {
    quizCard.hidden = true;
    quizEmpty.hidden = false;
    return;
  }

  quizEmpty.hidden = true;
  quizCard.hidden = false;
  // نص السؤال: لو فيه معادلة (^ أو _ أو \frac) بنعرضه بالشكل الرياضي
  if (window.hasMath && window.hasMath(currentQuiz.text)) {
    quizQuestion.innerHTML = window.renderMath(currentQuiz.text);
  } else {
    quizQuestion.textContent = currentQuiz.text;
  }
  // حجم الخط يتظبط حسب طول السؤال (بند ٤٧٨): الطويل أصغر شوية
  const length = String(currentQuiz.text || '').length;
  quizQuestion.style.fontSize = length > 120 ? '1rem' : length > 70 ? '1.15rem' : '';
  // صورة السؤال (لو المعلم حط واحدة)
  const quizImageEl = document.getElementById('quizImage');
  if (currentQuiz.image) {
    quizImageEl.src = currentQuiz.image;
    quizImageEl.hidden = false;
  } else {
    quizImageEl.hidden = true;
    quizImageEl.src = '';
  }
  // (463) شارة وضع الامتحان
  let examNote = document.getElementById('examNote');
  if (currentQuiz.exam) {
    if (!examNote) {
      examNote = document.createElement('p');
      examNote.id = 'examNote';
      examNote.className = 'notice info';
      examNote.style.margin = '8px 0';
      quizQuestion.insertAdjacentElement('afterend', examNote);
    }
    examNote.textContent = currentQuiz.locked
      ? 'وضع امتحان: إجابتك اتسجلت ومش هتتغير. النتيجة تظهر في الآخر.'
      : 'وضع امتحان: هتختار مرة واحدة بس، والنتيجة تظهر في الآخر.';
    examNote.hidden = false;
  } else if (examNote) {
    examNote.hidden = true;
  }

  quizOptions.innerHTML = '';

  const shortBox = document.getElementById('shortAnswerBox');
  const shortInput = document.getElementById('shortAnswerInput');
  const shortSend = document.getElementById('sendShortAnswer');

  const orderBox = document.getElementById('orderBox');
  const matchBox = document.getElementById('matchBox');
  orderBox.hidden = true;
  matchBox.hidden = true;

  if (currentQuiz.kind === 'order') {
    // ترتيب خطوات: بنعرض الخطوات مبعترة والطالب يختار ترتيبه
    shortBox.hidden = true;
    orderBox.hidden = false;
    renderOrderQuiz();
    return;
  }

  if (currentQuiz.kind === 'match') {
    // توصيل أزواج: قائمة اختيار لكل عنصر شمال
    shortBox.hidden = true;
    matchBox.hidden = false;
    renderMatchQuiz();
    return;
  }

  if (currentQuiz.kind === 'short' || currentQuiz.kind === 'blank' || currentQuiz.kind === 'open') {
    shortBox.hidden = false;
    const answered = myAnswer !== null && myAnswer !== undefined;
    shortInput.disabled = answered || currentQuiz.revealed;
    shortSend.disabled = answered || currentQuiz.revealed;
    if (answered) shortInput.value = String(myAnswer);
    shortSend.onclick = () => {
      const value = shortInput.value.trim();
      if (!value) return;
      if (window.sendAnswerReliable) window.sendAnswerReliable({ type: 'quiz-answer', text: value });
      else send({ type: 'quiz-answer', text: value });
    };
  } else {
    shortBox.hidden = true;
  }

  // لو المعلم بعت ترتيب مختلف للخيارات (بند ٤٢٥)، بنعرض بترتيبنا
  // وبنبعت رقم الخيار زي ما هو ظاهر عندنا، والسيرفر بيرجّعه للخيار الأصلي
  const shownOptions = currentQuiz.order
    ? currentQuiz.order.map((i) => currentQuiz.options[i])
    : currentQuiz.options;
  shownOptions.forEach((optionText, index) => {
    const btn = document.createElement('button');
    btn.className = 'option';
    if (window.hasMath && window.hasMath(optionText)) {
      btn.innerHTML = window.renderMath(optionText);
    } else {
      btn.textContent = optionText;
    }
    btn.dataset.index = index;

    if (myAnswer === index) btn.classList.add('selected');
    if (currentQuiz.revealed) {
      btn.disabled = true;
      // مش لون بس: بنحط علامة نصية كمان عشان اللي مش شايف اللون يفهم
      // مكان الإجابة الصح في الترتيب اللي الطالب شايفه
      const correctShown = currentQuiz.order
        ? currentQuiz.order.indexOf(currentQuiz.correct)
        : currentQuiz.correct;
      if (index === correctShown) {
        btn.classList.add('correct');
        btn.textContent = '✓ ' + optionText;
        btn.setAttribute('aria-label', optionText + ' — الإجابة الصحيحة');
      } else if (myAnswer === index) {
        btn.classList.add('wrong');
        btn.textContent = '✗ ' + optionText;
        btn.setAttribute('aria-label', optionText + ' — إجابتك، غير صحيحة');
      }
    } else if (myAnswer !== null) {
      btn.disabled = true; // إجابة واحدة فقط
    }

    btn.addEventListener('click', () => {
      if (myAnswer !== null || currentQuiz.revealed) return;
      if (window.sendAnswerReliable) window.sendAnswerReliable({ type: 'quiz-answer', choice: index });
      else send({ type: 'quiz-answer', choice: index });
    });

    quizOptions.appendChild(btn);
  });

  if (currentQuiz.revealed) {
    quizFeedback.hidden = false;
    if (myAnswer === null) {
      quizFeedback.className = 'notice info';
      quizFeedback.textContent = 'لم تجب على هذا السؤال. الإجابة الصحيحة مميزة بالأخضر.';
    } else if (currentQuiz.kind === 'poll' || currentQuiz.kind === 'open') {
      quizFeedback.className = 'notice ok';
      quizFeedback.textContent = currentQuiz.kind === 'open'
        ? 'شكرًا لمشاركتك. المعلم هيشوف إجابتك.'
        : 'شكرًا لمشاركتك في الاستفتاء.';
    } else if (currentQuiz.kind === 'order' || currentQuiz.kind === 'match') {
      const right = Array.isArray(myAnswer) && myAnswer.every((value, index) => value === index);
      quizFeedback.className = right ? 'notice ok' : 'notice error';
      const correctText = currentQuiz.options
        .map((pair, i) => (currentQuiz.kind === 'match' ? String(pair).split('|').map((x) => x.trim()).join(' → ') : (i + 1) + '. ' + pair))
        .join(' · ');
      quizFeedback.textContent = right ? 'إجابة صحيحة.' : ('الترتيب الصح: ' + correctText);
    } else if (currentQuiz.kind === 'short' || currentQuiz.kind === 'blank') {
      const right = String(myAnswer).trim() === String(currentQuiz.options[currentQuiz.correct] || '').trim();
      quizFeedback.className = right ? 'notice ok' : 'notice error';
      quizFeedback.textContent = right ? 'إجابة صحيحة.' : ('الإجابة الصحيحة: ' + (currentQuiz.options[currentQuiz.correct] || ''));
    } else if (myAnswer === currentQuiz.correct) {
      quizFeedback.className = 'notice ok';
      quizFeedback.textContent = 'إجابة صحيحة.';
    } else {
      quizFeedback.className = 'notice error';
      quizFeedback.textContent = 'إجابة غير صحيحة. الإجابة الصحيحة مميزة بالأخضر.';
    }
  } else if (myAnswer !== null) {
    quizFeedback.hidden = false;
    quizFeedback.className = 'notice info';
    quizFeedback.textContent = 'تم إرسال إجابتك. انتظر بقية الطلاب.';
  } else {
    quizFeedback.hidden = true;
  }
}

// ---------- ترتيب خطوات ----------
let orderPicked = [];   // أرقام الخطوات بترتيب الطالب
let orderPool = [];     // الخطوات اللي لسه مااختارهاش

function shuffled(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// تأكيد الإرسال: كل أنواع السؤال لازم تقول للطالب إن إجابته وصلت
function showQuizSent() {
  const fb = document.getElementById('quizFeedback');
  if (!fb) return;
  fb.hidden = false;
  fb.textContent = 'تم إرسال إجابتك. انتظر بقية الطلاب.';
}

function renderOrderQuiz() {
  const pool = document.getElementById('orderPool');
  const picked = document.getElementById('orderPicked');
  const sendBtn = document.getElementById('orderSend');
  const answered = myAnswer !== null && myAnswer !== undefined;

  if (!orderPool.length && !orderPicked.length && !answered) {
    orderPool = shuffled(currentQuiz.options.map((_, i) => i));
  }

  if (answered && Array.isArray(myAnswer)) {
    orderPicked = myAnswer.slice();
    orderPool = [];
  }

  picked.textContent = orderPicked.length
    ? orderPicked.map((n, i) => (i + 1) + '. ' + currentQuiz.options[n]).join('  ')
    : 'لسه ماختارتش حاجة.';

  pool.innerHTML = '';
  orderPool.forEach((index) => {
    const btn = document.createElement('button');
    btn.className = 'option';
    btn.textContent = currentQuiz.options[index];
    btn.disabled = answered || currentQuiz.revealed;
    btn.addEventListener('click', () => {
      if (myAnswer !== null || currentQuiz.revealed) return;
      orderPicked.push(index);
      orderPool = orderPool.filter((n) => n !== index);
      renderOrderQuiz();
    });
    pool.appendChild(btn);
  });

  sendBtn.hidden = answered || currentQuiz.revealed;
  sendBtn.disabled = orderPicked.length !== currentQuiz.options.length;
  sendBtn.onclick = () => {
    const msg = { type: 'quiz-answer', order: orderPicked.slice() };
    if (window.sendAnswerReliable) window.sendAnswerReliable(msg); else send(msg);
    showQuizSent();
  };

  // زرار ترجيع الاختيار
  let reset = document.getElementById('orderReset');
  if (!reset) {
    reset = document.createElement('button');
    reset.id = 'orderReset';
    reset.className = 'btn ghost';
    reset.textContent = 'ابدأ من جديد';
    reset.style.marginTop = '8px';
    document.getElementById('orderBox').appendChild(reset);
  }
  reset.hidden = answered || currentQuiz.revealed;
  reset.onclick = () => {
    orderPicked = [];
    orderPool = shuffled(currentQuiz.options.map((_, i) => i));
    renderOrderQuiz();
  };
}

// ---------- توصيل أزواج ----------
function matchPairs() {
  return currentQuiz.options.map((pair) => {
    const parts = String(pair).split('|');
    return { left: (parts[0] || '').trim(), right: (parts[1] || '').trim() };
  });
}

function renderMatchQuiz() {
  const box = document.getElementById('matchBox');
  const pairs = matchPairs();
  const answered = myAnswer !== null && myAnswer !== undefined;
  const chosen = Array.isArray(myAnswer) ? myAnswer : [];

  box.innerHTML = '';
  pairs.forEach((pair, i) => {
    const row = document.createElement('div');
    row.className = 'attendee';
    const label = document.createElement('span');
    label.textContent = pair.left;
    const select = document.createElement('select');
    select.dataset.left = String(i);
    select.disabled = answered || currentQuiz.revealed;
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'اختار…';
    select.appendChild(empty);
    pairs.forEach((option, j) => {
      const opt = document.createElement('option');
      opt.value = String(j);
      opt.textContent = option.right;
      select.appendChild(opt);
    });
    if (chosen[i] !== undefined && chosen[i] !== null) select.value = String(chosen[i]);
    row.appendChild(label);
    row.appendChild(select);
    box.appendChild(row);
  });

  const sendBtn = document.createElement('button');
  sendBtn.className = 'btn';
  sendBtn.textContent = 'أرسل التوصيل';
  sendBtn.style.marginTop = '8px';
  sendBtn.hidden = answered || currentQuiz.revealed;
  sendBtn.onclick = () => {
    const order = [...box.querySelectorAll('select')].map((el) => (el.value === '' ? NaN : Number(el.value)));
    if (order.some((n) => Number.isNaN(n))) return alert('وصّل كل العناصر الأول.');
    send({ type: 'quiz-answer', order });
    showQuizSent();
  };
  box.appendChild(sendBtn);
}

// ---------- وصف نصي للسبورة لقارئ الشاشة ----------
function describeStudentBoard() {
  const box = document.getElementById('boardDesc');
  if (!box) return;
  const items = (typeof board !== 'undefined' && Array.isArray(board.items)) ? board.items : [];
  const total = items.length;
  box.textContent = total === 0 ? 'السبورة فاضلة.' : 'السبورة فيها ' + arDigits(total) + ' عنصر من رسم المعلم.';
}
setInterval(describeStudentBoard, 5000);
setTimeout(describeStudentBoard, 2000);

// ---------- الاتصال ----------

// لو الاتصال لسه بيفتح، بنحفظ الرسائل ونبعتها أول ما يفتح
// (مهم على الخطة المجانية لأن السيرفر بياخد وقت لحد ما يصحى)
const outbox = [];

function send(message) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
    return;
  }
  // بنحفظ آخر ٢٠ رسالة بالكتير عشان الذاكرة
  outbox.push(message);
  if (outbox.length > 20) outbox.shift();
}

function flushOutbox() {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  while (outbox.length) socket.send(JSON.stringify(outbox.shift()));
}

function showStatus(text) {
  statusBox.textContent = text;
  statusBox.hidden = false;
  clearTimeout(showStatus.timer);
  showStatus.timer = setTimeout(() => { statusBox.hidden = true; }, 3000);
}

function showError(text) {
  errorBox.textContent = text;
  errorBox.hidden = false;
}

// بيب قصير عند وصول سؤال جديد (بند ٤٧٠) — من غير أي ملف صوتي
function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!window.__beepCtx) window.__beepCtx = new Ctx();
    const ctx = window.__beepCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch (err) { /* لو المتصفح مانع الصوت، مش مشكلة */ }
}

// شريط نقطي (بند ٤٩٥)
// أرقام عربية زي باقي الشاشة
function arNum(n) {
  return String(n == null ? 0 : n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function updatePointsBar(points) {
  const bar = document.getElementById('studentPointsBar');
  const value = document.getElementById('studentPointsValue');
  if (!bar || !value) return;
  // صفر نقط = الشريط مايظهرش أصلًا (أوضح من «نقطي: ٠» اللي بتتقري نقطة)
  if (!(Number(points) > 0)) { bar.hidden = true; value.textContent = ''; return; }
  value.textContent = arNum(points);
  bar.hidden = false;
}

// سؤال مجهول (بند ٤٦٥)
const anonBox = document.getElementById('anonQuestionBox');
const anonInput = document.getElementById('anonQuestionInput');
const anonSend = document.getElementById('anonQuestionSend');
if (anonSend) {
  anonSend.addEventListener('click', () => {
    const text = (anonInput.value || '').trim();
    if (!text) return showStatus('اكتب سؤالك الأول.');
    send({ type: 'anon-question', text });
    anonInput.value = '';
  });
}

// أزرار «هل وصلت الفكرة؟» (بند ٤٣٢)
const understoodYes = document.getElementById('understoodYes');
const understoodNo = document.getElementById('understoodNo');
if (understoodYes) {
  understoodYes.addEventListener('click', () => send({ type: 'understanding-answer', value: true }));
}
if (understoodNo) {
  understoodNo.addEventListener('click', () => send({ type: 'understanding-answer', value: false }));
}

// دور الطالب من الرابط: ?role=listener يعني مستمع (بيشوف بس)
function roleFromLink() {
  const wanted = new URLSearchParams(location.search).get('role');
  return wanted === 'listener' ? 'listener' : 'speaker';
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(protocol + '//' + location.host + '/ws');

  socket.addEventListener('open', () => {
    setTimeout(flushOutbox, 50);   // بعد ما رسالة join تتبعت
    // لو النت لسه واقع فعليًا، مانشيلش شريط القراءة فقط
    setReadOnly(!navigator.onLine);
    send({
      type: 'join',
      role: 'student',
      code,
      name: name || 'طالب',
      clientId,
      deviceId,
      password: joinPassword,
      token: joinToken || undefined,
      // زرار «مستمع» في صفحة الدخول بيبعت الدور من الرابط
      studentRole: roleFromLink()
    });
    errorBox.hidden = true;
    startPingWatch();
  });

  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    // أول رسالة من السيرفر معناها إن الاتصال شغال: مش محتاجين ريفريش للصفحة
    window.__gotServerMessage = true;
    // الدخول نجح، فنصفّر عدّاد محاولات الريفريش عشان لو حصلت مشكلة تانية تبقى عندها فرصة
    try { sessionStorage.removeItem('waitingReloads'); } catch { /* تجاهل */ }

    // نرمي أي رسالة سبورة قديمة وصلت متأخرة
    if (typeof msg.seq === 'number' && !board.acceptSeq(msg.seq)) return;

    switch (msg.type) {
      case 'joined':
        showStatus('أنت داخل الفصل الآن.');
        // لو الاسم كان مكرر، السيرفر بيرجّع الاسم النهائي
        if (msg.name && msg.name !== name) {
          name = msg.name;
          studentNameEl.textContent = msg.name;
          sessionStorage.setItem('studentName', msg.name);
        }
        break;

      case 'waiting':
        // بنخفي شاشة «بندخل الفصل» عشان الطالب يشوف إنه مستني موافقة المعلم
        hideWaiting();
        document.getElementById('approvalCard').hidden = false;
        showStatus('مستني موافقة المعلم…');
        break;
      case 'approved':
        document.getElementById('approvalCard').hidden = true;
        break;
      case 'lesson-schedule':
        setLessonNotice(msg.at, msg.text);
        break;

      case 'role':
        applyRole(msg.role);
        break;

      case 'state':
        hideWaiting();
        renderStudentTask(msg.task || null);
        renderLessonLeft(msg.lessonEnd || 0);
        if (typeof msg.myPoints === 'number') {
          updatePointsBar(msg.myPoints);
          window.dispatchEvent(new CustomEvent('saboora-points', { detail: msg.myPoints }));
        }
        window.dispatchEvent(new CustomEvent('saboora-state'));
        applyBrand(msg.title, msg.accent);
        setAnnouncement(msg.announcement);
        setLessonNotice(msg.startAt || 0, msg.startNotice || '');
        board.setStrokes(msg.strokes || []);
        board.setGrid(Boolean(msg.grid));
        board.setLocked(Boolean(msg.locked));
        setDrawPermission(msg.allowStudentDraw);
        if (msg.role) applyRole(msg.role);
        currentQuiz = msg.quiz
          ? { kind: msg.quiz.kind || 'mcq', text: msg.quiz.text, options: msg.quiz.options, revealed: msg.quiz.revealed, correct: msg.quiz.correct }
          : null;
        myAnswer = msg.quiz ? msg.quiz.myAnswer : null;
        renderQuiz();
        break;

      // باقي عناصر السبورة بتوصل على دفعات (بند ٢٩٩)
      case 'strokes-chunk': {
        if (!Array.isArray(msg.strokes) || !msg.strokes.length) break;
        // شبكة ضعيفة: بنتخطى الصور الكبيرة عشان السبورة تفضل تتحرك بسرعة
        const weak = typeof window.shouldSkipHeavyItems === 'function' && window.shouldSkipHeavyItems();
        const heavy = msg.strokes.filter((item) => typeof item.src === 'string' && item.src.length > 20000);
        const keep = weak ? msg.strokes.filter((item) => !(typeof item.src === 'string' && item.src.length > 20000)) : msg.strokes;
        if (keep.length) board.setStrokes([...board.items, ...keep]);
        if (weak && heavy.length) {
          let note = document.getElementById('heavySkipNote');
          if (!note) {
            note = document.createElement('div');
            note.id = 'heavySkipNote';
            note.className = 'notice warn';
            note.style.margin = '8px';
            (document.querySelector('main') || document.body).prepend(note);
          }
          note.innerHTML = 'الشبكة ضعيفة: ' + heavy.length + ' صورة على السبورة اتخطت عشان ماتبطّأش. ' +
            '<button class="btn ghost" id="loadHeavyBtn" style="width:auto;margin-inline-start:8px">حمّلها برضه</button>';
          const btn = document.getElementById('loadHeavyBtn');
          if (btn) {
            btn.addEventListener('click', () => {
              board.setStrokes([...board.items, ...heavy]);
              note.remove();
            });
          }
        }
        break;
      }

      // ---- السبورة ----
      case 'draw-start': board.remoteStart(msg.stroke); break;
      case 'draw-move': board.remoteMove(msg.id, msg.points); break;
      case 'draw-end': board.remoteEnd(msg.id); break;
      case 'item-add': {
        // شبكة ضعيفة: الصور الكبيرة بتتخطى (والمعلم بيشوف إنها اتخطت عند الطالب)
        const heavyItem = msg.item && typeof msg.item.src === 'string' && msg.item.src.length > 20000;
        const weakNow = typeof window.shouldSkipHeavyItems === 'function' && window.shouldSkipHeavyItems();
        if (heavyItem && weakNow) {
          let note = document.getElementById('heavySkipNote');
          if (!note) {
            note = document.createElement('div');
            note.id = 'heavySkipNote';
            note.className = 'notice warn';
            note.style.margin = '8px';
            (document.querySelector('main') || document.body).prepend(note);
          }
          note.innerHTML = 'الشبكة ضعيفة: صورة كبيرة على السبورة اتخطت عشان ماتبطّأش. ' +
            '<button class="btn ghost" id="loadHeavyBtn" style="width:auto;margin-inline-start:8px">حمّلها برضه</button>';
          const btn = document.getElementById('loadHeavyBtn');
          if (btn) {
            btn.addEventListener('click', () => {
              board.addItem(msg.item);
              note.remove();
            });
          }
          break;
        }
        board.addItem(msg.item);
        break;
      }
      case 'view':
        board.setView(msg.view);
        break;

      case 'board-replace':
        if (Array.isArray(msg.items)) {
          board.items = msg.items;
          board.redraw();
        }
        break;

      case 'item-update': {
        const index = board.items.findIndex((i) => i.id === msg.item.id);
        if (index !== -1) board.items[index] = msg.item;
        board.redraw();
        break;
      }

      case 'item-order':
        if (Array.isArray(msg.ids)) {
          const map = new Map(board.items.map((i) => [i.id, i]));
          board.items = msg.ids.map((id) => map.get(id)).filter(Boolean);
          board.redraw();
        }
        break;

      case 'item-delete': board.removeItem(msg.id); break;
      case 'cursor': board.setRemoteCursor(msg.name, msg.x, msg.y, msg.laser); break;
      case 'spotlight':
        board.setSpotlight({ on: msg.on, x: msg.x, y: msg.y, radius: msg.radius });
        break;
      case 'board-flags':
        board.setGrid(Boolean(msg.grid));
        board.setLocked(Boolean(msg.locked));
        if (msg.gridSize) board.setGridSize(Number(msg.gridSize));
        break;
      case 'clear': board.clear(); break;
      case 'redraw': board.setStrokes(msg.strokes); break;

      case 'draw-permission':
        setDrawPermission(msg.allow);
        break;

      // ---- الكويز ----
      case 'stroke-replace': board.replaceStroke(msg.id, msg.points); break;
      case 'pong': {
        const ms = Date.now() - Number(msg.t || 0);
        window.__lastPingMs = ms;
        window.__lastPongAt = Date.now();
        showLatency(ms);
        break;
      }
      case 'page':
        board.setStrokes(msg.strokes);
        document.getElementById('boardHint').textContent = 'السبورة تظهر لك مباشرة. صفحة ' + arDigits(msg.index + 1) + ' من ' + arDigits(msg.count) + '.';
        break;
      case 'chat': renderChat(msg); break;
      case 'summary':
        showSummary(msg.points);
        break;
      case 'room-brand':
        applyBrand(msg.title, msg.accent);
        break;
      case 'homework':
        showHomework(msg.text);
        break;
      case 'quiz-start':
        announce('سؤال جديد: ' + msg.text);
        beep();
        // سؤال موجّه لطلاب معيّنين بس (إعادة السؤال للغلطانيين)
        if (msg.only && Array.isArray(msg.only) && !msg.only.includes(clientId)) {
          currentQuiz = null;
          renderQuiz();
          quizEmpty.hidden = false;
          quizEmpty.querySelector('h2').textContent = 'مفيش سؤال ليك دلوقتي';
          quizEmpty.querySelector('.hint').textContent = 'المعلم بيبعت سؤال لزمايلك اللي غلطوا. استنى السؤال الجاي.';
          break;
        }
        currentQuiz = {
          kind: msg.kind || 'mcq',
          text: msg.text,
          options: msg.options,
          revealed: false,
          correct: null,
          image: msg.image || null,
          order: msg.order || null,
          // (463) وضع امتحان: الإجابة بتتقفل بعد أول اختيار والكشف في الآخر بس
          exam: Boolean(msg.exam)
        };
        myAnswer = null;
        renderQuiz();
        startQuizTimer(msg.endsAt);
        // على الموبايل السؤال لازم ياخد الشاشة: نفتح تبويب الكويز ونطلّع السؤال فوق
        // بدل ما الطالب يفضل يدوّر تحته بين الدردشة والملاحظات وهو في الفصل.
        const quizTab = document.querySelector('.tab[data-panel="quizPanel"]');
        if (quizTab && !document.getElementById('quizPanel').classList.contains('active')) {
          quizTab.click();
          try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { window.scrollTo(0, 0); }
        }
        quizBadge.hidden = true;
        // ننبّه الطالب أن سؤالًا وصل
        if (navigator.vibrate) navigator.vibrate(80);
        break;

      case 'quiz-answered':
        announce('تم إرسال إجابتك.');
        window.dispatchEvent(new CustomEvent('saboora-answered'));
        myAnswer = msg.text !== null && msg.text !== undefined ? msg.text : msg.choice;
        // (463) في الامتحان الإجابة بتتقفل بعد أول اختيار
        if (currentQuiz && currentQuiz.exam) currentQuiz.locked = true;
        renderQuiz();
        break;

      case 'quiz-reveal':
        quizBadge.hidden = true;
        clearInterval(quizTimer);
        document.getElementById('quizTimer').hidden = true;
        if (currentQuiz) {
          currentQuiz.revealed = true;
          currentQuiz.correct = msg.correct;
        }
        renderQuiz();
        break;

      case 'lesson-reset':
        document.body.classList.remove('lesson-over');
        // المعلم بدأ حصة جديدة بنفس الكود: نرجع الطالب للسبورة ونشيل شاشة النهاية
        currentQuiz = null;
        myAnswer = null;
        const overCard = document.getElementById('lessonOverCard');
        if (overCard) overCard.hidden = true;
        const hwCard = document.getElementById('homeworkCard');
        if (hwCard) hwCard.hidden = true;
        renderQuiz();
        quizBadge.hidden = true;
        // نرجّعه لتبويب السبورة كمان، مش بس نقفل بطاقة النهاية
        const boardTab = document.querySelector('.tab[data-panel="boardPanel"]');
        if (boardTab) boardTab.click();
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { window.scrollTo(0, 0); }
        announce('بدأت حصة جديدة.');
        break;

      case 'lesson-over':
        showLessonOver(msg);
        break;

      case 'quiz-end':
        clearInterval(quizTimer);
        document.getElementById('quizTimer').hidden = true;
        currentQuiz = null;
        myAnswer = null;
        renderQuiz();
        if (msg.stats) {
          showStatus('ملخصك: ' + arDigits(msg.stats.correct) + ' صح من ' + arCount(msg.stats.answered, AR_FORMS.questions) + ' جاوبت عليهم.');
        }
        break;

      case 'tasks': {
        const box = document.getElementById('studentTasksBox');
        const list = document.getElementById('studentTasksList');
        const tasks = msg.tasks || [];
        if (!box || !list) break;
        if (!tasks.length) { box.hidden = true; list.innerHTML = ''; break; }
        box.hidden = false;
        // بنبني العناصر بـ textContent عشان أي نص من المعلم مايتنفذش كـ HTML
        list.innerHTML = '';
        tasks.forEach((task) => {
          const li = document.createElement('li');
          li.textContent = (task.done ? '✅ ' : '⬜ ') + task.text;
          list.appendChild(li);
        });
        break;
      }

      case 'lesson-timer':
        renderLessonLeft(msg.endsAt || 0);
        break;

      case 'task-start':
        // شريط المهمة نفسه بيبان على الشاشة، فمش محتاجين تنبيه تاني فوق فوق
        renderStudentTask(msg);
        break;

      case 'task-end': {
        const box = document.getElementById('studentTaskBox');
        if (studentTaskTimer) { clearInterval(studentTaskTimer); studentTaskTimer = null; }
        if (box) { box.hidden = true; box.textContent = ''; }
        break;
      }

      case 'my-points':
        updatePointsBar(msg.points);
        window.dispatchEvent(new CustomEvent('saboora-points', { detail: msg.points }));
        break;

      case 'quiz-lock':
        if (currentQuiz) currentQuiz.locked = Boolean(msg.locked);
        renderQuiz();
        break;

      case 'anon-sent':
        showStatus('سؤالك المجهول وصل للمعلم.');
        break;

      case 'understanding-check': {
        const box = document.getElementById('understandingBox');
        if (box) box.hidden = false;
        showStatus('المعلم بيسأل: هل وصلت الفكرة؟');
        break;
      }

      case 'understanding-sent': {
        const box = document.getElementById('understandingBox');
        if (box) box.hidden = true;
        showStatus(msg.value ? 'قولت للمعلم إن الفكرة وصلت.' : 'قولت للمعلم إنك محتاج إعادة شرح.');
        break;
      }

      case 'your-team': {
        myTeam = msg.name || '';
        let badge = document.getElementById('teamBadge');
        if (!badge) {
          badge = document.createElement('div');
          badge.id = 'teamBadge';
          badge.className = 'notice info';
          const main = document.querySelector('main');
          if (main) main.prepend(badge);
        }
        badge.textContent = 'أنت في ' + myTeam + ' — النقط بتتحسب للفريق كله.';
        badge.hidden = !myTeam;
        break;
      }

      case 'team-scores': {
        const box = document.getElementById('teamScores');
        const list = (msg.round || []).slice().sort((a, b) => (b.totalCorrect - a.totalCorrect) || (b.totalAnswered - a.totalAnswered));
        if (!list.length || !box) break;
        box.hidden = false;
        box.innerHTML = '<strong>ترتيب الفرق:</strong> ' + list.map((team, index) =>
          arDigits(index + 1) + '. ' + team.name + ' — ' + arDigits(team.totalCorrect) + ' صح').join(' · ');
        break;
      }

      case 'rtc-offer':
        handleTeacherOffer(msg.sdp).catch(() => hideTeacherScreen());
        break;

      case 'rtc-ice':
        if (teacherPeer && msg.candidate) teacherPeer.addIceCandidate(msg.candidate).catch(() => {});
        break;

      case 'rtc-stop':
        hideTeacherScreen();
        break;

      case 'dm':
        showStatus('رسالة من المعلم: ' + msg.text);
        break;

      case 'announce':
        setAnnouncement(msg.text);
        break;

      case 'muted':
        showStatus(msg.muted ? 'المعلم كتمك مؤقتًا.' : 'تم فك الكتم.');
        if (msg.muted) {
          const box = document.getElementById('shortAnswerBox');
          if (box) box.hidden = true;
        }
        break;

      case 'session_moved':
        // نفس الطالب فتح الفصل من تبويب/جهاز تاني: التبويب ده بيقف،
        // وبنقول له بالظبط إيه اللي حصل وإزاي يرجّع الفصل هنا لو ده اللي عايزه.
        kicked = true;
        showJoinProblem(
          'الفصل مفتوح في تاب تاني',
          'نفس الاسم دخل الفصل من تاب أو جهاز تاني، فالتاب ده وقف. لو عايز تكمّل هنا اضغط «جرّب تاني» والتاب التاني هيقف.',
          true
        );
        break;

      case 'kicked':
        kicked = true;
        showError('المعلم أخرجك من الغرفة.');
        showJoinProblem('المعلم أخرجك من الغرفة', 'لو ده حصل بالغلط، كلّم المعلم. لو سمح لك ترجع اضغط «جرّب تاني».', true);
        break;

      case 'error':
        if (msg.message === 'room_password') {
          showError('الغرفة محتاجة كلمة سر. اكتبها تحت وهتدخل على طول.');
          askPassword();
        }
        if (msg.message === 'room_closed') {
          showError('الحصة بدأت والدخول مقفول. اطلب من المعلم يفتح الدخول.');
          showJoinProblem('الدخول مقفول حاليًا', 'الحصة بدأت والمعلم قافل الدخول. لو المعلم فتحه تاني اضغط «جرّب تاني».', true);
        }
        if (msg.message === 'link_expired') {
          showError('الرابط ده انتهى. اطلب من المعلم رابط جديد.');
          showJoinProblem('الرابط ده انتهى', 'اطلب من المعلم رابط جديد أو اكتب كود الغرفة من الصفحة الرئيسية.', false);
        }
        if (msg.message === 'link_invalid') {
          showError('الرابط مش صحيح. ارجع للصفحة الرئيسية واكتب الكود.');
          showJoinProblem('الرابط مش صحيح', 'الرابط ناقص أو متعدّل. ارجع واكتب كود الغرفة واسمك.', false);
        }
        if (msg.message === 'room_not_found') {
          // السيرفر قال على طول إن الغرفة مش موجودة: الكود غلط. مانستناش ٤ محاولات
          // ونقول للطالب «السيرفر اتعاد تشغيله» وهو ماغلطش في حاجة غير الكود.
          window.__rejoinTries = 99;
          clearTimeout(window.__rejoinTimer);
          showError('مفيش فصل بالكود ده. اتأكد من الكود اللي المعلم كتبه.');
          showJoinProblem('مفيش فصل بالكود ده', 'اتأكد من الكود اللي المعلم كتبه (٥ حروف وأرقام) وجرّب تاني.', false);
        }
        if (msg.message === 'join_rejected') {
          showError('المعلم مادخّلكش الغرفة. كلّم المعلم لو ده حصل بالغلط.');
          showJoinProblem('المعلم مادخّلكش الغرفة', 'كلّم المعلم لو ده حصل بالغلط، وبعدها اضغط «جرّب تاني».', true);
        }
        if (msg.message === 'room_not_found') {
          // السيرفر المجاني بيرجع الغرف فاضية لو اتعاد تشغيله في نص الحصة،
          // فبنحاول ندخل تاني لوحدنا. بس لو الكود نفسه غلط، المحاولات مش هتنجح،
          // فبعد ٤ محاولات بنقول للطالب بوضوح إن الكود مش موجود بدل ما يستنى للأبد.
          // من أول مرة: مفيش ريفريش تلقائي للصفحة. إعادة المحاولة بتحصل من
          // غير ريفريش (قفل السوكيت وفتحه تاني)، فالطالب مايتقفلش في لوب.
          window.__joinBlocked = true;
          window.__rejoinTries = (window.__rejoinTries || 0) + 1;
          if (window.__rejoinTries > 4) {
            clearTimeout(window.__rejoinTimer);
            showJoinProblem('مفيش فصل بالكود ده', 'اتأكد من الكود اللي المعلم كتبه (٥ حروف وأرقام) وجرّب تاني.', false);
            break;
          }
          showError('السيرفر اتعاد تشغيله أو الغرفة اتقفلت. بنحاول ندخّلك تاني لوحدنا — سيب الصفحة مفتوحة.');
          clearTimeout(window.__rejoinTimer);
          window.__rejoinTimer = setTimeout(() => {
            errorBox.hidden = true;
            if (socket) { try { socket.close(); } catch { /* تجاهل */ } }
          }, 5000);
        }
        break;
    }
  });

  socket.addEventListener('close', () => {
    if (kicked) return; // لو المعلم طرده مش بنحاول ندخله تاني
    setConnBadge('offline');
    showStatus('انقطع الاتصال… نحاول إعادة الاتصال.');
    setReadOnly(true);
    setTimeout(connect, 2000);
  });
}

// إشعار قبل بداية الحصة: «الحصة هتبدأ الساعة كذا — باقي كام دقيقة»
let lessonTimer = null;

function setLessonNotice(at, text) {
  let box = document.getElementById('lessonNotice');
  if (!box) {
    box = document.createElement('div');
    box.id = 'lessonNotice';
    box.className = 'notice info';
    box.style.position = 'sticky';
    box.style.top = '0';
    box.style.zIndex = '44';
    document.querySelector('main').prepend(box);
  }
  if (lessonTimer) { clearInterval(lessonTimer); lessonTimer = null; }
  const start = Number(at) || 0;
  if (!start) { box.hidden = true; box.textContent = ''; return; }

  const tick = () => {
    const left = start - Date.now();
    if (left > 0) {
      const mins = Math.ceil(left / 60000);
      const time = new Date(start).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      box.hidden = false;
      box.textContent = (text ? text + ' — ' : '') + 'الحصة هتبدأ الساعة ' + time +
        (mins >= 1 ? ' (باقي ' + arCount(mins, AR_FORMS.minutes) + ')' : ' (باقي أقل من دقيقة)');
    } else {
      box.textContent = 'الحصة بدأت.';
      box.hidden = false;
      if (lessonTimer) { clearInterval(lessonTimer); lessonTimer = null; }
    }
  };
  tick();
  lessonTimer = setInterval(tick, 15000);
}

// تعليق صوتي على السبورة (بند ٤٠٨): الضغط عليه بيشغّله
board.onPlayAudio = (item) => {
  if (!item || !item.src) return;
  if (board.audioEl) {
    board.audioEl.pause();
    board.audioEl = null;
  }
  const audio = new Audio(item.src);
  board.audioEl = audio;
  item.playing = true;
  board.redraw();
  audio.addEventListener('ended', () => {
    item.playing = false;
    board.redraw();
  });
  audio.play().catch(() => {
    item.playing = false;
    board.redraw();
    showStatus('المتصفح منع تشغيل التعليق. اضغط عليه تاني.');
  });
};

// ---------- شاشة المعلم (بند ٩) ----------
// الطالب بيستقبل صورة شاشة المعلم مباشرة من جهازه، من غير أي مكتبة
let myTeam = '';
let studentTaskTimer = null;
let teacherPeer = null;
let screenBox = null;

function ensureScreenBox() {
  if (screenBox) return screenBox;
  screenBox = document.createElement('div');
  screenBox.id = 'screenShareBox';
  screenBox.className = 'screen-share';
  screenBox.hidden = true;
  const video = document.createElement('video');
  video.id = 'teacherScreen';
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  const label = document.createElement('div');
  label.className = 'small';
  label.textContent = 'شاشة المعلم';
  // زرار تصغير: الطالب يقدر يشيل الشاشة من قدام السبورة ويرجّعها
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'btn ghost small-btn';
  toggle.id = 'screenShareToggle';
  toggle.textContent = 'تصغير';
  toggle.setAttribute('aria-label', 'تصغير شاشة المعلم');
  toggle.addEventListener('click', () => {
    const compact = screenBox.classList.toggle('compact');
    toggle.textContent = compact ? 'تكبير' : 'تصغير';
    toggle.setAttribute('aria-label', compact ? 'تكبير شاشة المعلم' : 'تصغير شاشة المعلم');
  });
  screenBox.appendChild(video);
  screenBox.appendChild(label);
  screenBox.appendChild(toggle);
  document.body.appendChild(screenBox);
  return screenBox;
}

async function handleTeacherOffer(sdp) {
  if (!sdp) return;
  ensureScreenBox();
  if (teacherPeer) teacherPeer.close();
  teacherPeer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });

  teacherPeer.ontrack = (event) => {
    const video = document.getElementById('teacherScreen');
    if (video) {
      video.srcObject = event.streams[0];
      video.play().catch(() => {});
    }
    screenBox.hidden = false;
  };
  teacherPeer.onicecandidate = (event) => {
    if (event.candidate) send({ type: 'rtc-ice', candidate: event.candidate });
  };
  teacherPeer.onconnectionstatechange = () => {
    if (['failed', 'closed', 'disconnected'].includes(teacherPeer.connectionState)) {
      hideTeacherScreen();
    }
  };

  await teacherPeer.setRemoteDescription({ type: 'offer', sdp });
  const answer = await teacherPeer.createAnswer();
  await teacherPeer.setLocalDescription(answer);
  send({ type: 'rtc-answer', sdp: answer.sdp });
}

function hideTeacherScreen() {
  if (teacherPeer) {
    teacherPeer.close();
    teacherPeer = null;
  }
  if (screenBox) {
    const video = document.getElementById('teacherScreen');
    if (video) video.srcObject = null;
    screenBox.hidden = true;
  }
}

// دور الطالب: مستمع = بيشوف بس
function applyRole(role) {
  myRole = role === 'listener' ? 'listener' : 'speaker';
  document.body.classList.toggle('listener', myRole === 'listener');
  let bar = document.getElementById('roleBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'roleBar';
    bar.className = 'notice info';
    bar.style.position = 'sticky';
    bar.style.top = '0';
    bar.style.zIndex = '45';
    document.querySelector('main').prepend(bar);
  }
  bar.textContent = 'أنت مستمع في الحصة دي: بتشوف السبورة والأسئلة بس.';
  bar.hidden = myRole !== 'listener';
  if (myRole === 'listener') setDrawPermission(false);
}

function setDrawPermission(allowed) {
  allowDraw = Boolean(allowed);
  const tools = document.getElementById('studentTools');
  if (tools) tools.hidden = !allowDraw;
  boardHint.textContent = allowDraw
    ? 'المعلم سمح لك بالرسم. ارسم بإصبعك على السبورة.'
    : 'السبورة تظهر لك مباشرة. الرسم للمعلم فقط.';
  if (singleTouch) boardHint.textContent += ' جهازك بيدعم لمسة واحدة في المرة، وده كفاية للرسم والنقر.';
}

if (!code) {
  showError('لا يوجد كود في الرابط. ارجع للصفحة الرئيسية واكتب كود الغرفة.');
} else {
  connect();
}

// ---------- (496) خروج مؤقت: بيتسجل في الحضور كخروج مش غياب ----------
(function bindTempLeave() {
  const btn = document.getElementById('tempLeave');
  if (!btn) return;
  let away = false;
  btn.addEventListener('click', () => {
    away = !away;
    send({ type: 'temp-leave' });
    btn.textContent = away ? 'رجعت للحصة' : 'خروج مؤقت';
    btn.classList.toggle('ok', away);
    document.body.classList.toggle('student-away', away);
  });
  window.addEventListener('temp-leave', () => {});
})();

// ---------- سجل صغير على جهاز الطالب عشان الحصة تنجو لو السيرفر اتعاد تشغيله ----------
// السيرفر المجاني بيمسح الغرف من الذاكرة لما يتعاد تشغيله. هنا بنحفظ اسم الطالب ووقت
// دخوله ونقطه وعدد إجاباته، وبنبعته للسيرفر أول ما ندخل، فيرجّع اسمه في الحضور تاني.
(function attendanceRescue() {
  const key = 'attendanceLog:' + code;
  let log = null;
  try { log = JSON.parse(localStorage.getItem(key) || 'null'); } catch { log = null; }
  if (!log || typeof log !== 'object') {
    log = { name: name || 'طالب', joinedAt: Date.now(), points: 0, answers: 0 };
  }
  if (name) log.name = name;

  function save() {
    try { localStorage.setItem(key, JSON.stringify(log)); } catch { /* تجاهل */ }
  }
  save();

  // أول ما الحالة توصل: بنبعت سجلنا للسيرفر (لو هو أصلًا عارفنا مش هيحصل حاجة)
  let sent = false;
  const origPush = null;
  document.addEventListener('saboora-state', () => {
    if (sent) return;
    sent = true;
    send({ type: 'restore-attendance', log });
  });

  // أي نقطة أو إجابة بتيجي من السيرفر بنحدّث السجل
  window.addEventListener('saboora-points', (event) => {
    const points = Number(event.detail);
    if (!Number.isFinite(points)) return;
    log.points = Math.max(log.points || 0, points);
    save();
  });
  window.addEventListener('saboora-answered', () => {
    log.answers = (log.answers || 0) + 1;
    save();
  });
})();

// ---------- وضع الشبكة الضعيفة ----------
// في قاعة المدرسة النت بيقطع. هنا: الإجابة بتتحفظ وتتبعت تاني لوحدها لحد ما السيرفر
// يأكدها، والطالب بيشوف «بيتبعت…» و«اتبعتت ✓»، والصور الكبيرة بتتخطى في الشبكة الضعيفة.
(function weakNetworkMode() {
  const PENDING_KEY = 'pendingAnswers:' + code;

  function readPending() {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '[]'); } catch { return []; }
  }
  function writePending(list) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-10))); } catch { /* تجاهل */ }
  }

  // بنبعت الإجابة بطريقة مضمونة: بنسجلها الأول، وبنشيلها أول ما السيرفر يأكد
  window.sendAnswerReliable = function (message) {
    const pending = readPending();
    pending.push(message);
    writePending(pending);
    flushAnswers();
  };

  function flushAnswers() {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      showStatus('مفيش اتصال دلوقتي — إجابتك محفوظة وهتتبعت لوحدها أول ما الشبكة ترجع.');
      setSendBadge('waiting');
      return;
    }
    const pending = readPending();
    if (!pending.length) return;
    setSendBadge('sending');
    pending.forEach((msg) => socket.send(JSON.stringify(msg)));
  }

  function setSendBadge(state) {
    let badge = document.getElementById('sendBadge');
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'sendBadge';
      badge.className = 'send-badge';
      badge.setAttribute('role', 'status');
      (document.querySelector('main') || document.body).prepend(badge);
    }
    if (state === 'sending') {
      badge.hidden = false;
      badge.className = 'send-badge sending';
      badge.textContent = 'بنبعت إجابتك…';
    } else if (state === 'waiting') {
      badge.hidden = false;
      badge.className = 'send-badge waiting';
      badge.textContent = 'إجابتك محفوظة — بانتظار الشبكة';
    } else if (state === 'done') {
      badge.hidden = false;
      badge.className = 'send-badge done';
      badge.textContent = 'إجابتك وصلت ✓';
      clearTimeout(setSendBadge.timer);
      setSendBadge.timer = setTimeout(() => { badge.hidden = true; }, 4000);
    }
  }

  // أول ما السيرفر يأكد إن الإجابة وصلت: بنمسح آخر إجابة من القائمة
  window.addEventListener('saboora-answered', () => {
    const pending = readPending();
    pending.shift();
    writePending(pending);
    if (!pending.length) setSendBadge('done');
    else flushAnswers();
  });

  // لو الاتصال رجع، بنبعت اللي مستني
  window.addEventListener('saboora-online', () => flushAnswers());

  // إعادة محاولة كل ٥ ثواني لو فيه حاجة مستنية
  setInterval(() => {
    if (readPending().length) flushAnswers();
  }, 5000);

  // نعرف الشبكة ضعيفة امتى: من نوع الاتصال أو من زمن الـping
  function checkWeak() {
    const conn = navigator.connection || {};
    const slowType = /(^|-)2g$/.test(conn.effectiveType || '') || conn.saveData === true;
    const slowPing = (window.__lastPingMs || 0) > 900;
    const weak = slowType || slowPing;
    document.body.classList.toggle('weak-net', weak);
    return weak;
  }
  window.isWeakNetwork = checkWeak;
  setInterval(checkWeak, 10000);
  checkWeak();

  // في الشبكة الضعيفة بنستقبل بس أول دفعة من السبورة ونتخطى الصور الكبيرة
  window.shouldSkipHeavyItems = function () {
    return checkWeak();
  };

  // أول ما نفتح الصفحة، لو فيه إجابات مستنية من مرة فاتت، بنحاول نبعت
  setTimeout(flushAnswers, 3000);
})();
