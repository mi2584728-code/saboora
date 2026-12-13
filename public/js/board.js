// ============================================================
// السبورة المشتركة
// يستخدمها المعلم والطالب معًا.
// كل عنصر على السبورة كائن واحد من نوعين:
//   stroke: { id, kind:'stroke', tool, color, width, points, author }
//   text:   { id, kind:'text', x, y, text, color, size, author }
// والنقاط محفوظة كنسب من 0 إلى 1 (وليست بكسلات) حتى تظهر السبورة
// بنفس الشكل على أي شاشة، كبيرة أو صغيرة.
// الأدوات: قلم، ممحاة، مستقيم، مستطيل، دائرة، نص.
// ============================================================

class Board {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.items = [];                 // كل عناصر السبورة
    this.canDraw = options.canDraw || (() => false);
    this.onStrokeStart = options.onStrokeStart || (() => {});
    this.onStrokeMove = options.onStrokeMove || (() => {});
    this.onStrokeEnd = options.onStrokeEnd || (() => {});
    this.onItemAdd = options.onItemAdd || (() => {});
    this.onItemDelete = options.onItemDelete || (() => {});
    this.onCursor = options.onCursor || (() => {});
    this.onSelect = options.onSelect || (() => {});

    this.color = '#111827';
    this.size = 4;                   // سُمك القلم بالبكسل
    this.tool = 'pen';               // pen | eraser | line | rect | ellipse | text
    this.drawing = null;             // العنصر الذي يرسمه المستخدم الآن
    this.startPoint = null;
    this.grid = false;               // شبكة خلفية
    this.gridSize = 16;              // عدد المربعات في العرض (بند ٤٠٠)
    this.sessionStart = Date.now();  // بداية الجلسة، عشان نعرف ترتيب وزمن كل رسمة (بند ٤١٧)
    this.locked = false;             // السبورة مقفولة
    this.remoteCursors = new Map();  // مؤشرات الآخرين
    this.spotlight = null;           // وضع التظليل: { on, x, y, radius }
    this.pendingText = null;         // رمز أو نص جاهز، بيتحط بالضغط على السبورة
    this.images = new Map();         // صور محمّلة للسبورة: id -> HTMLImageElement
    this.lastSeq = 0;                // آخر رقم تسلسل استقبلناه (لمنع الرسائل المتأخرة)
    this.onStrokeReplace = options.onStrokeReplace || (() => {});
    this.cacheKey = options.cacheKey || null;   // مفتاح حفظ السبورة على الجهاز
    this.cacheTimer = null;
    this.cursorRedrawTimer = null;              // تجميع حركات المؤشرات
    this.lastPoint = [0.5, 0.5];     // آخر مكان وقف عنده المؤشر

    this.setupCanvas();
    this.loadCache();                // نرجّع آخر نسخة محفوظة على الجهاز لو موجودة
    this.redraw();
    this.bindPointer();
    window.addEventListener('resize', () => { this.setupCanvas(); this.redraw(); });

