// ============================================================
// صفحة المعلم
// تفتح اتصال WebSocket مع الخادم، وترسل الرسم والأسئلة،
// وتستقبل الحضور وعدد الإجابات لحظة بلحظة.
// ============================================================

const code = (new URLSearchParams(location.search).get('code') || '').toUpperCase();

const codeChip = document.getElementById('codeChip');
const studentLinkEl = document.getElementById('studentLink');
const statusBox = document.getElementById('statusBox');
const errorBox = document.getElementById('errorBox');
const attendCount = document.getElementById('attendCount');
const attendanceList = document.getElementById('attendanceList');

let socket = null;
// رسائل مستنية الاتصال يفتح. لازم تتعرف من أول الملف: الكود اللي بيرجّع مؤقت الحصة
// بعد الريفريش بيشتغل قبل آخر الملف، وكان بيبعت رسالة قبل تعريف outbox فتضرب
// ReferenceError وتوقف السكربت كله — يعني صفحة المعلم تفضل على «بنجهّز الغرفة…» للأبد.
const outbox = [];
let students = [];       // قائمة الحضور الحالية
let currentQuiz = null;  // السؤال المعروض الآن

// ---------- التبويبات ----------

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(tab.dataset.panel).classList.add('active');
    // ننزل لأول التبويب الجديد تحت الرأس الثابت — قبل كده لو المعلم كان في نص الصفحة
    // بيفضل في نفس المكان في التبويب الجديد ويلاقي أول صف مقصوص تحت الشريط
    const panelEl = document.getElementById(tab.dataset.panel);
    // بنحسب النزول بنفسنا: الرأس الثابت (الشريط العلوي + رأس الحصة) لازم يفضل فوق المحتوى
    try {
      const topbarH = (document.querySelector('.topbar') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height;
      const headH = (document.querySelector('.lesson-head') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height;
      const tabsH = (document.querySelector('.tabs-row') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height;
      const y = panelEl.getBoundingClientRect().top + window.scrollY - topbarH - Math.max(headH, tabsH) - 8;
      window.scrollTo({ top: Math.max(0, y) });
    } catch { /* تجاهل */ }
    // إذا رجعنا لتبويب السبورة نعيد ضبط مقاس الكانفس
    if (tab.dataset.panel === 'boardPanel') { board.setupCanvas(); board.redraw(); }
  });
});

// ---------- السبورة ----------

const board = new Board(document.getElementById('board'), {
  canDraw: () => true, // المعلم يرسم دائمًا (إلا لو قفل السبورة)
  onStrokeStart: (stroke) => send({ type: 'draw-start', stroke }),
  onStrokeMove: (id, points) => send({ type: 'draw-move', id, points }),
  onStrokeEnd: (id) => send({ type: 'draw-end', id }),
  onItemAdd: (item) => send({ type: 'item-add', item }),
  onItemDelete: (id) => send({ type: 'item-delete', id }),
  onCursor: (x, y, laser) => {
    send({ type: 'cursor', x, y, laser: Boolean(laser) });
    // لو التظليل شغال، بنبعت مكان الدايرة للطلاب (مش مع كل حركة، كل ~١٥٠ مللي)
    if (board.spotlight && board.spotlight.on) {
      const now = Date.now();
      if (now - (window.__lastSpotlightSend || 0) > 150) {
        window.__lastSpotlightSend = now;
        send({ type: 'spotlight', on: true, x, y, radius: board.spotlight.radius });
      }
    }
  },
  // أداة التحديد: نحفظ الجزء المحدد كصورة
  cacheKey: 'boardCache:' + code + ':teacher',
  onStrokeReplace: (id, points) => send({ type: 'stroke-replace', id, points }),
  onSelect: (dataUrl) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'saboora-board-part-' + code + '.png';
    link.click();
  }
});

// اختيار الأداة: قلم، ممحاة، مستقيم، مستطيل، دائرة، نص
document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    board.setTool(btn.dataset.tool);
    savePenSettings();
  });
});

// حفظ إعدادات القلم على الجهاز (اللون والسُمك والأداة)
function savePenSettings() {
  try {
    localStorage.setItem('penSettings', JSON.stringify({
      color: board.color,
      size: board.size,
      tool: board.tool
    }));
  } catch { /* التخزين قد يكون مقفولًا */ }
}

function loadPenSettings() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('penSettings') || 'null'); } catch { saved = null; }
  if (!saved) return;

  if (saved.color) {
    board.setColor(saved.color);
    document.querySelectorAll('.swatch').forEach((b) => {
      b.classList.toggle('active', b.dataset.color === saved.color);
    });
  }
  if (saved.size) {
    board.setSize(saved.size);
    document.querySelectorAll('.tool-btn[data-size]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.size) === Number(saved.size));
    });
  }
  if (saved.tool) {
    board.setTool(saved.tool);
    document.querySelectorAll('.tool-btn[data-tool]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === saved.tool);
    });
  }
}

document.querySelectorAll('.swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    board.setColor(btn.dataset.color);
    savePenSettings();
  });
});

document.querySelectorAll('.tool-btn[data-size]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tool-btn[data-size]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    board.setSize(Number(btn.dataset.size));
    savePenSettings();
  });
});

document.getElementById('undoBtn').addEventListener('click', () => send({ type: 'undo' }));
document.getElementById('redoBtn').addEventListener('click', () => send({ type: 'redo' }));

// حفظ السبورة كصورة PNG
document.getElementById('savePngBtn').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = board.toPng();
  link.download = 'saboora-board-' + code + '.png';
  link.click();
});

// صورة على السبورة: بنصغّرها في المتصفح الأول عشان تتبعت بسرعة وتوصل للطلاب فورًا
document.getElementById('uploadImageBtn').addEventListener('click', () => {
  document.getElementById('boardImageFile').click();
});

document.getElementById('boardImageFile').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) { alert('الملف لازم يكون صورة.'); return; }

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });

  // أقصى عرض ١١٠٠ بكسل وأقصى حجم ~٣٠٠ كيلو بايت
  let maxWidth = 1100;
  let quality = 0.72;
  let out = dataUrl;
  for (let attempt = 0; attempt < 5; attempt++) {
    const scale = Math.min(1, maxWidth / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL('image/jpeg', quality);
    if (out.length < 300000) break;
    maxWidth = Math.round(maxWidth * 0.75);
    quality = Math.max(0.45, quality - 0.1);
  }
  if (out.length > 320000) { alert('الصورة كبيرة جدًا، جرّب صورة أصغر.'); return; }

  // نحافظ على نسبة الصورة جوه السبورة
  const boxW = 0.62;
  const boxH = boxW * (img.naturalHeight / img.naturalWidth) * (board.width / board.height);
  send({
    type: 'item-add',
    item: {
      id: 'img' + Math.random().toString(36).slice(2) + Date.now().toString(36),
      kind: 'image',
      x: 0.19,
      y: Math.max(0.02, 0.5 - boxH / 2),
      w: boxW,
      h: Math.min(0.9, boxH),
      src: out
    }
  });
});

// إدراج جدول بسيط: بنسأل عن عدد الصفوف والأعمدة وبنحطه في نص السبورة
document.getElementById('insertTableBtn').addEventListener('click', () => {
  const rows = Number(prompt('عدد الصفوف؟', '3'));
  if (!rows || rows < 1) return;
  const cols = Number(prompt('عدد الأعمدة؟', '3'));
  if (!cols || cols < 1) return;
  send({
    type: 'item-add',
    item: {
      id: 'tbl' + Math.random().toString(36).slice(2) + Date.now().toString(36),
      kind: 'table',
      x: 0.1,
      y: 0.15,
      w: 0.8,
      h: 0.6,
      rows: Math.min(12, rows),
      cols: Math.min(8, cols),
      color: board.color,
      width: board.size / board.width
    }
  });
});

document.getElementById('clearBtn').addEventListener('click', () => {
  if (!confirm('هل تريد مسح السبورة عند الجميع؟')) return;
  board.clear();
  send({ type: 'clear' });
});

document.getElementById('allowDraw').addEventListener('change', (event) => {
  send({ type: 'set-draw', allow: event.target.checked });
  showStatus(event.target.checked
    ? 'الطلاب يمكنهم الرسم الآن.'
    : 'الرسم مقصور على المعلم.');
});

// شبكة خلفية وقفل السبورة
// لوحة الرموز: نختار الرمز وبنفعّل أداة النص عشان يتحط بالضغط
document.querySelectorAll('.sym').forEach((btn) => {
  btn.addEventListener('click', () => {
    board.setPendingText(btn.dataset.sym);
    board.setTool('text');
    document.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
    const textBtn = document.querySelector('.tool-btn[data-tool="text"]');
    if (textBtn) textBtn.classList.add('active');
  });
});

// التظليل: نعتّم السبورة كلها ما عدا دايرة حوالين المؤشر
document.getElementById('spotlightToggle').addEventListener('change', (event) => {
  const on = event.target.checked;
  board.setSpotlight({ on, x: board.lastPoint[0], y: board.lastPoint[1], radius: 0.18 });
  send({ type: 'spotlight', on, x: board.lastPoint[0], y: board.lastPoint[1], radius: 0.18 });
});

document.getElementById('gridToggle').addEventListener('change', (event) => {
  send({
    type: 'board-flag',
    grid: event.target.checked,
    gridSize: Number(document.getElementById('gridSizeSelect').value)
  });
});

// حجم الشبكة (بند ٤٠٠): ٨ كبيرة / ١٦ متوسطة / ٣٢ صغيرة
document.getElementById('gridSizeSelect').addEventListener('change', (event) => {
  board.setGridSize(Number(event.target.value));
  send({
    type: 'board-flag',
    grid: document.getElementById('gridToggle').checked,
    gridSize: Number(event.target.value)
  });
});

document.getElementById('lockToggle').addEventListener('change', (event) => {
  send({ type: 'board-flag', locked: event.target.checked });
  showStatus(event.target.checked ? 'السبورة مقفولة الآن.' : 'السبورة مفتوحة للرسم.');
});

// ---------- الكويز ----------

const qText = document.getElementById('qText');
const correctIndex = document.getElementById('correctIndex');
const startQuizBtn = document.getElementById('startQuiz');
const revealBtn = document.getElementById('revealQuiz');
const endQuizBtn = document.getElementById('endQuiz');
const liveResults = document.getElementById('liveResults');
const barsEl = document.getElementById('bars');
const answeredLine = document.getElementById('answeredLine');

const quizKind = document.getElementById('quizKind');
const optionsWrap = document.getElementById('optionsWrap');
const shortWrap = document.getElementById('shortWrap');
const shortAnswer = document.getElementById('shortAnswer');

quizKind.addEventListener('change', () => {
  const kind = quizKind.value;
  const shortLike = kind === 'short' || kind === 'blank' || kind === 'open';
  optionsWrap.hidden = shortLike;
  shortWrap.hidden = !shortLike;
  // صح وغلط: الخيارات ثابتة على السيرفر
  optionsWrap.style.opacity = kind === 'tf' ? '0.5' : '1';

  // شرح مختصر لكل نوع جديد
  const label = document.getElementById('optionsLabel');
  const hint = document.getElementById('optionsHint');
  if (kind === 'order') {
    label.textContent = 'الخطوات بالترتيب الصح';
    hint.hidden = false;
    hint.textContent = 'اكتب الخطوات بالترتيب الصحيح. الطالب هيشوفها مبعترة ويرتّبها.';
  } else if (kind === 'match') {
    label.textContent = 'الأزواج (الشمال|اليمين)';
    hint.hidden = false;
    hint.textContent = 'اكتب كل زوج في سطر بالشكل: القاهرة|مصر — الطالب هيوصّل كل واحد باللي يقابله.';
  } else {
    label.textContent = 'الخيارات';
    hint.hidden = true;
    hint.textContent = '';
  }
  // في التوصيل بنسمح بـ ٤ أزواج في نفس الأربع خانات
});

// صورة مع السؤال: بنصغّرها في المتصفح وبنبعت نسخة صغيرة
let quizImage = null;

document.getElementById('quizImageBtn').addEventListener('click', () => {
  document.getElementById('quizImageFile').click();
});

document.getElementById('quizImageClear').addEventListener('click', () => {
  quizImage = null;
  document.getElementById('quizImagePreview').hidden = true;
  document.getElementById('quizImagePreview').src = '';
  document.getElementById('quizImageClear').hidden = true;
});

document.getElementById('quizImageFile').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) { alert('الملف لازم يكون صورة.'); return; }

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });

  let maxWidth = 800;
  let quality = 0.7;
  let out = dataUrl;
  for (let attempt = 0; attempt < 5; attempt++) {
    const scale = Math.min(1, maxWidth / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL('image/jpeg', quality);
    if (out.length < 220000) break;
    maxWidth = Math.round(maxWidth * 0.75);
    quality = Math.max(0.45, quality - 0.1);
  }
  if (out.length > 240000) { alert('الصورة كبيرة جدًا، جرّب صورة أصغر.'); return; }

  quizImage = out;
  const preview = document.getElementById('quizImagePreview');
  preview.src = out;
  preview.hidden = false;
  document.getElementById('quizImageClear').hidden = false;
});

// نقرأ السؤال من الفورم ونرجّع إعداداته (أو null لو فيه خطأ)
function readQuizForm() {
  const kind = quizKind.value;
  const text = qText.value.trim();
  if (!text) { alert('اكتب نص السؤال أولًا.'); return null; }

  let options = [];
  let correct = 0;

  if (kind === 'open') {
    // سؤال مفتوح: مفيش خيارات ولا إجابة صح
    options = [];
    correct = 0;
  } else if (kind === 'short' || kind === 'blank') {
    const answer = shortAnswer.value.trim();
    if (!answer) { alert('اكتب الإجابة الصحيحة.'); return null; }
    options = [answer];
    correct = 0;
  } else if (kind === 'order' || kind === 'match') {
    // الخطوات أو الأزواج بالترتيب الصحيح
    const filled = [...document.querySelectorAll('.opt')]
      .map((input) => input.value.trim())
      .filter((value) => value.length > 0);
    if (filled.length < 2) { alert('اكتب خطوتين على الأقل (أو زوجين).'); return null; }
    if (kind === 'match' && filled.some((pair) => !pair.includes('|'))) {
      alert('كل زوج لازم يكون بالشكل: الشمال|اليمين');
      return null;
    }
    options = filled;
    correct = 0;
  } else if (kind === 'tf') {
    options = ['صح', 'غلط'];
    correct = Number(correctIndex.value) === 1 ? 1 : 0;
  } else {
    const filled = [...document.querySelectorAll('.opt')]
      .map((input, index) => ({ text: input.value.trim(), index }))
      .filter((o) => o.text.length > 0);
    if (filled.length < 2) { alert('اكتب خيارين على الأقل.'); return null; }
    const chosen = Number(correctIndex.value);
    const correctPosition = filled.findIndex((o) => o.index === chosen);
    if (correctPosition === -1) { alert('الإجابة الصحيحة يجب أن تكون خيارًا مكتوبًا.'); return null; }
    options = filled.map((o) => o.text);
    correct = correctPosition;
  }

  const pointsInput = document.getElementById('quizPoints');
  const points = Math.max(1, Math.min(10, Number(pointsInput && pointsInput.value) || 2));
  const shuffleBox = document.getElementById('shuffleOptions');
  return {
    kind,
    text,
    options,
    correct,
    seconds: Number(document.getElementById('quizSeconds').value) || 0,
    image: quizImage,
    points,
    // بند ٤٢٥: ترتيب الخيارات مختلف لكل طالب
    shuffle: Boolean(shuffleBox && shuffleBox.checked),
    // (463) وضع امتحان + (494) حد أقصى للإجابات
    exam: Boolean(document.getElementById('examToggle') && document.getElementById('examToggle').checked),
    maxAnswers: Math.max(0, Number(toLatinDigits((document.getElementById('maxAnswers') || {}).value || '0').replace(/\D/g, '')) || 0)
  };
}

let lastQuizConfig = null;   // آخر سؤال اتبعت، عشان نعيده للغلطانيين
let lastDetail = [];         // تفصيل إجابات الطلاب على آخر سؤال
let lastBoard = [];          // آخر لوحة نتائج وصلت (عشان إخفاء الأسماء يعيد الرسم)

// إرسال سؤال. only = مصفوفة معرفات طلاب (لو عايزين السؤال لناس معيّنة)
function sendQuiz(config, only, skipCountdown) {
  // (473) عدّاد «استعدنا» قبل ما السؤال يظهر، لو المعلم شغّله
  const readyBox = document.getElementById('readyToggle');
  if (!skipCountdown && readyBox && readyBox.checked && document.getElementById('readyCountdown')) {
    countdownThenStart(3, () => sendQuiz(config, only, true));
    return;
  }
  lastQuizConfig = config;
  lastDetail = [];
  updateQuizChip(0);
  send({
    type: 'quiz-start',
    kind: config.kind,
    text: config.text,
    options: config.options,
    correct: config.correct,
    seconds: config.seconds || 0,
    points: config.points || 2,
    image: config.image || null,
    shuffle: Boolean(config.shuffle),
    exam: Boolean(config.exam),
    maxAnswers: Number(config.maxAnswers) || 0,
    only: Array.isArray(only) && only.length ? only : null
  });
  startQuizBtn.disabled = true;
  revealBtn.disabled = false;
  endQuizBtn.disabled = false;
  liveResults.hidden = false;
  document.getElementById('retryWrong').hidden = true;
}

startQuizBtn.addEventListener('click', () => {
  const config = readQuizForm();
  if (config) sendQuiz(config);
});

// ---------- طابور الأسئلة: أكتر من سؤال بالترتيب ----------
let quizQueue = [];

function renderQueue() {
  const card = document.getElementById('queueCard');
  const list = document.getElementById('queueList');
  card.hidden = quizQueue.length === 0;
  list.innerHTML = '';
  quizQueue.forEach((q, index) => {
    const li = document.createElement('li');
    li.textContent = (index + 1) + '. ' + q.text;
    list.appendChild(li);
  });
}

document.getElementById('queueQuiz').addEventListener('click', () => {
  const config = readQuizForm();
  if (!config) return;
  if (quizQueue.length >= 20) return alert('الطابور مليان، ٢٠ سؤال أقصى.');
  quizQueue.push(config);
  renderQueue();
});

document.getElementById('startQueue').addEventListener('click', () => {
  if (!quizQueue.length) return alert('الطابور فاضي. اضغط «أضف للطابور» الأول.');
  const next = quizQueue.shift();
  renderQueue();
  sendQuiz(next);
});

// ---------- وضع العرض على البروجيكتور ----------
document.getElementById('presentBtn').addEventListener('click', () => {
  document.body.classList.toggle('present');
  const on = document.body.classList.contains('present');
  document.getElementById('presentBtn').textContent = on ? 'خروج ✕' : 'عرض ⛶';
  document.getElementById('presentBtn').setAttribute('aria-label', on ? 'خروج من وضع العرض' : 'وضع العرض على البروجيكتور');
  // نعيد ضبط مقاس السبورة بعد تغيير الحجم
  setTimeout(() => { board.setupCanvas(); board.redraw(); }, 100);
});

// ---------- البطارية الضعيفة: نوقف المؤثرات ----------
if (navigator.getBattery) {
  navigator.getBattery().then((battery) => {
    const apply = () => document.body.classList.toggle('no-fx', battery.level <= 0.2 && !battery.charging);
    apply();
    battery.addEventListener('levelchange', apply);
    battery.addEventListener('chargingchange', apply);
  }).catch(() => {});
}

// ---------- جودة الاتصال + إعادة المزامنة ----------
// كل ٥ ثواني بنقيس زمن الرد: أقل من ٣٠٠ مللي ممتاز، أقل من ٩٠٠ متوسط، غير كده ضعيف
let pingTimer = null;

function startPingWatch(badgeId) {
  const badge = document.getElementById(badgeId);
  if (!badge) return;
  clearInterval(pingTimer);
  pingTimer = setInterval(() => {
    if (!socket || socket.readyState !== 1) {
      badge.textContent = '● أوفلاين';
      badge.style.color = '#dc2626';
      return;
    }
    send({ type: 'ping', t: Date.now() });
  }, 5000);
}

function showLatency(ms) {
  const badge = document.getElementById('connBadge');
  if (!badge) return;
  // «اتصال» كلمة منفصلة عشان تتشال على الشاشات الضيقة بدل ما النص يتقص بـ«...»
  const set = (word, color) => {
    badge.innerHTML = '● <span class="conn-noun">اتصال </span>' + word;
    badge.style.color = color;
    badge.title = 'جودة الاتصال بالسيرفر: ' + word;
  };
  if (ms < 300) set('ممتاز', '#86efac');
  else if (ms < 900) set('متوسط', '#fcd34d');
  else set('ضعيف', '#fca5a5');
}

// لما التاب يرجع للشاشة بنطلب الحالة كلها تاني (يمكن الطالب فاته حاجة)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && socket && socket.readyState === 1) {
    send({ type: 'resync' });
  }
});

// ---------- تصدير PDF (من غير أي مكتبة: صفحة طباعة فيها الصور والجداول) ----------
// بنرسم كل صفحة سبورة على كانفس مخفي ونحوّلها صورة
function renderPagesAsImages(pages, done) {
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;left:-9999px;top:0;width:1280px';
  document.body.appendChild(holder);
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:1280px;height:720px';
  holder.appendChild(canvas);

  const temp = new Board(canvas, {});
  const images = [];
  for (const items of pages) {
    temp.setStrokes(items);
    images.push(canvas.toDataURL('image/png'));
  }
  holder.remove();
  done(images);
}

// نفتح نافذة طباعة فيها محتوى التقرير (المستخدم يختار «حفظ كـ PDF»)
function printHtml(title, bodyHtml) {
  const win = window.open('', '_blank');
  if (!win) return alert('المتصفح منع فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة وجرب تاني.');
  win.document.write('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + title + '</title>'
    + '<style>body{font-family:"Segoe UI",Tahoma,sans-serif;padding:24px;color:#111827}'
    + 'h1{font-size:22px}h2{font-size:17px;margin-top:22px}table{width:100%;border-collapse:collapse;margin-top:8px}'
    + 'td,th{border:1px solid #d1d5db;padding:6px 8px;font-size:13px;text-align:right}'
    + 'img{width:100%;border:1px solid #d1d5db;margin-top:10px;page-break-after:always}'
    + '@media print{h2{page-break-after:avoid}}</style></head><body>' + bodyHtml + '</body></html>');
  win.document.close();
  setTimeout(() => win.print(), 600);
}

document.getElementById('exportPdf').addEventListener('click', () => {
  send({ type: 'get-pages' });
});

document.getElementById('exportReportPdf').addEventListener('click', () => {
  const rows = [...document.querySelectorAll('#attendanceList .attendee')].map((el) => el.textContent.trim());
  const historyRows = lastHistory.map((q, i) =>
    '<tr><td>' + (i + 1) + '</td><td>' + q.text + '</td><td>' + q.answered + '</td><td>' + q.correctCount + '</td><td>' + (q.avgSeconds || 0) + ' ث</td></tr>'
  ).join('');
  const attendRows = rows.map((r, i) => '<tr><td>' + (i + 1) + '</td><td>' + r + '</td></tr>').join('');
  const notes = document.getElementById('teacherNotes').value.trim();
  const snapshot = board.toPng();

  const html = '<h1>تقرير حصة — سبورة</h1>'
    + '<p>كود الغرفة: ' + code + ' — التاريخ: ' + new Date().toLocaleString('ar-EG') + '</p>'
    + '<h2>الحضور (' + toArabicDigits(rows.length) + ')</h2><table><tr><th>#</th><th>الطالب</th></tr>' + (attendRows || '<tr><td colspan="2">لا يوجد طلاب</td></tr>') + '</table>'
    + '<h2>نتائج الكويز</h2><table><tr><th>#</th><th>السؤال</th><th>جاوبوا</th><th>صح</th><th>متوسط الزمن</th></tr>' + (historyRows || '<tr><td colspan="5">مفيش أسئلة</td></tr>') + '</table>'
    + (notes ? '<h2>ملاحظات الحصة</h2><p>' + notes + '</p>' : '')
    + '<h2>لقطة من السبورة</h2><img src="' + snapshot + '" alt="لقطة السبورة">';

  printHtml('تقرير حصة ' + code, html);
});

// ---------- صفحات السبورة ----------
let pageIndex = 0;
let pageCount = 1;

function renderPageLabel() {
  document.getElementById('pageLabel').textContent = 'صفحة ' + toArabicDigits(pageIndex + 1) + ' من ' + toArabicDigits(pageCount);
}

document.getElementById('prevPage').addEventListener('click', () => {
  if (pageIndex <= 0) return;
  send({ type: 'page-switch', index: pageIndex - 1 });
});

document.getElementById('nextPage').addEventListener('click', () => {
  if (pageIndex >= pageCount - 1) return;
  send({ type: 'page-switch', index: pageIndex + 1 });
});

document.getElementById('addPage').addEventListener('click', () => {
  if (pageCount >= 20) return alert('٢٠ صفحة أقصى للغرفة الواحدة.');
  send({ type: 'page-add' });
});

// ---------- غرفة الانتظار ----------
document.getElementById('waitingToggle').addEventListener('change', (event) => {
  send({ type: 'waiting-mode', on: event.target.checked });
});

function renderPending(list) {
  const box = document.getElementById('pendingBox');
  if (!box) return;
  if (!list || !list.length) { box.innerHTML = '<p class="small">مفيش حد مستني.</p>'; return; }
  box.innerHTML = '';
  list.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'attendee';
    const name = document.createElement('span');
    name.textContent = item.name;
    const actions = document.createElement('span');
    const okBtn = document.createElement('button');
    okBtn.className = 'tool-btn';
    okBtn.textContent = 'موافقة';
    okBtn.addEventListener('click', () => send({ type: 'approve-student', id: item.id }));
    const noBtn = document.createElement('button');
    noBtn.className = 'tool-btn';
    noBtn.style.marginRight = '6px';
    noBtn.textContent = 'رفض';
    noBtn.addEventListener('click', () => send({ type: 'reject-student', id: item.id }));
    actions.appendChild(okBtn);
    actions.appendChild(noBtn);
    row.appendChild(name);
    row.appendChild(actions);
    box.appendChild(row);
  });
}

// ---------- مجموعات الفصل ----------
document.getElementById('makeGroups').addEventListener('click', () => {
  // بند ٤٦٦: تقدر تكتب عدد المجموعات، أو حجم كل مجموعة بالشكل «3 لكل مجموعة»
  const answer = prompt('عدد المجموعات؟ (أو اكتب حجم المجموعة: 3 لكل مجموعة)', '2');
  if (!answer) return;
  const sizeMatch = String(answer).match(/(\d+)\s*لكل/);
  const online = students.filter((s) => s.connected);
  if (online.length < 2) return alert('محتاج طالبين على الأقل.');
  const count = sizeMatch
    ? Math.max(2, Math.ceil(online.length / Math.max(1, Number(sizeMatch[1]))))
    : Number(answer);
  if (!count || count < 2) {
    // قبل كده كان بيرجع بالسكوت: المعلم يكتب «1» ومفيش أي رد
    showStatus('التوزيع محتاج مجموعتين على الأقل — اكتب ٢ أو أكتر، أو «٣ لكل مجموعة».');
    return;
  }
  // ترتيب عشوائي (Fisher–Yates)
  for (let i = online.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [online[i], online[j]] = [online[j], online[i]];
  }
  const groupCount = Math.min(count, online.length);
  const groups = Array.from({ length: groupCount }, () => []);
  online.forEach((student, index) => groups[index % groupCount].push(student));

  const box = document.getElementById('groupsBox');
  box.innerHTML = groups.map((group, i) =>
    '<div style="margin:4px 0"><strong>فريق ' + (i + 1) + ':</strong> ' + escapeHtml(group.map((st) => st.name).join('، ')) + '</div>'
  ).join('');

  // الفرق بتتحفظ على السيرفر عشان الكويز يعرف مين مع مين
  send({ type: 'set-teams', teams: groups.map((group) => group.map((st) => st.id)) });
  if (document.getElementById('teamQuiz').checked) {
    showStatus('الفرق اتقسمت. ابدأ السؤال والنقط هتتجمع لكل فريق.');
  }
});

