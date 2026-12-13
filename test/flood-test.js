// اختبار: حماية من إغراق الغرف بغرف وهمية (حد لكل جهاز)
const BASE = process.env.BASE || 'http://127.0.0.1:3200';
const check = (l, ok, extra) => console.log((ok ? 'PASS ' : 'FAIL ') + l + (extra ? ' :: ' + extra : ''));
(async () => {
  const codes = [];
  let blocked = 0;
  for (let i = 0; i < 24; i += 1) {
    const res = await fetch(BASE + '/api/rooms', { method: 'POST' });
    const body = await res.json();
    if (res.status === 429) { blocked += 1; break; }
    if (body.code) codes.push(body.code);
  }
  check('حد أقصى للغرف من نفس الجهاز', blocked === 1, 'created=' + codes.length + ' blocked=' + blocked);
})();