    // نراقب حجم السبورة: لو اتغير (تكبير الشاشة أو تحميل التنسيقات بعد البداية)
    if (window.ResizeObserver) {
      this.observer = new ResizeObserver(() => {
        const width = this.canvas.getBoundingClientRect().width;
        if (width && Math.abs(width - (this.lastWidth || 0)) > 1) {
          this.setupCanvas();
          this.redraw();
        }
      });
      this.observer.observe(this.canvas);
    }
  }

  // ضبط دقة الكانفس حسب حجم الشاشة (حتى لا تكون الخطوط ضبابية)
  setupCanvas() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return;         // التبويب مخفي: نحتفظ بالمقاس القديم
    const dpr = window.devicePixelRatio || 1;
    const ratio = rect.width < 600 ? 1.15 : 0.6; // 4:3 على الهاتف، 16:9 على الكمبيوتر
    const height = Math.round(rect.width * ratio);

    this.canvas.style.height = height + 'px';
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.width = rect.width;
    this.height = height;
    this.lastWidth = rect.width;
  }

  toPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) / rect.width;    // نسبة من عرض الشاشة
    const sy = (event.clientY - rect.top) / rect.height;
    const view = this.view;
    if (!view) return [Math.min(1, Math.max(0, sx)), Math.min(1, Math.max(0, sy))];
    // بنعكس تحويل التكبير عشان الرسم يتحط في مكانه الصح
    const scale = this.viewScale();
    // الشاشة = (الإحداثي - بداية الجزء) × معامل التكبير، فبنعكسها
    return [
      Math.min(1, Math.max(0, sx / scale + view.x)),
      Math.min(1, Math.max(0, sy / scale + view.y))
    ];
  }

  // معامل التكبير لاختيار جزء من السبورة
  viewScale() {
    if (!this.view) return 1;
    return Math.min(1 / this.view.w, 1 / this.view.h);
  }

  // تكبير جزء من السبورة (أو إرجاع العرض الطبيعي بـ null)
  setView(rect) {
    if (!rect || rect.w < 0.05 || rect.h < 0.05) {
      this.view = null;
    } else {
      this.view = {
        x: Math.min(1 - rect.w, Math.max(0, rect.x)),
        y: Math.min(1 - rect.h, Math.max(0, rect.y)),
        w: Math.min(1, rect.w),
        h: Math.min(1, rect.h)
      };
    }
    this.redraw();
  }

  // البحث عن العنصر الأقرب لنقطة الضغط (للممحاة الجزئية)
  hitTest(point) {
    const threshold = 0.03; // حوالي ٣٪ من عرض السبورة
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.kind === 'text') {
        const w = (item.text.length * item.size * 0.6);
        if (Math.abs(point[0] - item.x) < w + 0.03 && Math.abs(point[1] - item.y) < item.size * 1.4) return item;
        continue;
      }
      const points = item.points || [];
      if (points.length === 1) {
        if (Math.hypot(point[0] - points[0][0], point[1] - points[0][1]) < threshold) return item;
        continue;
      }
      if (item.tool === 'line' && points.length >= 2) {
        if (this.distanceToSegment(point, points[0], points[points.length - 1]) < threshold) return item;
        continue;
      }
      if (['rect', 'ellipse', 'triangle', 'arrow', 'star', 'compass'].includes(item.tool) && points.length >= 2) {
        const [x1, y1] = points[0];
        const [x2, y2] = points[points.length - 1];
        const left = Math.min(x1, x2) - threshold;
        const right = Math.max(x1, x2) + threshold;
        const top = Math.min(y1, y2) - threshold;
        const bottom = Math.max(y1, y2) + threshold;
        if (point[0] >= left && point[0] <= right && point[1] >= top && point[1] <= bottom) return item;
        continue;
      }
      for (const p of points) {
        if (Math.hypot(point[0] - p[0], point[1] - p[1]) < threshold) return item;
      }
    }
    return null;
  }

  // المسافة من نقطة إلى قطعة مستقيمة (لاختبار الضغط على خط)
  distanceToSegment(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  }

  bindPointer() {
    const canvas = this.canvas;

    canvas.addEventListener('pointerdown', (event) => {
      if (!this.canDraw() || this.locked) {
        // الطالب اللي مش مسموح له يرسم لسه يقدر يسمع تعليق صوتي على السبورة
        const hit = this.itemAt(this.toPoint(event));
        if (hit && hit.kind === 'audio' && this.onPlayAudio) this.onPlayAudio(hit);
        return;
      }
      // قفل المؤشر على السبورة: لو المتصفح رفضه (مؤشر مش حقيقي أو لمسة اتلغت)
      // بنكمّل عادي بدل ما الرسمة كلها تفشل
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (err) { /* تجاهل */ }
      const point = this.toPoint(event);

      // أداة التكبير: بنختار جزء من السبورة وبنكبّره
      if (this.tool === 'zoom') {
        this.zoomStart = point;
        return;
      }

      // أداة تحديد عنصر: بنختار العنصر اللي تحت الإصبع
      if (this.tool === 'item') {
        const hit = this.itemAt(point);
        this.selectItem(hit);
        if (this.onSelectItem) this.onSelectItem(hit);
        // عنصر صوت: الضغطة بتشغّله
        if (hit && hit.kind === 'audio' && this.onPlayAudio) this.onPlayAudio(hit);
        return;
      }

      // الممحاة الجزئية: تمسح الخط اللي تحت الإصبع فقط
      if (this.tool === 'eraser') {
        const hit = this.hitTest(point);
        if (hit) {
          this.items = this.items.filter((i) => i.id !== hit.id);
          this.redraw();
          this.onItemDelete(hit.id);
        }
        return;
      }

      // أداة النص: نطلب النص من المستخدم ثم نرسله كعنصر
      // لو فيه رمز جاهز متختار من لوحة الرموز، بنحطه في المكان اللي اتضغط عليه
      if (this.tool === 'text') {
        const text = this.pendingText || prompt('اكتب النص الذي تريد إضافته:');
        this.pendingText = null;
        if (text && text.trim()) {
          this.onItemAdd({
            id: 't' + Math.random().toString(36).slice(2) + Date.now().toString(36),
            kind: 'text',
            x: point[0],
            y: point[1],
            text: text.trim().slice(0, 200),
            color: this.color,
            // حجم النص كنسبة من ارتفاع السبورة، وبحد أدنى مقروء على الموبايل
            size: Math.max(0.055, this.size / this.width * 4)
          });
        }
        return;
      }

      this.startPoint = point;
      this.drawing = {
        id: Math.random().toString(36).slice(2) + Date.now().toString(36),
        kind: 'stroke',
        tool: this.tool,
        color: this.color,
        // نحفظ السُمك كنسبة من عرض السبورة حتى يتناسب مع أي شاشة
        width: this.size / this.width,
        points: [point],
        // وقت الرسمة بالنسبة لبداية الجلسة (بند ٤١٧: إعادة تشغيل حركة الرسم)
        t: Date.now() - this.sessionStart
      };

      // الأشكال الهندسية لا ترسل إلا في النهاية (نعرضها كمعاينة محلية)
      if (this.tool === 'pen' || this.tool === 'eraser' || this.tool === 'highlighter') {
        this.items.push(this.drawing);
        this.drawItem(this.drawing);
        this.onStrokeStart(this.drawing);
      }
    });

    canvas.addEventListener('pointermove', (event) => {
      const point = this.toPoint(event);
      this.lastPoint = point;
      this.onCursor(point[0], point[1], this.tool === 'laser');
      // المسطرة بتتحرك مع المؤشر
      if (this.ruler) {
        this.ruler.y = point[1];
        this.redraw();
      }
      // مؤشر الليزر: نقطة حمراء كبيرة بتتحرك مع الإصبع من غير ما ترسم
      if (this.tool === 'laser') {
        this.laser = { x: point[0], y: point[1] };
        this.redraw();
        return;
      }
      // التظليل بيمشي مع المؤشر
      if (this.spotlight && this.spotlight.on && !this.drawing) {
        this.spotlight.x = point[0];
        this.spotlight.y = point[1];
        this.redraw();
      }

      if (!this.drawing) return;

      if (this.tool === 'pen' || this.tool === 'eraser' || this.tool === 'highlighter') {
        const points = this.drawing.points;
        const last = points[points.length - 1];
        // تجاهل الحركات الصغيرة جدًا: رسم أنعم ورسائل أقل
        if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.004) return;
        points.push(point);
        this.drawSegment(this.drawing, last, point);
        this.onStrokeMove(this.drawing.id, [point]);
      } else {
        // معاينة الشكل أثناء السحب
        this.drawing.points[1] = point;
        this.redraw();
        this.drawItem(this.drawing);
      }
    });

    const finish = (event) => {
      if (this.tool === 'zoom') return;   // أداة التكبير ليها معالجها لوحده
      if (!this.drawing) return;
      const shape = this.drawing;
      this.drawing = null;

      if (this.tool === 'pen' || this.tool === 'eraser' || this.tool === 'highlighter') {
        // ضغط الخط: لو النقاط كتير بنبعت نسخة مبسّطة للطلاب (نفس الشكل، بيانات أقل)
        if ((this.tool === 'pen' || this.tool === 'highlighter') && shape.points.length > 24) {
          const simplified = this.simplifyPoints(shape.points);
          if (simplified.length < shape.points.length) {
            shape.points = simplified;
            this.redraw();
            this.onStrokeReplace(shape.id, simplified);
          }
        }
        this.saveCache();
        this.onStrokeEnd(shape.id);
        return;
      }

      // أداة التحديد: نقص الجزء المحدد من السبورة ونحفظه صورة
      if (this.tool === 'select') {
        const end = this.toPoint(event);
        const w = Math.abs(end[0] - this.startPoint[0]);
        const h = Math.abs(end[1] - this.startPoint[1]);
        if (w > 0.02 && h > 0.02) this.onSelect(this.cropArea(this.startPoint, end));
        this.redraw();
        return;
      }

      // شكل هندسي: نرسله بنقطتين (البداية والنهاية)
      const end = this.toPoint(event);
      shape.points = [this.startPoint, end];
      // شكل صغير جدًا = ضغطة بالغلط
      if (Math.abs(end[0] - this.startPoint[0]) < 0.01 &&
          Math.abs(end[1] - this.startPoint[1]) < 0.01) {
        this.redraw();
        return;
      }
      this.items.push(shape);
      this.redraw();
      this.onStrokeStart(shape);   // نستخدم نفس مسار الإرسال
      this.onStrokeEnd(shape.id);
    };

    canvas.addEventListener('pointerup', (event) => {
      if (this.tool === 'zoom' && this.zoomStart) {
        const end = this.toPoint(event);
        const start = this.zoomStart;
        this.zoomStart = null;
        const rect = {
          x: Math.min(start[0], end[0]),
          y: Math.min(start[1], end[1]),
          w: Math.abs(end[0] - start[0]),
          h: Math.abs(end[1] - start[1])
        };
        if (rect.w > 0.08 && rect.h > 0.08) {
          this.setView(rect);
          if (this.onZoom) this.onZoom(this.view);
        }
        return;
      }
    });

    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('pointerleave', (event) => {
      if (this.drawing && this.drawing.kind === 'stroke' && this.tool === 'pen') finish(event);
    });
  }

  // نقبل الرسالة لو رقمها أحدث من آخر رقم وصلنا (الرسائل القديمة بتترمي)
  acceptSeq(seq) {
    if (typeof seq !== 'number') return true;
    if (seq <= this.lastSeq) return false;
    this.lastSeq = seq;
    return true;
  }

  // تبسيط الخط: بنشيل النقاط اللي مش بتغيّر شكل الخط (RDP)
  simplifyPoints(points, tolerance = 0.0015) {
    if (points.length < 3) return points;

    const sqDist = (p, a, b) => {
      let x = a[0];
      let y = a[1];
      let dx = b[0] - x;
      let dy = b[1] - y;
      if (dx !== 0 || dy !== 0) {
        const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
        if (t > 1) { x = b[0]; y = b[1]; }
        else if (t > 0) { x += dx * t; y += dy * t; }
      }
      dx = p[0] - x;
      dy = p[1] - y;
      return dx * dx + dy * dy;
    };

    const keep = new Array(points.length).fill(false);
    keep[0] = true;
    keep[points.length - 1] = true;
    const stack = [[0, points.length - 1]];
    const tolSq = tolerance * tolerance;

    while (stack.length) {
      const [first, last] = stack.pop();
      let maxDist = 0;
      let index = -1;
      for (let i = first + 1; i < last; i++) {
        const d = sqDist(points[i], points[first], points[last]);
        if (d > maxDist) { maxDist = d; index = i; }
      }
      if (maxDist > tolSq && index > 0) {
        keep[index] = true;
        stack.push([first, index], [index, last]);
      }
    }
    return points.filter((_, i) => keep[i]);
  }

  // ---------- حفظ مؤقت على الجهاز ----------
  // الهدف: لو النت قطع أو الصفحة اتعملها تحديث، السبورة تفضل ظاهرة
  loadCache() {
    if (!this.cacheKey) return;
    try {
      const raw = localStorage.getItem(this.cacheKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved) && saved.length) {
        this.items = saved;
        for (const item of this.items) this.ensureImage(item);
      }
    } catch { /* نسخة تالفة: بنتجاهلها */ }
  }

  saveCache() {
    if (!this.cacheKey) return;
    clearTimeout(this.cacheTimer);
    this.cacheTimer = setTimeout(() => {
      try {
        const json = JSON.stringify(this.items);
        // حد للحجم: الصور الكبيرة ممكن تتعدى مساحة التخزين
        if (json.length < 1500000) localStorage.setItem(this.cacheKey, json);
      } catch { /* المساحة مليانة: بنكمل من غير حفظ */ }
    }, 800);
  }

  // ---------- الرسم ----------

  lineWidthFor(item) {
    return Math.max(1, item.width * this.width);
  }

  drawItem(item) {
    if (item.kind === 'text') return this.drawText(item);
    if (item.kind === 'image') return this.drawImage(item);
    if (item.kind === 'table') return this.drawTable(item);
    if (item.kind === 'audio') return this.drawAudio(item);
    const points = item.points || [];
    if (points.length === 0) return;

    const ctx = this.ctx;
    const color = item.tool === 'eraser' ? '#ffffff' : item.color;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = this.lineWidthFor(item);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (item.tool === 'highlighter') {
      // قلم فسفوري: لون شفاف وأعرض من القلم العادي
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = ctx.lineWidth * 2.5;
      for (let i = 1; i < points.length; i++) this.drawSegment(item, points[i - 1], points[i]);
      ctx.globalAlpha = 1;
      return;
    }

    if (item.tool === 'pen' || item.tool === 'eraser') {
      if (points.length === 1) {
        const [x, y] = points[0];
        ctx.beginPath();
        ctx.arc(x * this.width, y * this.height, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      for (let i = 1; i < points.length; i++) this.drawSegment(item, points[i - 1], points[i]);
      return;
    }

    // الأشكال: نرسم من أول نقطة إلى آخر نقطة
    const [x1, y1] = points[0];
    const [x2, y2] = points[points.length - 1];
    const left = Math.min(x1, x2) * this.width;
    const top = Math.min(y1, y2) * this.height;
    const w = Math.abs(x2 - x1) * this.width;
    const h = Math.abs(y2 - y1) * this.height;

    ctx.beginPath();
    if (item.tool === 'line') {
      ctx.moveTo(x1 * this.width, y1 * this.height);
      ctx.lineTo(x2 * this.width, y2 * this.height);
    } else if (item.tool === 'rect') {
      ctx.rect(left, top, w, h);
    } else if (item.tool === 'ellipse') {
      ctx.ellipse(left + w / 2, top + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else if (item.tool === 'triangle') {
      ctx.moveTo(left + w / 2, top);
      ctx.lineTo(left + w, top + h);
      ctx.lineTo(left, top + h);
      ctx.closePath();
    } else if (item.tool === 'arrow') {
      // سهم: خط + رأس سهم في النهاية
      const dx = (x2 - x1) * this.width;
      const dy = (y2 - y1) * this.height;
      const angle = Math.atan2(dy, dx);
      const head = Math.max(12, Math.min(28, Math.hypot(dx, dy) / 4));
      ctx.moveTo(x1 * this.width, y1 * this.height);
      ctx.lineTo(x2 * this.width, y2 * this.height);
      ctx.moveTo(x2 * this.width - head * Math.cos(angle - Math.PI / 7), y2 * this.height - head * Math.sin(angle - Math.PI / 7));
      ctx.lineTo(x2 * this.width, y2 * this.height);
      ctx.lineTo(x2 * this.width - head * Math.cos(angle + Math.PI / 7), y2 * this.height - head * Math.sin(angle + Math.PI / 7));
    } else if (item.tool === 'compass') {
      // فرجار: دايرة كاملة مركزها أول نقطة ونص قطرها المسافة للسحب
      const cx = x1 * this.width;
      const cy = y1 * this.height;
      const radius = Math.hypot((x2 - x1) * this.width, (y2 - y1) * this.height);
      ctx.moveTo(cx + radius, cy);
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    } else if (item.tool === 'star') {
      // نجمة خماسية جوه المربع المحيط
      const cx = left + w / 2;
      const cy = top + h / 2;
      const outer = Math.max(w, h) / 2;
      const inner = outer * 0.45;
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 === 0 ? outer : inner;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        const px = cx + radius * Math.cos(angle);
        const py = cy + radius * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    ctx.stroke();
  }

  // صورة على السبورة: بنحمّلها مرة واحدة وبعدين نرسمها في مكانها
  drawImage(item) {
    const img = this.images.get(item.id);
    if (!img || !img.complete || !img.naturalWidth) {
      this.ensureImage(item);
      return;
    }
    this.ctx.drawImage(
      img,
      item.x * this.width,
      item.y * this.height,
      (item.w || 0.6) * this.width,
      (item.h || 0.4) * this.height
    );
  }

  ensureImage(item) {
    if (!item || item.kind !== 'image' || this.images.has(item.id)) return;
    const img = new Image();
    img.onload = () => this.redraw();
    img.src = item.src;
    this.images.set(item.id, img);
  }

  // جدول بسيط: خطوط أفقية ورأسية بنفس لون القلم
  drawTable(item) {
    const ctx = this.ctx;
    const x = item.x * this.width;
    const y = item.y * this.height;
    const w = item.w * this.width;
    const h = item.h * this.height;
    const rows = Math.max(1, Math.min(12, item.rows || 3));
    const cols = Math.max(1, Math.min(8, item.cols || 3));
    ctx.save();
    ctx.strokeStyle = item.color || '#111827';
    ctx.lineWidth = Math.max(1, (item.width || 0.004) * this.width);
    ctx.beginPath();
    for (let r = 0; r <= rows; r++) {
      const yy = y + (h * r) / rows;
      ctx.moveTo(x, yy);
      ctx.lineTo(x + w, yy);
    }
    for (let c = 0; c <= cols; c++) {
      const xx = x + (w * c) / cols;
      ctx.moveTo(xx, y);
      ctx.lineTo(xx, y + h);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawText(item) {
    const ctx = this.ctx;
    const size = Math.max(10, item.size * this.height);
    ctx.fillStyle = item.color;
    // المعادلات بخط ثابت العرض عشان الرموز تبان مضبوطة
    ctx.font = item.math
      ? 'italic ' + size + 'px "Cambria Math", "Times New Roman", serif'
      : size + 'px "Segoe UI", "Tahoma", "Noto Sans Arabic", sans-serif';
    ctx.textBaseline = 'top';
    ctx.direction = 'rtl';
    const x = item.x * this.width;
    const y = item.y * this.height;
    ctx.fillText(item.text, x, y);
    if (item.underline || item.href) {
      const width = ctx.measureText(item.text).width;
      ctx.beginPath();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = Math.max(1, size / 14);
      ctx.moveTo(x, y + size * 1.1);
      ctx.lineTo(x + width, y + size * 1.1);
      ctx.stroke();
    }
  }

  // إطار متقطّع حوالين العنصر المختار
  drawSelectionFrame() {
    const item = this.getSelected();
    if (!item) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#2563eb';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    let x = 0; let y = 0; let w = 0.2; let h = 0.2;
    if (item.kind === 'text') {
      x = item.x; y = item.y; w = 0.3; h = Math.max(0.04, item.size * 1.4);
    } else if (item.kind === 'image' || item.kind === 'table') {
      x = item.x; y = item.y; w = item.w || 0.3; h = item.h || 0.2;
    } else {
      const points = item.points || [];
      if (!points.length) { ctx.restore(); return; }
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      x = Math.min(...xs); y = Math.min(...ys);
      w = Math.max(...xs) - x; h = Math.max(...ys) - y;
    }
    ctx.strokeRect(x * this.width - 4, y * this.height - 4, w * this.width + 8, h * this.height + 8);
    ctx.restore();
  }

  drawSegment(item, from, to) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.strokeStyle = item.tool === 'eraser' ? '#ffffff' : item.color;
    ctx.lineWidth = this.lineWidthFor(item);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(from[0] * this.width, from[1] * this.height);
    ctx.lineTo(to[0] * this.width, to[1] * this.height);
    ctx.stroke();
  }

  // تعليق صوتي: دايرة بميكروفون ومدة التسجيل (بند ٤٠٨)
  drawAudio(item) {
    const ctx = this.ctx;
    const x = item.x * this.width;
    const y = item.y * this.height;
    const w = Math.max(60, (item.w || 0.12) * this.width);
    const h = Math.max(44, (item.h || 0.08) * this.height);
    ctx.save();
    ctx.fillStyle = item.playing ? '#dcfce7' : '#eef2ff';
    ctx.strokeStyle = item.playing ? '#16a34a' : '#4f46e5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 10);
    else ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.font = Math.round(h * 0.42) + 'px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const label = (item.playing ? '⏸ ' : '🔊 ') + (item.seconds ? item.seconds + 'ث' : 'صوت');
    ctx.fillText(label, x + w - 10, y + h / 2);
    ctx.restore();
  }

  drawGrid() {
    if (!this.grid) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    const step = this.width / (this.gridSize || 16);
    for (let x = step; x < this.width; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.height); ctx.stroke();
    }
    for (let y = step; y < this.height; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.width, y); ctx.stroke();
    }
    ctx.restore();
  }

  drawCursors() {
    for (const cursor of this.remoteCursors.values()) {
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.fillStyle = '#dc2626';
      ctx.arc(cursor.x * this.width, cursor.y * this.height, cursor.laser ? 12 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.font = '11px "Segoe UI", "Tahoma", sans-serif';
      ctx.fillText(cursor.name, cursor.x * this.width + 8, cursor.y * this.height - 8);
      ctx.restore();
    }
  }

  // المسطرة: شريط أفقي شفاف بعلامات، بيتحرك مع المؤشر كدليل
  drawRuler() {
    if (!this.ruler) return;
    const ctx = this.ctx;
    const y = this.ruler.y * this.height;
    ctx.save();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
    ctx.fillRect(0, y - 18, this.width, 36);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.7)';
    ctx.lineWidth = 1;
    for (let x = 0; x < this.width; x += 40) {
      const tall = (x / 40) % 5 === 0;
      ctx.beginPath();
      ctx.moveTo(x, y - (tall ? 12 : 6));
      ctx.lineTo(x, y + (tall ? 12 : 6));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(this.width, y);
    ctx.stroke();
    ctx.restore();
  }

  // نقطة الليزر: دايرة حمراء شفافة حوالين مكان المؤشر
  drawLaser() {
    if (!this.laser) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.fillStyle = 'rgba(220, 38, 38, 0.85)';
    ctx.arc(this.laser.x * this.width, this.laser.y * this.height, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
    ctx.arc(this.laser.x * this.width, this.laser.y * this.height, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // تظليل جزء من السبورة: نعتّم كل حاجة ما عدا دايرة حوالين مؤشر المعلم
  drawSpotlight() {
    const s = this.spotlight;
    if (!s || !s.on) return;
    const ctx = this.ctx;
    const cx = s.x * this.width;
    const cy = s.y * this.height;
    const r = Math.max(40, (s.radius || 0.18) * this.width);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.width, this.height);
    ctx.arc(cx, cy, r, 0, Math.PI * 2, true);   // ثقب في النص
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fill();
    ctx.restore();
  }

  // إطار متقطع أثناء سحب أداة التحديد
  drawSelectionPreview() {
    if (!this.drawing || this.drawing.tool !== 'select') return;
    const points = this.drawing.points || [];
    if (points.length < 2) return;
    const [x1, y1] = points[0];
    const [x2, y2] = points[points.length - 1];
    const ctx = this.ctx;
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      Math.min(x1, x2) * this.width,
      Math.min(y1, y2) * this.height,
      Math.abs(x2 - x1) * this.width,
      Math.abs(y2 - y1) * this.height
    );
    ctx.restore();
  }

  // ---------- اختيار عنصر واحد وتعديله ----------
  // بنختار العنصر اللي تحت النقطة (الأحدث فوق)
  itemAt(point) {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const item = this.items[i];
      if (this.itemHitTest(item, point)) return item;
    }
    return null;
  }

  // اختبار إصابة عنصر واحد (غير hitTest القديمة اللي بتدور على أقرب عنصر)
  itemHitTest(item, point) {
    const [px, py] = point;
    if (item.kind === 'audio') {
      const w = item.w || 0.12;
      const h = item.h || 0.08;
      return px >= item.x && px <= item.x + w && py >= item.y && py <= item.y + h;
    }
    if (item.kind === 'text') {
      const size = Math.max(10, item.size * this.height) / this.height;
      return px >= item.x - 0.02 && px <= item.x + 0.6 && py >= item.y && py <= item.y + size * 1.4;
    }
    if (item.kind === 'image' || item.kind === 'table') {
      const w = item.w || 0.3;
      const h = item.h || 0.2;
      return px >= item.x && px <= item.x + w && py >= item.y && py <= item.y + h;
    }
    const points = item.points || [];
    if (!points.length) return false;
    if (points.length === 1) {
      return Math.abs(px - points[0][0]) < 0.03 && Math.abs(py - points[0][1]) < 0.03;
    }
    // مسافة تقريبية من كل قطعة خط
    for (let i = 1; i < points.length; i += 1) {
      const [x1, y1] = points[i - 1];
      const [x2, y2] = points[i];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = dx * dx + dy * dy;
      let t = len ? ((px - x1) * dx + (py - y1) * dy) / len : 0;
      t = Math.max(0, Math.min(1, t));
      const nx = x1 + t * dx;
      const ny = y1 + t * dy;
      if (Math.hypot(px - nx, py - ny) < 0.025) return true;
    }
    return false;
  }

  selectItem(item) {
    this.selectedId = item ? item.id : null;
    this.redraw();
  }

  getSelected() {
    return (this.items || []).find((item) => item.id === this.selectedId) || null;
  }

  // نسخة من العنصر المحدد (بنزحزحها شوية عشان تبان)
  duplicateSelected() {
    const item = this.getSelected();
    if (!item) return null;
    const copy = JSON.parse(JSON.stringify(item));
    copy.id = 'copy-' + Math.random().toString(36).slice(2, 9);
    if (Array.isArray(copy.points)) copy.points = copy.points.map(([x, y]) => [Math.min(0.97, x + 0.03), Math.min(0.97, y + 0.03)]);
    if (typeof copy.x === 'number') copy.x = Math.min(0.9, copy.x + 0.03);
    if (typeof copy.y === 'number') copy.y = Math.min(0.9, copy.y + 0.03);
    this.items.push(copy);
    this.selectedId = copy.id;
    this.redraw();
    return copy;
  }

  recolorSelected(color) {
    const item = this.getSelected();
    if (!item) return null;
    item.color = color;
    this.redraw();
    return item;
  }

  rotateSelected(degrees) {
    const item = this.getSelected();
    if (!item) return null;
    item.rotation = ((item.rotation || 0) + degrees) % 360;
    this.redraw();
    return item;
  }

  // الطبقات: نغيّر ترتيب العنصر في المصفوفة
  moveSelected(step) {
    const index = (this.items || []).findIndex((item) => item.id === this.selectedId);
    if (index === -1) return null;
    const item = this.items[index];
    this.items.splice(index, 1);
    const target = Math.max(0, Math.min(this.items.length, index + step));
    this.items.splice(target, 0, item);
    this.redraw();
    return item;
  }

  // محاذاة العنصر المحدد مع حدود السبورة (بند ٣٩٥)
  // where: left / centerX / right / top / middle / bottom
  alignSelected(where) {
    const item = this.getSelected();
    if (!item) return null;

    // لو العنصر خط أو شكل، بنزحزح نقاطه
    if (Array.isArray(item.points) && item.points.length) {
      const xs = item.points.map((p) => p[0]);
      const ys = item.points.map((p) => p[1]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      let dx = 0;
      let dy = 0;
      if (where === 'left') dx = 0.02 - minX;
      if (where === 'right') dx = 0.98 - maxX;
      if (where === 'centerX') dx = 0.5 - (minX + maxX) / 2;
      if (where === 'top') dy = 0.02 - minY;
      if (where === 'bottom') dy = 0.98 - maxY;
      if (where === 'middle') dy = 0.5 - (minY + maxY) / 2;
      item.points = item.points.map(([x, y]) => [x + dx, y + dy]);
    } else {
      const w = item.w || 0.2;
      const h = item.h || 0.1;
      if (where === 'left') item.x = 0.02;
      if (where === 'right') item.x = 0.98 - w;
      if (where === 'centerX') item.x = 0.5 - w / 2;
      if (where === 'top') item.y = 0.02;
      if (where === 'bottom') item.y = 0.98 - h;
      if (where === 'middle') item.y = 0.5 - h / 2;
    }
    this.redraw();
    return item;
  }

  // إعادة تشغيل حركة الرسم (بند ٤١٧): بنمسح الشاشة ونرسم بالترتيب
  // بنفس الترتيب اللي اترسم بيه، وبسرعة متناسبة مع الوقت الحقيقي (بحد أقصى ٢٠ ثانية)
  replay({ onDone, speed = 1 } = {}) {
    if (this.replaying) return false;
    const items = this.items.slice().sort((a, b) => (a.t || 0) - (b.t || 0));
    if (!items.length) return false;
    this.replaying = true;
    const all = this.items;
    this.items = [];
    this.redraw();

    const startT = items[0].t || 0;
    const endT = items[items.length - 1].t || startT;
    const span = Math.max(1, endT - startT);
    const maxMs = 20000;
    const scale = Math.min(1 / Math.max(0.1, speed), maxMs / span);

    items.forEach((item) => {
      const delay = Math.max(0, (item.t || startT) - startT) * scale;
      item.__replayTimer = setTimeout(() => {
        this.items.push(item);
        this.redraw();
      }, delay);
    });

    const total = span * scale + 300;
    this.__replayEnd = setTimeout(() => {
      this.items = all;
      this.replaying = false;
      this.redraw();
      if (onDone) onDone();
    }, total);
    return true;
  }

  stopReplay() {
    if (!this.replaying) return;
    clearTimeout(this.__replayEnd);
    this.items.forEach((item) => clearTimeout(item.__replayTimer));
    this.replaying = false;
    this.redraw();
  }

  // فلتر عرض (مش بيغيّر البيانات، بس بيخفي عناصر من الرسم)
  setFilter(fn) {
    this.filter = typeof fn === 'function' ? fn : null;
    this.redraw();
  }

  redraw() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.width, this.height);
    // تكبير جزء: بنكبّر الرسم نفسه (الخلفية بتفضل بيضاء)
    const scale = this.viewScale();
    this.ctx.save();
    if (this.view) {
      this.ctx.translate(-this.view.x * this.width * scale, -this.view.y * this.height * scale);
      this.ctx.scale(scale, scale);
    }
    this.drawGrid();
    for (const item of this.items) {
      // فلتر اختياري: المعلم يقدر يخفي رسم الطلاب مؤقتًا
      if (this.filter && !this.filter(item)) continue;
      if (item.rotation) {
        // تدوير العنصر حوالين مركزه
        const ctx = this.ctx;
        const cx = ((item.x || 0) + (item.w || 0.2) / 2) * this.width;
        const cy = ((item.y || 0) + (item.h || 0.1) / 2) * this.height;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((item.rotation * Math.PI) / 180);
        ctx.translate(-cx, -cy);
        this.drawItem(item);
        ctx.restore();
      } else {
        this.drawItem(item);
      }
    }
    this.drawSelectionFrame();
    this.drawCursors();
    this.drawRuler();
    this.drawLaser();
    this.drawSelectionPreview();
    this.drawSpotlight();
    this.ctx.restore();
  }

  // قص جزء من السبورة كصورة PNG (بنفس دقة الشاشة)
  cropArea(a, b) {
    const x1 = Math.min(a[0], b[0]) * this.canvas.width;
    const x2 = Math.max(a[0], b[0]) * this.canvas.width;
    const y1 = Math.min(a[1], b[1]) * this.canvas.height;
    const y2 = Math.max(a[1], b[1]) * this.canvas.height;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(x2 - x1));
    out.height = Math.max(1, Math.round(y2 - y1));
    out.getContext('2d').drawImage(this.canvas, x1, y1, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  clear() {
    this.items = [];
    this.saveCache();
    this.redraw();
  }

  // ---------- استقبال ما يرسمه الآخرون ----------

  remoteStart(item) {
    this.items.push(item);
    this.drawItem(item);
    this.saveCache();
  }

  remoteMove(id, points) {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    const before = item.points[item.points.length - 1];
    item.points.push(...points);
    for (let i = 0; i < points.length; i++) {
      const from = i === 0 ? before : points[i - 1];
      this.drawSegment(item, from, points[i]);
    }
    this.saveCache();
  }

  remoteEnd() { this.saveCache(); }

  // خط اتبسط عند صاحبه: نستبدل نقاطه ونعيد الرسم
  replaceStroke(id, points) {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    item.points = points;
    this.saveCache();
    this.redraw();
  }

  addItem(item) {
    this.items.push(item);
    this.saveCache();
    if (item.kind === 'image') this.ensureImage(item);
    this.drawItem(item);
  }

  removeItem(id) {
    this.items = this.items.filter((i) => i.id !== id);
    this.saveCache();
    this.redraw();
  }

  setStrokes(items) {
    this.items = items || [];
    for (const item of this.items) this.ensureImage(item);
    this.saveCache();
    this.redraw();
  }

  setGrid(on) { this.grid = Boolean(on); this.redraw(); }

  // حجم الشبكة: ٨ كبيرة، ١٦ متوسطة، ٣٢ صغيرة
  setGridSize(size) {
    const value = Number(size);
    if (![8, 16, 32].includes(value)) return;
    this.gridSize = value;
    this.redraw();
  }
  setPendingText(text) { this.pendingText = text; }
  setSpotlight(s) { this.spotlight = s && s.on ? { on: true, x: s.x ?? 0.5, y: s.y ?? 0.5, radius: s.radius || 0.18 } : null; this.redraw(); }
  setLocked(on) { this.locked = Boolean(on); }

  // مؤشرات الآخرين بتتحرك كتير: مش بنعيد رسم السبورة كلها مع كل حركة،
  // بنجمعهم ونرسم مرة واحدة كل ~٨٠ مللي (توفير كبير على الهواتف الضعيفة)
  setRemoteCursor(name, x, y, laser) {
    this.remoteCursors.set(name, { name, x, y, laser: Boolean(laser) });
    if (this.cursorRedrawTimer) return;
    this.cursorRedrawTimer = setTimeout(() => {
      this.cursorRedrawTimer = null;
      this.redraw();
    }, 80);
  }

  // صورة PNG من السبورة الحالية
  // تصدير السبورة كصورة بدقة أعلى من الشاشة (على الأقل ٢×، وبحد أقصى ٢٤٠٠ بكسل عرض)
  // عشان النص والكتابة يبقوا مقروئين لما تتبعت لطلاب أو تتحفظ.
  toPng(scaleWanted) {
    const wanted = Number(scaleWanted) || 3;
    const scale = Math.max(2, Math.min(wanted, Math.floor(2400 / Math.max(1, this.width)) || 2));
    const savedCtx = this.ctx;
    const savedCursors = new Map(this.remoteCursors);
    const savedLaser = this.laser;
    const off = document.createElement('canvas');
    off.width = Math.round(this.width * scale);
    off.height = Math.round(this.height * scale);
    const octx = off.getContext('2d');
    octx.scale(scale, scale);
    // الصورة تبقى السبورة بس: من غير مؤشرات الآخرين ولا الليزر ولا إطار التحديد
    this.ctx = octx;
    this.remoteCursors.clear();
    this.laser = null;
    const savedSelected = this.selectedId;
    this.selectedId = null;
    this.redraw();
    const url = off.toDataURL('image/png');
    // نرجّع كل حاجة زي ما كانت ونعيد رسم الشاشة
    this.ctx = savedCtx;
    this.selectedId = savedSelected;
    this.remoteCursors = savedCursors;
    this.laser = savedLaser;
    this.redraw();
    return url;
  }

  setColor(color) { this.color = color; if (this.tool === 'eraser') this.tool = 'pen'; }
  setSize(size) { this.size = size; }
  setTool(tool) { this.tool = tool; }
}