document.getElementById('clearGroups').addEventListener('click', () => {
  document.getElementById('groupsBox').innerHTML = '';
  const teamBox = document.getElementById('teamBox');
  if (teamBox) { teamBox.hidden = true; teamBox.innerHTML = ''; }
  send({ type: 'set-teams', teams: [] });
});

// ترتيب الفرق: أعلى مجموع صح الأول، وبعده نسبة الإجابات
function renderTeamScores(round) {
  const box = document.getElementById('teamBox');
  if (!box) return;
  if (!round || !round.length) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  const sorted = [...round].sort((a, b) => (b.totalCorrect - a.totalCorrect) || (b.totalAnswered - a.totalAnswered));
  box.hidden = false;
  box.innerHTML = '<h3 style="margin:0 0 6px">ترتيب الفرق</h3>' + sorted.map((team, index) =>
    '<div style="margin:4px 0">' + (index + 1) + '. <strong>' + escapeHtml(team.name) + '</strong> — ' +
    team.totalCorrect + ' صح من ' + team.totalAnswered + ' إجابة' +
    ' <span class="small">(السؤال ده: ' + team.correct + ' من ' + team.answered + ')</span></div>'
  ).join('');
}

// ---------- اسم المكان ولونه ----------
document.getElementById('saveBrand').addEventListener('click', () => {
  send({
    type: 'room-brand',
    title: document.getElementById('roomTitle').value.trim(),
    accent: document.getElementById('roomAccent').value
  });
});

// ---------- أرشيف الحصص (محفوظ في متصفح المعلم) ----------
function readArchive() {
  try { return JSON.parse(localStorage.getItem('sessionArchive') || '[]'); } catch { return []; }
}

function writeArchive(list) {
  localStorage.setItem('sessionArchive', JSON.stringify(list.slice(-20)));
  renderArchive();
}

// إحصاءات من الأرشيف: كم حصة ظهر فيها كل طالب (آخر ٥ حصص)
function archiveStats() {
  const list = readArchive().slice(-5);
  const counts = new Map();
  for (const entry of list) {
    for (const name of entry.students || []) {
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  const average = list.length
    ? Math.round(list.reduce((sum, entry) => sum + (entry.students || []).length, 0) / list.length)
    : 0;
  return { sessions: list.length, counts, average, list };
}

function currentStudents() {
  // أول span في كل صف هو اسم الطالب (الباقي أزمنة وأزرار)
  return [...document.querySelectorAll('#attendanceList .attendee')].map((el) => {
    const first = el.querySelector('span');
    return (first ? first.textContent : el.textContent).trim();
  }).filter(Boolean);
}

document.getElementById('saveSession').addEventListener('click', () => {
  const entry = {
    code,
    at: new Date().toISOString(),
    students: currentStudents(),
    // بنحفظ السؤال كامل (النص والخيارات والإجابة الصح) عشان نقدر نعيد الحصة
    questions: lastHistory.map((q) => ({
      text: q.text,
      options: q.options || [],
      correct: q.correct || 0,
      answered: q.answered,
      correctCount: q.correctCount
    })),
    notes: document.getElementById('teacherNotes').value.trim(),
    homework: document.getElementById('homeworkText').value.trim()
  };
  if (!entry.students.length && !entry.questions.length) {
    return alert('مفيش طلاب ولا أسئلة عشان نحفظهم.');
  }
  const list = readArchive();
  list.push(entry);
  writeArchive(list);
  alert('الحصة اتحفظت في الأرشيف.');
});

document.getElementById('clearArchive').addEventListener('click', () => {
  if (!confirm('تمسح كل أرشيف الحصص من الجهاز؟')) return;
  writeArchive([]);
});

function renderArchive() {
  renderMonthlySummary();
  renderWeekly();
  renderAttendanceChart();
  const box = document.getElementById('archiveList');
  if (!box) return;
  const query = (document.getElementById('archiveSearch').value || '').trim();
  const list = readArchive().slice().reverse();

  const filtered = !query ? list : list.filter((entry) =>
    entry.code.includes(query.toUpperCase()) ||
    new Date(entry.at).toLocaleDateString('ar-EG').includes(query) ||
    new Date(entry.at).toISOString().slice(0, 10).includes(query) ||
    (entry.students || []).some((name) => name.includes(query)) ||
    (entry.questions || []).some((q) => (q.text || '').includes(query))
  );

  if (!filtered.length) {
    box.innerHTML = '<p class="small">مفيش حصص محفوظة' + (query ? ' تطابق البحث' : '') + '.</p>';
    return;
  }

  box.innerHTML = filtered.map((entry, i) => {
    const date = new Date(entry.at).toLocaleString('ar-EG');
    const names = (entry.students || []).join('، ');
    return '<details style="margin:6px 0"><summary>' + date + ' — غرفة ' + entry.code +
      ' — ' + (entry.students || []).length + ' طالب</summary>' +
      '<p>الطلاب: ' + (names || 'لا يوجد') + '</p>' +
      '<button class="btn ghost" style="width:auto;margin:4px 0" data-restore="' + entry.code + '">ابدأ غرفة جديدة من الحصة دي</button>' +
      '<p>الأسئلة: ' + (entry.questions || []).map((q) => q.text + ' (' + (q.correctCount || 0) + '/' + (q.answered || 0) + ')').join(' — ') + '</p>' +
      (entry.notes ? '<p>ملاحظات: ' + entry.notes + '</p>' : '') +
      (entry.homework ? '<p>واجب: ' + entry.homework + '</p>' : '') +
      '</details>';
  }).join('');
}

// استرجاع غرفة مؤرشفة: نفتح غرفة جديدة ونجهّز فيها أسئلة الحصة القديمة وملاحظاتها
document.getElementById('archiveList').addEventListener('click', async (event) => {
  const btn = event.target.closest('[data-restore]');
  if (!btn) return;
  const oldCode = btn.dataset.restore;
  const entry = readArchive().find((item) => item.code === oldCode);
  if (!entry) return;

  const response = await fetch('/api/rooms', { method: 'POST' });
  const data = await response.json();
  if (!data.code) return alert('مقدرناش نفتح غرفة جديدة، جرّب تاني.');

  // بنحفظ أسئلة الحصة القديمة وملاحظاتها، وأول ما الغرفة الجديدة تفتح بنحمّلهم
  localStorage.setItem('prefill:' + data.code, JSON.stringify({
    questions: entry.questions || [],
    notes: entry.notes || '',
    homework: entry.homework || ''
  }));
  window.open('/teacher.html?code=' + data.code, '_blank');
});

document.getElementById('archiveSearch').addEventListener('input', renderArchive);

// ---------- تذكير قبل الحصة بـ١٥ دقيقة (بند ٤٣٨) ----------
// بيشتغل طول ما صفحة المعلم مفتوحة، وبيظهر مرة واحدة لكل حصة.
let lessonStartAt = 0;
let lessonRemindedFor = 0;

function checkLessonReminder() {
  if (!lessonStartAt) return;
  const left = lessonStartAt - Date.now();
  if (left <= 0) return;
  if (left > 15 * 60 * 1000) return;
  if (lessonRemindedFor === lessonStartAt) return;
  lessonRemindedFor = lessonStartAt;
  const minutes = Math.max(1, Math.round(left / 60000));
  showStatus('تذكير: باقي ' + arCount(minutes, AR_FORMS.minutes) + ' على الحصة.');
  const box = document.getElementById('lessonReminderBox');
  if (box) {
    box.hidden = false;
    box.textContent = 'تذكير: حصتك هتبدأ بعد ' + arCount(minutes, AR_FORMS.minutes) + '. اتأكد إن الكود وصل للطلاب.';
  }
}

setInterval(checkLessonReminder, 30000);

// ---------- موعد الحصة + إشعار قبلها ----------
// (٢) المتصفح بيكتب تاريخ الموعد بلغته هو («mm / dd / yyyy») — فبنكتبه بالعربي تحته قبل الحفظ
const lessonStartEl = document.getElementById('lessonStart');
const lessonStartHuman = document.getElementById('lessonStartHuman');
function renderLessonStartHuman() {
  if (!lessonStartEl || !lessonStartHuman) return;
  const raw = lessonStartEl.value;
  if (!raw) { lessonStartHuman.hidden = true; lessonStartHuman.textContent = ''; return; }
  const d = new Date(raw);
  if (isNaN(d.getTime())) { lessonStartHuman.hidden = true; return; }
  let text = '';
  try {
    text = new Intl.DateTimeFormat('ar-EG', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      hour: 'numeric', minute: '2-digit'
    }).format(d);
  } catch {
    text = toArabicDigits(d.toLocaleString());
  }
  lessonStartHuman.textContent = 'الموعد: ' + text;
  lessonStartHuman.hidden = false;
}
if (lessonStartEl) {
  lessonStartEl.addEventListener('input', renderLessonStartHuman);
  lessonStartEl.addEventListener('change', renderLessonStartHuman);
  renderLessonStartHuman();
}

document.getElementById('saveLessonTime').addEventListener('click', () => {
  const value = document.getElementById('lessonStart').value;
  const text = document.getElementById('lessonNotice').value.trim();
  const at = value ? new Date(value).getTime() : 0;
  if (value && !at) return alert('الموعد مش مفهوم، جرّب تاني.');
  send({ type: 'lesson-schedule', at, text });
  showStatus(at ? 'الموعد اتحفظ، والطلاب هيشوفوا إشعار قبله.' : 'تم مسح موعد الحصة.');
});

// فتح الرابط: لما المعلم يختار عنصر رابط بأداة «تحديد عنصر»
board.onSelectItem = (item) => {
  if (item && item.href) {
    if (confirm('تفتح الرابط؟\n' + item.href)) window.open(item.href, '_blank', 'noopener');
  }
};

// ---------- إدراج رابط ومعادلة ورسم بياني ----------
function insertTextItem(fields) {
  const item = {
    id: 'txt' + Math.random().toString(36).slice(2) + Date.now().toString(36),
    kind: 'text',
    x: 0.12,
    y: 0.15,
    size: 0.055,
    color: '#111827',
    author: 'teacher',
    ...fields
  };
  send({ type: 'item-add', item });
  board.items.push(item);
  board.redraw();
}

document.getElementById('insertLink').addEventListener('click', () => {
  const url = prompt('لينك (https://...)', 'https://');
  if (!url) return;
  const label = prompt('النص اللي يبان على السبورة؟', url) || url;
  insertTextItem({ text: label, href: url, color: '#2563eb', underline: true });
  showStatus('الرابط اتحط على السبورة. اضغط عليه بأداة «تحديد عنصر» يفتح.');
});

document.getElementById('insertMath').addEventListener('click', () => {
  const formula = prompt('اكتب المعادلة (مثال: س² + ٢س + ١ = ٠)', '');
  if (!formula) return;
  insertTextItem({ text: formula, math: true, size: 0.07 });
  showStatus('المعادلة اتحطت على السبورة.');
});

// رسم بياني أعمدة من أرقام يكتبها المعلم
document.getElementById('insertChart').addEventListener('click', () => {
  const raw = prompt('اكتب الأرقام مفصولة بفاصلة (مثال: 10,25,40,15)', '10,25,40');
  if (!raw) return;
  const values = raw.split(/[,،\s]+/).map((n) => Number(n)).filter((n) => Number.isFinite(n)).slice(0, 10);
  if (values.length < 2) return alert('اكتب رقمين على الأقل.');
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const max = Math.max(...values, 1);
  const barW = Math.floor((canvas.width - 40) / values.length);
  values.forEach((value, i) => {
    const height = Math.round((value / max) * 230);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(20 + i * barW + 6, 270 - height, barW - 12, height);
    ctx.fillStyle = '#0f172a';
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(value), 20 + i * barW + barW / 2, 285);
  });
  send({
    type: 'item-add',
    item: {
      id: 'chart' + Math.random().toString(36).slice(2),
      kind: 'image',
      x: 0.15,
      y: 0.2,
      w: 0.6,
      h: 0.6 * (canvas.height / canvas.width) * (board.width / board.height),
      src: canvas.toDataURL('image/png')
    }
  });
  showStatus('الرسم البياني اتحط على السبورة.');
});

// ---------- حفظ واسترجاع نسخة من السبورة ----------
document.getElementById('saveBoardCopy').addEventListener('click', () => {
  const name = prompt('اسم النسخة؟', 'نسخة ' + new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }));
  if (!name) return;
  let saves = [];
  try { saves = JSON.parse(localStorage.getItem('boardSaves') || '[]'); } catch { saves = []; }
  saves.push({ name, at: Date.now(), items: JSON.parse(JSON.stringify(board.items || [])) });
  localStorage.setItem('boardSaves', JSON.stringify(saves.slice(-10)));
  showStatus('اتحفظت نسخة: ' + name);
});

document.getElementById('restoreBoardCopy').addEventListener('click', () => {
  let saves = [];
  try { saves = JSON.parse(localStorage.getItem('boardSaves') || '[]'); } catch { saves = []; }
  if (!saves.length) return alert('مفيش نسخ محفوظة على الجهاز ده.');
  const list = saves.map((save, i) => (i + 1) + ') ' + save.name).join('\n');
  const answer = prompt('اختار رقم النسخة:\n' + list, String(saves.length));
  const index = Number(answer) - 1;
  if (!saves[index]) return;
  const items = saves[index].items;
  send({ type: 'board-restore', items });
  board.items = JSON.parse(JSON.stringify(items));
  board.redraw();
  showStatus('اترجعت النسخة: ' + saves[index].name);
});

// أول ما الصفحة تفتح: نعرض الملاحظات الصوتية المحفوظة
document.addEventListener('DOMContentLoaded', () => renderVoiceNotes());

// ---------- قفل السؤال (بند ٤٨١) ----------
let quizLocked = false;
document.getElementById('lockQuiz').addEventListener('click', (event) => {
  quizLocked = !quizLocked;
  send({ type: 'quiz-lock', locked: quizLocked });
  event.currentTarget.textContent = quizLocked ? 'فتح السؤال' : 'قفل السؤال';
  showStatus(quizLocked ? 'السؤال اتقفل: مفيش إجابات جديدة.' : 'السؤال اتفتح تاني.');
});

// ---------- سؤال من البنك بضغطة (بند ٤٩١) ----------
document.getElementById('pickFromBank').addEventListener('click', () => {
  // بنك واحد بس: نفس اللي «حفظ السؤال في البنك» بيكتب فيه (readBank)
  // قبل كده كان بيتقرا من مفتاح تاني (quizBank) فالحفظ كان بيقول تم والبنك يفضل فاضي.
  let bank = readBank();
  if (!bank.length) {
    try {
      const legacy = JSON.parse(localStorage.getItem('quizBank') || '[]');
      if (Array.isArray(legacy) && legacy.length) { bank = legacy; writeBank(legacy); }
    } catch { /* تجاهل */ }
  }
  if (!bank.length) return alert('البنك فاضي. احفظ سؤال الأول.');
  const list = bank.slice(-10).map((q, i) => (i + 1) + ') ' + String(q.text || '').slice(0, 40)).join('\n');
  const answer = prompt('اختار سؤال من البنك:\n' + list, '1');
  const chosen = bank.slice(-10)[Number(answer) - 1];
  if (!chosen) return;
  document.querySelector('.tab[data-panel="quizPanel"]').click();
  document.getElementById('qText').value = chosen.text || '';
  const opts = document.querySelectorAll('.opt');
  (chosen.options || []).forEach((opt, i) => { if (opts[i]) opts[i].value = opt; });
  if (Number.isInteger(chosen.correct)) document.getElementById('correctIndex').value = String(chosen.correct);
  if (chosen.kind) quizKind.value = chosen.kind;
  showStatus('السؤال اتحمّل من البنك — راجعه وبعدين ابعته.');
});

// ---------- قالب إعدادات الكويز (بند ٤٩٩) ----------
document.getElementById('saveQuizTemplate').addEventListener('click', () => {
  const template = {
    kind: quizKind.value,
    seconds: document.getElementById('quizSeconds').value,
    points: String(numberFieldValue('quizPoints', 2)),
    shuffle: document.getElementById('shuffleOptions').checked
  };
  localStorage.setItem('quizTemplate', JSON.stringify(template));
  showStatus('إعدادات الكويز اتحفظت كقالب.');
});

document.getElementById('loadQuizTemplate').addEventListener('click', () => {
  let template = null;
  try { template = JSON.parse(localStorage.getItem('quizTemplate') || 'null'); } catch { template = null; }
  if (!template) return alert('مفيش قالب محفوظ.');
  quizKind.value = template.kind || 'mcq';
  document.getElementById('quizSeconds').value = template.seconds || '0';
  if (document.getElementById('quizPoints')) document.getElementById('quizPoints').value = toArabicDigits(String(template.points || '2'));
  document.getElementById('shuffleOptions').checked = Boolean(template.shuffle);
  showStatus('قالب الكويز اتحمّل.');
});

// ---------- ما الجديد (بند ٥٠٠) ----------
document.getElementById('whatsNew').addEventListener('click', () => {
  const version = document.querySelector('script[src*="teacher.js"]')?.getAttribute('src')?.match(/v=([0-9.]+)/)?.[1] || '';
  alert('سبورة — الإصدار ' + version + '\n\n' +
    '• النسخة الإنجليزية الكاملة\n' +
    '• مشاركة الشاشة جوه الغرفة\n' +
    '• كويز بين الفرق وتحليلات الفهم\n' +
    '• مهام الحصة وخطة محفوظة\n' +
    '• تعليق صوتي على السبورة\n' +
    '• تحميل السبورة على دفعات\n' +
    '• مقارنة نسخ وإعادة تشغيل الرسم');
});

// ---------- الرجوع لصفحة الشرح (بند ٤٣٥) ----------
document.getElementById('backToExplain').addEventListener('click', (event) => {
  const page = Number(event.currentTarget.dataset.page);
  if (!Number.isInteger(page)) return;
  send({ type: 'page-select', index: page });
  showStatus('رجعنا لصفحة الشرح.');
});

// ---------- مقارنة نسختين من السبورة (بند ٤١٦) ----------
document.getElementById('compareBoardCopy').addEventListener('click', () => {
  let saves = [];
  try { saves = JSON.parse(localStorage.getItem('boardSaves') || '[]'); } catch { saves = []; }
  const box = document.getElementById('compareBox');
  if (!saves.length) {
    if (box) box.textContent = 'مفيش نسخة محفوظة نقارن بيها. اضغط «حفظ نسخة» الأول.';
    return;
  }
  const last = saves[saves.length - 1];
  const key = (item) => item.id || (item.kind + ':' + Math.round((item.x || 0) * 100) + ':' + Math.round((item.y || 0) * 100));
  const oldKeys = new Set((last.items || []).map(key));
  const newKeys = new Set((board.items || []).map(key));
  const added = [...newKeys].filter((k) => !oldKeys.has(k)).length;
  const removed = [...oldKeys].filter((k) => !newKeys.has(k)).length;
  const same = [...newKeys].filter((k) => oldKeys.has(k)).length;
  if (box) {
    box.innerHTML = '<strong>مقارنة بـ«' + escapeHtml(last.name) + '»:</strong><br>' +
      'عناصر جديدة: ' + arDigits(added) + ' · اتشالت: ' + arDigits(removed) + ' · زي ما هي: ' + arDigits(same) +
      '<br><span class="small">الإجمالي دلوقتي: ' + (board.items || []).length + ' — في النسخة: ' + (last.items || []).length + '</span>';
  }
  showStatus('قارنّا السبورة الحالية بنسخة «' + last.name + '».');
});

// ---------- ملاحظة صوتية بعد الحصة (بند ٤٣١) ----------
// بتتحفظ على جهاز المعلم مع وقتها، وتظهر في تقرير الحصة وتقدر تسمعها
function savedVoiceNotes() {
  try { return JSON.parse(localStorage.getItem('postLessonVoice') || '[]'); } catch { return []; }
}

function renderVoiceNotes() {
  const box = document.getElementById('voiceNotesBox');
  if (!box) return;
  const notes = savedVoiceNotes();
  if (!notes.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = '<strong>ملاحظات صوتية بعد الحصة:</strong>' + notes.map((note, index) =>
    '<div style="margin:4px 0"><button class="btn ghost small-btn" data-voice="' + index + '">🔊 ' +
    escapeHtml(new Date(note.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })) +
    ' (' + note.seconds + 'ث)</button></div>'
  ).join('');
  box.querySelectorAll('[data-voice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const note = notes[Number(btn.dataset.voice)];
      if (note) new Audio(note.src).play().catch(() => showStatus('المتصفح منع التشغيل.'));
    });
  });
}

document.getElementById('postLessonVoice').addEventListener('click', async () => {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    return showStatus('المتصفح ده مش بيدعم تسجيل الصوت.');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    return showStatus('مفيش إذن ميكروفون.');
  }
  const chunks = [];
  const recorder = new MediaRecorder(stream);
  const startedAt = Date.now();
  recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
  recorder.addEventListener('stop', async () => {
    stream.getTracks().forEach((track) => track.stop());
    const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
    if (blob.size > 180000) return showStatus('الملاحظة طويلة أوي — خليها أقصر من دقيقة.');
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });
    const notes = savedVoiceNotes();
    notes.push({ at: Date.now(), seconds: Math.round((Date.now() - startedAt) / 1000), src: dataUrl });
    localStorage.setItem('postLessonVoice', JSON.stringify(notes.slice(-10)));
    renderVoiceNotes();
    showStatus('الملاحظة الصوتية اتحفظت على جهازك.');
  });
  recorder.start();
  showStatus('بنسجل ملاحظة… هتقف لوحدها بعد ٣٠ ثانية.');
  setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 30000);
});

// ---------- تكبير جزء من السبورة (بيوصل للطلبة كمان) ----------
board.onZoom = (view) => {
  send({ type: 'view', view });
  const reset = document.getElementById('zoomReset');
  if (reset) reset.hidden = !view;
};

document.getElementById('zoomReset').addEventListener('click', () => {
  board.setView(null);
  send({ type: 'view', view: null });
  document.getElementById('zoomReset').hidden = true;
  showStatus('العرض رجع طبيعي.');
});

// ---------- المسطرة: دليل أفقي بيتحرك مع المؤشر ----------
document.getElementById('rulerBtn').addEventListener('click', (event) => {
  const on = !board.ruler;
  board.ruler = on ? { y: 0.5 } : null;
  event.currentTarget.textContent = on ? 'إخفاء المسطرة' : 'مسطرة';
  board.redraw();
});

// ---------- تحديد عنصر وتعديله ----------
// كل تعديل بنبعته للسيرفر كـ item-update عشان الطلبة يشوفوه
function sendItemUpdate(item) {
  if (!item) return;
  send({ type: 'item-update', item: JSON.parse(JSON.stringify(item)) });
}

document.getElementById('dupItem').addEventListener('click', () => {
  const copy = board.duplicateSelected();
  if (!copy) return alert('اختار عنصر الأول (أداة «تحديد عنصر»).');
  send({ type: 'item-add', item: copy });
  showStatus('اتنسخ العنصر.');
});

document.getElementById('rotateItem').addEventListener('click', () => {
  const item = board.rotateSelected(90);
  if (!item) return alert('اختار عنصر الأول.');
  sendItemUpdate(item);
});

document.getElementById('colorItem').addEventListener('click', () => {
  const item = board.getSelected();
  if (!item) return alert('اختار عنصر الأول.');
  item.color = board.color;
  board.redraw();
  sendItemUpdate(item);
  showStatus('العنصر بقى بلون القلم الحالي.');
});

// ---------- محاذاة العنصر المحدد (بند ٣٩٥) ----------
[['alignLeft', 'left'], ['alignCenterX', 'centerX'], ['alignRight', 'right'],
 ['alignTop', 'top'], ['alignMiddle', 'middle'], ['alignBottom', 'bottom']].forEach(([id, where]) => {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.addEventListener('click', () => {
    const item = board.alignSelected(where);
    if (!item) return alert('اختار عنصر الأول (أداة التحديد).');
    sendItemUpdate(item);
    showStatus('العنصر اتحاذى.');
  });
});

// ---------- تعليق صوتي على السبورة (بند ٤٠٨) ----------
// بنسجل من الميكروفون بـ MediaRecorder، وبعدين بنحط التسجيل كعنصر على السبورة
// عشان الطالب يدوس عليه يسمعه (بدون أي مكتبة خارجية).
let voiceRecorder = null;
let voiceChunks = [];
let voiceStopTimer = null;

async function startVoiceNote() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    return showStatus('المتصفح ده مش بيدعم تسجيل الصوت.');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    return showStatus('مفيش إذن ميكروفون. اسمح للمتصفح وبعدها جرّب تاني.');
  }
  voiceChunks = [];
  voiceRecorder = new MediaRecorder(stream);
  const startedAt = Date.now();

  voiceRecorder.addEventListener('dataavailable', (event) => {
    if (event.data && event.data.size) voiceChunks.push(event.data);
  });

  voiceRecorder.addEventListener('stop', async () => {
    stream.getTracks().forEach((track) => track.stop());
    clearTimeout(voiceStopTimer);
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    const blob = new Blob(voiceChunks, { type: voiceRecorder.mimeType || 'audio/webm' });
    if (blob.size > 180000) {
      return showStatus('التسجيل طويل أوي. سجّل تعليق أقصر من دقيقة.');
    }
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });
    if (!dataUrl.startsWith('data:audio/')) return showStatus('التسجيل مش صالح.');
    send({
      type: 'item-add',
      item: {
        id: 'voice' + Math.random().toString(36).slice(2, 9),
        kind: 'audio',
        x: 0.08 + Math.random() * 0.3,
        y: 0.08 + Math.random() * 0.3,
        w: 0.16,
        h: 0.09,
        src: dataUrl,
        seconds,
        label: 'تعليق صوتي'
      }
    });
    showStatus('التعليق الصوتي اتحط على السبورة.');
  });

  voiceRecorder.start();
  document.getElementById('recordVoice').hidden = true;
  document.getElementById('stopVoice').hidden = false;
  showStatus('بنسجل… اضغط «إيقاف التسجيل» لما تخلص (أقصى مدة دقيقة).');
  // سقف زمني: نقف لوحدنا بعد دقيقة
  voiceStopTimer = setTimeout(() => {
    if (voiceRecorder && voiceRecorder.state === 'recording') voiceRecorder.stop();
  }, 60000);
}

function stopVoiceNote() {
  if (voiceRecorder && voiceRecorder.state === 'recording') voiceRecorder.stop();
  document.getElementById('recordVoice').hidden = false;
  document.getElementById('stopVoice').hidden = true;
}

document.getElementById('recordVoice').addEventListener('click', () => { startVoiceNote(); });
document.getElementById('stopVoice').addEventListener('click', () => stopVoiceNote());

// تشغيل تعليق صوتي عند الضغط عليه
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
    showStatus('المتصفح منع التشغيل. اضغط تاني.');
  });
};

// ---------- إعادة تشغيل حركة الرسم (بند ٤١٧) ----------
const replayBtn = document.getElementById('replayBoard');
if (replayBtn) {
  replayBtn.addEventListener('click', () => {
    if (board.replaying) {
      board.stopReplay();
      replayBtn.textContent = 'إعادة تشغيل حركة الرسم';
      return;
    }
    const ok = board.replay({
      onDone: () => { replayBtn.textContent = 'إعادة تشغيل حركة الرسم'; showStatus('خلصت إعادة الرسم.'); }
    });
    if (!ok) return alert('مفيش رسم على السبورة يتعاد.');
    replayBtn.textContent = 'إيقاف الإعادة';
    showStatus('بنعيد حركة الرسم بالترتيب…');
  });
}

