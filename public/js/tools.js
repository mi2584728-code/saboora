/* أدوات الحصة — عشر أدوات بتشتغل على الجهاز، والأسماء والقوائم بتتحفظ في المتصفح. */
(function () {
  var KEY = 'saboora.tools.v1';
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { saved = {}; }

  var $ = function (id) { return document.getElementById(id); };
  var names = function () {
    return $('names').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  };
  var teamA = saved.teamA || 0;
  var teamB = saved.teamB || 0;
  var questions = saved.questions || [];

  function save() {
    saved.names = $('names').value;
    saved.teamA = teamA;
    saved.teamB = teamB;
    saved.questions = questions;
    saved.pool = $('pool').value;
    saved.notes = $('sum-notes').value;
    saved.goals = $('plan-goals').value;
    saved.steps = $('plan-steps').value;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ }
  }

  $('names').value = saved.names || 'أحمد محمد\nسارة علي\nيوسف طارق\nمريم حسن\nعمر خالد\nجنى مصطفى';
  $('pool').value = saved.pool || 'ما هو المتجه؟\nاذكر قانون نيوتن الأول\nما الفرق بين السرعة والعجلة؟';
  $('sum-notes').value = saved.notes || '';
  $('plan-goals').value = saved.goals || 'يفهم الطالب المفهوم الأساسي\nيحل ٣ مسائل بنفسه';
  $('plan-steps').value = saved.steps || 'مراجعة سريعة ٥ دقايق\nشرح المفهوم ١٥ دقيقة\nتدريب في مجموعات ١٥ دقيقة\nتقييم ختامي ٥ دقايق';

  function count() { $('names-count').textContent = names().length + ' طالب'; }

  $('names-save').onclick = function () { count(); save(); $('names-count').textContent = names().length + ' طالب — اتحفظوا'; };
  $('names-csv').onclick = function () {
    var rows = [['الاسم']].concat(names().map(function (n) { return [n]; }));
    var text = '\ufeff' + rows.map(function (r) { return '"' + String(r[0]).replace(/"/g, '""') + '"'; }).join('\r\n');
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'students.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  };

  /* 1) عجلة الأسماء */
  var spinning = false;
  $('wheel-spin').onclick = function () {
    var list = names();
    if (!list.length || spinning) return;
    spinning = true;
    var out = $('wheel-out');
    out.className = 'big';
    var i = 0;
    var timer = setInterval(function () {
      out.textContent = list[i % list.length];
      i += 1;
      if (i > 16) {
        clearInterval(timer);
        out.textContent = list[Math.floor(Math.random() * list.length)];
        out.className = 'pick';
        spinning = false;
      }
    }, 90);
  };

  /* 2) مؤقت */
  var left = 300;
  var ticking = null;
  function paintTimer() {
    $('timer-out').textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
  }
  function beep() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.frequency.value = 880;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.value = 0.15;
      osc.start();
      setTimeout(function () { osc.stop(); ctx.close(); }, 700);
    } catch (e) { /* no audio */ }
  }
  $('timer-start').onclick = function () {
    if (ticking) return;
    left = (Number($('timer-min').value) || 5) * 60;
    paintTimer();
    ticking = setInterval(function () {
      left -= 1;
      if (left <= 0) { clearInterval(ticking); ticking = null; left = 0; beep(); }
      paintTimer();
    }, 1000);
  };
  $('timer-pause').onclick = function () { clearInterval(ticking); ticking = null; };
  $('timer-reset').onclick = function () {
    clearInterval(ticking);
    ticking = null;
    left = (Number($('timer-min').value) || 5) * 60;
    paintTimer();
  };
  paintTimer();

  /* 3) النقاط */
  function paintTeams() {
    $('team-a').textContent = teamA;
    $('team-b').textContent = teamB;
  }
  document.querySelectorAll('[data-team]').forEach(function (b) {
    b.onclick = function () {
      var step = Number(b.getAttribute('data-step'));
      if (b.getAttribute('data-team') === 'a') teamA = Math.max(0, teamA + step);
      else teamB = Math.max(0, teamB + step);
      paintTeams();
      save();
    };
  });
  $('teams-reset').onclick = function () { teamA = 0; teamB = 0; paintTeams(); save(); };
  paintTeams();

  /* 4) مجموعات */
  $('groups-go').onclick = function () {
    var list = names().slice();
    var n = Math.max(2, Number($('groups-n').value) || 3);
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    var groups = [];
    for (var g = 0; g < n; g++) groups.push([]);
    list.forEach(function (name, index) { groups[index % n].push(name); });
    $('groups-out').innerHTML = groups.map(function (members, index) {
      return '<div><b>المجموعة ' + (index + 1) + ':</b> ' + members.map(function (m) { return '<span class="chipx">' + m + '</span>'; }).join('') + '</div>';
    }).join('');
  };

  /* 5) درجات */
  function grade() {
    var score = Number($('grade-score').value) || 0;
    var total = Number($('grade-total').value) || 1;
    var percent = Math.round((score / total) * 100);
    var label = percent >= 90 ? 'ممتاز' : percent >= 80 ? 'جيد جدًا' : percent >= 65 ? 'جيد' : percent >= 50 ? 'مقبول' : 'محتاج دعم';
    $('grade-out').innerHTML = '<div class="big">' + percent + '%</div><div style="text-align:center">' + label + '</div>';
  }
  $('grade-score').oninput = grade;
  $('grade-total').oninput = grade;
  grade();

  /* 6) بنك أسئلة */
  function paintQuestions() {
    $('q-out').innerHTML = questions.length
      ? questions.map(function (q, i) { return '<div><b>' + (i + 1) + '.</b> ' + q.text + ' <span class="chipx">' + q.answer + '</span></div>'; }).join('')
      : '<p class="hint">مفيش أسئلة محفوظة بعد.</p>';
  }
  $('q-add').onclick = function () {
    var text = $('q-text').value.trim();
    var answer = $('q-answer').value.trim();
    if (!text) return;
    questions.push({ text: text, answer: answer });
    $('q-text').value = '';
    $('q-answer').value = '';
    paintQuestions();
    save();
  };
  $('q-next').onclick = function () {
    if (!questions.length) return;
    var q = questions[Math.floor(Math.random() * questions.length)];
    $('q-out').innerHTML = '<div class="big" style="font-size:20px">' + q.text + '</div>' +
      '<details><summary class="hint">اعرض الإجابة</summary><div style="text-align:center;font-weight:700">' + q.answer + '</div></details>';
  };
  paintQuestions();

  /* 7) حضور */
  $('att-print').onclick = function () {
    $('att-out').innerHTML = names().map(function (n) {
      return '<div style="display:flex;justify-content:space-between;border-bottom:1px dashed #334155;padding:6px 0"><span>' + n + '</span><span>☐ حاضر &nbsp; ☐ غايب</span></div>';
    }).join('');
    window.print();
  };

  /* 8) تخطيط */
  $('plan-print').onclick = function () {
    var topic = $('plan-topic').value || 'حصة';
    var goals = $('plan-goals').value.split('\n').filter(Boolean);
    var steps = $('plan-steps').value.split('\n').filter(Boolean);
    var html = '<h1 style="font-family:Tahoma">تخطيط حصة — ' + topic + '</h1>' +
      '<h3>الأهداف</h3><ul>' + goals.map(function (g) { return '<li>' + g + '</li>'; }).join('') + '</ul>' +
      '<h3>الخطوات</h3><ol>' + steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>' +
      '<p style="font-family:Tahoma;font-size:12px;color:#555">سبورة — أداة تخطيط حصة</p>';
    var win = window.open('', '_blank');
    if (!win) { alert('المتصفح منع فتح نافذة الطباعة'); return; }
    win.document.write('<html dir="rtl"><body>' + html + '<script>setTimeout(function(){window.print();},250);<\/script></body></html>');
    win.document.close();
  };

  /* 9) سؤال عشوائي */
  $('pool-pick').onclick = function () {
    var list = $('pool').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!list.length) return;
    $('pool-out').innerHTML = '<div class="big" style="font-size:20px">' + list[Math.floor(Math.random() * list.length)] + '</div>';
  };

  /* 10) ملخص */
  function summary() {
    var present = Number($('sum-present').value) || 0;
    var absent = Number($('sum-absent').value) || 0;
    var asked = Number($('sum-questions').value) || 0;
    var total = present + absent;
    $('sum-out').innerHTML =
      '<div>نسبة الحضور: <b>' + (total ? Math.round((present / total) * 100) : 0) + '%</b> (' + present + ' من ' + total + ')</div>' +
      '<div>عدد الأسئلة: <b>' + asked + '</b></div>' +
      '<div>ملاحظات: ' + ($('sum-notes').value || '—') + '</div>';
  }
  ['sum-present', 'sum-absent', 'sum-questions', 'sum-notes'].forEach(function (id) {
    $(id).oninput = function () { summary(); save(); };
  });

  ['names', 'pool', 'plan-goals', 'plan-steps'].forEach(function (id) {
    $(id).oninput = save;
  });

  summary();
  count();
})();
