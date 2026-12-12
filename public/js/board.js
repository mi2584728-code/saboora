// ============================================================
// السبورة المشتركة
// هذا الملف يستخدمه المعلم والطالب معًا.
// فكرته: كل خط نحفظه ككائن { id, tool, color, width, points }
// والنقاط محفوظة كنسب من 0 إلى 1 (وليست بكسلات)
// حتى تظهر السبورة بنفس الشكل على أي شاشة، كبيرة أو صغيرة.
// ============================================================

class Board {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.strokes = [];                 // كل الخطوط (محليًا وعن بعد)
    this.canDraw = options.canDraw || (() => false);
    this.onStrokeStart = options.onStrokeStart || (() => {});
    this.onStrokeMove = options.onStrokeMove || (() => {});
    this.onStrokeEnd = options.onStrokeEnd || (() => {});
    this.color = '#111827';
    this.size = 4;                     // سُمك القلم بالبكسل
    this.tool = 'pen';
    this.drawing = null;               // الخط الذي يرسمه المستخدم الآن

    this.setupCanvas();
    this.redraw();          // نبدأ بلوحة بيضاء نظيفة
    this.bindPointer();
    window.addEventListener('resize', () => { this.setupCanvas(); this.redraw(); });

    // نراقب حجم السبورة: لو اتغير (تكبير الشاشة أو تحميل التنسيقات بعد البداية)
    // نعيد ضبط المقاس حتى تظهر السبورة صح على الهاتف والكمبيوتر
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
    // إذا كان التبويب مخفيًا فلا عرض للسبورة: نحتفظ بالمقاس القديم
    if (!rect.width) return;
    const dpr = window.devicePixelRatio || 1;
    // نحدد الارتفاع بنسبة من العرض: 4:3 على الهاتف، 16:9 على الشاشة الكبيرة
    const ratio = rect.width < 600 ? 1.15 : 0.6;
    const height = Math.round(rect.width * ratio);

    this.canvas.style.height = height + 'px';
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // نرسم بوحدات CSS
    this.width = rect.width;
    this.height = height;
    this.lastWidth = rect.width;
  }

  // تحويل موضع الإصبع/الماوس إلى نسبة من 0 إلى 1
  toPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    ];
  }

  bindPointer() {
    const canvas = this.canvas;

    canvas.addEventListener('pointerdown', (event) => {
      if (!this.canDraw()) return;      // الطالب لا يرسم إلا بإذن المعلم
      canvas.setPointerCapture(event.pointerId);
      const point = this.toPoint(event);

      this.drawing = {
        id: Math.random().toString(36).slice(2) + Date.now().toString(36),
        tool: this.tool,
        color: this.color,
        // نحفظ السُمك كنسبة من عرض السبورة (مثل النقاط) حتى يتناسب مع أي شاشة
        width: this.size / this.width,
        points: [point]
      };

      this.strokes.push(this.drawing);
      this.drawStroke(this.drawing);
      this.onStrokeStart(this.drawing);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!this.drawing) return;
      const point = this.toPoint(event);
      const points = this.drawing.points;
      const last = points[points.length - 1];

      // نرسل النقاط على دفعات صغيرة حتى تكون الحركة مباشرة وخفيفة
      const dx = point[0] - last[0];
      const dy = point[1] - last[1];
      if (Math.hypot(dx, dy) < 0.004) return;

      points.push(point);
      this.drawSegment(this.drawing, last, point);
      this.onStrokeMove(this.drawing.id, [point]);
    });

    const finish = () => {
      if (!this.drawing) return;
      this.onStrokeEnd(this.drawing.id);
      this.drawing = null;
    };

    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('pointerleave', finish);
  }

  // ---------- الرسم ----------

  lineWidthFor(stroke) {
    // العرض محفوظ كنسبة من عرض السبورة، فنحوّله لبكسل حسب حجم شاشتنا
    return Math.max(1, stroke.width * this.width);
  }

  drawStroke(stroke) {
    if (stroke.points.length === 0) return;
    if (stroke.points.length === 1) {
      // نقطة واحدة: نرسم دائرة صغيرة
      const [x, y] = stroke.points[0];
      const radius = this.lineWidthFor(stroke) / 2;
      this.ctx.beginPath();
      this.ctx.fillStyle = stroke.tool === 'eraser' ? '#ffffff' : stroke.color;
      this.ctx.arc(x * this.width, y * this.height, radius, 0, Math.PI * 2);
      this.ctx.fill();
      return;
    }
    for (let i = 1; i < stroke.points.length; i++) {
      this.drawSegment(stroke, stroke.points[i - 1], stroke.points[i]);
    }
  }

  drawSegment(stroke, from, to) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.strokeStyle = stroke.tool === 'eraser' ? '#ffffff' : stroke.color;
    ctx.lineWidth = this.lineWidthFor(stroke);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(from[0] * this.width, from[1] * this.height);
    ctx.lineTo(to[0] * this.width, to[1] * this.height);
    ctx.stroke();
  }

  // إعادة رسم كل شيء (بعد تغيير حجم الشاشة أو بعد "تراجع")
  redraw() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.width, this.height);
    for (const stroke of this.strokes) this.drawStroke(stroke);
  }

  clear() {
    this.strokes = [];
    this.redraw();
  }

  // ---------- استقبال الرسم من الآخرين ----------

  remoteStart(stroke) {
    this.strokes.push(stroke);
    this.drawStroke(stroke);
  }

  remoteMove(id, points) {
    const stroke = this.strokes.find((s) => s.id === id);
    if (!stroke) return;
    const before = stroke.points[stroke.points.length - 1];
    stroke.points.push(...points);
    for (let i = 0; i < points.length; i++) {
      const from = i === 0 ? before : points[i - 1];
      this.drawSegment(stroke, from, points[i]);
    }
  }

  remoteEnd() { /* لا شيء مطلوب حاليًا */ }

  setStrokes(strokes) {
    this.strokes = strokes;
    this.redraw();
  }

  setColor(color) { this.color = color; this.tool = 'pen'; }
  setSize(size) { this.size = size; }
  setTool(tool) { this.tool = tool; }
}