document.getElementById('frontItem').addEventListener('click', () => {
  const item = board.moveSelected(999);
  if (!item) return alert('اختار عنصر الأول.');
  send({ type: 'item-order', ids: board.items.map((i) => i.id) });
});

document.getElementById('backItem').addEventListener('click', () => {
  const item = board.moveSelected(-999);
  if (!item) return alert('اختار عنصر الأول.');
  send({ type: 'item-order', ids: board.items.map((i) => i.id) });
});

document.getElementById('deleteItem').addEventListener('click', () => {
  const item = board.getSelected();
  if (!item) return alert('اختار عنصر الأول.');
  send({ type: 'item-delete', id: item.id });
  board.items = board.items.filter((i) => i.id !== item.id);
  board.selectItem(null);
});

// ---------- عدّاد الطلاب اللي رسموا + إخفاء رسمهم ----------
let hideStudentInk = false;

function studentAuthors() {
  const authors = new Set();
  const studentIds = new Set(students.map((s) => s.id));
  (board.items || []).forEach((item) => {
    if (item && item.author && studentIds.has(item.author)) authors.add(item.author);
  });
  return authors;
}

function renderDrawers() {
  const line = document.getElementById('drawersLine');
  if (!line) return;
  const count = studentAuthors().size;
  line.textContent = count ? ('طلاب رسموا: ' + arDigits(count)) : '';
}

document.getElementById('hideStudentInk').addEventListener('click', (event) => {
  hideStudentInk = !hideStudentInk;
  event.currentTarget.textContent = hideStudentInk ? 'إظهار رسم الطلاب' : 'إخفاء رسم الطلاب';
  board.setFilter((item) => !hideStudentInk || !studentAuthors().has(item.author));
});

// ---------- وصف نصي للسبورة لقارئ الشاشة ----------
// بنحسب اللي على السبورة ونعلنه في منطقة aria-live، عشان اللي بيستخدم قارئ شاشة يعرف إيه اللي حصل
let describeTimer = null;

function describeBoard() {
  const box = document.getElementById('boardDesc');
  if (!box) return;
  const items = (typeof board !== 'undefined' && Array.isArray(board.items)) ? board.items : [];
  const texts = items.filter((item) => item && item.kind === 'text').length;
  const lines = items.length - texts;
  const total = items.length;
  box.textContent = total === 0
    ? 'السبورة فاضلة.'
    : 'السبورة فيها ' + arDigits(total) + ' عنصر: ' + arDigits(lines) + ' رسم و' + arDigits(texts) + ' نص.';
}

function scheduleDescribe() {
  if (describeTimer) return;
  describeTimer = setTimeout(() => {
    describeTimer = null;
    describeBoard();
  }, 800);
}

// ---------- خطة حصة جاهزة ----------
function setPlanStep(text) {
  const box = document.getElementById('planStep');
  if (box) box.textContent = 'الخطوة الحالية: ' + text;
}

document.getElementById('planExplain').addEventListener('click', () => {
  send({ type: 'board-flag', locked: true });
  setPlanStep('شرح — السبورة مقفولة على الطلبة');
  showStatus('الشرح: السبورة اتقفلت، الطلبة بيشوفوا بس.');
});

document.getElementById('planQuiz').addEventListener('click', () => {
  document.querySelector('.tab[data-panel="quizPanel"]').click();
  setPlanStep('كويز — اكتب سؤال وابعته');
});

document.getElementById('planSummary').addEventListener('click', () => {
  document.getElementById('showSummary').click();
  setPlanStep('تلخيص — الملخص ظهر للطلبة');
});

document.getElementById('planHomework').addEventListener('click', () => {
  const input = document.getElementById('homeworkText');
  if (input) input.focus();
  setPlanStep('واجب — اكتب الواجب وابعته');
});

// ---------- زر «الحصة خلصت» ----------
document.getElementById('markAllPresent').addEventListener('click', () => {
  if (!students.length) return alert('مفيش طلاب في الغرفة.');
  send({ type: 'mark-all-attendance', status: 'present' });
  showStatus('اتسجل حضور كل الطلاب. عدّل اللي غايب بضغطة.');
});
document.getElementById('markAllAbsent').addEventListener('click', () => {
  if (!students.length) return alert('مفيش طلاب في الغرفة.');
  if (!confirm('تسجل غياب كل الطلاب؟')) return;
  send({ type: 'mark-all-attendance', status: 'absent' });
  showStatus('اتسجل غياب كل الطلاب.');
});

document.getElementById('signalsBar').addEventListener('click', (event) => {
  const present = event.target.closest('[data-present]');
  if (present) {
    send({ type: 'mark-attendance', id: present.dataset.present, status: 'present' });
    showStatus('اتسجل حاضر.');
    return;
  }
  const mute = event.target.closest('[data-mute]');
  if (mute) {
    send({ type: 'mute', id: mute.dataset.mute, muted: true });
    showStatus('اتكتم صوت الطالب.');
    return;
  }
  const chip = event.target.closest('[data-clear]');
  if (!chip) return;
  send({ type: 'clear-signals', id: chip.dataset.clear });
  const item = chip.closest('.signal-item');
  if (item) item.remove(); else chip.remove();
});

document.getElementById('lessonDone').addEventListener('click', () => {
  if (!confirm('تقفل الحصة وتطلع التقرير؟ الدخول هيتقفل والطلبة هيشوفوا رسالة النهاية.')) return;
  send({ type: 'close-room', closed: true });
  announceToClass('خلصت الحصة النهاردة. شكراً ليكم!');
  renderReport(lastBoard, lastHistory);
  const box = document.getElementById('reportBox');
  if (box) {
    // لو مفيش أسئلة في الحصة، بنكتب تقرير مختصر بالحضور
    if (!box.textContent.trim()) {
      box.innerHTML = '<h3 style="margin:0 0 8px;font-size:16px">تقرير الحصة</h3>' +
        '<p class="small">الطلاب: ' + toArabicDigits(students.length) + ' — ' +
        'حاضر: ' + arDigits(students.filter((s) => s.manual !== 'absent').length) + ' — ' +
        'غايب: ' + arDigits(students.filter((s) => s.manual === 'absent').length) + '</p>' +
        '<p class="small">مفيش أسئلة كويز في الحصة دي.</p>';
    }
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  showStatus('الحصة خلصت. التقرير تحت.');
});

// ---------- مؤقت الحصة + تنبيه قبل النهاية بـ٥ دقايق ----------
let lessonTimerId = null;
let warnedFive = false;

// خانة مدة الحصة بتتعرض بأرقام عربية زي باقي التطبيق، لكن اللي بيتبعت للسيرفر أرقام عادية.
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
function toLatinDigits(text) {
  return String(text == null ? '' : text)
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
}
function toArabicDigits(text) {
  return String(text == null ? '' : text).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}
// المدة اللي المعلم كاتبها، بأرقام عادية ومحدودة بين ٥ و٢٤٠
function getLessonMinutes() {
  const el = document.getElementById('lessonMinutes');
  const n = Number(toLatinDigits(el ? el.value : '').replace(/\D/g, '')) || 60;
  return Math.max(5, Math.min(240, n));
}
// أي خانة أرقام في الواجهة: بتتعرض عربي، وبتتقري لاتيني
function arabicNumberField(id, fallback, maxLen) {
  const el = document.getElementById(id);
  if (!el) return;
  const clean = () => toLatinDigits(el.value).replace(/\D/g, '').slice(0, maxLen || 3);
  el.value = toArabicDigits(clean() || fallback);
  el.addEventListener('input', () => { el.value = toArabicDigits(clean()); });
}
function numberFieldValue(id, fallback) {
  const el = document.getElementById(id);
  const n = Number(toLatinDigits(el ? el.value : '').replace(/\D/g, ''));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
arabicNumberField('lessonMinutes', '60', 3);
arabicNumberField('taskMinutes', '5', 2);
arabicNumberField('quizPoints', '2', 2);
// حد الإجابات: صفر مسموح (معناه بدون حد) فبنقراه لوحده
arabicNumberField('maxAnswers', '0', 3);

let lessonEndServer = 0;    // وقت نهاية الحصة زي ما السيرفر شايفه (بيوصل مع الحالة)
let lessonStartServer = 0;  // وقت بدايتها — منه بنعرف طول الحصة عشان التحذير يبقى نسبي

// التحذير اللوني بيبقى في آخر جزء من الحصة، مش ثابت ٥ دقايق:
// حصة أطول من ١٠ دقايق → آخر ٥ دقايق. حصة ٦–١٠ دقايق → آخر دقيقة.
// حصة ٥ دقايق أو أقل → مفيش تحذير لوني خالص (الحصة كلها قصيرة أصلًا).
function warnWindowMs() {
  const total = lessonEndServer && lessonStartServer ? lessonEndServer - lessonStartServer : 0;
  if (!total) return 5 * 60000;
  if (total <= 5 * 60000) return 0;
  if (total <= 10 * 60000) return 60000;
  return 5 * 60000;
}

function renderLessonClock() {
  const box = document.getElementById('lessonClock');
  if (!box) return;
  const end = lessonEndServer || Number(localStorage.getItem('lessonEnd:' + code) || 0);
  if (!end) { box.hidden = true; return; }
  const left = end - Date.now();
  box.hidden = false;
  if (left <= 0) {
    box.classList.add('urgent');
    box.textContent = 'خلصت الحصة. اقفل الغرفة أو ابدأ حصة جديدة.';
    if (lessonTimerId) { clearInterval(lessonTimerId); lessonTimerId = null; }
    return;
  }
  const mins = Math.floor(left / 60000);
  const secs = Math.floor((left % 60000) / 1000);
  const warnMs = warnWindowMs();
  box.classList.toggle('urgent', warnMs > 0 && left <= warnMs);
  box.textContent = 'باقي في الحصة ' + toArabicDigits(mins + ':' + String(secs).padStart(2, '0'));

  // تنبيه واحد قبل النهاية، بنفس قاعدة اللون
  if (warnMs > 0 && left <= warnMs && !warnedFive) {
    warnedFive = true;
    const warnText = warnMs >= 5 * 60000 ? 'باقي ٥ دقايق على نهاية الحصة.' : 'باقي دقيقة على نهاية الحصة.';
    showStatus(warnText);
    announceToClass(warnText + ' جهّز واجبك.');
  }
}

function startLessonTimer(minutes) {
  const end = Date.now() + Math.max(1, minutes) * 60000;
  lessonEndServer = end;
  lessonStartServer = Date.now();
  // بنبعته للسيرفر كمان: الطالب بيشوف باقي الوقت، والمؤقت بيفضل لو المعلم عمل ريفريش
  send({ type: 'lesson-timer', minutes });
  localStorage.setItem('lessonEnd:' + code, String(end));
  // لو المعلم حدد ٥ دقايق أو أقل، تنبيه «باقي ٥ دقايق» مالوش معنى — بيتفعّل على طول
  warnedFive = minutes <= 5;
  if (lessonTimerId) clearInterval(lessonTimerId);
  lessonTimerId = setInterval(renderLessonClock, 1000);
  renderLessonClock();
}

document.getElementById('startLessonTimer').addEventListener('click', () => {
  const minutes = getLessonMinutes();
  startLessonTimer(minutes);
  showStatus('مؤقت الحصة بدأ: ' + arCount(minutes, AR_FORMS.minutes) + '.');
});

// ---------- ملخص أسبوعي ----------
// بنجمع آخر ٧ أيام من الأرشيف في كارت واحد يقدر المعلم ينسخه ويبعته لنفسه
function buildWeeklySummary() {
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const list = readArchive().filter((entry) => new Date(entry.at).getTime() >= weekAgo);
  if (!list.length) return null;
  const names = new Set();
  let totalStudents = 0;
  let totalQuestions = 0;
  let rightAnswers = 0;
  let answered = 0;
  for (const entry of list) {
    for (const name of entry.students || []) names.add(name);
    totalStudents += (entry.students || []).length;
    for (const q of entry.questions || []) {
      totalQuestions += 1;
      rightAnswers += q.correctCount || 0;
      answered += q.answered || 0;
    }
  }
  const avgStudents = Math.round(totalStudents / list.length);
  const accuracy = answered ? Math.round((rightAnswers / answered) * 100) : 0;
  return {
    sessions: list.length,
    students: names.size,
    avgStudents,
    totalQuestions,
    accuracy,
    text: 'ملخص آخر ٧ أيام: ' + toArabicDigits(list.length) + ' حصة، ' + toArabicDigits(names.size) + ' طالب مختلف، ' +
      'متوسط ' + arCount(avgStudents, AR_FORMS.students) + ' في الحصة، ' + arCount(totalQuestions, AR_FORMS.questions) + '، ' +
      'ونسبة الإجابات الصح ' + arDigits(accuracy) + '٪.'
  };
}

function renderWeekly() {
  const box = document.getElementById('weeklyBox');
  if (!box) return;
  const summary = buildWeeklySummary();
  if (!summary) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = '<strong>الملخص الأسبوعي</strong><br>' + escapeHtml(summary.text) +
    ' <button class="btn ghost" style="width:auto;margin-top:6px" id="copyWeekly">انسخ الملخص</button>';
  const copy = document.getElementById('copyWeekly');
  if (copy) {
    copy.addEventListener('click', () => {
      navigator.clipboard.writeText(summary.text).then(
        () => { copy.textContent = 'اتنسخ ✓'; },
        () => { copy.textContent = 'انسخه بإيدك'; }
      );
    });
  }
}

// ---------- قائمة طلابي: أسماء محفوظة على الجهاز، ونشوف مين ناقص ----------
function readRoster() {
  try { return JSON.parse(localStorage.getItem('myStudents') || '[]'); } catch { return []; }
}

document.getElementById('saveRoster').addEventListener('click', () => {
  const names = students.map((s) => s.name);
  if (!names.length) return alert('مفيش طلاب في الغرفة دلوقتي.');
  const old = readRoster();
  const merged = [...new Set([...old, ...names])];
  localStorage.setItem('myStudents', JSON.stringify(merged));
  showStatus('قائمة طلابك بقت ' + toArabicDigits(merged.length) + ' اسم.');
});

document.getElementById('checkRoster').addEventListener('click', () => {
  const box = document.getElementById('rosterBox');
  const list = readRoster();
  if (!list.length) return alert('لسه مفيش قائمة محفوظة. احفظ القائمة في حصة فيها طلاب.');
  const joined = new Set(students.map((s) => s.name));
  const missing = list.filter((name) => !joined.has(name));
  box.hidden = false;
  box.innerHTML = '<strong>مين ناقص النهاردة؟</strong><br>' +
    (missing.length
      ? 'ناقص ' + toArabicDigits(missing.length) + ' من ' + toArabicDigits(list.length) + ': ' + missing.map(escapeHtml).join('، ')
      : 'كل اللي في قائمتك (' + toArabicDigits(list.length) + ') موجودين.');
});

// ---------- تصدير Excel بكل الأوراق ----------
// بنبني ملف XML Spreadsheet 2003، وExcel وLibreOffice بيفتحوه بأكتر من ورقة.
function xmlCell(value) {
  const text = String(value === null || value === undefined ? '' : value);
  return '<Cell><Data ss:Type="String">' + text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') +
    '</Data></Cell>';
}

function xmlSheet(name, header, rows) {
  const head = '<Row>' + header.map(xmlCell).join('') + '</Row>';
  const body = rows.map((r) => '<Row>' + r.map(xmlCell).join('') + '</Row>').join('');
  return '<Worksheet ss:Name="' + name.replace(/[\\\/\?\*\[\]:]/g, '-').slice(0, 28) + '">' +
    '<Table>' + head + body + '</Table></Worksheet>';
}

// بنجهّز محتوى الملف في دالة لوحدها عشان نقدر نختبرها
function buildExcelXml() {
  const archive = readArchive();
  const last = archive.length ? archive[archive.length - 1] : null;

  const studentRows = students.map((s) => [
    s.name,
    s.role === 'listener' ? 'مستمع' : 'متحدث',
    s.manual === 'present' ? 'حاضر' : s.manual === 'absent' ? 'غايب' : '',
    s.points || 0,
    new Date(s.joinedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  ]);

  const questionRows = (lastHistory || []).map((q) => [
    q.text,
    q.answered || 0,
    q.correctCount || 0,
    q.answered ? Math.round((q.correctCount / q.answered) * 100) + '٪' : '—',
    (q.avgSeconds || 0) + ' ث'
  ]);

  const archiveRows = archive.map((entry) => [
    new Date(entry.at).toLocaleString('ar-EG'),
    entry.code,
    (entry.students || []).length,
    (entry.questions || []).length,
    entry.notes || '',
    entry.homework || ''
  ]);

  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<?mso-application progid="Excel.Sheet"?>' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
    'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    xmlSheet('الطلاب', ['الطالب', 'الدور', 'الحضور', 'النقاط', 'وقت الدخول'], studentRows) +
    xmlSheet('أسئلة الحصة', ['السؤال', 'جاوبوا', 'صح', 'النسبة', 'متوسط الزمن'], questionRows) +
    xmlSheet('أرشيف الحصص', ['التاريخ', 'الكود', 'طلاب', 'أسئلة', 'ملاحظات', 'واجب'], archiveRows) +
    '</Workbook>';
}

document.getElementById('exportExcel').addEventListener('click', () => {
  const xml = buildExcelXml();
  const blob = new Blob(['\uFEFF' + xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'saboora-all-pages-' + code + '.xls';
  link.click();
  URL.revokeObjectURL(link.href);
});

// ---------- تقرير شهري (من الأرشيف) ----------
function renderMonthlySummary() {
  const box = document.getElementById('archiveSummary');
  if (!box) return;
  const list = readArchive();
  const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = list.filter((entry) => new Date(entry.at).getTime() >= monthAgo);
  if (!recent.length) { box.hidden = true; return; }
  const names = new Set();
  for (const entry of recent) for (const name of entry.students || []) names.add(name);
  box.hidden = false;
  box.textContent = 'آخر ٣٠ يوم: ' + toArabicDigits(recent.length) + ' حصة، و' + toArabicDigits(names.size) + ' طالب مختلف.';
}

// ---------- رسم بياني للحضور آخر ٨ حصص ----------
function renderAttendanceChart() {
  const box = document.getElementById('attendanceChart');
  if (!box) return;
  const list = readArchive().slice(-8);
  if (!list.length) { box.innerHTML = ''; return; }
  const max = Math.max(...list.map((entry) => (entry.students || []).length), 1);
  box.innerHTML = '<strong>حضور آخر ' + toArabicDigits(list.length) + ' حصة</strong><div class="chart-row">' +
    list.map((entry) => {
      const count = (entry.students || []).length;
      const height = Math.max(6, Math.round((count / max) * 70));
      const day = new Date(entry.at).toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit' });
      return '<div class="chart-bar" style="height:' + height + 'px" title="' + day + ' — ' + count + ' طالب">' +
        '<span>' + count + '</span></div>';
    }).join('') + '</div>';
}

// ---------- ملخص لولي الأمر ----------
document.getElementById('makeParentSummary').addEventListener('click', () => {
  const wanted = document.getElementById('parentStudent').value.trim();
  if (!wanted) return alert('اكتب اسم الطالب.');
  const list = readArchive().filter((entry) => (entry.students || []).some((n) => n.includes(wanted)));
  const out = document.getElementById('parentSummary');
  if (!list.length) {
    out.value = 'مفيش حصص محفوظة للطالب «' + wanted + '» في الأرشيف.';
    return;
  }
  const lines = list.slice(-6).map((entry) => {
    const date = new Date(entry.at).toLocaleDateString('ar-EG');
    const qs = entry.questions || [];
    const right = qs.reduce((sum, q) => sum + (q.correct || 0), 0);
    const answered = qs.reduce((sum, q) => sum + (q.answered || 0), 0);
    return '- ' + date + ' (غرفة ' + entry.code + '): ' + qs.length + ' سؤال، ' + right + ' إجابة صح من ' + answered + '.';
  });
  out.value = 'ملخص متابعة الطالب «' + wanted + '»\n' +
    'عدد الحصص: ' + list.length + '\n' +
    lines.join('\n') +
    (list[list.length - 1].homework ? '\nالواجب الأخير: ' + list[list.length - 1].homework : '');
});

document.getElementById('copyParentSummary').addEventListener('click', async () => {
  const text = document.getElementById('parentSummary').value.trim();
  if (!text) return alert('اعمل الملخص الأول.');
  try {
    await navigator.clipboard.writeText(text);
    alert('الملخص اتنسخ.');
  } catch {
    alert('المتصفح منع النسخ. حدّد النص وانسخه يدوي.');
  }
});

// لو الغرفة دي اتفتحت من الأرشيف، نحمّل أسئلة الحصة القديمة وملاحظاتها
(function loadPrefill() {
  const raw = localStorage.getItem('prefill:' + code);
  if (!raw) return;
  localStorage.removeItem('prefill:' + code);
  try {
    const data = JSON.parse(raw);
    for (const q of data.questions || []) {
      if (!q.text || !Array.isArray(q.options)) continue;
      quizQueue.push({ kind: 'mcq', text: q.text, options: q.options, correct: q.correct || 0, seconds: 60 });
    }
    renderQueue();
    // الحالة اللي جاية من السيرفر بتفضّي الملاحظات، فبنحتفظ بيها ونحطها بعد كده
    if (data.notes) {
      window.__prefillNotes = data.notes;
      document.getElementById('teacherNotes').value = data.notes;
    }
    if (data.homework) document.getElementById('homeworkText').value = data.homework;
  } catch { /* تجهيز تالف: بنتجاهله */ }
})();

renderArchive();

// ---------- مهام الحصة (بند ٤٢٨) + خطة محفوظة (بند ٤٢٩) + سجل الشرح (بند ٤٣٠) ----------
let roomTasks = [];

function renderTasksProgress(tasks) {
  roomTasks = tasks || [];
  const box = document.getElementById('tasksProgress');
  if (!box) return;
  if (!roomTasks.length) { box.textContent = ''; return; }
  const done = roomTasks.filter((t) => t.done).length;
  box.textContent = 'تم ' + arDigits(done) + ' من ' + arCount(roomTasks.length, AR_FORMS.tasks) + '.';
}

document.getElementById('saveTasks').addEventListener('click', () => {
  const lines = document.getElementById('tasksText').value.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 20);
  if (!lines.length) return alert('اكتب مهمة واحدة على الأقل.');
  // بنحافظ على علامة «تم» للمهام اللي نصها زي ما هو
  const tasks = lines.map((text) => ({ text, done: (roomTasks.find((t) => t.text === text) || {}).done || false }));
  send({ type: 'tasks-set', tasks });
});

// حفظ الخطة باسم على جهاز المعلم (بتفضل لكل الغرف)
function savedPlans() {
  try { return JSON.parse(localStorage.getItem('saboora:lessonPlans') || '{}'); } catch { return {}; }
}

document.getElementById('savePlanNamed').addEventListener('click', () => {
  const name = prompt('اسم الخطة؟', 'خطة الحصة');
  if (!name) return;
  const lines = document.getElementById('tasksText').value.split('\n').map((l) => l.trim()).filter(Boolean);
  const plans = savedPlans();
  plans[name] = lines;
  localStorage.setItem('saboora:lessonPlans', JSON.stringify(plans));
  showStatus('الخطة «' + name + '» اتحفظت. هتقدر تحمّلها في أي غرفة بضغطة.');
});

document.getElementById('loadPlanNamed').addEventListener('click', () => {
  const plans = savedPlans();
  const names = Object.keys(plans);
  if (!names.length) return alert('مفيش خطط محفوظة. اكتب مهام واحفظ الخطة الأول.');
  const name = prompt('اسم الخطة اللي تحمّلها؟\n' + names.join('\n'), names[0]);
  if (!name || !plans[name]) return;
  document.getElementById('tasksText').value = plans[name].join('\n');
  send({ type: 'tasks-set', tasks: plans[name].map((text) => ({ text, done: false })) });
  showStatus('الخطة «' + name + '» اتحمّلت واتبعتت للطلاب.');
});

document.getElementById('showCoverage').addEventListener('click', () => {
  send({ type: 'coverage' });
});

function renderCoverage(data) {
  const box = document.getElementById('coverageBox');
  if (!box) return;
  const doneTasks = (data.tasks || []).filter((t) => t.done).length;
  const lines = [
    'صفحات السبورة: ' + arDigits(data.pages) + ' (آخر صفحة: ' + arDigits(data.currentPage) + ') — رسم: ' + arDigits(data.strokes),
    'أسئلة اتشرحت: ' + (data.quizzes || []).length + ((data.quizzes || []).length ? ' (' + data.quizzes.map((q) => q.text).slice(-3).join(' / ') + ')' : ''),
    'مهام الحصة: ' + arDigits(doneTasks) + ' من ' + arDigits((data.tasks || []).length),
    data.homework ? 'الواجب: ' + data.homework : 'الواجب: مفيش',
    data.summary && data.summary.length ? 'الملخص: ' + data.summary.join(' · ') : ''
  ].filter(Boolean);
  box.innerHTML = '<strong>سجل ما تم شرحه:</strong><br>' + lines.map((line) => escapeHtml(line)).join('<br>');
}

// ---------- خطة الحصة: شرح، كويز، تلخيص، واجب ----------
function planKey() { return 'plan:' + code; }

function readPlan() {
  try { return JSON.parse(localStorage.getItem(planKey()) || '{}'); } catch { return {}; }
}

function savePlan(plan) {
  localStorage.setItem(planKey(), JSON.stringify(plan));
}

// نرجّع الخطوات المحفوظة على الشيك بوكس
function renderPlan() {
  const plan = readPlan();
  document.querySelectorAll('.plan-step').forEach((box) => {
    box.checked = Boolean(plan[box.dataset.step]);
  });
}

document.querySelectorAll('.plan-step').forEach((box) => {
  box.addEventListener('change', () => {
    const plan = readPlan();
    plan[box.dataset.step] = box.checked;
    savePlan(plan);
  });
});

document.querySelectorAll('[data-goto]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const panel = btn.dataset.goto;
    const tab = document.querySelector('.tab[data-panel="' + panel + '"]');
    if (tab) tab.click();
  });
});

renderPlan();   // نرجّع علامات الخطة المحفوظة

document.getElementById('planSummary').addEventListener('click', () => send({ type: 'summary' }));
document.getElementById('planHomework').addEventListener('click', () => {
  const box = document.getElementById('homeworkText');
  if (box) { box.scrollIntoView({ block: 'center' }); box.focus(); }
});

// ---------- دردشة الغرفة ----------
function renderChat(entry) {
  const list = document.getElementById('chatList');
  const row = document.createElement('div');
  row.style.margin = '4px 0';
  row.textContent = entry.name + ': ' + entry.text;
  if (entry.role === 'teacher') row.style.fontWeight = '600';
  list.appendChild(row);
  list.scrollTop = list.scrollHeight;
}

// إعلان سريع للفصل كله (بيستخدم نفس مسار الإعلان المثبت)
function announceToClass(text) {
  const value = String(text || '').trim();
  if (!value) return;
  send({ type: 'announce', text: value.slice(0, 200) });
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

// اختصارات الكيبورد: P قلم، E ممحاة، L خط، R مستطيل، O دائرة، T نص، G شبكة
document.addEventListener('keydown', (event) => {
  const tag = (event.target && event.target.tagName) || '';
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable;
  if (typing) return;

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) send({ type: 'redo' }); else send({ type: 'undo' });
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  const map = { p: 'pen', e: 'eraser', l: 'line', r: 'rect', o: 'ellipse', t: 'text' };
  const key = event.key.toLowerCase();
  if (map[key]) {
    const btn = document.querySelector('.tool-btn[data-tool="' + map[key] + '"]');
    if (btn) { btn.click(); event.preventDefault(); }
    return;
  }
  // اختصارات الأدوات (بند ٤٧١): P قلم، E ممحاة، T نص، Z تراجع، X مسح
  const toolByKey = { p: 'pen', e: 'eraser', t: 'text', h: 'highlighter', l: 'line', r: 'rect' };
  if (toolByKey[key]) {
    const btn = document.querySelector('.tool-btn[data-tool="' + toolByKey[key] + '"]');
    if (btn) { btn.click(); event.preventDefault(); }
    return;
  }
  if (key === 'z') {
    document.getElementById('undo').click();
    event.preventDefault();
    return;
  }

  if (key === 'g') {
    const grid = document.getElementById('gridToggle');
    if (grid) { grid.click(); event.preventDefault(); }
  }
});

// ---------- مراجعة سريعة: ٣ أسئلة من البنك في أول الحصة ----------
document.getElementById('warmupBtn').addEventListener('click', () => {
  const bank = readBank();
  if (!bank.length) return alert('بنك الأسئلة فاضي. احفظ سؤالين تلاتة الأول.');
  // ناخد آخر ٣ أسئلة من البنك (أو اللي متاح)
  const picked = bank.slice(-3);
  for (const q of picked) {
    quizQueue.push({ kind: 'mcq', text: q.text, options: q.options, correct: q.correct, seconds: 60 });
  }
  renderQueue();
  const first = quizQueue.shift();
  renderQueue();
  sendQuiz(first);
});

// ---------- ملخص الحصة على الطلبة ----------
document.getElementById('showSummary').addEventListener('click', () => {
  send({ type: 'summary' });
});

// ---------- إعادة السؤال على اللي غلطوا بس ----------
document.getElementById('retryWrong').addEventListener('click', () => {
  if (!lastQuizConfig) return;
  const wrong = lastDetail.filter((d) => d.correct === false).map((d) => d.id).filter(Boolean);
  if (!wrong.length) return alert('كل الطلاب جاوبوا صح، مفيش حد نعيد له.');
  sendQuiz(lastQuizConfig, wrong);
});

// ---------- مهمة مؤقتة بعدّاد (بند ٤٢٧) ----------
let taskTimerHandle = null;

document.getElementById('startTask').addEventListener('click', () => {
  const minutes = numberFieldValue('taskMinutes', 5);
  const text = prompt('نص المهمة للطلاب؟', 'حل التمرين اللي على السبورة') || 'مهمة سريعة';
  send({ type: 'task-start', text, minutes });
});

document.getElementById('endTask').addEventListener('click', () => {
  send({ type: 'task-end' });
});

function renderTask(msg) {
  const box = document.getElementById('taskBox');
  const endBtn = document.getElementById('endTask');
  if (taskTimerHandle) { clearInterval(taskTimerHandle); taskTimerHandle = null; }
  if (!box) return;
  if (!msg) {
    box.hidden = true;
    box.textContent = '';
    if (endBtn) endBtn.hidden = true;
    return;
  }
  box.hidden = false;
  if (endBtn) endBtn.hidden = false;
  const tick = () => {
    const left = Math.max(0, Math.round((msg.endsAt - Date.now()) / 1000));
    const m = Math.floor(left / 60);
    const s = left % 60;
    box.textContent = 'مهمة: ' + msg.text + ' — باقي ' + arDigits(m) + ':' + arDigits(String(s).padStart(2, '0'));
    if (left <= 0) {
      clearInterval(taskTimerHandle);
      taskTimerHandle = null;
      box.textContent = 'المهمة خلصت: ' + msg.text;
    }
  };
  tick();
  taskTimerHandle = setInterval(tick, 1000);
}

// ---------- هل وصلت الفكرة؟ (بند ٤٣٢) ----------
document.getElementById('checkUnderstanding').addEventListener('click', () => {
  send({ type: 'understanding-check' });
  const box = document.getElementById('understandingBox');
  if (box) {
    box.hidden = false;
    box.textContent = 'سألنا الفصل: هل وصلت الفكرة؟ — بنستنى الإجابات…';
  }
});

// ---------- واجب من السؤال الحالي (بند ٤٣٦) ----------
document.getElementById('homeworkFromQuiz').addEventListener('click', () => {
  if (!lastQuiz) return alert('مفيش سؤال حالي.');
  send({ type: 'homework-from-quiz' });
  const line = document.getElementById('homeworkSent');
  if (line) line.hidden = false;
});

// ---------- إرسال الواجب ----------
document.getElementById('sendHomework').addEventListener('click', () => {
  const text = document.getElementById('homeworkText').value.trim();
  if (!text) return alert('اكتب الواجب الأول.');
  send({ type: 'homework', text });
  document.getElementById('homeworkSent').hidden = false;
});

// زرار إخفاء الأسماء: بيعرض النتائج بأرقام بدل الأسماء
document.getElementById('hideNames').addEventListener('click', (e) => {
  hideNames = !hideNames;
  e.currentTarget.textContent = hideNames ? 'إظهار الأسماء' : 'إخفاء الأسماء';
  renderDetail(lastDetail);
  renderLeaderboard(lastBoard);
  renderReport(lastBoard, lastHistory);
});

// ---------- رابط دخول مؤقت ----------
// بنبني اللينك من كود الغرفة والتوكن، وبيبطّل شغل بعد المدة اللي المعلم يحددها
document.getElementById('tempLink').addEventListener('click', () => {
  const answer = prompt('الرابط يشتغل كام دقيقة؟', '120');
  if (answer === null) return;
  const minutes = Math.max(1, Math.min(600, Number(answer) || 120));
  send({ type: 'join-token', minutes });
});

document.getElementById('cancelLink').addEventListener('click', () => send({ type: 'join-token', minutes: 0 }));

// ---------- كود QR للدخول ----------
// بنرسم الكود على canvas من مولد QR اللي كتبناه، ومن غير أي مكتبة خارجية
function drawQr(canvas, text) {
  if (!canvas || !window.SabooraQR) return false;
  const grid = window.SabooraQR.matrix(text);
  if (!grid) return false;
  const size = grid.length;
  const quiet = 4;
  const cell = Math.max(1, Math.floor(canvas.width / (size + quiet * 2)));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  const offset = Math.floor((canvas.width - cell * size) / 2);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (grid[y][x]) ctx.fillRect(offset + x * cell, offset + y * cell, cell, cell);
    }
  }
  return true;
}

