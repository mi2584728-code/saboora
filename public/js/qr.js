// مولد QR بسيط مكتوب بإيدنا من غير أي مكتبة خارجية.
// بيدعم وضع البايت (اللينكات كلها ASCII)، تصحيح الأخطاء مستوى L، والإصدارات 1 لـ 5.
// الوظيفة الأساسية: SabooraQR.matrix(text) بترجّع مصفوفة true/false (true = مربع أسود).
(function (root) {
  const DATA_BYTES = { 1: 19, 2: 34, 3: 55, 4: 80, 5: 108 };   // عدد بايتات البيانات
  const ECC_BYTES = { 1: 7, 2: 10, 3: 15, 4: 20, 5: 26 };        // بايتات التصحيح
  const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30] };

  // جدول GF(256) للضرب والقسمة (نفس المعيار المستخدم في QR)
  const EXP = new Array(512);
  const LOG = new Array(256);
  (function buildTables() {
    let value = 1;
    for (let i = 0; i < 255; i += 1) {
      EXP[i] = value;
      LOG[value] = i;
      value <<= 1;
      if (value & 0x100) value ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
  })();

  function mul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  // بايتات تصحيح الأخطاء (Reed-Solomon)
  function reedSolomon(data, eccLength) {
    let generator = [1];
    for (let i = 0; i < eccLength; i += 1) {
      const next = new Array(generator.length + 1).fill(0);
      for (let j = 0; j < generator.length; j += 1) {
        next[j] ^= generator[j];
        next[j + 1] ^= mul(generator[j], EXP[i]);
      }
      generator = next;
    }
    const remainder = new Array(eccLength).fill(0);
    for (const byte of data) {
      const factor = byte ^ remainder[0];
      remainder.shift();
      remainder.push(0);
      for (let i = 0; i < eccLength; i += 1) {
        remainder[i] ^= mul(generator[i + 1], factor);
      }
    }
    return remainder;
  }

  function pickVersion(text) {
    const bytes = text.length;   // اللينك كله ASCII
    for (let version = 1; version <= 5; version += 1) {
      if (bytes <= DATA_BYTES[version]) return version;
    }
    return null;
  }

  function encodeData(text, version) {
    const capacity = DATA_BYTES[version];
    const bits = [];
    const push = (value, length) => {
      for (let i = length - 1; i >= 0; i -= 1) bits.push((value >> i) & 1);
    };
    push(0b0100, 4);           // وضع البايت
    push(text.length, 8);      // عدد الحروف
    for (let i = 0; i < text.length; i += 1) push(text.charCodeAt(i) & 0xff, 8);

    const maxBits = capacity * 8;
    const terminator = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < terminator; i += 1) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const bytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
      bytes.push(byte);
    }
    const pads = [0xec, 0x11];
    let padIndex = 0;
    while (bytes.length < capacity) {
      bytes.push(pads[padIndex % 2]);
      padIndex += 1;
    }
    return bytes;
  }

  // تنسيق المعلومات (مستوى التصحيح + رقم القناع) مع كود BCH
  function formatBits(eccLevelBits, mask) {
    const data = (eccLevelBits << 3) | mask;
    let value = data << 10;
    for (let i = 4; i >= 0; i -= 1) {
      if ((value >> (i + 10)) & 1) value ^= 0x537 << i;
    }
    return ((data << 10) | value) ^ 0x5412;
  }

  function matrix(text) {
    const version = pickVersion(text);
    if (!version) return null;

    const size = 17 + version * 4;
    const grid = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));

    const setFn = (x, y, dark) => {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      grid[y][x] = Boolean(dark);
      isFunction[y][x] = true;
    };

    // أنماط الزوايا (المربعات الكبيرة)
    const drawFinder = (x0, y0) => {
      for (let dy = -1; dy <= 7; dy += 1) {
        for (let dx = -1; dx <= 7; dx += 1) {
          const x = x0 + dx;
          const y = y0 + dy;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
          const border = dx === 0 || dx === 6 || dy === 0 || dy === 6;
          const core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
          setFn(x, y, inside && (border || core));
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(size - 7, 0);
    drawFinder(0, size - 7);

    // خطوط التوقيت
    for (let i = 8; i < size - 8; i += 1) {
      setFn(i, 6, i % 2 === 0);
      setFn(6, i, i % 2 === 0);
    }

    // أنماط المحاذاة
    const centers = ALIGN[version];
    centers.forEach((cy) => {
      centers.forEach((cx) => {
        const nearFinder = (cx <= 8 && cy <= 8) || (cx >= size - 9 && cy <= 8) || (cx <= 8 && cy >= size - 9);
        if (nearFinder) return;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) {
            const ring = Math.max(Math.abs(dx), Math.abs(dy));
            setFn(cx + dx, cy + dy, ring !== 1);
          }
        }
      });
    });

    // خانة معلومات التنسيق + المربع الغامق الثابت
    const bits = formatBits(0b01, 0);   // مستوى L + القناع 0
    const bit = (index) => ((bits >> index) & 1) === 1;
    for (let i = 0; i < 6; i += 1) setFn(i, 8, bit(i));
    setFn(7, 8, bit(6));
    setFn(8, 8, bit(7));
    setFn(8, 7, bit(8));
    for (let i = 9; i < 15; i += 1) setFn(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i += 1) setFn(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) setFn(8, size - 15 + i, bit(i));
    setFn(8, size - 8, true);

    // البيانات + التصحيح
    const data = encodeData(text, version);
    const ecc = reedSolomon(data, ECC_BYTES[version]);
    const codewords = data.concat(ecc);

    let bitIndex = 0;
    const totalBits = codewords.length * 8;
    const nextBit = () => {
      if (bitIndex >= totalBits) return 0;
      const byte = codewords[bitIndex >> 3];
      const value = (byte >> (7 - (bitIndex & 7))) & 1;
      bitIndex += 1;
      return value;
    };

    // الترتيب المتعرج: عمودين عمودين من اليمين للشمال
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert += 1) {
        for (let j = 0; j < 2; j += 1) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (isFunction[y][x]) continue;
          const value = nextBit();
          const masked = ((x + y) % 2 === 0) ? value ^ 1 : value;   // القناع 0
          grid[y][x] = masked === 1;
        }
      }
    }

    return grid;
  }

  const api = { matrix, pickVersion, encodeData, reedSolomon };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SabooraQR = api;
})(typeof window !== 'undefined' ? window : globalThis);