// بنعرض كود QR للينك الغرفة، ولينك مؤقت لو موجود
let currentTempToken = null;   // توكن الرابط المؤقت الحالي (لو فيه)

function renderQr() {
  const canvas = document.getElementById('qrCanvas');
  const caption = document.getElementById('qrCaption');
  if (!canvas) return;
  const url = location.origin + '/student.html?code=' + code +
    (currentTempToken ? '&t=' + currentTempToken : '');
  drawQr(canvas, url);
  if (caption) caption.textContent = url;
}

function renderTempLink(token, expiresAt) {
  const box = document.getElementById('tempLinkBox');
  const cancel = document.getElementById('cancelLink');
  if (!token) {
    box.hidden = true;
    box.textContent = '';
    cancel.hidden = true;
    currentTempToken = null;
    renderQr();
    return;
  }
  currentTempToken = token;
  const url = location.origin + '/student.html?code=' + code + '&t=' + token;
  const until = expiresAt ? new Date(expiresAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : 'لحد إغلاق الغرفة';
  box.hidden = false;
  box.innerHTML = '<strong>رابط مؤقت:</strong> <span dir="ltr">' + escapeHtml(url) + '</span><br>' +
    '<span class="small">شغال لحد ' + until + '.</span> ' +
    '<button class="btn ghost" style="width:auto;margin-top:6px" id="copyTempLink">انسخ الرابط</button>';
  const copy = document.getElementById('copyTempLink');
  if (copy) {
    copy.addEventListener('click', () => {
      navigator.clipboard.writeText(url).then(
        () => { copy.textContent = 'اتنسخ ✓'; },
        () => { copy.textContent = 'انسخه بإيدك'; }
      );
    });
  }
  cancel.hidden = false;
  renderQr();
}

// ---------- بنك الأسئلة (محفوظ في المتصفح) ----------

function readBank() {
  try { return JSON.parse(localStorage.getItem('questionBank') || '[]'); } catch { return []; }
}

function writeBank(list) {
  localStorage.setItem('questionBank', JSON.stringify(list));
}

// بنرجّع مؤقت الحصة لو الصفحة اتعملها تحديث
// (بنحدد warnedFive من الأول عشان مايتبعتش إعلان «باقي ٥ دقايق» قبل ما الاتصال يفتح —
//  الإعلان بيتبعت مرة واحدة وقت التحذير الحقيقي مش وقت استرجاع المؤقت)
if (localStorage.getItem('lessonEnd:' + code)) {
  warnedFive = true;
  lessonTimerId = setInterval(renderLessonClock, 1000);
  renderLessonClock();
}

// بنحفظ آخر غرفتين على الجهاز عشان التبديل السريع من الصفحة الرئيسية
(function rememberRoom() {
  try {
    const list = JSON.parse(localStorage.getItem('recentRooms') || '[]')
      .filter((entry) => entry && entry.code !== code);
    list.unshift({ code, at: Date.now() });
    localStorage.setItem('recentRooms', JSON.stringify(list.slice(0, 2)));
  } catch { /* تجاهل */ }
})();

renderBank();
document.getElementById('bankSearch').addEventListener('input', renderBank);

// بنحدّث الوصف النصي للسبورة مع كل رسم جديد
document.addEventListener('pointerup', scheduleDescribe);
document.addEventListener('keyup', scheduleDescribe);
setInterval(scheduleDescribe, 4000);
setTimeout(describeBoard, 1500);

// بنرسم كود QR أول ما الصفحة تفتح
renderQr();

// تصدير البنك كملف JSON
document.getElementById('exportBank').addEventListener('click', () => {
  const data = JSON.stringify(readBank(), null, 2);
  const blob = new Blob([data], { type: 'application/json;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'saboora-question-bank.json';
  link.click();
  URL.revokeObjectURL(link.href);
});

// استيراد بنك أسئلة من ملف
document.getElementById('importBank').addEventListener('click', () => {
  document.getElementById('bankFile').click();
});

document.getElementById('bankFile').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported)) throw new Error('bad file');
    const clean = imported
      .filter((q) => q && q.text && Array.isArray(q.options))
      .map((q) => ({
        text: String(q.text),
        options: q.options.map(String),
        correct: Number(q.correct) || 0,
        kind: q.kind || 'mcq',
        subject: q.subject ? String(q.subject) : '',
        lesson: q.lesson ? String(q.lesson) : ''
      }));
    writeBank(readBank().concat(clean));
    showStatus('تم استيراد ' + clean.length + ' سؤال.');
  } catch {
    alert('الملف غير صالح. لازم يكون ملف JSON مصدّر من البنك.');
  }
});

// بنك الأسئلة: كل سؤال ممكن يكون ليه مادة ودرس، ونقدر نسحب منه عشوائي
function bankFiltered() {
  const term = (document.getElementById('bankSearch').value || '').trim();
  const subject = document.getElementById('bankSubjectFilter').value || '';
  return readBank()
    .map((q, index) => ({ q, index }))
    .filter(({ q }) => !subject || (q.subject || '') === subject)
    .filter(({ q }) => !term || String(q.text).includes(term) || String(q.lesson || '').includes(term));
}

function renderBank() {
  const list = readBank();
  const box = document.getElementById('bankBox');
  const holder = document.getElementById('bankList');
  const filter = document.getElementById('bankSubjectFilter');
  if (!holder) return;

  // قائمة المواد في الفلتر
  if (filter) {
    const current = filter.value;
    const subjects = [...new Set(list.map((q) => q.subject).filter(Boolean))];
    filter.innerHTML = '<option value="">كل المواد</option>' +
      subjects.map((name) => '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + '</option>').join('');
    filter.value = subjects.includes(current) ? current : '';
  }

  if (list.length === 0) { box.hidden = true; return; }
  box.hidden = false;
  holder.innerHTML = '';

  const rows = bankFiltered();
  if (!rows.length) {
    holder.innerHTML = '<p class="small">مفيش سؤال في التصنيف ده.</p>';
    return;
  }

  rows.forEach(({ q, index }) => {
    const row = document.createElement('div');
    row.className = 'attendee';
    const label = document.createElement('span');
    const tag = [q.subject, q.lesson].filter(Boolean).join(' · ');
    label.innerHTML = (index + 1) + '. ' + escapeHtml(q.text) +
      (tag ? '<br><span class="small">' + escapeHtml(tag) + '</span>' : '');
    const actions = document.createElement('span');
    const load = document.createElement('button');
    load.className = 'tool-btn';
    load.textContent = 'تحميل';
    load.addEventListener('click', () => loadBankQuestion(q));
    const del = document.createElement('button');
    del.className = 'tool-btn';
    del.textContent = 'حذف';
    del.style.marginRight = '6px';
    del.addEventListener('click', () => {
      const next = readBank();
      next.splice(index, 1);
      writeBank(next);
    });
    actions.appendChild(load);
    actions.appendChild(del);
    row.appendChild(label);
    row.appendChild(actions);
    holder.appendChild(row);
  });
}

// بنحمّل سؤال من البنك في الفورم (بنوعه لو محفوظ)
function loadBankQuestion(q) {
  const kind = q.kind || 'mcq';
  quizKind.value = kind;
  quizKind.dispatchEvent(new Event('change'));
  qText.value = q.text || '';
  const opts = [...document.querySelectorAll('.opt')];
  opts.forEach((input, i) => { input.value = (q.options || [])[i] || ''; });
  if (kind === 'short' || kind === 'blank') {
    document.getElementById('shortAnswer').value = (q.options || [])[0] || '';
  } else {
    correctIndex.value = String(q.correct || 0);
  }
  if (q.subject) document.getElementById('bankSubject').value = q.subject;
  if (q.lesson) document.getElementById('bankLesson').value = q.lesson;
  showStatus('تم تحميل السؤال من البنك.');
}

// سؤال عشوائي من التصنيف اللي مختاره
document.getElementById('randomBank').addEventListener('click', () => {
  const rows = bankFiltered();
  if (!rows.length) return alert('مفيش أسئلة في التصنيف ده.');
  const pick = rows[Math.floor(Math.random() * rows.length)];
  loadBankQuestion(pick.q);
  showStatus('سؤال عشوائي من التصنيف.');
});

document.getElementById('bankSubjectFilter').addEventListener('change', renderBank);

document.getElementById('saveToBank').addEventListener('click', () => {
  const text = qText.value.trim();
  const kind = quizKind.value;
  const options = [...document.querySelectorAll('.opt')].map((i) => i.value.trim()).filter(Boolean);
  const shortValue = document.getElementById('shortAnswer').value.trim();
  const isShort = kind === 'short' || kind === 'blank';
  if (!text || (!isShort && options.length < 2) || (isShort && !shortValue)) {
    return alert('كمّل السؤال الأول (نص + خيارات أو إجابة).');
  }
  const list = readBank();
  list.push({
    text,
    kind,
    options: isShort ? [shortValue] : options,
    correct: isShort ? 0 : Number(correctIndex.value),
    subject: document.getElementById('bankSubject').value.trim().slice(0, 30),
    lesson: document.getElementById('bankLesson').value.trim().slice(0, 40)
  });
  writeBank(list);
  showStatus('تم حفظ السؤال في البنك.');
});

// تصويت سريع: سؤال جاهز بخيارين
document.getElementById('quickPoll').addEventListener('click', () => {
  send({
    type: 'quiz-start',
    text: 'هل فهمت الشرح حتى الآن؟',
    options: ['أوافق', 'لا أوافق'],
    correct: 0
  });
  startQuizBtn.disabled = true;
  revealBtn.disabled = false;
  endQuizBtn.disabled = false;
  liveResults.hidden = false;
});

renderBank();
document.getElementById('bankSearch').addEventListener('input', renderBank);

// تصدير البنك كملف JSON
document.getElementById('exportBank').addEventListener('click', () => {
  const data = JSON.stringify(readBank(), null, 2);
  const blob = new Blob([data], { type: 'application/json;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'saboora-question-bank.json';
  link.click();
  URL.revokeObjectURL(link.href);
});

// استيراد بنك أسئلة من ملف
document.getElementById('importBank').addEventListener('click', () => {
  document.getElementById('bankFile').click();
});

document.getElementById('bankFile').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported)) throw new Error('bad file');
    const clean = imported
      .filter((q) => q && q.text && Array.isArray(q.options))
      .map((q) => ({ text: String(q.text), options: q.options.map(String), correct: Number(q.correct) || 0 }));
    writeBank(readBank().concat(clean));
    showStatus('تم استيراد ' + clean.length + ' سؤال.');
  } catch {
    alert('الملف غير صالح. لازم يكون ملف JSON مصدّر من البنك.');
  }
});

revealBtn.addEventListener('click', () => {
  send({ type: 'quiz-reveal' });
  revealBtn.disabled = true;
});

endQuizBtn.addEventListener('click', () => {
  send({ type: 'quiz-end' });
  resetQuizUI();
  // لو فيه أسئلة في الطابور، اللي بعدها يتبعت على طول
  if (quizQueue.length) {
    const next = quizQueue.shift();
    renderQueue();
    setTimeout(() => sendQuiz(next), 600);
  }
});

function resetQuizUI() {
  clearInterval(quizTimer);
  showBigTimer(null);
  document.getElementById('timerLine').hidden = true;
  renderDetail([]);
  startQuizBtn.disabled = false;
  revealBtn.disabled = true;
  endQuizBtn.disabled = true;
  liveResults.hidden = true;
  barsEl.innerHTML = '';
  answeredLine.textContent = 'لم يجب أحد بعد.';
  const pctBox = document.getElementById('classPct');
  if (pctBox) { pctBox.hidden = true; pctBox.textContent = ''; }
  nameAlias.clear();
  qText.value = '';
  document.querySelectorAll('.opt').forEach((i) => { i.value = ''; });
  currentQuiz = null;
}

// مؤقت كبير يبان من آخر الفصل
function showBigTimer(seconds) {
  const box = document.getElementById('bigTimer');
  const value = document.getElementById('bigTimerValue');
  if (!box || !value) return;
  if (seconds === null || seconds === undefined) { box.hidden = true; return; }
  box.hidden = false;
  value.textContent = seconds;
}

// مؤقت السؤال: نعد تنازليًا على شاشة المعلم، وعند الصفر نكشف الإجابة
let quizTimer = null;
let lastQuizDetail = [];
let lastQuiz = null;

function startTimer(endsAt) {
  clearInterval(quizTimer);
  const line = document.getElementById('timerLine');
  if (!endsAt) { line.hidden = true; showBigTimer(null); return; }
  line.hidden = false;

  const tick = () => {
    const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    line.textContent = 'الوقت المتبقي: ' + arCount(left, AR_FORMS.seconds);
    showBigTimer(left);   // نفس الرقم بس كبير في وسط الشاشة
    if (left === 0) {
      clearInterval(quizTimer);
      line.textContent = 'انتهى وقت السؤال.';
      showBigTimer(null);
      if (!revealBtn.disabled) revealBtn.click();
    }
  };
  tick();
  quizTimer = setInterval(tick, 1000);
}

// إخفاء الأسماء: بنستبدل كل اسم برقم ثابت عشان نعرض النتائج على البروجيكتور
let hideNames = false;
const nameAlias = new Map();

function aliasName(name) {
  if (!hideNames) return escapeHtml(name);
  // أرقام عربية عشان تبان طبيعية على الشاشة
  if (!nameAlias.has(name)) nameAlias.set(name, 'طالب ' + String(nameAlias.size + 1).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]));
  return nameAlias.get(name);
}

// جدول إجابات الطلاب + تصدير CSV
let detailSortSpeed = false;   // ترتيب تفصيل الإجابات حسب السرعة (بند ٤٢٤)

// بند ٤٣٣: نسبة الفهم في آخر ٣ أسئلة
function renderLastThree(history) {
  const box = document.getElementById('lastThreeBox');
  if (!box) return;
  const last = (history || []).slice(-3).filter((q) => q.answered > 0 && q.kind !== 'poll' && q.kind !== 'open');
  if (!last.length) { box.hidden = true; box.textContent = ''; return; }
  const avg = Math.round(last.reduce((sum, q) => sum + (q.correctCount / Math.max(1, q.answered)) * 100, 0) / last.length);
  box.hidden = false;
  box.textContent = 'نسبة الفهم في آخر ' + arCount(last.length, AR_FORMS.questions) + ': ' + arDigits(avg) + '٪' +
    (avg < 50 ? ' — الفصل محتاج إعادة شرح.' : avg < 75 ? ' — كويس، بس فيه نقطة محتاجة توضيح.' : ' — الفصل ماشي معاك.');
}

function renderDetail(detail) {
  lastQuizDetail = detail || [];
  const box = document.getElementById('detailBox');
  const exportBtn = document.getElementById('exportQuiz');
  if (!lastQuizDetail.length) {
    box.innerHTML = '';
    exportBtn.hidden = true;
    return;
  }
  // بند ٤٢٤: نقدر نرتّب حسب سرعة الإجابة
  const sorted = detailSortSpeed
    ? [...lastQuizDetail].sort((a, b) => (a.seconds || 0) - (b.seconds || 0))
    : lastQuizDetail;
  const rows = sorted.map((d) => {
    const label = d.text !== null && d.text !== undefined
      ? d.text
      : (lastQuiz ? (lastQuiz.options[d.choice] || ('خيار ' + (d.choice + 1))) : ('خيار ' + (d.choice + 1)));
    const time = typeof d.seconds === 'number' ? ' <span class="small">(' + d.seconds + 'ث)</span>' : '';
    return '<div class="attendee"><span>' + aliasName(d.name) + time + '</span><span class="small">' + escapeHtml(label) + '</span></div>';
  });
  renderFastest();
  box.innerHTML = (lastQuizDetail.length
    ? '<div class="btn-row" style="margin-bottom:6px"><button class="btn ghost small-btn" id="sortBySpeed">' +
      (detailSortSpeed ? 'ترتيب: الأسرع أولًا ✓' : 'ترتيب حسب سرعة الإجابة') + '</button></div>'
    : '') + rows.join('');
  const sortBtn = document.getElementById('sortBySpeed');
  if (sortBtn) {
    sortBtn.addEventListener('click', () => {
      detailSortSpeed = !detailSortSpeed;
      renderDetail(lastQuizDetail);
    });
  }
  exportBtn.hidden = false;
}

// أسرع ٣ وأدق ٣ (بند ٤٧٥)
function renderFastest() {
  const box = document.getElementById('fastestBox');
  if (!box) return;
  const withTime = lastQuizDetail.filter((d) => typeof d.seconds === 'number');
  if (!withTime.length) { box.textContent = ''; return; }
  const fastest = [...withTime].sort((a, b) => a.seconds - b.seconds).slice(0, 3);
  const accurate = [...withTime].filter((d) => d.correct).sort((a, b) => a.seconds - b.seconds).slice(0, 3);
  box.innerHTML = '<strong>أسرع ٣:</strong> ' + fastest.map((d) => aliasName(d.name) + ' (' + d.seconds + 'ث)').join(' · ') +
    (accurate.length ? '<br><strong>أدق ٣:</strong> ' + accurate.map((d) => aliasName(d.name)).join(' · ') : '');
}

// سحابة كلمات: بنعدّ تكرار الكلمات في إجابات السؤال المفتوح
function renderWordCloud(detail) {
  const box = document.getElementById('wordCloud');
  if (!box) return;
  const texts = (detail || []).map((row) => row.text).filter((text) => typeof text === 'string' && text.trim());
  if (texts.length < 2) { box.innerHTML = ''; return; }
  const stop = new Set(['في', 'من', 'على', 'عن', 'اللي', 'هو', 'هي', 'أن', 'إن', 'ما', 'لا', 'و', 'أو', 'the', 'a', 'is']);
  const counts = new Map();
  texts.forEach((text) => {
    String(text).split(/[\s،,.!?؛:]+/).forEach((word) => {
      const clean = word.trim();
      if (!clean || clean.length < 2 || stop.has(clean)) return;
      counts.set(clean, (counts.get(clean) || 0) + 1);
    });
  });
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (!top.length) { box.innerHTML = ''; return; }
  const max = top[0][1];
  box.innerHTML = '<h3 style="margin:0 0 8px;font-size:16px">سحابة كلمات الإجابات</h3>' +
    '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
    top.map(([word, count]) => {
      const size = 13 + Math.round((count / max) * 12);
      return '<span style="font-size:' + size + 'px;background:#dbeafe;color:#1e3a8a;border-radius:8px;padding:2px 8px">' +
        escapeHtml(word) + '</span>';
    }).join('') + '</div>';
}

// لوحة المتصدرين: أعلى الطلاب في عدد الإجابات الصح
function renderLeaderboard(list) {
  const box = document.getElementById('leaderBox');
  if (!box) return;
  if (!list || !list.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<h3 style="margin:0 0 8px;font-size:16px">لوحة النتائج</h3>' +
    list.slice(0, 5).map((row, i) =>
      '<div class="attendee"><span>' + (i + 1) + '. ' + aliasName(row.name) + '</span>' +
      '<span class="small">' + row.correct + ' صح من ' + row.answered + '</span></div>'
    ).join('');
}

// تقرير الحصة: نتيجة كل طالب + أصعب سؤال + متوسط زمن الإجابة
function renderReport(scores, history) {
  const box = document.getElementById('reportBox');
  if (!box) return;
  const rows = (scores || []);
  if (!rows.length && !(history || []).length) { box.innerHTML = ''; return; }

  // بند ٤٨٩: مين شارك النهاردة
  const participated = (lastParticipation || []).filter((p) => p.participated).length;
  const participationLine = lastParticipation.length
    ? '<p class="small">شارك النهاردة: ' + arDigits(participated) + ' من ' + arCount(lastParticipation.length, AR_FORMS.students) + '.</p>'
    : '';
  let html = '<h3 style="margin:0 0 8px;font-size:16px">تقرير الحصة</h3>' + participationLine;
  if (rows.length) {
    html += '<div class="attendee"><strong>الطالب</strong><strong>صح / جاوب</strong></div>' +
      rows.map((r) => '<div class="attendee"><span>' + aliasName(r.name) + '</span><span class="small">' +
        r.correct + ' / ' + r.answered + '</span></div>').join('');
  }
  if ((history || []).length) {
    const hardest = history.slice().sort((a, b) => {
      const pa = a.answered ? a.correctCount / a.answered : 1;
      const pb = b.answered ? b.correctCount / b.answered : 1;
      return pa - pb;
    })[0];
    const avg = Math.round(history.reduce((sum, q) => sum + (q.avgSeconds || 0), 0) / history.length);
    html += '<p class="small" style="margin-top:10px">أصعب سؤال: ' + escapeHtml(hardest.text) +
      ' — متوسط زمن الإجابة: ' + avg + ' ثانية.</p>' +
      '<p class="small">اقتراح: أعد شرح «' + escapeHtml(hardest.text) + '» قبل الحصة الجاية.</p>';
  }
  box.innerHTML = html;
}

// سجل أسئلة الحصة: نسبة الإجابات الصح لكل سؤال
let lastHistory = [];

function renderHistory(list) {
  if (Array.isArray(list)) lastHistory = list;
  const box = document.getElementById('historyBox');
  if (!box) return;
  if (!list || !list.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<h3 style="margin:0 0 8px;font-size:16px">أسئلة الحصة</h3>' +
    list.map((q) => {
      const percent = q.answered ? Math.round((q.correctCount / q.answered) * 100) : 0;
      return '<div class="attendee"><span>' + escapeHtml(q.text) + '</span>' +
        '<span class="small">' + arDigits(percent) + '٪ صح (' + arCount(q.answered, AR_FORMS.answers) + ')</span></div>';
    }).join('');
}

document.getElementById('exportQuiz').addEventListener('click', () => {
  if (!lastQuizDetail.length) return;
  const rows = [['الطالب', 'الإجابة']];
  lastQuizDetail.forEach((d) => {
    rows.push([d.name, lastQuiz ? lastQuiz.options[d.choice] : String(d.choice + 1)]);
  });
  const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'saboora-quiz-' + code + '.csv';
  link.click();
  URL.revokeObjectURL(link.href);
});

// رسم أعمدة النتائج: عمود لكل خيار، وطوله بنسبة عدد الإجابات
function renderResults(counts, totalAnswered, revealed, correct) {
  const labels = currentQuiz ? currentQuiz.options : [];
  // عنوان واضح للبارات: قبل كده كان فوقها زرار «جودة اتصال الطلاب»
  // فكانت بتتقري كأنها جودة اتصال، وهي فعلاً توزيع إجابات على الخيارات.
  const barsTitle = document.getElementById('barsTitle');
  if (barsTitle) barsTitle.hidden = false;

  // الترتيب والتوصيل: مفيش أعمدة لكل خيار، بنعرض عدد اللي جاوبوا
  if (currentQuiz && (currentQuiz.kind === 'order' || currentQuiz.kind === 'match')) {
    barsEl.innerHTML = '<p class="small">جاوب: ' + (counts[0] || 0) + ' طالب' +
      (revealed ? ' — الإجابة الصح ظاهرة تحت في تفصيل الإجابات.' : ' — استنى الكشف عشان تشوف الترتيب الصح.') + '</p>';
    return;
  }
  const max = Math.max(1, ...counts);
  barsEl.innerHTML = '';

  counts.forEach((count, index) => {
    const row = document.createElement('div');
    row.className = 'bar-row';

    const label = document.createElement('div');
    label.className = 'bar-label';
    const isCorrect = revealed && correct === index;
    label.innerHTML = '<span>' + escapeHtml(labels[index] || ('خيار ' + (index + 1))) +
      (isCorrect ? ' (الإجابة الصحيحة)' : '') + '</span><span>' + arDigits(count) + '</span>';

    const track = document.createElement('div');
    track.className = 'bar-track';
    const fill = document.createElement('div');
    fill.className = 'bar-fill' + (isCorrect ? ' correct' : '');
    fill.style.width = Math.round((count / max) * 100) + '%';

    track.appendChild(fill);
    row.appendChild(label);
    row.appendChild(track);
    barsEl.appendChild(row);
  });

  answeredLine.textContent = totalAnswered === 0
    ? 'لم يجب أحد بعد.'
    : 'أجاب ' + arDigits(totalAnswered) + ' من ' + arDigits(students.filter((s) => s.connected).length) + ' طالبًا متصلًا.';
}

// ---------- الحضور ----------

// دخول ٤٠ طالب ورا بعض = ٤٠ رسالة حضور. بنجمعهم في رسمة واحدة
// (الرسمة نفسها ٣ms، بس ٤٠ رسمة ورا بعض بيعملوا layout thrash على موبايل ضعيف)
let attendanceRenderTimer = null;
let attendanceRenderedAt = 0;
function scheduleAttendanceRender() {
  const now = Date.now();
  // تغيير لوحده: رسم فورًا. دفعة تغييرات ورا بعض: رسمة واحدة في الآخر.
  if (now - attendanceRenderedAt > 120) {
    attendanceRenderedAt = now;
    renderAttendance();
    return;
  }
  if (attendanceRenderTimer) return;
  attendanceRenderTimer = setTimeout(() => {
    attendanceRenderTimer = null;
    attendanceRenderedAt = Date.now();
    renderAttendance();
  }, 120);
}

// عنوان التاب: «(٣) سبورة — الحصة جارية» عشان المعلم يلاقي التاب بين تابات كتير
let tabTitleBase = null;
function updateTabTitle(connectedCount, live) {
  if (tabTitleBase === null) tabTitleBase = document.title;
  if (!live) { document.title = tabTitleBase; return; }
  document.title = '(' + arDigits(connectedCount || 0) + ') سبورة — الحصة جارية';
}

function renderAttendance() {
  // عدد الطلاب على التبويب بأرقام عربية زي باقي الشاشة
  // صفر مايظهرش كرقم لوحده على التبويب: الشارة بتختفي لحد ما يبقى فيه طالب
  attendCount.hidden = students.length === 0;
  attendCount.textContent = String(students.length).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  const online = students.filter((s) => s.connected).length;
  const onlineLine = document.getElementById('onlineLine');
  if (onlineLine) onlineLine.textContent = 'المتصلون الآن: ' + toArabicDigits(online);
  renderOnlineChip();
  updateTabTitle(online, true);
  renderRaised();
  renderSignals();
  renderHomeworkWho();

  if (students.length === 0) {
    attendanceList.innerHTML = '<p class="small">لا يوجد طلاب بعد.</p>';
    return;
  }

  // مقارنة بحصص سابقة + تنبيه الغياب المتكرر
  const stats = archiveStats();
  const compareBox = document.getElementById('compareBox');
  if (compareBox) {
    if (stats.sessions) {
      compareBox.hidden = false;
      compareBox.textContent = 'مقارنة: متوسط حضور آخر ' + arCount(stats.sessions, AR_FORMS.lessons) + ' ' + arDigits(stats.average) +
        ' طالب — النهاردة ' + arCount(students.length, AR_FORMS.students) + '.';
    } else {
      compareBox.hidden = true;
    }
  }

  const absenceBox = document.getElementById('absenceBox');
  if (absenceBox) {
    if (stats.sessions >= 2) {
      // الطلاب اللي كانوا بيحضروا وغابوا آخر حصتين مسجلتين
      const lastTwo = stats.list.slice(-2);
      const regulars = [...stats.counts.entries()]
        .filter(([name]) => !lastTwo.some((entry) => (entry.students || []).includes(name)))
        .filter(([, count]) => count >= 1)
        .map(([name]) => name);
      if (regulars.length) {
        absenceBox.hidden = false;
        absenceBox.textContent = 'غياب متكرر: ' + regulars.join('، ');
      } else {
        absenceBox.hidden = true;
      }
    } else {
      absenceBox.hidden = true;
    }
  }

  attendanceList.innerHTML = '';
  students
    .slice()
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .forEach((student) => {
      const row = document.createElement('div');
      row.className = 'attendee';
      const time = new Date(student.joinedAt).toLocaleTimeString('ar-EG', {
        hour: '2-digit', minute: '2-digit'
      });
      const left = document.createElement('span');
      left.innerHTML = '<span class="dot ' + (student.connected ? 'on' : 'off') + '"></span>' +
        escapeHtml(student.name) + (student.muted ? ' (مكتوم)' : '');

      const right = document.createElement('span');
      right.className = 'small';
      const leave = student.leftAt
        ? ' — خرج ' + new Date(student.leftAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        : (student.connected ? '' : ' — خرج');
      const points = student.points || 0;
      const behavior = (student.behavior || []);
      const lastBehavior = behavior.length ? behavior[behavior.length - 1] : null;
      right.textContent = time + leave +
        (student.manual === 'absent' ? ' — غايب' : student.manual === 'present' ? ' — حاضر' : '') +
        ' — ' + arCount(points, AR_FORMS.points) +
        (stats.sessions ? ' · التزام ' + (stats.counts.get(student.name) || 0) + '/' + stats.sessions : '') +
        (lastBehavior ? (lastBehavior.kind === 'positive' ? ' · +' : ' · −') + (lastBehavior.note || '') : '');

      const actions = document.createElement('span');
      const roleBtn = document.createElement('button');
      roleBtn.className = 'tool-btn';
      roleBtn.textContent = student.role === 'listener' ? 'متحدث' : 'مستمع';
      roleBtn.addEventListener('click', () => send({
        type: 'set-role',
        id: student.id,
        role: student.role === 'listener' ? 'speaker' : 'listener'
      }));

      const presentBtn = document.createElement('button');
      presentBtn.className = 'tool-btn';
      presentBtn.textContent = student.manual === 'present' ? 'حاضر ✓' : 'حاضر';
      presentBtn.addEventListener('click', () => send({
        type: 'mark-attendance',
        id: student.id,
        status: student.manual === 'present' ? null : 'present'
      }));
      const absentBtn = document.createElement('button');
      absentBtn.className = 'tool-btn';
      absentBtn.textContent = student.manual === 'absent' ? 'غايب ✓' : 'غايب';
      absentBtn.style.marginRight = '6px';
      absentBtn.addEventListener('click', () => send({
        type: 'mark-attendance',
        id: student.id,
        status: student.manual === 'absent' ? null : 'absent'
      }));

      const muteBtn = document.createElement('button');
      muteBtn.className = 'tool-btn';
      muteBtn.textContent = student.muted ? 'فك الكتم' : 'كتم';
      muteBtn.addEventListener('click', () => send({ type: 'mute', id: student.id, muted: !student.muted }));
      const dmBtn = document.createElement('button');
      dmBtn.className = 'tool-btn';
      dmBtn.textContent = 'رسالة';
      dmBtn.style.marginRight = '6px';
      dmBtn.addEventListener('click', () => {
        const text = prompt('رسالة خاصة لـ ' + student.name + ':');
        if (text && text.trim()) {
          send({ type: 'dm', id: student.id, text: text.trim() });
          logSent('رسالة لـ ' + student.name + ': ' + text.trim());
        }
      });
      const behaviorBtn = document.createElement('button');
      behaviorBtn.className = 'tool-btn';
      behaviorBtn.textContent = 'ملاحظة';
      behaviorBtn.style.marginRight = '6px';
      behaviorBtn.addEventListener('click', () => {
        const note = prompt('ملاحظة على ' + student.name + ' (اكتب الملاحظة، أو s قبلها عشان سلبية):');
        if (!note || !note.trim()) return;
        const negative = note.trim().startsWith('s ');
        send({
          type: 'behavior',
          id: student.id,
          kind: negative ? 'negative' : 'positive',
          note: (negative ? note.trim().slice(2) : note.trim())
        });
      });

      // (476) ملاحظة سلوك بضغطة واحدة من غير كتابة
      const quickGood = document.createElement('button');
      quickGood.className = 'tool-btn';
      quickGood.textContent = 'سلوك +';
      quickGood.style.marginRight = '6px';
      quickGood.addEventListener('click', () => send({
        type: 'behavior',
        id: student.id,
        kind: 'positive',
        note: 'مشاركة كويسة'
      }));
      const quickBad = document.createElement('button');
      quickBad.className = 'tool-btn';
      quickBad.textContent = 'سلوك −';
      quickBad.style.marginRight = '6px';
      quickBad.addEventListener('click', () => send({
        type: 'behavior',
        id: student.id,
        kind: 'negative',
        note: 'تشويش'
      }));

      const kickBtn = document.createElement('button');
      kickBtn.className = 'tool-btn';
      kickBtn.textContent = 'طرد';
      kickBtn.style.marginRight = '6px';
      kickBtn.addEventListener('click', () => {
        if (confirm('طرد ' + student.name + ' من الغرفة؟')) send({ type: 'kick', id: student.id });
      });
      const clearInkBtn = document.createElement('button');
      clearInkBtn.className = 'tool-btn';
      clearInkBtn.textContent = 'امسح رسمه';
      clearInkBtn.addEventListener('click', () => {
        if (!confirm('تمسح كل رسم ' + student.name + ' من السبورة؟')) return;
        send({ type: 'clear-student-ink', id: student.id });
      });
      actions.appendChild(clearInkBtn);
      actions.appendChild(presentBtn);
      actions.appendChild(roleBtn);
      actions.appendChild(absentBtn);
      actions.appendChild(muteBtn);
      actions.appendChild(dmBtn);
      actions.appendChild(behaviorBtn);
      actions.appendChild(quickGood);
      actions.appendChild(quickBad);
      actions.appendChild(kickBtn);

      row.appendChild(left);
      row.appendChild(right);
      row.appendChild(actions);
      attendanceList.appendChild(row);
    });
}

// أسماء الطلاب المتصلين اللي لسه ما جاوبوش السؤال — عشان المعلم يعرف يستنى مين
function renderWaiting(names) {
  const box = document.getElementById('waitingLine');
  if (!box) return;
  const list = Array.isArray(names) ? names.filter(Boolean) : [];
  if (!list.length) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  box.textContent = 'لسه ما جاوبوش (' + arDigits(list.length) + '): ' + list.join('، ');
}

// ارتفاع الشريط العلوي بيتغيّر مع حجم الشاشة، وشريط الإشارات بيلزق تحته بالظبط
function syncTopbarHeight() {
  const topbar = document.querySelector('.topbar');
  if (!topbar) return;
  document.documentElement.style.setProperty('--topbar-h', Math.round(topbar.getBoundingClientRect().height) + 'px');
  const tabsRow = document.querySelector('.tabs-row');
  if (tabsRow) document.documentElement.style.setProperty('--tabs-h', Math.round(tabsRow.getBoundingClientRect().height) + 'px');
  // ارتفاع رأس الحصة الثابت (تبويبات + إجراءات + مؤقت) عشان السكرول ما يوقفش تحته
  const head = document.querySelector('.lesson-head');
  if (head) document.documentElement.style.setProperty('--head-h', Math.round(head.getBoundingClientRect().height) + 'px');
}
syncTopbarHeight();
window.addEventListener('resize', syncTopbarHeight);
window.addEventListener('load', syncTopbarHeight);
// رأس الحصة بيتغيّر ارتفاعه (إشارات بتظهر، مؤقت بيشتغل)، فبنقيسه كل ما يتغيّر
(function watchHeadHeight() {
  const head = document.querySelector('.lesson-head');
  if (!head || typeof ResizeObserver !== 'function') return;
  try {
    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--head-h', Math.round(head.getBoundingClientRect().height) + 'px');
    }).observe(head);
  } catch { /* تجاهل */ }
})();

// شريط إشارات الفصل في تبويب السبورة: أيادي مرفوعة + مش فاهم + بطّل الشرح
function renderSignals() {
  const bar = document.getElementById('signalsBar');
  if (!bar) return;
  const hands = students.filter((s) => s.handUp);
  const confused = students.filter((s) => s.signals && s.signals.confused);
  const slow = students.filter((s) => s.signals && s.signals.slow);
  const chips = [];
  hands.forEach((s) => chips.push({ cls: 'hand', id: s.id, text: '✋ ' + s.name }));
  confused.forEach((s) => chips.push({ cls: '', id: s.id, text: 'مش فاهم: ' + s.name }));
  slow.forEach((s) => chips.push({ cls: 'slow', id: s.id, text: 'بطّل الشرح: ' + s.name }));
  if (!chips.length) { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  // كل شريحة فيها الإجراء اللي المعلم محتاجه على طول: تسجيل حاضر أو كتم الصوت،
  // من غير ما يفتح تبويب الحضور ويدوّر على الاسم وسط الفصل.
  bar.innerHTML = chips.map((c) =>
    '<span class="signal-item ' + c.cls + '">' +
      '<button class="signal-chip ' + c.cls + '" data-clear="' + c.id + '" title="اضغط عشان تشيل الإشارة">' +
        escapeHtml(c.text) + ' ✕</button>' +
      '<button class="signal-act" data-present="' + c.id + '" title="سجّل حاضر">حاضر</button>' +
      '<button class="signal-act" data-mute="' + c.id + '" title="اكتم صوت الطالب">كتم</button>' +
    '</span>').join('');
}

// عدّاد إجابات السؤال الحالي: المعلم بيشوفه من أي تبويب بضغطة واحدة
function updateQuizChip(answered, total) {
  const chip = document.getElementById('quizChip');
  const done = document.getElementById('quizChipDone');
  const all = document.getElementById('quizChipAll');
  if (!chip || !done || !all) return;
  if (total == null) total = students.filter((s) => s.connected).length;
  done.textContent = arDigits(Math.max(0, Number(answered) || 0));
  all.textContent = arDigits(Math.max(0, Number(total) || 0));
  chip.hidden = false;
}
function hideQuizChip() {
  const chip = document.getElementById('quizChip');
  if (chip) chip.hidden = true;
}

// ---------- مين متصل دلوقتي (بيبان في أي تبويب) ----------
// الطالب اللي متصل بس ماعملش حاجة من مدة: هو اللي المعلم محتاج يعرفه
const QUIET_MS = 5 * 60 * 1000;
const quietLimit = () => Number(window.QUIET_MS_OVERRIDE) || QUIET_MS;
const quietMinutes = (student) => {
  const last = Number(student.lastActive || student.joinedAt || 0);
  if (!last) return 0;
  return Math.max(1, Math.floor((Date.now() - last) / 60000));
};
const isQuiet = (student) => student.connected && !student.handUp && (Date.now() - Number(student.lastActive || student.joinedAt || 0)) > quietLimit();

function renderOnlineChip() {
  const chip = document.getElementById('onlineChip');
  const count = document.getElementById('onlineCount');
  const list = document.getElementById('onlineList');
  if (!chip || !count || !list) return;
  const online = students.filter((s) => s.connected);
  const quiet = online.filter(isQuiet);
  chip.classList.toggle('has-quiet', quiet.length > 0);
  chip.title = quiet.length
    ? 'فيه ' + toArabicDigits(quiet.length) + ' طالب متصل وساكت — اضغط تشوف الأسماء'
    : 'اعرض أسماء المتصلين دلوقتي';
  // الكلمة تتبع العدد: ٠ «مفيش حد متصل» · ١ «١ متصل» · ٢-١٠ «متصلين» · ١١+ «متصل»
  const word = document.getElementById('onlineWord');
  const n = online.length;
  if (n === 0) {
    count.textContent = '';
    if (word) word.textContent = 'مفيش حد متصل';
  } else if (n === 1) {
    count.textContent = '١';
    if (word) word.textContent = ' متصل';
  } else if (n <= 10) {
    count.textContent = arDigits(n);
    if (word) word.textContent = ' متصلين';
  } else {
    count.textContent = arDigits(n);
    if (word) word.textContent = ' متصل';
  }
  if (list.hidden) return;
  if (!online.length) {
    list.innerHTML = '<p class="small" style="margin:0">مفيش حد متصل دلوقتي.</p>';
    return;
  }
  // بنبني بـ textContent عشان أسماء الطلاب ما تتنفذش كـ HTML
  list.innerHTML = '';
  // الساكتين الأول: دول اللي محتاجين نظرة
  const ordered = [...online].sort((a, b) => Number(isQuiet(b)) - Number(isQuiet(a)));
  ordered.forEach((student) => {
    const row = document.createElement('div');
    row.className = 'who';
    const name = document.createElement('span');
    name.textContent = student.name + (student.muted ? ' (مكتوم)' : '');
    const state = document.createElement('span');
    state.className = 'state';
    const marks = [];
    if (student.handUp) marks.push('✋ رافع إيده');
    if (student.signals && student.signals.confused) marks.push('مش فاهم');
    if (student.signals && student.signals.slow) marks.push('بطّل الشرح');
    const mins = quietMinutes(student);
    if (isQuiet(student)) {
      marks.push('ساكت من ' + arCount(mins, AR_FORMS.minutes));
      state.classList.add('quiet');
    }
    if (!marks.length) marks.push(student.answers ? 'شارك' : 'متصل');
    state.textContent = marks.join(' · ');
    row.appendChild(name);
    row.appendChild(state);
    if (isQuiet(student)) {
      const nudge = document.createElement('button');
      nudge.className = 'nudge';
      nudge.type = 'button';
      nudge.textContent = 'نبّه';
      nudge.title = 'ابعت له رسالة خاصة: متابع معانا؟';
      nudge.addEventListener('click', () => {
        send({ type: 'dm', id: student.id, text: 'متابع معانا؟ ابعت إشارة لو محتاج حاجة.' });
        nudge.textContent = 'اتبعت ✓';
        nudge.disabled = true;
      });
      row.appendChild(nudge);
    }
    list.appendChild(row);
  });
}

// كل ١٥ ثانية: عشان «ساكت من كام دقيقة» والشيب الكهرماني يظهروا من غير ما المعلم يعمل حاجة
setInterval(renderOnlineChip, 15000);

const quizChipEl = document.getElementById('quizChip');
if (quizChipEl) quizChipEl.addEventListener('click', () => {
  const tab = document.querySelector('.tab[data-panel="quizPanel"]');
  if (tab) tab.click();
});

document.getElementById('onlineChip').addEventListener('click', () => {
  const chip = document.getElementById('onlineChip');
  const list = document.getElementById('onlineList');
  const open = list.hidden;
  list.hidden = !open;
  chip.setAttribute('aria-expanded', String(open));
  if (open) renderOnlineChip();
});

// مين خلّص الواجب ومين لأ
function renderHomeworkWho() {
  const box = document.getElementById('homeworkWho');
  if (!box) return;
  const done = students.filter((s) => s.homeworkDone);
  if (!students.length) { box.textContent = ''; return; }
  const names = done.map((s) => s.name);
  box.innerHTML = '<strong>الواجب:</strong> خلّصه ' + done.length + ' من ' + students.length +
    (names.length ? ' — ' + escapeHtml(names.join('، ')) : '');
}

// الطلاب اللي رفعوا إيدهم
function renderRaised() {
  const box = document.getElementById('raisedBox');
  if (!box) return;
  const raised = students.filter((s) => s.handUp);
  if (raised.length === 0) { box.hidden = true; return; }
  box.hidden = false;
  box.textContent = 'أيادٍ مرفوعة: ' + raised.map((s) => s.name).join('، ');
}

// رسائل جاهزة + سجل الرسائل المرسلة
const sentMessages = [];

function logSent(text) {
  sentMessages.unshift(new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) + ' — ' + text);
  const box = document.getElementById('sentLog');
  if (box) box.innerHTML = sentMessages.slice(0, 5).map((m) => '<div>' + escapeHtml(m) + '</div>').join('');
}

document.getElementById('useTemplate').addEventListener('click', () => {
  const value = document.getElementById('templateSelect').value;
  if (!value) return;
  document.getElementById('announceText').value = value;
});

// إعلان للطلاب
document.getElementById('sendAnnounce').addEventListener('click', () => {
  const text = document.getElementById('announceText').value.trim();
  if (!text) return;
  send({ type: 'announce', text });
  logSent('إعلان: ' + text);
  showStatus('تم إرسال الإعلان للطلاب.');
});

document.getElementById('clearAnnounce').addEventListener('click', () => {
  document.getElementById('announceText').value = '';
  send({ type: 'announce', text: '' });
});

// اختيار طالب عشوائي للمشاركة الشفهية
document.getElementById('pickStudent').addEventListener('click', () => {
  const online = students.filter((s) => s.connected);
  if (online.length === 0) return alert('لا يوجد طلاب متصلون الآن.');
  const pick = online[Math.floor(Math.random() * online.length)];
  showStatus('الطالب المختار: ' + pick.name);
  alert('دور الطالب: ' + pick.name);
});

// كلمة سر الغرفة
document.getElementById('savePassword').addEventListener('click', () => {
  const value = document.getElementById('roomPassword').value.trim();
  send({ type: 'set-password', password: value });
  showStatus(value ? 'تم حفظ كلمة السر. الطلاب لازم يكتبوها.' : 'تم إلغاء كلمة السر.');
});

// سجل أحداث الغرفة
document.getElementById('showEvents').addEventListener('click', () => {
  send({ type: 'get-events' });
});

// سجل أحداث الغرفة + بحث جوه السجل (بند ٤٦٩)
let lastEvents = [];
let lastParticipation = [];

function renderEvents() {
  const box = document.getElementById('eventsBox');
  if (!box) return;
  const query = (document.getElementById('eventsSearch')?.value || '').trim();
  const list = query ? lastEvents.filter((e) => String(e.text || '').includes(query)) : lastEvents;
  box.hidden = false;
  box.innerHTML = '<strong>آخر الأحداث:</strong>' + (query ? ' (بحث: ' + escapeHtml(query) + ')' : '') + '<br>' +
    (list.length
      ? list.map((e) => new Date(e.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) + ' — ' + escapeHtml(e.text)).join('<br>')
      : 'مفيش نتايج للبحث ده.');
}

document.getElementById('eventsSearch').addEventListener('input', renderEvents);

// سجل محاولات الدخول
document.getElementById('showAttempts').addEventListener('click', () => {
  send({ type: 'get-attempts' });
});

// قفل الدخول بعد بدء الحصة
// طرد كل الطلاب بضغطة
document.getElementById('kickAll').addEventListener('click', () => {
  if (!students.length) return alert('مفيش طلاب في الغرفة دلوقتي.');
  if (!confirm('تطرد كل الطلاب (' + arDigits(students.length) + ') من الغرفة؟')) return;
  send({ type: 'kick-all' });
});

// حصة جديدة بنفس الكود: بنفضّي السبورة والكويز والنقاط
document.getElementById('newLesson').addEventListener('click', () => {
  if (!confirm('تبدأ حصة جديدة بنفس الكود؟ السبورة والكويز والنقاط هيتفضّوا والطلاب هيفضلوا موجودين.')) return;
  send({ type: 'reset-lesson' });
  showStatus('حصة جديدة بنفس الكود.');
});

document.getElementById('closeRoom').addEventListener('change', (event) => {
  send({ type: 'close-room', closed: event.target.checked });
  // الحصة خلصت: عنوان التاب يرجع عادي
  updateTabTitle(0, !event.target.checked);
  showStatus(event.target.checked ? 'الدخول مقفول: الطلاب الجدد مايقدروش يدخلوا.' : 'الدخول مفتوح من جديد.');
});

// حفظ ملاحظات الحصة
document.getElementById('saveNotes').addEventListener('click', () => {
  send({ type: 'save-notes', text: document.getElementById('teacherNotes').value });
  showStatus('تم حفظ ملاحظات الحصة.');
});

// طباعة كشف الحضور على ورقة A4
document.getElementById('printAttendance').addEventListener('click', () => {
  const rows = students
    .slice()
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((s, i) => '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(s.name) + '</td><td>' +
      new Date(s.joinedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) + '</td><td>' +
      (s.leftAt ? new Date(s.leftAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '') + '</td><td>' +
      (s.manual === 'present' ? 'حاضر' : s.manual === 'absent' ? 'غايب' : (s.connected ? 'متصل' : 'خرج')) + '</td></tr>'
    ).join('');

  const win = window.open('', '_blank');
  if (!win) return alert('المتصفح منع فتح نافذة الطباعة.');
  win.document.write('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<title>كشف حضور — ' + code + '</title><style>' +
    'body{font-family:"Segoe UI",Tahoma,sans-serif;padding:24px;color:#111}' +
    'h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:16px}' +
    'th,td{border:1px solid #333;padding:8px;font-size:14px;text-align:right}' +
    'th{background:#eee}.sign{margin-top:40px;display:flex;justify-content:space-between}' +
    '@media print{@page{size:A4;margin:16mm}}' +
    '</style></head><body>' +
    '<h1>كشف حضور — سبورة</h1>' +
    '<div>كود الغرفة: ' + code + ' — التاريخ: ' + new Date().toLocaleString('ar-EG') + '</div>' +
    '<table><thead><tr><th>#</th><th>الاسم</th><th>الدخول</th><th>الخروج</th><th>الحالة</th></tr></thead><tbody>' +
    rows + '</tbody></table>' +
    '<div class="sign"><span>توقيع المعلم: ..............................</span><span>عدد الطلاب: ' + students.length + '</span></div>' +
    '</body></html>');
  win.document.close();
  win.focus();
  win.print();
});

// تصدير كل بيانات الغرفة كملف JSON
document.getElementById('exportRoom').addEventListener('click', () => {
  send({ type: 'export-room' });
});

// ملخص الحصة كنص جاهز للنسخ (حضور + نتائج الأسئلة)
document.getElementById('copySummary').addEventListener('click', async () => {
  const lines = [];
  lines.push('ملخص حصة سبورة — كود ' + code);
  lines.push('التاريخ: ' + new Date().toLocaleString('ar-EG'));
  lines.push('عدد الطلاب: ' + students.length + ' (متصل الآن: ' + students.filter((s) => s.connected).length + ')');
  lines.push('');
  lines.push('الحضور:');
  students.slice().sort((a, b) => a.joinedAt - b.joinedAt).forEach((s, i) => {
    lines.push((i + 1) + '. ' + s.name + ' — ' + new Date(s.joinedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }));
  });
  if (lastHistory && lastHistory.length) {
    lines.push('');
    lines.push('الأسئلة:');
    lastHistory.forEach((q, i) => {
      const percent = q.answered ? Math.round((q.correctCount / q.answered) * 100) : 0;
      lines.push((i + 1) + '. ' + q.text + ' — ' + percent + '٪ صح من ' + q.answered);
    });
  }
  const text = lines.join('\n');
  window.__lastSummary = text; // للاختبار الآلي
  try {
    await navigator.clipboard.writeText(text);
    showStatus('تم نسخ ملخص الحصة.');
  } catch {
    prompt('انسخ ملخص الحصة:', text);
  }
});

document.getElementById('exportCsv').addEventListener('click', () => {
  if (students.length === 0) return alert('لا يوجد طلاب لتصديرهم.');

  const rows = [['الاسم', 'وقت الدخول', 'وقت الخروج', 'الحالة', 'تعليم المعلم']];
  students
    .slice()
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .forEach((s) => {
      rows.push([
        s.name,
        new Date(s.joinedAt).toLocaleString('ar-EG'),
        s.leftAt ? new Date(s.leftAt).toLocaleString('ar-EG') : '',
        s.connected ? 'متصل' : 'خرج',
        s.manual === 'present' ? 'حاضر' : s.manual === 'absent' ? 'غايب' : ''
      ]);
    });

  const csv = rows
    .map((row) => row.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(','))
    .join('\n');

  // BOM حتى تظهر العربية بشكل صحيح في إكسل
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'saboora-attendance-' + code + '.csv';
  link.click();
  URL.revokeObjectURL(link.href);
});

// ---------- نسخ الرابط والكود ----------

function studentUrl() {
  return location.origin + '/student.html?code=' + encodeURIComponent(code);
}

// الرابط بيتقسم عند الشرطة بس، عشان اسم الملف والكود مايتقطعوش في النص
function renderStudentLink() {
  studentLinkEl.textContent = '';
  const head = document.createElement('span');
  head.className = 'origin';
  head.textContent = location.origin + '/';
  const tail = document.createElement('span');
  tail.className = 'file-part';
  tail.textContent = 'student.html?code=' + encodeURIComponent(code);
  studentLinkEl.appendChild(head);
  studentLinkEl.appendChild(document.createElement('wbr'));
  studentLinkEl.appendChild(tail);
}

// الرابط نفسه: ضغطة واحدة تنسخه (المعلم بيقراه أو يبعته على طول)
async function copyStudentLink() {
  try {
    await navigator.clipboard.writeText(studentUrl());
    showStatus('تم نسخ رابط الطالب.');
  } catch {
    prompt('انسخ الرابط:', studentUrl());
  }
}
studentLinkEl.addEventListener('click', copyStudentLink);
studentLinkEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copyStudentLink(); }
});

document.getElementById('copyLink').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(studentUrl());
    showStatus('تم نسخ رابط الطالب.');
  } catch {
    prompt('انسخ الرابط:', studentUrl());
  }
});

// مشاركة رابط الغرفة على واتساب (رابط جاهز، المعلم هو اللي بيبعته)
document.getElementById('shareWhatsapp').addEventListener('click', () => {
  const text = 'انضم لحصة سبورة: ' + studentUrl() + ' — كود الغرفة: ' + code;
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
});

document.getElementById('copyCode').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(code);
    showStatus('تم نسخ الكود.');
  } catch {
    prompt('الكود:', code);
  }
});

// ---------- الاتصال بالخادم ----------

// (التعريف بقى فوق مع socket — شوف التعليق هناك)

// ---------- مشاركة الشاشة (بند ٩) ----------
// من غير أي مكتبة: المتصفح بياخد الشاشة بـ getDisplayMedia، والصورة بتمشي
// مباشرة من جهاز المعلم لجهاز كل طالب (WebRTC)، والسيرفر بيمرّر العرض والجواب بس.
let shareStream = null;
const sharePeers = new Map();   // معرّف الطالب → RTCPeerConnection

// العناصر دي تحت سكربت الصفحة، فبنجيبها وقت الاستخدام مش وقت التحميل
const shareBtn = document.getElementById('shareScreen');
const sharePreviewBox = () => document.getElementById('sharePreviewBox');
const sharePreview = () => document.getElementById('sharePreview');

function rtcConfig() {
  // سيرفر STUN مجاني عشان الأجهزة تعرف توصل لبعض من ورا الراوتر
  return { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
}

async function offerTo(studentId) {
  if (!shareStream || sharePeers.has(studentId)) return;
  const pc = new RTCPeerConnection(rtcConfig());
  sharePeers.set(studentId, pc);
  shareStream.getTracks().forEach((track) => pc.addTrack(track, shareStream));
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      send({ type: 'rtc-ice', to: studentId, candidate: event.candidate });
    }
  };
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
      sharePeers.delete(studentId);
    }
  };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  send({ type: 'rtc-offer', to: studentId, sdp: offer.sdp });
}

async function startShare() {
  const isPhone = window.matchMedia('(max-width: 700px)').matches;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    // على الموبايل مفيش مشاركة شاشة أصلًا، فبنقول للمعلم البديل بدل رسالة مبهمة
    showStatus(isPhone
      ? 'مشاركة الشاشة مش متاحة على الموبايل. ارفع صورة أو ملف على السبورة بدل منها.'
      : 'المتصفح ده مش بيدعم مشاركة الشاشة. جرّب كروم على لابتوب.');
    return;
  }
  try {
    shareStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  } catch (err) {
    showStatus(err && err.name === 'NotAllowedError'
      ? 'مشاركة الشاشة اتلغت.'
      : (isPhone ? 'المتصفح على الموبايل مش سامح بمشاركة الشاشة. ارفع صورة أو ملف على السبورة بدل منها.' : 'مشاركة الشاشة مش شغالة على المتصفح ده. جرّب كروم على لابتوب.'));
    return;
  }
  // لو المعلم قفل المشاركة من شريط المتصفح
  shareStream.getVideoTracks().forEach((track) => {
    track.addEventListener('ended', () => stopShare());
  });
  const preview = sharePreview();
  if (preview) preview.srcObject = shareStream;
  const box = sharePreviewBox();
  if (box) box.hidden = false;
  shareBtn.textContent = 'إيقاف مشاركة الشاشة';
  shareBtn.setAttribute('aria-pressed', 'true');
  students.filter((st) => st.connected).forEach((st) => offerTo(st.id));
  showStatus('شاشتك بتظهر للطلاب دلوقتي.');
}

function stopShare(silent) {
  if (!shareStream) return;
  shareStream.getTracks().forEach((track) => track.stop());
  shareStream = null;
  sharePeers.forEach((pc) => pc.close());
  sharePeers.clear();
  const preview = sharePreview();
  if (preview) preview.srcObject = null;
  const box = sharePreviewBox();
  if (box) box.hidden = true;
  shareBtn.textContent = 'مشاركة شاشتي';
  shareBtn.setAttribute('aria-pressed', 'false');
  if (!silent) {
    send({ type: 'rtc-stop' });
    showStatus('مشاركة الشاشة وقفت.');
  }
}

if (shareBtn) {
  shareBtn.addEventListener('click', () => {
    if (shareStream) stopShare();
    else startShare();
  });
}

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

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(protocol + '//' + location.host + '/ws');

  socket.addEventListener('open', () => {
    setTimeout(flushOutbox, 50);   // بعد ما رسالة join تتبعت
    // معرّف ثابت للمعلم على الجهاز: نفس الجهاز يعمل تحديث للصفحة عادي،
    // وجهاز تاني بياخد رسالة إن الغرفة مفتوحة عند معلم تاني
    let teacherId = localStorage.getItem('teacherId');
    if (!teacherId) {
      teacherId = 't' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('teacherId', teacherId);
    }
    send({ type: 'join', role: 'teacher', code, teacherId });
    errorBox.hidden = true;
    startPingWatch('connBadge');
  });

  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);

    // نرمي أي رسالة سبورة قديمة وصلت متأخرة
    if (typeof msg.seq === 'number' && !board.acceptSeq(msg.seq)) return;

    switch (msg.type) {
      case 'joined':
        codeChip.textContent = msg.code;
        renderStudentLink();
        break;

      case 'lesson-schedule':
        lessonStartAt = Number(msg.at) || 0;
        if (lessonStartAt) checkLessonReminder();
        break;

      // باقي عناصر السبورة بتوصل على دفعات (بند ٢٩٩)
      case 'strokes-chunk':
        if (Array.isArray(msg.strokes) && msg.strokes.length) {
          board.setStrokes([...board.items, ...msg.strokes]);
        }
        break;

      case 'state':
        hideWaiting();
        // مؤقت الحصة: لو الغرفة فيها وقت نهاية معروف، نستخدمه هو
        if (typeof msg.lessonEnd === 'number' && msg.lessonEnd > 0) {
          lessonEndServer = msg.lessonEnd;
          lessonStartServer = msg.lessonStart || 0;
          warnedFive = warnWindowMs() > 0 && (msg.lessonEnd - Date.now()) <= warnWindowMs();
          if (!lessonTimerId) lessonTimerId = setInterval(renderLessonClock, 1000);
          renderLessonClock();
        }
        // مهمة مؤقتة شغالة: تفضل ظاهرة لو المعلم عمل تحديث للصفحة
        renderTask(msg.task ? { text: msg.task.text, endsAt: msg.task.endsAt } : null);
        // لو الغرفة رجعت فاضية بعد إعادة تشغيل السيرفر، نعرض استرجاع النسخة المحفوظة
        if (window.checkSnapshotAfterState) setTimeout(() => window.checkSnapshotAfterState(msg), 400);
        if (msg.participation) lastParticipation = msg.participation;
        if (msg.title) document.getElementById('roomTitle').value = msg.title;
        if (msg.accent) document.getElementById('roomAccent').value = msg.accent;
        codeChip.textContent = msg.code;
        if (typeof msg.announcement === 'string') document.getElementById('announceText').value = msg.announcement;
        if (typeof msg.closed === 'boolean') document.getElementById('closeRoom').checked = msg.closed;
        if (typeof msg.notes === 'string') document.getElementById('teacherNotes').value = msg.notes;
        // لو الغرفة اتفتحت من الأرشيف، ملاحظات الحصة القديمة هي اللي تظهر
        if (window.__prefillNotes) {
          document.getElementById('teacherNotes').value = window.__prefillNotes;
          window.__prefillNotes = null;
        }
        board.setStrokes(msg.strokes || []);
        board.setGrid(Boolean(msg.grid));
        board.setLocked(Boolean(msg.locked));
        document.getElementById('gridToggle').checked = Boolean(msg.grid);
        document.getElementById('lockToggle').checked = Boolean(msg.locked);
        document.getElementById('allowDraw').checked = Boolean(msg.allowStudentDraw);
        students = msg.students || [];
        renderAttendance();
        if (msg.leaderboard) renderLeaderboard(msg.leaderboard);
        if (msg.history) { lastHistory = msg.history; renderHistory(msg.history); }
        if (msg.quiz) {
          currentQuiz = { text: msg.quiz.text, options: msg.quiz.options, kind: msg.quiz.kind || 'mcq' };
          qText.value = msg.quiz.text;
          [...document.querySelectorAll('.opt')].forEach((input, i) => {
            input.value = msg.quiz.options[i] || '';
          });
          liveResults.hidden = false;
          startQuizBtn.disabled = true;
          revealBtn.disabled = msg.quiz.revealed;
          endQuizBtn.disabled = false;
          renderResults(msg.quiz.counts, msg.quiz.answered, msg.quiz.revealed, msg.quiz.correct);
        }
        break;

      case 'tasks':
        renderTasksProgress(msg.tasks);
        if (!document.getElementById('tasksText').value.trim()) {
          document.getElementById('tasksText').value = (msg.tasks || []).map((t) => t.text).join('\n');
        }
        break;

      case 'coverage':
        renderCoverage(msg);
        break;

      case 'lesson-timer':
        lessonEndServer = msg.endsAt || 0;
        lessonStartServer = msg.startedAt || 0;
        warnedFive = warnWindowMs() > 0 && (lessonEndServer - Date.now()) <= warnWindowMs();
        if (!lessonTimerId) lessonTimerId = setInterval(renderLessonClock, 1000);
        renderLessonClock();
        break;

      case 'task-start':
        renderTask({ text: msg.text, endsAt: msg.endsAt });
        break;

      case 'task-end':
        renderTask(null);
        break;

      case 'understanding-count': {
        const box = document.getElementById('understandingBox');
        if (box) {
          const total = (msg.yes || 0) + (msg.no || 0);
          const pct = total ? Math.round((msg.yes / total) * 100) : 0;
          box.hidden = false;
          box.textContent = 'هل وصلت الفكرة؟ نعم: ' + (msg.yes || 0) + ' · لا: ' + (msg.no || 0) +
            (total ? ' — نسبة الفهم ' + arDigits(pct) + '٪' : ' — لسه محدش جاوب');
        }
        break;
      }

      case 'team-scores':
        renderTeamScores(msg.round);
        break;

      case 'rtc-answer': {
        const pc = sharePeers.get(msg.from);
        if (pc && msg.sdp) pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).catch(() => {});
        break;
      }

      case 'rtc-ice': {
        const pc = sharePeers.get(msg.from);
        if (pc && msg.candidate) pc.addIceCandidate(msg.candidate).catch(() => {});
        break;
      }

      case 'lesson-reset-done':
        if (typeof board !== 'undefined' && board.setStrokes) board.setStrokes([]);
        lastHistory = [];
        lastDetail = [];
        lastBoard = [];
        lastQuizDetail = [];
        currentQuiz = null;
        window.__lessonStartedAt = 0;
        document.getElementById('homeworkText').value = '';
        document.getElementById('teacherNotes').value = '';
        document.getElementById('announceText').value = '';
        document.body.classList.remove('lesson-live');
        const startBtn = document.getElementById('startLessonBtn');
        if (startBtn) startBtn.textContent = 'ابدأ الحصة ▶';
        const steps = document.getElementById('startLessonSteps');
        if (steps) steps.hidden = true;
        showStatus('حصة جديدة جاهزة بنفس الكود.');
        break;

      case 'presence':
        students = msg.students || [];
        if (msg.participation) lastParticipation = msg.participation;
        // لو طالب دخل والشرح شغال، بنبعتله الشاشة على طول
        if (shareStream) students.filter((st) => st.connected).forEach((st) => offerTo(st.id));
        scheduleAttendanceRender();
        if (msg.leaderboard) renderLeaderboard(msg.leaderboard);
        if (msg.history) renderHistory(msg.history);
        break;

      case 'password-set':
        showStatus(msg.hasPassword ? 'الغرفة بقت بكلمة سر.' : 'كلمة السر اتلغت.');
        break;

      case 'notes-saved':
        showStatus('تم حفظ الملاحظات على الخادم.');
        break;

      case 'room-export': {
        // نبلّغ زر النسخة الاحتياطية بالبيانات اللي جت من السيرفر
        window.dispatchEvent(new CustomEvent('saboora-room-export', { detail: msg.data }));
        const blob = new Blob([JSON.stringify(msg.data, null, 2)], { type: 'application/json;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'saboora-room-' + code + '.json';
        link.click();
        URL.revokeObjectURL(link.href);
        showStatus('تم تصدير بيانات الغرفة.');
        break;
      }

      case 'anon-question': {
        // سؤال مجهول من طالب (بند ٤٦٥): بيظهر كإشعار للمعلم من غير اسم
        const box = document.getElementById('anonBox');
        if (box) {
          box.hidden = false;
          const line = document.createElement('div');
          line.className = 'small';
          line.textContent = new Date(msg.at || Date.now()).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) +
            ' — سؤال مجهول: ' + (msg.text || '');
          box.appendChild(line);
        }
        showStatus('سؤال مجهول من طالب: ' + (msg.text || ''));
        break;
      }

      case 'events': {
        lastEvents = msg.list || [];
        renderEvents();
        break;
      }

      case 'attempts': {
        const box = document.getElementById('attemptsBox');
        if (!msg.list || !msg.list.length) {
          box.hidden = false;
          box.textContent = 'لا توجد محاولات دخول بكود غلط.';
        } else {
          box.hidden = false;
          box.innerHTML = '<strong>محاولات دخول بكود غلط:</strong><br>' + msg.list.map((a) =>
            escapeHtml(a.code) + ' — ' + new Date(a.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
          ).join('<br>');
        }
        break;
      }

      case 'room-closed':
        document.getElementById('closeRoom').checked = Boolean(msg.closed);
        break;

      // (480) مؤشر «بيجاوب دلوقتي»
      case 'answering': showAnswering(msg.name); break;

      // (498) جودة اتصال الطلاب
      case 'quality': renderQuality(msg.list); break;

      case 'toast':
        showStatus(msg.text);
        break;

      case 'signal':
        showStatus(msg.kind === 'slow'
          ? msg.name + ' بيطلب شرح أبطأ'
          : msg.name + ' مش فاهم');
        break;

      case 'raise':
        if (msg.up) showStatus(msg.name + ' رفع إيده');
        break;

      // ---- السبورة من الطلاب ----
      case 'draw-start': board.remoteStart(msg.stroke); break;
      case 'draw-move': board.remoteMove(msg.id, msg.points); break;
      case 'draw-end': board.remoteEnd(msg.id); break;
      case 'item-add': board.addItem(msg.item); break;
      case 'item-delete': board.removeItem(msg.id); break;
      case 'stroke-replace': board.replaceStroke(msg.id, msg.points); break;
      case 'waiting-mode':
        document.getElementById('waitingToggle').checked = Boolean(msg.on);
        renderPending(msg.list || []);
        break;
      case 'pending-list':
        renderPending(msg.list || []);
        break;
      case 'room-brand-saved':
        document.getElementById('brandSaved').hidden = false;
        break;
      case 'tamper-alert':
        showStatus('تنبيه: ' + msg.name + ' بيحاول يبعت أوامر معلم (' + arCount(msg.count, { one: 'مرة واحدة', two: 'مرتين', few: 'مرات', many: 'مرة' }) + ').');
        break;

      case 'join-failures':
        // طالب فشل يدخل ٣ مرات: ننبّه المعلم باسمه
        showStatus('طالب اسمه «' + msg.name + '» فشل يدخل ' + arCount(msg.count, { one: 'مرة واحدة', two: 'مرتين', few: 'مرات', many: 'مرة' }) + ' (' + msg.reason + ').');
        break;
      case 'room-old':
        const span = msg.hours >= 1 ? arCount(msg.hours, AR_FORMS.hours) : arCount(msg.minutes, AR_FORMS.minutes);
        errorBox.textContent = 'الغرفة فاضلة مفتوحة من ' + span + '. اقفل الحصة وافتح غرفة جديدة.';
        errorBox.hidden = false;
        break;
      case 'pong': showLatency(Date.now() - Number(msg.t || 0)); break;
      case 'pages':
        renderPagesAsImages(msg.pages || [], (images) => {
          const body = '<h1>سبورة الغرفة ' + code + '</h1>'
            + '<p>التاريخ: ' + new Date().toLocaleString('ar-EG') + ' — عدد الصفحات: ' + images.length + '</p>'
            + images.map((src, i) => '<h2>صفحة ' + (i + 1) + '</h2><img src="' + src + '" alt="صفحة ' + (i + 1) + '">').join('');
          printHtml('سبورة ' + code, body);
        });
        break;
      case 'page':
        pageIndex = msg.index;
        pageCount = msg.count;
        board.setStrokes(msg.strokes);
        renderPageLabel();
        break;
      case 'chat': renderChat(msg); break;
      case 'cursor': board.setRemoteCursor(msg.name, msg.x, msg.y, msg.laser); break;
      case 'spotlight':
        board.setSpotlight({ on: msg.on, x: msg.x, y: msg.y, radius: msg.radius });
        break;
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

      case 'board-clear-author':
        board.items = (board.items || []).filter((item) => item.author !== msg.id);
        board.redraw();
        renderDrawers();
        break;

      case 'board-flags':
        board.setGrid(Boolean(msg.grid));
        board.setLocked(Boolean(msg.locked));
        if (msg.gridSize) board.setGridSize(Number(msg.gridSize));
        document.getElementById('gridToggle').checked = Boolean(msg.grid);
        document.getElementById('lockToggle').checked = Boolean(msg.locked);
        if (msg.gridSize) document.getElementById('gridSizeSelect').value = String(msg.gridSize);
        break;
      case 'clear': board.clear(); break;
      case 'redraw': board.setStrokes(msg.strokes); break;

      // ---- الكويز ----
      case 'quiz-start':
        currentQuiz = { text: msg.text, options: msg.options, kind: msg.kind || 'mcq', order: msg.order || null };
        lastQuiz = currentQuiz;
        startTimer(msg.endsAt);
        qText.value = msg.text;
        [...document.querySelectorAll('.opt')].forEach((input, i) => {
          input.value = msg.options[i] || '';
        });
        liveResults.hidden = false;
        barsEl.innerHTML = '';
        answeredLine.textContent = 'لم يجب أحد بعد.';
        break;

      case 'join-token':
        renderTempLink(msg.token, msg.expiresAt);
        break;

      case 'quiz-counts':
        updateQuizChip(msg.answered, students.filter((s) => s.connected).length);
        renderWaiting(msg.waiting);
        renderResults(msg.counts, msg.answered, false, null);
        if (msg.teamRound) renderTeamScores(msg.teamRound);
        renderLastThree(msg.history);
        if (msg.leaderboard) { lastBoard = msg.leaderboard; renderReport(msg.leaderboard, msg.history); }
        if (msg.detail) { lastDetail = msg.detail; renderDetail(msg.detail); renderWordCloud(msg.detail); }
        if (msg.leaderboard) renderLeaderboard(msg.leaderboard);
        if (msg.history) renderHistory(msg.history);
        break;

      case 'quiz-reveal':
        clearInterval(quizTimer);
        document.getElementById('retryWrong').hidden = !(lastDetail.some((d) => d.correct === false));
        renderResults(msg.counts, msg.counts.reduce((a, b) => a + b, 0), true, msg.correct);
        // نسبة الفصل اللي جاوبت صح
        const rightCount = msg.counts[msg.correct] || 0;
        const classSize = msg.classSize || msg.counts.reduce((a, b) => a + b, 0);
        const pctBox = document.getElementById('classPct');
        const pct = classSize ? Math.round((rightCount / classSize) * 100) : 0;
        if (pctBox && classSize) {
          pctBox.hidden = false;
          pctBox.textContent = 'نسبة الفصل اللي جاوب صح: ' + arDigits(pct) +
            '٪ (' + arDigits(rightCount) + ' من ' + arCount(classSize, AR_FORMS.students) + ').';
        }

        // بند ٤٣٤: تنبيه لو النسبة قلت عن ٥٠٪
        const alertBox = document.getElementById('lowScoreAlert');
        if (alertBox) {
          alertBox.hidden = !(classSize >= 3 && pct < 50);
          alertBox.textContent = alertBox.hidden ? '' :
            'أقل من نص الفصل جاوب صح (' + arDigits(pct) + '٪). جرّب تعيد الشرح أو ابعت السؤال واجب.';
        }
        // بند ٤٣٦: زرار الواجب من السؤال ده
        const hwBtn = document.getElementById('homeworkFromQuiz');
        if (hwBtn) hwBtn.hidden = false;
        // بند ٤٣٥: لو الصفحة اللي فيها السؤال مش ظاهرة، نقترح الرجوع لها
        const backBtn = document.getElementById('backToExplain');
        if (backBtn) {
          const page = typeof msg.pageIndex === 'number' ? msg.pageIndex : null;
          const current = typeof pageIndex === 'number' ? pageIndex : 0;
          backBtn.hidden = !(page !== null && page !== current);
          backBtn.dataset.page = String(page);
          backBtn.textContent = 'روح لصفحة الشرح (صفحة ' + ((page || 0) + 1) + ')';
        }
        break;

      case 'quiz-end':
        hideQuizChip();
        resetQuizUI();
        break;

      case 'error':
        if (msg.message === 'room_not_found') {
          showError('هذه الغرفة لم تعد موجودة. أنشئ غرفة جديدة من الصفحة الرئيسية.');
        }
        if (msg.message === 'teacher_taken') {
          showError('الغرفة دي مفتوحة عند معلم تاني على جهاز آخر. اقفلها هناك أو افتح غرفة جديدة.');
        }
        break;
    }
  });

  socket.addEventListener('close', () => {
    showStatus('انقطع الاتصال… نحاول إعادة الاتصال.');
    setTimeout(connect, 2000);
  });
}

// نخفي شاشة الانتظار أول ما الحالة توصل
function hideWaiting() {
  const overlay = document.getElementById('waitingOverlay');
  if (overlay) overlay.hidden = true;
}

// لو السيرفر ماردش: ندي المعلم زرار حقيقي بدل شاشة واقفة، وبعدها نفتح الصفحة على أي حال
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

  // من أول ثانية: نقول للمعلم إن أول فتح بعد فترة سكون بياخد لحد دقيقة
  if (hint) {
    hint.textContent = 'بنجهّز الغرفة. أول فتح بعد فترة سكون بياخد لحد دقيقة — سيب الصفحة مفتوحة وهتدخل لوحدها.';
  }

  // بعد ١٢ ثانية: زرار «جرّب تاني» + توضيح
  setTimeout(() => {
    if (overlay.hidden) return;
    if (hint) hint.textContent = 'لسه بنجهّز الغرفة (السيرفر بيصحى). هتدخل لوحدها أول ما يرد — أو اضغط «جرّب تاني».';
    addRetry('جرّب تاني');
  }, 12000);

  // كل ٤ ثواني بنسأل السيرفر: أول ما يرد، الصفحة بتكمل لوحدها من غير ما المعلم يعمل حاجة
  const poll = setInterval(async () => {
    if (overlay.hidden) { clearInterval(poll); return; }
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        clearInterval(poll);
        if (!overlay.hidden) location.reload();
      }
    } catch { /* السيرفر لسه نايم */ }
  }, 4000);

  // بعد ٣٠ ثانية: نقفل الشاشة عشان الصفحة تبقى قابلة للاستخدام، ونحط شريط تنبيه
  setTimeout(() => {
    if (overlay.hidden) return;
    overlay.hidden = true;
    const bar = document.createElement('div');
    bar.className = 'notice warn';
    bar.id = 'offlineBar';
    bar.style.margin = '8px';
    bar.innerHTML = 'مفيش اتصال بالسيرفر — الصفحة مفتوحة بس التزامن واقف. ' +
      '<button class="btn ghost" style="width:auto;margin-inline-start:8px" onclick="location.reload()">حدّث الصفحة</button>';
    const main = document.querySelector('main') || document.body;
    main.prepend(bar);
  }, 30000);
})();

// دالة صغيرة لحماية النصوص قبل إضافتها إلى الصفحة
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

loadPenSettings();

if (!code) {
  showError('لا يوجد كود في الرابط. أنشئ غرفة جديدة من الصفحة الرئيسية.');
  // شاشة الانتظار كانت بتفضل واقفة للأبد لو الرابط من غير كود، فبنستبدلها بزرار حقيقي
  (function noCodeCard() {
    const overlay = document.getElementById('waitingOverlay');
    if (!overlay) return;
    overlay.hidden = false;
    const card = overlay.querySelector('.card');
    if (!card) return;
    card.innerHTML = '<h2>مفيش كود غرفة في الرابط</h2>' +
      '<p class="hint">لو جيت من رابط قديم، الكود بيكون ناقص. اضغط تحت وهنفتحلك غرفة جديدة على طول.</p>' +
      '<button class="btn ok" id="makeRoomNow" style="font-size:17px;min-height:52px">افتح غرفة جديدة</button>' +
      '<div class="notice error" id="makeRoomError" hidden></div>';
    const btn = card.querySelector('#makeRoomNow');
    const err = card.querySelector('#makeRoomError');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'بنجهّز الغرفة…';
      err.hidden = true;
      try {
        const response = await fetch('/api/rooms', { method: 'POST' });
        const data = await response.json();
        if (!data.code) throw new Error('no code');
        location.href = '/teacher.html?code=' + encodeURIComponent(data.code);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'جرّب تاني';
        err.hidden = false;
        err.textContent = 'مقدرناش نفتح غرفة. اتأكد من الاتصال وجرّب تاني.';
      }
    });
  })();
} else {
  codeChip.textContent = code;
  renderStudentLink();
  connect();
}

// ======================================================================
// دفعة ٥٠١+: أدوات زيادة على السبورة والكويز
// كل حاجة هنا بتشتغل من غير سيرفر زيادة إلا لو مكتوب غير كده
// ======================================================================

// ---------- (461) إحصاءات الحصة ----------
function sessionStats() {
  const names = new Set();
  const questions = lastHistory.length;
  let answers = 0;
  let seconds = 0;
  let timed = 0;
  const perStudent = new Map();
  for (const q of lastHistory) {
    answers += q.answered || 0;
  }
  for (const row of lastQuizDetail) {
    if (!row || !row.name) continue;
    perStudent.set(row.name, (perStudent.get(row.name) || 0) + 1);
    if (typeof row.seconds === 'number') { seconds += row.seconds; timed += 1; }
  }
  for (const s of students) names.add(s.name);
  const avgSeconds = timed ? Math.round(seconds / timed) : 0;
  const busiest = [...perStudent.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    studentCount: names.size,
    questions,
    answers,
    avgSeconds,
    perStudent: [...perStudent.entries()],
    busiest: busiest ? busiest[0] : ''
  };
}

function renderSessionStats() {
  const box = document.getElementById('sessionStatsBox');
  if (!box) return;
  const st = sessionStats();
  if (!st.studentCount && !st.questions) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = '<strong>إحصاءات الحصة</strong><br>' +
    'الطلاب: ' + arDigits(st.studentCount) + ' · الأسئلة: ' + arDigits(st.questions) + ' · الإجابات: ' + arDigits(st.answers) +
    (st.avgSeconds ? ' · متوسط زمن الإجابة: ' + arDigits(st.avgSeconds) + ' ث' : '') +
    (st.busiest ? '<br>أكتر طالب مشارك: ' + escapeHtml(st.busiest) + ' (' + arCount(st.perStudent.find((p) => p[0] === st.busiest)[1], AR_FORMS.answers) + ')' : '');
}

// ---------- (488) تنبيه: طالب مش شارك ولا مرة ----------
function renderQuietStudents() {
  const box = document.getElementById('quietBox');
  if (!box) return;
  if (!lastQuizDetail.length || !students.length) { box.hidden = true; return; }
  const active = new Set(lastQuizDetail.map((row) => row.name));
  const quiet = students.filter((s) => !active.has(s.name)).map((s) => s.name);
  if (!quiet.length) { box.hidden = true; return; }
  box.hidden = false;
  box.textContent = 'طلاب لسه ما شاركوش خالص: ' + quiet.join('، ');
}

// ---------- (474) أعد السؤال بنفس الترتيب ----------
function reaskSame() {
  if (!lastQuizConfig) { showStatus('مفيش سؤال اتبعت لسه.'); return; }
  sendQuiz(lastQuizConfig);
  showStatus('السؤال اتبعت تاني بنفس الترتيب.');
}

// ---------- (493) اسأل أول واحد رافع إيده ----------
function askRaisedHand() {
  const raised = students.filter((s) => s.handUp);
  if (!raised.length) { showStatus('مفيش أيادٍ مرفوعة دلوقتي.'); return; }
  const config = readQuizForm();
  if (!config) return;
  sendQuiz(config, [raised[0].id]);
  showStatus('السؤال اتبعت لـ' + raised[0].name + ' بس.');
}

// ---------- (473) عدّاد «استعدنا» قبل السؤال ----------
function countdownThenStart(seconds, done) {
  const box = document.getElementById('readyCountdown');
  let left = seconds;
  if (!box) { done(); return; }
  box.hidden = false;
  box.textContent = 'استعد… ' + arDigits(left);
  const timer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(timer);
      box.hidden = true;
      done();
      return;
    }
    box.textContent = 'استعد… ' + left;
  }, 1000);
}

// ---------- (479) وضع البروجيكتور: السؤال كبير على شاشة المعلم ----------
function toggleProjector() {
  const box = document.getElementById('projectorBox');
  if (!box) return;
  if (!box.hidden) { box.hidden = true; document.body.classList.remove('projector'); return; }
  const question = document.getElementById('qText').value.trim() || (lastQuiz && lastQuiz.text) || '';
  const options = [...document.querySelectorAll('#optionsList .opt')]
    .map((input) => input.value.trim()).filter(Boolean);
  if (!question) { showStatus('اكتب السؤال الأول.'); return; }
  box.innerHTML = '<div class="proj-q">' + escapeHtml(question) + '</div>' +
    (options.length ? '<ol class="proj-opts">' + options.map((o) => '<li>' + escapeHtml(o) + '</li>').join('') + '</ol>' : '');
  box.hidden = false;
  document.body.classList.add('projector');
  box.addEventListener('click', toggleProjector, { once: true });
}

// ---------- (472) إعدادات المعلم محفوظة (لون، سمك، شبكة) ----------
function saveTeacherPrefs() {
  const prefs = {
    color: board.color || '',
    width: board.size || '',
    grid: document.getElementById('gridToggle') ? document.getElementById('gridToggle').checked : null,
    gridSize: (document.getElementById('gridSizeSelect') || {}).value || ''
  };
  localStorage.setItem('teacherPrefs', JSON.stringify(prefs));
}

function applyTeacherPrefs() {
  let prefs = null;
  try { prefs = JSON.parse(localStorage.getItem('teacherPrefs') || 'null'); } catch { prefs = null; }
  if (!prefs) return;
  if (prefs.color) {
    board.setColor(prefs.color);
    document.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', b.dataset.color === prefs.color));
  }
  if (prefs.width) board.setSize(prefs.width);
  if (prefs.gridSize && document.getElementById('gridSizeSelect')) document.getElementById('gridSizeSelect').value = prefs.gridSize;
  if (typeof prefs.grid === 'boolean' && document.getElementById('gridToggle')) {
    document.getElementById('gridToggle').checked = prefs.grid;
  }
}

// ---------- (462) تصدير السبورة SVG ----------
function boardToSvg() {
  const w = board.width || 1600;
  const h = board.height || 900;
  const items = board.items || [];
  const parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">',
    '<rect width="100%" height="100%" fill="#ffffff"/>'];
  for (const item of items) {
    if (item.kind === 'stroke' && Array.isArray(item.points) && item.points.length) {
      const pts = item.points.map((p) => (p[0] * w).toFixed(1) + ',' + (p[1] * h).toFixed(1)).join(' ');
      parts.push('<polyline points="' + pts + '" fill="none" stroke="' + (item.color || '#0f172a') +
        '" stroke-width="' + Math.max(1, (item.width || 0.003) * w) + '" stroke-linecap="round" stroke-linejoin="round"/>');
    } else if (item.kind === 'text' && item.text) {
      parts.push('<text x="' + (item.x * w).toFixed(1) + '" y="' + (item.y * h).toFixed(1) + '" font-size="' +
        Math.max(12, (item.size || 0.05) * h) + '" fill="' + (item.color || '#0f172a') + '">' +
        escapeHtml(item.text) + '</text>');
    } else if (item.kind === 'image' && typeof item.src === 'string') {
      parts.push('<image href="' + item.src + '" x="' + (item.x * w) + '" y="' + (item.y * h) +
        '" width="' + (item.w * w) + '" height="' + (item.h * h) + '"/>');
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}

// ---------- (486) تحميل كل صفحات السبورة كصور ----------
async function downloadAllPages() {
  const pages = board.pages && board.pages.length ? board.pages : [board.items || []];
  if (pages.length <= 1) { showStatus('السبورة فيها صفحة واحدة.'); return; }
  for (let i = 0; i < pages.length; i++) {
    board.setStrokes(pages[i]);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const link = document.createElement('a');
    link.href = board.toPng();
    link.download = 'saboora-board-' + code + '-page' + (i + 1) + '.png';
    link.click();
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  board.setStrokes(pages[board.pageIndex || 0] || []);
  showStatus('اتحمّلت ' + pages.length + ' صفحة.');
}

// ---------- (485) وضع أفقي للسبورة على الموبايل ----------
function toggleLandscape() {
  const on = document.body.classList.toggle('board-landscape');
  const btn = document.getElementById('landscapeBtn');
  if (btn) btn.textContent = on ? 'رجّع الوضع الرأسي' : 'وضع أفقي للسبورة';
  if (on && screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

// ---------- (483) لصق صورة من الحافظة ----------
document.addEventListener('paste', async (event) => {
  const items = (event.clipboardData && event.clipboardData.items) || [];
  for (const item of items) {
    if (item.type && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) { await addImageFile(file); event.preventDefault(); }
      return;
    }
  }
});

// ---------- (484) سحب وإفلات صورة على السبورة ----------
const boardCanvasEl = document.getElementById('board');
if (boardCanvasEl) {
  boardCanvasEl.addEventListener('dragover', (event) => { event.preventDefault(); });
  boardCanvasEl.addEventListener('drop', async (event) => {
    event.preventDefault();
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) await addImageFile(file);
  });
}

// نضيف صورة على السبورة من ملف (بنستخدمها للصق والسحب)
async function addImageFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });
  let maxWidth = 1000;
  let quality = 0.7;
  let out = dataUrl;
  for (let attempt = 0; attempt < 5; attempt++) {
    const scale = Math.min(1, maxWidth / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL('image/jpeg', quality);
    if (out.length < 300000) break;
    maxWidth = Math.round(maxWidth * 0.75);
    quality = Math.max(0.45, quality - 0.1);
  }
  if (out.length > 320000) { showStatus('الصورة كبيرة جدًا.'); return; }
  const boxW = 0.62;
  const boxH = boxW * (img.naturalHeight / img.naturalWidth) * (board.width / board.height);
  send({
    type: 'item-add',
    item: {
      id: 'img' + Math.random().toString(36).slice(2) + Date.now().toString(36),
      kind: 'image',
      x: 0.19,
      y: Math.max(0.02, 0.5 - boxH / 2),
      w: boxW,
      h: Math.min(0.9, boxH),
      src: out
    }
  });
  showStatus('الصورة اتحطت على السبورة.');
}

// ---------- (490) انسخ نص سؤال من البنك على السبورة كعنصر نص ----------
function questionToBoard() {
  const text = document.getElementById('qText').value.trim();
  if (!text) { showStatus('مفيش نص سؤال.'); return; }
  insertTextItem({ text, x: 0.12, y: 0.2, size: 0.05 });
  showStatus('نص السؤال اتحط على السبورة.');
}

// ---------- (468) تقرير الحصة كصورة PNG جاهزة للمشاركة ----------
function sessionReportPng() {
  const st = sessionStats();
  const lines = [
    'تقرير حصة — سبورة',
    'الكود: ' + code,
    'التاريخ: ' + new Date().toLocaleDateString('ar-EG'),
    'الطلاب: ' + st.studentCount,
    'الأسئلة: ' + st.questions,
    'الإجابات: ' + st.answers,
    st.avgSeconds ? 'متوسط زمن الإجابة: ' + st.avgSeconds + ' ث' : ''
  ].filter(Boolean);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 160 + lines.length * 46;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  lines.forEach((line, index) => {
    ctx.font = (index === 0 ? 'bold 42px' : '30px') + ' sans-serif';
    ctx.fillText(line, canvas.width - 40, 70 + index * 46);
  });
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = 'saboora-report-' + code + '.png';
  link.click();
  showStatus('تقرير الحصة اتحمّل كصورة.');
}

// ---------- (482) بطاقة مشاركة للحصة (كود + رابط) ----------
function shareCardPng() {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 620;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 1000, 620);
  grad.addColorStop(0, '#1d4ed8');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1000, 620);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('سبورة — فصل مباشر', 500, 120);
  ctx.font = 'bold 150px sans-serif';
  ctx.fillText(code, 500, 320);
  ctx.font = '30px sans-serif';
  ctx.fillText('افتح الرابط واكتب الكود', 500, 400);
  ctx.font = '28px monospace';
  ctx.fillText(studentUrl(), 500, 470);
  ctx.font = '26px sans-serif';
  ctx.fillText('سبورة على الإنترنت', 500, 550);
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = 'saboora-card-' + code + '.png';
  link.click();
  showStatus('بطاقة المشاركة اتحمّلت.');
}

// ---------- (477) كشف الحضور CSV بترميز يفتح في إكسل عربي ----------
function downloadAttendanceCsv() {
  const names = currentStudents();
  if (!names.length) { showStatus('مفيش طلاب في الكشف.'); return; }
  const rows = [['الاسم', 'الحصة', 'التاريخ']].concat(
    names.map((name) => [name, code, new Date().toLocaleDateString('ar-EG')])
  );
  const csv = rows.map((row) => row.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  // BOM عشان إكسل يفتح العربي صح
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'saboora-attendance-' + code + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  showStatus('كشف الحضور اتحمّل CSV.');
}

// ---------- (467) سجل حضور أسبوعي لكل طالب (آخر ٥ حصص) ----------
function renderWeeklyPerStudent() {
  const box = document.getElementById('weeklyStudents');
  if (!box) return;
  const list = readArchive().slice(-5);
  if (!list.length) { box.innerHTML = ''; return; }
  const names = new Set();
  list.forEach((entry) => (entry.students || []).forEach((n) => names.add(n)));
  const rows = [...names].map((name) => {
    const marks = list.map((entry) => ((entry.students || []).includes(name) ? '✓' : '—'));
    return '<div class="attendee"><span>' + escapeHtml(name) + '</span><span class="small" dir="ltr">' + marks.join(' ') + '</span></div>';
  });
  box.innerHTML = '<strong>آخر ' + list.length + ' حصص</strong>' + rows.join('');
}

// ---------- (497) مقارنة بين حصتين: نسبة الفهم قبل وبعد ----------
function renderSessionCompare() {
  const box = document.getElementById('compareSessions');
  if (!box) return;
  const list = readArchive();
  if (list.length < 2) { box.innerHTML = '<span class="small">محتاج حصتين في الأرشيف عشان تقارن.</span>'; return; }
  const score = (entry) => {
    const questions = entry.questions || [];
    if (!questions.length) return 0;
    const total = questions.reduce((sum, q) => sum + (q.answered || 0), 0);
    const right = questions.reduce((sum, q) => sum + (q.correctCount || 0), 0);
    return total ? Math.round((right / total) * 100) : 0;
  };
  const a = list[list.length - 2];
  const b = list[list.length - 1];
  const before = score(a);
  const after = score(b);
  const diff = after - before;
  box.innerHTML = '<strong>مقارنة حصتين</strong><br>' +
    'الحصة السابقة: ' + arDigits(before) + '٪ · الحصة الأخيرة: ' + arDigits(after) + '٪ · ' +
    (diff === 0 ? 'زي ما هي' : (diff > 0 ? 'تحسّن ' + arCount(diff, AR_FORMS.points) : 'نزل ' + arCount(Math.abs(diff), AR_FORMS.points)));
}

// ---------- (492) إعادة ترتيب الخيارات بالسحب قبل الإرسال ----------
function makeOptionsSortable() {
  const list = document.getElementById('optionsList');
  if (!list || list.dataset.sortable === '1') return;
  list.dataset.sortable = '1';
  [...list.querySelectorAll('.opt')].forEach((input) => {
    input.draggable = true;
    input.addEventListener('dragstart', (event) => {
      event.dataTransfer.setData('text/plain', input.dataset.index);
      input.classList.add('dragging');
    });
    input.addEventListener('dragend', () => input.classList.remove('dragging'));
    input.addEventListener('dragover', (event) => event.preventDefault());
    input.addEventListener('drop', (event) => {
      event.preventDefault();
      const from = Number(event.dataTransfer.getData('text/plain'));
      const to = Number(input.dataset.index);
      if (Number.isNaN(from) || from === to) return;
      const inputs = [...list.querySelectorAll('.opt')];
      const values = inputs.map((el) => el.value);
      const moved = values.splice(from, 1)[0];
      values.splice(to, 0, moved);
      inputs.forEach((el, index) => { el.value = values[index]; });
      showStatus('اتغيّر ترتيب الخيارات.');
    });
  });
}

// نربط الأزرار الجديدة
function bindExtraTools() {
  const map = {
    reaskSameBtn: reaskSame,
    askRaisedBtn: askRaisedHand,
    projectorBtn: toggleProjector,
    exportSvgBtn: () => {
      const blob = new Blob([boardToSvg()], { type: 'image/svg+xml;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'saboora-board-' + code + '.svg';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 4000);
      showStatus('السبورة اتحمّلت SVG.');
    },
    downloadPagesBtn: downloadAllPages,
    landscapeBtn: toggleLandscape,
    questionToBoardBtn: questionToBoard,
    reportPngBtn: sessionReportPng,
    shareCardBtn: shareCardPng,
    csvAttendanceBtn: downloadAttendanceCsv
  };
  Object.keys(map).forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', map[id]);
  });

  makeOptionsSortable();
  applyTeacherPrefs();
  ['gridSizeSelect', 'gridToggle'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', saveTeacherPrefs);
  });
  // أي تغيير في لون أو سُمك القلم بيتحفظ مع إعدادات المعلم
  document.querySelectorAll('.swatch, .tool-btn[data-size]').forEach((btn) => {
    btn.addEventListener('click', saveTeacherPrefs);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindExtraTools();
  renderSessionStats();
  renderQuietStudents();
  renderWeeklyPerStudent();
  renderSessionCompare();
});

// ---------- (480) مؤشر «بيجاوب دلوقتي» ----------
let answeringTimers = new Map();
function showAnswering(name) {
  const box = document.getElementById('answeringBox');
  if (!box || !name) return;
  box.hidden = false;
  box.textContent = '✍️ ' + name + ' بيجاوب دلوقتي…';
  const key = 'now';
  clearTimeout(answeringTimers.get(key));
  answeringTimers.set(key, setTimeout(() => {
    box.hidden = true;
    box.textContent = '';
  }, 2500));
}

// ---------- (498) جودة اتصال كل طالب ----------
function renderQuality(list) {
  const box = document.getElementById('qualityBox');
  if (!box) return;
  if (!Array.isArray(list) || !list.length) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = '<strong>جودة اتصال الطلاب</strong>' + list.map((row) => {
    const icon = row.quality === 'good' ? '🟢' : (row.quality === 'fair' ? '🟡' : (row.quality === 'poor' ? '🔴' : '⚪'));
    return '<div class="attendee"><span>' + escapeHtml(row.name) + '</span><span class="small">' + icon + ' ' + escapeHtml(row.label) + '</span></div>';
  }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
  const qualityBtn = document.getElementById('qualityBtn');
  if (qualityBtn) {
    qualityBtn.addEventListener('click', () => {
      send({ type: 'get-quality' });
      showStatus('بنقيس جودة الاتصال…');
    });
  }
});

// ---------- (14) تقرير ولي الأمر: PDF + واتساب ----------
function parentSummaryText() {
  const out = document.getElementById('parentSummary');
  return out ? out.value.trim() : '';
}

document.addEventListener('DOMContentLoaded', () => {
  const pdfBtn = document.getElementById('parentPdf');
  if (pdfBtn) {
    pdfBtn.addEventListener('click', () => {
      const text = parentSummaryText();
      if (!text) { showStatus('اعمل الملخص الأول.'); return; }
      // بنفتح نافذة طباعة بتنسيق نضيف، والطابعة بتخلي المستخدم يحفظها PDF
      const html = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
        '<title>تقرير ولي أمر — سبورة</title><style>' +
        'body{font-family:sans-serif;padding:24px;line-height:1.9}h1{font-size:20px}' +
        'pre{white-space:pre-wrap;font-family:inherit;font-size:14px}' +
        '.foot{margin-top:24px;color:#475569;font-size:12px}</style></head><body>' +
        '<h1>سبورة — تقرير متابعة</h1>' +
        '<pre>' + escapeHtml(text) + '</pre>' +
        '<p class="foot">اتولد من سبورة · ' + new Date().toLocaleString('ar-EG') + '</p>' +
        '</body></html>';
      const win = window.open('', '_blank');
      if (!win) { showStatus('المتصفح منع فتح نافذة الطباعة.'); return; }
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 400);
    });
  }

  const waBtn = document.getElementById('parentWhatsapp');
  if (waBtn) {
    waBtn.addEventListener('click', () => {
      const text = parentSummaryText();
      if (!text) { showStatus('اعمل الملخص الأول.'); return; }
      // رابط واتساب برسالة جاهزة: المستخدم بيختار المحادثة بنفسه
      const url = 'https://wa.me/?text=' + encodeURIComponent(text);
      window.open(url, '_blank');
      showStatus('افتح واتساب واختار المحادثة.');
    });
  }

  // ---------- (16) نسخة احتياطية JSON كاملة ----------
  const backupBtn = document.getElementById('backupJson');
  if (backupBtn) {
    backupBtn.addEventListener('click', () => {
      // بنجمع اللي على السيرفر (export-room) واللي على الجهاز (الأرشيف والبنك) في ملف واحد
      const local = {
        archive: readArchive(),
        bank: (() => { try { return JSON.parse(localStorage.getItem('questionBank') || '[]'); } catch { return []; } })(),
        saves: (() => { try { return JSON.parse(localStorage.getItem('boardSaves') || '[]'); } catch { return []; } })()
      };
      const finish = (serverData) => {
        const payload = {
          app: 'سبورة',
          exportedAt: new Date().toISOString(),
          code,
          server: serverData || null,
          device: local
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'saboora-backup-' + code + '.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 4000);
        showStatus('النسخة الاحتياطية اتحمّلت.');
      };
      // بنستنى رد السيرفر شوية، ولو مجاش بنحمّل اللي على الجهاز لوحده
      let got = false;
      const once = (event) => {
        if (got) return;
        got = true;
        window.removeEventListener('saboora-room-export', once);
        finish(event.detail);
      };
      window.addEventListener('saboora-room-export', once);
      send({ type: 'export-room' });
      setTimeout(() => { if (!got) { got = true; window.removeEventListener('saboora-room-export', once); finish(null); } }, 2500);
    });
  }
});

// ---------- نجاة الحصة لو السيرفر المجاني اتعاد تشغيله ----------
// الغرف بتعيش في ذاكرة السيرفر، فلو الخدمة نامت وردّت تاني الغرفة بتبقى فاضية.
// هنا بنحفظ نسخة على جهاز المعلم، وبنعرض عليه يرجّعها بضغطة.
(function liveSnapshot() {
  const key = 'liveSnapshot:' + code;

  function save() {
    try {
      const snap = {
        at: Date.now(),
        items: board.items || [],
        tasks: (document.getElementById('tasksText') || {}).value || '',
        homework: (document.getElementById('homeworkText') || {}).value || '',
        announcement: (document.getElementById('announceText') || {}).value || '',
        title: (document.getElementById('roomTitle') || {}).value || ''
      };
      // لو السبورة فاضية ومفيش أي حاجة، مفيش داعي نحفظ
      if (!snap.items.length && !snap.tasks && !snap.homework && !snap.announcement) return;
      localStorage.setItem(key, JSON.stringify(snap));
    } catch { /* التخزين ممكن يكون مقفول */ }
  }

  setInterval(save, 15000);
  window.addEventListener('beforeunload', save);

  window.restoreLiveSnapshot = function () {
    let snap = null;
    try { snap = JSON.parse(localStorage.getItem(key) || 'null'); } catch { snap = null; }
    return snap;
  };

  // بنستنى الحالة من السيرفر، ولو لقينا الغرفة فاضية وعندنا نسخة، بنعرض الاسترجاع
  window.checkSnapshotAfterState = function (state) {
    const snap = window.restoreLiveSnapshot();
    if (!snap) return;
    const ageHours = (Date.now() - snap.at) / 3600000;
    if (ageHours > 12) return;
    const empty = !(state.strokes || []).length && !(state.tasks || []).length && !state.homework && !state.announcement;
    if (!empty) return;
    if (document.getElementById('restoreBar')) return;

    const bar = document.createElement('div');
    bar.id = 'restoreBar';
    bar.className = 'notice warn';
    bar.style.margin = '8px';
    bar.innerHTML = 'السيرفر اتعاد تشغيله والغرفة رجعت فاضية. لقيت نسخة محفوظة من ' +
      new Date(snap.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) +
      ' فيها ' + arDigits(snap.items.length) + ' عنصر على السبورة. ' +
      '<button class="btn" id="restoreSnapshotBtn" style="width:auto;margin-inline-start:8px">رجّع النسخة</button>';
    (document.querySelector('main') || document.body).prepend(bar);

    document.getElementById('restoreSnapshotBtn').addEventListener('click', () => {
      send({ type: 'board-restore', items: snap.items });
      if (snap.tasks) {
        const tasksEl = document.getElementById('tasksText');
        if (tasksEl) tasksEl.value = snap.tasks;
        send({ type: 'tasks-set', text: snap.tasks });
      }
      if (snap.homework) {
        const hwEl = document.getElementById('homeworkText');
        if (hwEl) hwEl.value = snap.homework;
        send({ type: 'homework', text: snap.homework });
      }
      if (snap.announcement) {
        const annEl = document.getElementById('announceText');
        if (annEl) annEl.value = snap.announcement;
        send({ type: 'announce', text: snap.announcement });
      }
      bar.className = 'notice info';
      bar.textContent = 'اترجعت النسخة المحفوظة. راجع السبورة والواجب قبل ما تكمل.';
      logEvent('استرجاع نسخة محفوظة بعد إعادة تشغيل السيرفر');
    });
  };
})();

// ---------- قائمة «قبل الحصة»: ٥ خطوات بتتحفظ على جهاز المعلم ----------
(function prepChecklist() {
  const box = document.getElementById('prepList');
  if (!box) return;
  // تتحط بعد رأس الحصة على طول: التبويبات والإجراءات السريعة لازم يبقوا فوق
  // (المعلم بينقّل تبويب وسط الحصة)، والقائمة تفضل ظاهرة أول ما يفتح من غير ما تزحمهم
  const card = document.getElementById('prepCard');
  const main = document.querySelector('main');
  const head = main && main.querySelector('.lesson-head');
  if (card && main && head && card.previousElementSibling !== head) main.insertBefore(card, head.nextElementSibling);
  const items = [
    { id: 'open-early', text: 'فتحت اللينك قبل الحصة بدقيقة (عشان السيرفر المجاني يصحى)' },
    { id: 'sound', text: 'جرّبت الصوت والميكروفون' },
    { id: 'code', text: 'الكود مكتوب على السبورة أو متبعت للطلاب' },
    { id: 'draw', text: 'السبورة بتستقبل الرسم من جهازي' },
    { id: 'quiz', text: 'جهّزت سؤال واحد على الأقل للكويز' }
  ];
  const key = 'prepChecklist';
  let state = {};
  try { state = JSON.parse(localStorage.getItem(key) || '{}'); } catch { state = {}; }

  function render() {
    box.innerHTML = items.map((item) =>
      '<label class="check" style="display:flex;gap:8px;align-items:center">' +
      '<input type="checkbox" data-prep="' + item.id + '"' + (state[item.id] ? ' checked' : '') + '>' +
      '<span>' + item.text + '</span></label>'
    ).join('');
    // الإجمالي بنقراه من الصفحة نفسها عشان ما يطلعش صفر أبدًا حتى لو حصل إعادة رسم
    const boxCount = box.querySelectorAll('input[data-prep]').length || items.length;
    const total = Math.max(items.length, boxCount);
    const done = [...box.querySelectorAll('input[data-prep]')].filter((input) => input.checked).length;
    const line = document.getElementById('prepLine');
    if (line) {
      // أرقام عربية زي باقي الشاشة، وعدّة واحدة بس (كانت مكتوبة مرتين 0 من 5 و0/5)
          line.textContent = done >= total
        ? 'خلصت ' + arDigits(done) + ' من ' + arDigits(total) + ' ✓ — الحصة تبدأ'
        : 'خلصت ' + arDigits(done) + ' من ' + arDigits(total);
    }
    box.querySelectorAll('input[data-prep]').forEach((input) => {
      input.addEventListener('change', () => {
        state[input.dataset.prep] = input.checked;
        try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* تجاهل */ }
        render();
      });
    });
  }
  render();
})();

// ---------- زر «ابدأ الحصة»: ضغطة واحدة بتجهّز الحصة، وكل خطوة لوحدها ----------
// قواعد مهمة: الزرار بيتقفل أول ما يتداس (مفيش دبل كليك)، ولو خطوة فشلت الباقي بيكمّل،
// والسبورة ما تتقفلش لو السؤال مش جه.
(function startLesson() {
  const btn = document.getElementById('startLessonBtn');
  const stepsBox = document.getElementById('startLessonSteps');
  const errorBox = document.getElementById('startLessonError');
  if (!btn) return;

  let running = false;
  let started = false;
  let lastStartAt = 0;

  const STEPS = [
    { id: 'board', label: 'فتح السبورة' },
    { id: 'question', label: 'تجهيز سؤال من البنك' },
    { id: 'homework', label: 'تجهيز الواجب' }
  ];

  function paint(state) {
    stepsBox.hidden = false;
    stepsBox.innerHTML = STEPS.map((step) => {
      const status = state[step.id];
      const mark = status === 'done' ? '✓' : status === 'skipped' ? '—' : status === 'failed' ? '✗' : '…';
      const color = status === 'done' ? '#15803d' : status === 'failed' ? '#b91c1c' : '#475569';
      return '<div style="color:' + color + '">' + mark + ' ' + step.label +
        (status === 'skipped' ? ' (اتخطت)' : status === 'failed' ? ' (فشلت)' : '') + '</div>';
    }).join('');
  }

  async function run() {
    if (running) return;                 // مفيش ضغطتين في نفس الوقت
    if (started) {
      showStatus('الحصة بدأت خلاص. لو عايز تبدأ من جديد، اعمل حصة جديدة بنفس الكود.');
      return;
    }
    running = true;
    btn.disabled = true;                  // الزرار بيتقفل فورًا
    btn.textContent = 'بنجهّز الحصة…';
    errorBox.hidden = true;
    const state = { board: 'pending', question: 'pending', homework: 'pending' };
    paint(state);

    // ١) السبورة: نفتح تبويبها، نفك القفل، ونشيل السبوتلايت
    try {
      const boardTab = document.querySelector('.tab[data-panel="boardPanel"]');
      if (boardTab) boardTab.click();
      const lock = document.getElementById('lockToggle');
      if (lock && lock.checked) lock.click();
      send({ type: 'spotlight', on: false });
      state.board = 'done';
    } catch (err) {
      state.board = 'failed';
    }
    paint(state);

    // ٢) سؤال من البنك (لو البنك فاضي: بنقول للمعلم ونكمّل، مش بنفشل الحصة)
    try {
      const bank = readBank();
      if (!bank.length) {
        state.question = 'skipped';
      } else {
        const picked = bank[Math.floor(Math.random() * bank.length)];
        if (typeof loadBankQuestion === 'function') {
          loadBankQuestion(picked);
          state.question = 'done';
        } else {
          state.question = 'failed';
        }
      }
    } catch (err) {
      state.question = 'failed';
    }
    paint(state);

    // ٣) الواجب: لو مكتوب، بنبعته؛ لو فاضي بنعلّم عليه اتخطى
    try {
      const hw = (document.getElementById('homeworkText') || {}).value || '';
      if (hw.trim()) {
        send({ type: 'homework', text: hw.trim() });
        state.homework = 'done';
      } else {
        state.homework = 'skipped';
      }
    } catch (err) {
      state.homework = 'failed';
    }
    paint(state);

    started = true;
    lastStartAt = Date.now();
    // بعد ما الحصة تبدأ، كروت «قبل الحصة» وشرح الزرار مش محتاجين ياخدوا مكان
    // فوق السبورة، خصوصًا على الموبايل. بنخليهم يختفوا والسبورة تطلع فوق.
    document.body.classList.add('lesson-live');
    // على الموبايل بنوّدي السبورة لقدام الشاشة بعد ما الكروت تختفي
    if (window.matchMedia('(max-width: 700px)').matches) {
      setTimeout(() => {
        // بنوقف عند كارت أدوات الرسم: القلم والألوان يبقوا تحت الشريط العلوي
        // على طول، والسبورة تحته — ومفيش أي سطر مقصوص من الكروت اللي فوق.
        const target = document.getElementById('drawToolsCard') || document.getElementById('board');
        if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, 300);
    }
    window.__lessonStartedAt = lastStartAt;   // بنحسب منه مدة الحصة في ورقة الملخص
    running = false;
    btn.disabled = false;
    btn.textContent = 'الحصة بدأت ✓ (اضغط لبدء حصة جديدة)';
    const failed = Object.keys(state).filter((k) => state[k] === 'failed');
    if (failed.length) {
      errorBox.hidden = false;
      errorBox.textContent = 'بعض الخطوات ماحصلتش، بس الحصة شغالة: ' +
        failed.map((k) => (STEPS.find((s) => s.id === k) || {}).label).join('، ') +
        '. جرّبها بنفسك من التابات.';
    }
    showStatus('الحصة جاهزة. السبورة مفتوحة' + (state.question === 'done' ? ' والسؤال جاهز في تبويب الكويز' : '') + '.');
  }

  btn.addEventListener('click', () => {
    if (started) {
      // حماية من الدبل كليك: أول ٣ ثواني بعد البدء الضغط بيتجاهل خالص
      if (Date.now() - lastStartAt < 3000) return;
      // بعد كده بنسأل قبل ما نرجّع الحالة للأول
      if (!window.confirm('تجهّز الحصة من الأول تاني؟')) return;
      started = false;
      btn.textContent = 'ابدأ الحصة ▶';
      stepsBox.hidden = true;
      showStatus('تقدر تضغط «ابدأ الحصة» تاني لو عايز تجهّز من الأول.');
      return;
    }
    run();
  });
})();

// ---------- شريط الأزرار الكبيرة أثناء الشرح ----------
// المعلم واقف قدام الفصل، فمحتاج أزرار كبيرة تحت إيده بدل ما يدوّر في التابات.
// كل زرار هنا بينده على نفس الزرار الأصلي، فمفيش سلوك مكرر أو مختلف.
(function bigActionBar() {
  const bar = document.createElement('div');
  bar.id = 'bigActionBar';
  bar.className = 'big-action-bar';
  bar.innerHTML = [
    '<button class="big-action" data-do="poll">كويز سريع</button>',
    '<button class="big-action" data-do="lock">اقفل السبورة</button>',
    '<button class="big-action" data-do="announce">إعلان</button>',
    '<button class="big-action" data-do="check">وصلت الفكرة؟</button>'
  ].join('');
  // بنحطه جوه تبويب السبورة نفسه (مش فوق الصفحة) عشان ما يغطيش أي محتوى
  const hostPanel = document.getElementById('boardPanel');
  if (hostPanel) hostPanel.appendChild(bar);
  else document.body.appendChild(bar);

  const lockBtn = bar.querySelector('[data-do="lock"]');

  function syncLockLabel() {
    const lock = document.getElementById('lockToggle');
    lockBtn.textContent = lock && lock.checked ? 'افتح السبورة' : 'اقفل السبورة';
    lockBtn.classList.toggle('on', Boolean(lock && lock.checked));
  }

  function showBar() {
    const panel = document.querySelector('.panel.active');
    bar.hidden = !(panel && panel.id === 'boardPanel');
    document.body.classList.toggle('has-big-bar', !bar.hidden);
    syncLockLabel();
  }

  bar.addEventListener('click', (event) => {
    const target = event.target.closest('.big-action');
    if (!target) return;
    const action = target.dataset.do;
    if (action === 'poll') {
      const poll = document.getElementById('quickPoll');
      if (poll) poll.click();
    } else if (action === 'lock') {
      const lock = document.getElementById('lockToggle');
      if (lock) lock.click();
      setTimeout(syncLockLabel, 200);
    } else if (action === 'announce') {
      const text = window.prompt('الإعلان اللي هيظهر للطلاب:');
      if (text && text.trim()) send({ type: 'announce', text: text.trim().slice(0, 200) });
    } else if (action === 'check') {
      const check = document.getElementById('checkUnderstanding');
      if (check) check.click();
    }
  });

  // نتابع تغيير التابات عشان الشريط يبان في السبورة بس
  document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => setTimeout(showBar, 100)));
  window.addEventListener('load', showBar);
  setInterval(syncLockLabel, 3000);
  showBar();
})();

// ======================================================================
// (٥٠٢) إغلاق الحصة وتصدير تقريرها في خطوة واحدة
// المعلم بيقفل الحصة، فبتطلع ورقة ملخص فيها الحضور والكويز ومدة الحصة،
// ومنها ينزّل التقرير (ملف يفتح على أي جهاز ويتطبع PDF) أو CSV، أو يحفظها في الأرشيف.
// ======================================================================
(function lessonSheet() {
  const modal = document.getElementById('lessonSheet');
  if (!modal) return;
  const body = document.getElementById('lessonSheetBody');
  const titleEl = document.getElementById('lessonSheetTitle');
  const subEl = document.getElementById('lessonSheetSub');

  function pct(part, whole) { return whole ? Math.round((part / whole) * 100) : 0; }
  function two(n) { return String(n).padStart(2, '0'); }
  function durationText(ms) {
    if (!ms || ms < 0) return '—';
    const mins = Math.round(ms / 60000);
    if (mins < 1) return 'أقل من دقيقة';
    if (mins < 60) return arCount(mins, AR_FORMS.minutes);
    const rest = mins % 60;
    return arCount(Math.floor(mins / 60), AR_FORMS.hours) + (rest ? ' و' + arCount(rest, AR_FORMS.minutes) : '');
  }
  // أرقام لاتينية: العربي في الخط الصغير بيتقري غلط (٥ بتشبه ٠)
  function stamp(d) {
    return two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear() +
      ' — ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }

  // كل أرقام الحصة في مكان واحد
  function collect() {
    const startedAt = Number(window.__lessonStartedAt || 0);
    const endedAt = Date.now();
    const rows = students.slice().sort((a, b) => (b.points || 0) - (a.points || 0));
    const detailByName = new Map();
    (lastQuizDetail || []).forEach((row) => {
      if (!row || !row.name) return;
      const cur = detailByName.get(row.name) || { answered: 0, correct: 0 };
      cur.answered += 1;
      if (row.correct) cur.correct += 1;
      detailByName.set(row.name, cur);
    });
    // لو تفصيل الكويز مش واصل، بناخد نتيجة آخر سؤال من تقرير المعلم
    (Array.isArray(lastBoard) ? lastBoard : []).forEach((row) => {
      if (!row || !row.name || detailByName.has(row.name)) return;
      detailByName.set(row.name, { answered: row.answered || 0, correct: row.correct || 0 });
    });
    const questions = (lastHistory || []).map((q) => ({
      text: q.text || '',
      answered: q.answered || 0,
      correct: q.correctCount || 0,
      avg: q.avgSeconds || 0
    }));
    const present = rows.filter((s) => s.manual !== 'absent');
    const absent = rows.filter((s) => s.manual === 'absent');
    const totalAnswers = questions.reduce((sum, q) => sum + q.answered, 0);
    const totalCorrect = questions.reduce((sum, q) => sum + q.correct, 0);
    let hardest = null;
    questions.forEach((q) => {
      if (!q.answered) return;
      const rate = q.correct / q.answered;
      if (!hardest || rate < hardest.rate) hardest = { ...q, rate };
    });
    return {
      code,
      startedAt,
      endedAt,
      durationMs: startedAt ? endedAt - startedAt : 0,
      rows,
      detailByName,
      present,
      absent,
      questions,
      totalAnswers,
      totalCorrect,
      hardest,
      notes: (document.getElementById('teacherNotes') || {}).value ? document.getElementById('teacherNotes').value.trim() : '',
      homework: (document.getElementById('homeworkText') || {}).value ? document.getElementById('homeworkText').value.trim() : ''
    };
  }

  function summaryText(data) {
    const lines = [];
    lines.push('تقرير حصة — سبورة');
    lines.push('كود الغرفة: ' + data.code);
    lines.push('التاريخ: ' + stamp(new Date(data.endedAt)));
    lines.push('مدة الحصة: ' + durationText(data.durationMs));
    lines.push('الحضور: ' + data.present.length + ' حاضر من ' + data.rows.length + ' طالب');
    if (data.absent.length) lines.push('غايب: ' + data.absent.map((s) => s.name).join('، '));
    if (data.questions.length) {
      lines.push('الأسئلة: ' + data.questions.length + ' — إجابات: ' + data.totalAnswers +
        ' — صح: ' + data.totalCorrect + ' (' + pct(data.totalCorrect, data.totalAnswers) + '٪)');
    } else {
      lines.push('مفيش أسئلة كويز في الحصة دي.');
    }
    return lines.join('\n');
  }

  function render(data) {
    const names = data.rows.map((s) => s.name);
    const studentRows = data.rows.map((s, i) => {
      const d = data.detailByName.get(s.name) || { answered: 0, correct: 0 };
      const state = s.manual === 'absent' ? 'غايب' : 'حاضر';
      return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(s.name) + '</td><td>' + state + '</td>' +
        '<td>' + (s.points || 0) + '</td><td>' + d.correct + ' من ' + d.answered + '</td></tr>';
    }).join('');
    const questionRows = data.questions.map((q, i) =>
      '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(q.text) + '</td><td>' + q.answered + '</td>' +
      '<td>' + q.correct + ' من ' + q.answered + ' (' + pct(q.correct, q.answered) + '%)</td><td>' + q.avg + ' ث</td></tr>'
    ).join('');

    body.innerHTML =
      '<div class="sheet-stats">' +
        '<div class="sheet-stat"><b>' + data.present.length + '/' + data.rows.length + '</b><span>حاضر</span></div>' +
        '<div class="sheet-stat"><b>' + data.questions.length + '</b><span>سؤال</span></div>' +
        '<div class="sheet-stat"><b>' + pct(data.totalCorrect, data.totalAnswers) + '%</b><span>إجابات صح</span></div>' +
        '<div class="sheet-stat"><b>' + durationText(data.durationMs) + '</b><span>مدة الحصة</span></div>' +
      '</div>' +
      (data.absent.length ? '<p class="small">غايب: ' + escapeHtml(data.absent.map((s) => s.name).join('، ')) + '</p>' : '') +
      (data.hardest ? '<p class="small">أصعب سؤال: ' + escapeHtml(data.hardest.text) +
        ' — ' + pct(data.hardest.correct, data.hardest.answered) + '% صح. راجعه في أول الحصة الجاية.</p>' : '') +
      (names.length
        ? '<h3>الطلاب</h3><table class="sheet-table"><tr><th>#</th><th>الطالب</th><th>الحضور</th><th>نقط</th><th>صح/جاوب</th></tr>' + studentRows + '</table>'
        : '<p class="small">مفيش طلاب دخلوا الغرفة.</p>') +
      (data.questions.length
        ? '<h3>الأسئلة</h3><table class="sheet-table"><tr><th>#</th><th>السؤال</th><th>جاوبوا</th><th>صح</th><th>متوسط</th></tr>' + questionRows + '</table>'
        : '');
    titleEl.textContent = 'الحصة خلصت — غرفة ' + data.code;
    subEl.textContent = stamp(new Date(data.endedAt)) + ' · ' + durationText(data.durationMs);
  }

  function download(name, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 4000);
  }

  function reportHtml(data) {
    const snapshot = (() => { try { return board.toPng(); } catch { return ''; } })();
    const studentRows = data.rows.map((s, i) => {
      const d = data.detailByName.get(s.name) || { answered: 0, correct: 0 };
      return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(s.name) + '</td>' +
        '<td>' + (s.manual === 'absent' ? 'غايب' : 'حاضر') + '</td><td>' + (s.points || 0) + '</td>' +
        '<td>' + d.correct + ' من ' + d.answered + '</td></tr>';
    }).join('');
    const questionRows = data.questions.map((q, i) =>
      '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(q.text) + '</td><td>' + q.answered + '</td>' +
      '<td>' + q.correct + ' من ' + q.answered + ' (' + pct(q.correct, q.answered) + '%)</td><td>' + q.avg + ' ث</td></tr>').join('');
    return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<title>تقرير حصة ' + data.code + '</title><style>' +
      'body{font-family:"Segoe UI",Tahoma,sans-serif;padding:26px;color:#111827;max-width:820px;margin:auto}' +
      'h1{font-size:23px;margin:0 0 6px}h2{font-size:17px;margin:22px 0 8px}' +
      '.meta{color:#475569;font-size:14px;line-height:1.9}' +
      'table{width:100%;border-collapse:collapse;margin-top:8px}' +
      'td,th{border:1px solid #d1d5db;padding:7px 9px;font-size:13px;text-align:right}' +
      'th{background:#f1f5f9}img{width:100%;border:1px solid #d1d5db;margin-top:12px;page-break-before:always}' +
      '@media print{body{padding:0}}' +
      '</style></head><body>' +
      '<h1>تقرير حصة — سبورة</h1>' +
      '<p class="meta">كود الغرفة: <b>' + data.code + '</b><br>' +
      'التاريخ: ' + stamp(new Date(data.endedAt)) + '<br>' +
      'مدة الحصة: ' + durationText(data.durationMs) + '<br>' +
      'الحضور: ' + data.present.length + ' من ' + data.rows.length + ' طالب<br>' +
      'الأسئلة: ' + data.questions.length + ' — إجابات صح: ' + data.totalCorrect + ' من ' + data.totalAnswers +
      ' (' + pct(data.totalCorrect, data.totalAnswers) + '%)</p>' +
      (data.absent.length ? '<p class="meta">غايب: ' + escapeHtml(data.absent.map((s) => s.name).join('، ')) + '</p>' : '') +
      '<h2>الطلاب</h2><table><tr><th>#</th><th>الطالب</th><th>الحضور</th><th>نقط</th><th>صح/جاوب</th></tr>' +
      (studentRows || '<tr><td colspan="5">مفيش طلاب</td></tr>') + '</table>' +
      '<h2>الأسئلة</h2><table><tr><th>#</th><th>السؤال</th><th>جاوبوا</th><th>صح</th><th>متوسط</th></tr>' +
      (questionRows || '<tr><td colspan="5">مفيش أسئلة</td></tr>') + '</table>' +
      (data.hardest ? '<p class="meta">أصعب سؤال: ' + escapeHtml(data.hardest.text) + ' — راجعه في أول الحصة الجاية.</p>' : '') +
      (data.notes ? '<h2>ملاحظات الحصة</h2><p>' + escapeHtml(data.notes) + '</p>' : '') +
      (data.homework ? '<h2>الواجب</h2><p>' + escapeHtml(data.homework) + '</p>' : '') +
      (snapshot ? '<h2>لقطة من السبورة</h2><img src="' + snapshot + '" alt="لقطة السبورة">' : '') +
      '</body></html>';
  }

  function csv(data) {
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [['الكود', 'التاريخ', 'الطالب', 'الحضور', 'النقط', 'صح', 'جاوب'].map(esc).join(',')];
    data.rows.forEach((s) => {
      const d = data.detailByName.get(s.name) || { answered: 0, correct: 0 };
      lines.push([data.code, stamp(new Date(data.endedAt)), s.name, s.manual === 'absent' ? 'غايب' : 'حاضر',
        s.points || 0, d.correct, d.answered].map(esc).join(','));
    });
    data.questions.forEach((q, i) => {
      lines.push([data.code, 'سؤال ' + (i + 1), q.text, 'جاوبوا ' + q.answered, 'صح ' + q.correct,
        'متوسط ' + q.avg + ' ث', ''].map(esc).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  let lastData = null;

  function open() {
    lastData = collect();
    render(lastData);
    modal.hidden = false;
    document.body.classList.add('sheet-open');
    const first = modal.querySelector('button');
    if (first) first.focus();
  }
  function close() {
    modal.hidden = true;
    document.body.classList.remove('sheet-open');
  }

  window.openLessonSheet = open;

  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };

  on('sheetDownloadHtml', () => {
    if (!lastData) return;
    download('saboora-report-' + lastData.code + '.html', reportHtml(lastData), 'text/html;charset=utf-8');
    showStatus('التقرير نزل كملف. افتحه واطبعه PDF من المتصفح.');
  });
  on('sheetDownloadCsv', () => {
    if (!lastData) return;
    download('saboora-attendance-' + lastData.code + '.csv', csv(lastData), 'text/csv;charset=utf-8');
    showStatus('ملف الحضور نزل، ويفتح في إكسل بالعربي.');
  });
  on('sheetSaveArchive', () => {
    if (!lastData) return;
    const entry = {
      code,
      at: new Date(lastData.endedAt).toISOString(),
      students: lastData.rows.map((s) => s.name),
      questions: lastData.questions.map((q) => ({ text: q.text, answered: q.answered, correctCount: q.correct })),
      notes: lastData.notes,
      homework: lastData.homework
    };
    const list = readArchive();
    list.push(entry);
    writeArchive(list);
    showStatus('الحصة اتحفظت في الأرشيف.');
    const btn = document.getElementById('sheetSaveArchive');
    if (btn) { btn.textContent = 'اتحفظت ✓'; btn.disabled = true; }
  });
  on('sheetNewLesson', () => {
    // حصة جديدة بنفس الكود: بنفضّي السبورة والكويز والواجب، والطلاب بيفضلوا في الغرفة
    if (!confirm('تبدأ حصة جديدة بنفس الكود؟ السبورة والكويز والواجب هيتفضّوا، والطلاب هيفضلوا في الغرفة.')) return;
    send({ type: 'new-lesson' });
    localStorage.removeItem('boardCache:' + code + ':teacher');
    close();
    showStatus('حصة جديدة بنفس الكود. الطلاب لسه معاك.');
  });
  on('sheetClose', close);
  // إعادة فتح ورقة الملخص في أي وقت من تبويب الحضور
  const reopen = document.getElementById('openSheetBtn');
  if (reopen) reopen.addEventListener('click', () => {
    const btn = document.getElementById('sheetSaveArchive');
    if (btn) { btn.textContent = 'احفظ الحصة في الأرشيف'; btn.disabled = false; }
    open();
  });
  // نسخ الملخص كنص جاهز للواتساب
  on('sheetCopyText', async () => {
    if (!lastData) return;
    const text = summaryText(lastData);
    try {
      await navigator.clipboard.writeText(text);
      showStatus('الملخص اتنسخ. الصقه في واتساب.');
    } catch {
      alert(text);
    }
  });
  modal.addEventListener('click', (event) => {
    if (event.target === modal) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.hidden) close();
  });

  // زر «الحصة خلصت» بيفتح الورقة بعد ما يقفل الغرفة
  const doneBtn = document.getElementById('lessonDone');
  if (doneBtn) {
    doneBtn.addEventListener('click', () => {
      setTimeout(() => {
        const btn = document.getElementById('sheetSaveArchive');
        if (btn) { btn.textContent = 'احفظ الحصة في الأرشيف'; btn.disabled = false; }
        open();
      }, 250);
    });
  }
})();

// ---------- شريط إجراءات الحصة (ضغطة واحدة من أي تبويب) ----------
// الأزرار دي بتعمل نفس اللي زراير التبويبات بتعمله بالظبط (بنضغط الزرار الأصلي)،
// فمفيش منطق مكرر ومفيش احتمال إن السلوك يختلف بين الاتنين.
(function wireQuickBar() {
  const revealBtn = document.getElementById('revealQuiz');
  const quickReveal = document.getElementById('quickReveal');
  if (quickReveal && revealBtn) {
    quickReveal.addEventListener('click', () => {
      if (!revealBtn.disabled) revealBtn.click();
    });
    // حالة «أظهر الإجابة» بتتغير في كذا مكان، فبنتبع الزرار الأصلي بدل ما نكرر المنطق
    const sync = () => { quickReveal.disabled = revealBtn.disabled; };
    try { new MutationObserver(sync).observe(revealBtn, { attributes: true, attributeFilter: ['disabled'] }); } catch { /* تجاهل */ }
    sync();
  }

  const quickBank = document.getElementById('quickBank');
  if (quickBank) quickBank.addEventListener('click', () => {
    const bank = document.getElementById('pickFromBank');
    if (bank) bank.click();
  });

  const quickPresent = document.getElementById('quickPresent');
  if (quickPresent) quickPresent.addEventListener('click', () => {
    const all = document.getElementById('markAllPresent');
    if (all && !all.disabled) all.click();
  });

  // سؤال متابعة: ياخد سؤال من البنك ويبعته لللي غلطوا بس — بضغطة واحدة
  const quickFollowup = document.getElementById('quickFollowup');
  const retryBtn = document.getElementById('retryWrong');
  if (quickFollowup) {
    quickFollowup.addEventListener('click', () => {
      const wrong = lastDetail.filter((d) => d.correct === false).map((d) => d.id).filter(Boolean);
      if (!wrong.length) { showStatus('كل الطلاب جاوبوا صح، مفيش حد نعيد له.'); return; }
      let bank = [];
      try { bank = JSON.parse(localStorage.getItem('quizBank') || '[]'); } catch { bank = []; }
      // نفضّل سؤال مختلف عن اللي لسه اتشرح، وإلا نعيد نفس السؤال
      const current = lastQuizConfig ? lastQuizConfig.text : '';
      const candidates = bank.filter((q) => q && q.text && q.text !== current);
      const next = candidates.length ? candidates[candidates.length - 1] : null;
      const config = next
        ? { kind: next.kind || 'mcq', text: next.text, options: next.options || [], correct: Number.isInteger(next.correct) ? next.correct : 0, points: 2 }
        : lastQuizConfig;
      if (!config) { showStatus('مفيش سؤال نبعته. ابدأ سؤال الأول.'); return; }
      sendQuiz(config, wrong);
      showStatus(next ? 'اتبعت سؤال متابعة من البنك لللي غلطوا (' + arDigits(wrong.length) + ').' : 'اتعاد نفس السؤال لللي غلطوا (' + arDigits(wrong.length) + ').');
    });
    // بيبقى متاح بس لما يكون فيه حد غلط (نفس شرط زرار «أعد السؤال للغلطانيين»)
    const syncFollow = () => { if (retryBtn) quickFollowup.disabled = retryBtn.hidden; };
    try { new MutationObserver(syncFollow).observe(retryBtn, { attributes: true, attributeFilter: ['hidden'] }); } catch { /* تجاهل */ }
    syncFollow();
  }

  const quickTask = document.getElementById('quickTask');
  if (quickTask) quickTask.addEventListener('click', () => {
    // المدة من خانة «مدة المهمة» مش رقم ثابت، والتأكيد بيقولها بالكلام
    // (التلميح على الزرار مايظهرش على التاتش، فالمدة لازم تتقرا قبل البدء)
    // المدة من خانة «مدة المهمة» مش رقم ثابت — وضغطة واحدة بس:
    // المعلم واقف في حصة، والحوار الزيادة احتكاك. المدة بتتقال في رسالة البدء.
    const mins = numberFieldValue('taskMinutes', 5);
    send({ type: 'task-start', text: 'حل التمرين اللي على السبورة', minutes: mins });
    showStatus('مهمة ' + arCount(mins, AR_FORMS.minutes) + ' بدأت.');
  });
})();
