/* ============================================================
   Z LAB — Learn2 (module A: learning)
   Self-contained IIFE. Inject before </body> on hub + any lab:
     hub   labs/index.html        -> <script src="../zlab-learn2.js"></script>
     labs  labs/<lab>/index.html  -> <script src="../../zlab-learn2.js"></script>
     circuit index.html (root)    -> <script src="zlab-learn2.js"></script>
   No phone number. RTL Arabic UI, navy/gold.
   Shared storage with zlab-plus.js: mistakes live in 'zlabMistakes'
   (same shape: {id,ts,stage,nextDue,done,lesson,type,title,detail} + lab).
   Public hooks for other modules: window.ZLabLearn
     .recordMistake(lab, lesson, type[, detail])   (or one object arg)
     .recordCorrect(lab, lesson)
     .recordVisit(lab, lesson)
     .completeLesson(lab, lesson)
     .dueCount() .weakest() .mastery() .startExam() .refresh()
   ============================================================ */
(function () {
  'use strict';
  if (window.__zlabLearn2) return;
  window.__zlabLearn2 = true;

  var DAY = 864e5, GAPS = [1, 3, 7];
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function fmt(n) { var v = Math.round(n * 100) / 100; return String(v); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  /* ---------------- labs ---------------- */
  var LABS = {
    circuit:       { name: 'الدوائر الكهربائية', goal: 'تفهم إزاي التيار والمقاومة المكافئة بيتغيروا لما توصّل المقاومات على التوالي والتوازي، وتتوقع النتيجة قبل ما تكشفها.' },
    magnetism:     { name: 'المغناطيسية',        goal: 'تربط اتجاه المجال المغناطيسي باتجاه التيار، وتحسب شدة المجال والقوة المغناطيسية وتتوقع اتجاهها قبل الحل.' },
    'induction-ac':{ name: 'الحث والتيار المتردد', goal: 'تفهم إزاي تغيّر الفيض بيولّد قوة دافعة مستحثة، وتربط قيم التيار المتردد الفعالة والعظمى ببعضها.' },
    modern:        { name: 'الفيزياء الحديثة',    goal: 'تفهم فكرة تكميم الطاقة: طاقة الفوتون، التأثير الكهروضوئي، وعلاقة الطول الموجي بالمادة.' },
    mechanics:     { name: 'الميكانيكا',          goal: 'تحلّل الحركة لمركّباتها، وتربط السرعة والعجلة والزمن والمسافة في معادلات الحركة والمقذوفات.' },
    'waves-optics':{ name: 'الموجات والبصريات',   goal: 'تربط سرعة الموجة بترددها وطولها الموجي، وتفهم انكسار الضوء بقانون سنل وتكوين الصور بالعدسات.' },
    'heat-gases':  { name: 'الحرارة والغازات',    goal: 'تفهم قوانين الغازات (بويل وشارل) وعلاقة الحرارة بالكتلة والحرارة النوعية وتغيّر درجة الحرارة.' }
  };
  var LAB_IDS = Object.keys(LABS);

  function detectLab() {
    var p = location.pathname || '';
    for (var i = 0; i < LAB_IDS.length; i++) {
      if (LAB_IDS[i] !== 'circuit' && p.indexOf('/' + LAB_IDS[i] + '/') >= 0) return LAB_IDS[i];
    }
    if (/\/labs\/?(index\.html)?$/.test(p)) return 'hub';
    return 'circuit'; // circuit-solver root page
  }
  var LAB = detectLab();

  /* relative href to a lab (or hub) from the current page */
  function hrefTo(target) {
    var fromHub = LAB === 'hub', fromLab = LAB !== 'hub' && LAB !== 'circuit';
    if (target === 'hub') return fromHub ? './' : (fromLab ? '../' : '../labs/');
    if (target === 'circuit') return fromHub ? '../circuit-solver/' : (fromLab ? '../../circuit-solver/' : './');
    return fromHub ? target + '/' : (fromLab ? '../' + target + '/' : '../labs/' + target + '/');
  }

  function currentLesson() {
    var sels = ['.chip.active', '[data-lesson].active', '[data-exp].active', '#expTitle', '#lessonTitle', '#guessTitle', 'h2'];
    for (var i = 0; i < sels.length; i++) {
      var el = $(sels[i]);
      if (el && el.textContent && el.textContent.trim().length > 1 && !el.closest('.zl2')) {
        var t = el.textContent.trim().replace(/\s+/g, ' ');
        if (t.length <= 90) return t;
      }
    }
    return LABS[LAB] ? LABS[LAB].name : 'Z LAB';
  }

  /* ---------------- storage ---------------- */
  function mistakes() { return load('zlabMistakes', []); }            // shared with zlab-plus
  function masteryAll() { return load('zlabLearn2Mastery', {}); }
  function stats() {
    var s = load('zlabLearn2Stats', null);
    if (!s || s.date !== today()) s = { date: today(), answers: 0, correct: 0, reviews: 0, exams: 0, visits: [] };
    return s;
  }
  function bumpStats(fn) { var s = stats(); fn(s); save('zlabLearn2Stats', s); return s; }

  function touchMastery(lab, lesson, fn) {
    if (!LABS[lab]) lab = LAB === 'hub' ? 'circuit' : LAB;
    lesson = String(lesson || LABS[lab].name).slice(0, 90);
    var all = masteryAll(), key = lab + '::' + lesson;
    var m = all[key] || { lab: lab, lesson: lesson, visits: 0, correct: 0, wrong: 0, completed: false, last: 0 };
    fn(m); m.last = Date.now(); all[key] = m; save('zlabLearn2Mastery', all);
    return m;
  }

  /* ---------------- core records ---------------- */
  var lastLog = {}; // dedupe (auto-capture vs zlab-plus vs double clicks)
  function recordMistake(lab, lesson, type, detail) {
    if (lab && typeof lab === 'object') { detail = lab.detail; type = lab.type; lesson = lab.lesson; lab = lab.lab; }
    if (!LABS[lab]) lab = LAB === 'hub' ? 'circuit' : LAB;
    lesson = String(lesson || currentLesson()).slice(0, 90);
    type = String(type || 'calc').slice(0, 40);
    detail = String(detail || '').slice(0, 300);
    var dk = lab + '|' + lesson + '|' + type + '|' + detail, now = Date.now();
    if (lastLog[dk] && now - lastLog[dk] < 60000) return null;
    // also dedupe against zlab-plus entries logged seconds ago for same lesson
    var list = mistakes();
    for (var i = 0; i < Math.min(list.length, 5); i++) {
      if (list[i].lesson === lesson && now - (list[i].ts || 0) < 5000 && !list[i].lab) { lastLog[dk] = now; return null; }
    }
    lastLog[dk] = now;
    var m = {
      id: 'm' + now + Math.floor(Math.random() * 999), ts: now, stage: 0,
      nextDue: now + GAPS[0] * DAY, done: false,
      lab: lab, lesson: lesson, type: type,
      title: 'غلطة في ' + LABS[lab].name, detail: detail
    };
    list.unshift(m); save('zlabMistakes', list.slice(0, 200));
    touchMastery(lab, lesson, function (x) { x.wrong++; });
    bumpStats(function (s) { s.answers++; });
    refresh(); return m;
  }
  function recordCorrect(lab, lesson) {
    if (!LABS[lab]) lab = LAB === 'hub' ? 'circuit' : LAB;
    touchMastery(lab, lesson || currentLesson(), function (x) { x.correct++; });
    bumpStats(function (s) { s.answers++; s.correct++; });
    refresh();
  }
  function recordVisit(lab, lesson) {
    if (!LABS[lab]) lab = LAB === 'hub' ? 'circuit' : LAB;
    touchMastery(lab, lesson || currentLesson(), function (x) { x.visits++; });
    bumpStats(function (s) { if (s.visits.indexOf(lab) < 0) s.visits.push(lab); });
    refresh();
  }
  function completeLesson(lab, lesson) {
    if (!LABS[lab]) lab = LAB === 'hub' ? 'circuit' : LAB;
    touchMastery(lab, lesson || currentLesson(), function (x) { x.completed = true; });
    refresh();
  }

  function dueItems() { var now = Date.now(); return mistakes().filter(function (m) { return !m.done && (m.nextDue || 0) <= now; }); }
  function advance(id, ok) {
    var list = mistakes();
    list.forEach(function (m) {
      if (m.id !== id) return;
      if (ok) { m.stage = (m.stage || 0) + 1; if (m.stage >= 3) m.done = true; else m.nextDue = Date.now() + GAPS[m.stage] * DAY; }
      else { m.stage = 0; m.nextDue = Date.now() + GAPS[0] * DAY; }
    });
    save('zlabMistakes', list);
    bumpStats(function (s) { s.reviews++; if (ok) s.correct++; });
    refresh();
  }

  function markOf(m) {
    var tot = m.correct + m.wrong;
    if ((m.correct >= 3 && tot && m.correct / tot >= 0.7) || (m.completed && m.correct >= 1)) return '⭐';
    if (m.correct >= 1 || m.completed) return '✓';
    if (m.visits >= 1) return '👀';
    return '·';
  }
  function weakest() {
    var all = masteryAll(), active = {};
    mistakes().forEach(function (m) { if (!m.done) { var k = (m.lab || 'circuit') + '::' + m.lesson; active[k] = (active[k] || 0) + 1; } });
    var rows = Object.keys(all).map(function (k) {
      var m = all[k];
      return { lab: m.lab, lesson: m.lesson, wrong: m.wrong, correct: m.correct, active: active[k] || 0,
               score: m.wrong * 2 + (active[k] || 0) * 3 - m.correct };
    }).filter(function (r) { return r.score > 0 && (r.wrong > 0 || r.active > 0); });
    rows.sort(function (a, b) { return b.score - a.score; });
    return rows.slice(0, 3);
  }

  /* ---------------- streak + daily mission ---------------- */
  function updateStreak() {
    var s = load('zlabLearn2Streak', { last: '', count: 0, best: 0 });
    var t = today();
    if (s.last !== t) {
      var y = new Date(Date.now() - DAY);
      var yStr = y.getFullYear() + '-' + (y.getMonth() + 1) + '-' + y.getDate();
      s.count = (s.last === yStr) ? s.count + 1 : 1;
      s.last = t; s.best = Math.max(s.best || 0, s.count);
      save('zlabLearn2Streak', s);
    }
    return s;
  }
  var MISSIONS = [
    { id: 'solve5',  text: 'حل ٥ أسئلة النهاردة (تخمين أو امتحان مختلط)', target: 5, get: function (s) { return s.answers; } },
    { id: 'visit2',  text: 'جرّب تجربتين في معملين مختلفين',              target: 2, get: function (s) { return s.visits.length; } },
    { id: 'correct3',text: 'جاوب ٣ إجابات صح النهاردة',                   target: 3, get: function (s) { return s.correct; } },
    { id: 'review3', text: 'راجع ٣ غلطات من دفتر أخطائك',                 target: 3, get: function (s) { return s.reviews; } },
    { id: 'exam1',   text: 'خلّص امتحان مختلط واحد (١٠ أسئلة)',           target: 1, get: function (s) { return s.exams; } }
  ];
  function mission() {
    var d = new Date(), start = new Date(d.getFullYear(), 0, 0);
    var doy = Math.floor((d - start) / DAY);
    var m = MISSIONS[doy % MISSIONS.length], s = stats();
    var done = Math.min(m.get(s), m.target);
    return { text: m.text, target: m.target, done: done, complete: done >= m.target };
  }

  /* ---------------- mixed exam bank (verified templates) ---------------- */
  function mcq(lab, lesson, q, ans, unit, why) {
    var opts = [ans], mult = shuffle([0.5, 2, 0.8, 1.25, 1.5, 0.25]);
    for (var i = 0; i < mult.length && opts.length < 4; i++) {
      var v = Math.round(ans * mult[i] * 100) / 100;
      if (v !== ans && opts.indexOf(v) < 0 && v > 0) opts.push(v);
    }
    while (opts.length < 4) opts.push(Math.round((ans + opts.length) * 100) / 100);
    return { lab: lab, lesson: lesson, q: q, unit: unit, why: why, options: shuffle(opts), answer: ans };
  }
  var BANK = [
    function () { var a = pick([2,3,4,5,6]), b = pick([3,4,6,8,10]);
      return mcq('circuit','المقاومة المكافئة — توالي','مقاومتان ' + a + 'Ω و' + b + 'Ω على التوالي، المقاومة المكافئة؟', a + b, 'Ω', 'التوالي: Req = R₁ + R₂ = ' + a + ' + ' + b + ' = ' + (a+b) + 'Ω'); },
    function () { var a = pick([2,3,4,6]), b = a * pick([1,2,3]); var r = a * b / (a + b);
      return mcq('circuit','المقاومة المكافئة — توازي','مقاومتان ' + a + 'Ω و' + b + 'Ω على التوازي، المقاومة المكافئة؟', Math.round(r*100)/100, 'Ω', 'التوازي: 1/Req = 1/' + a + ' + 1/' + b + ' ← Req = ' + fmt(r) + 'Ω'); },
    function () { var V = pick([6,9,12,24]), R = pick([2,3,4,6]);
      return mcq('circuit','قانون أوم','بطارية ' + V + 'V موصلة بمقاومة ' + R + 'Ω، شدة التيار؟', V / R, 'A', 'I = V/R = ' + V + '/' + R + ' = ' + fmt(V/R) + 'A'); },
    function () { var I = pick([1,2,4,5,10]), r = pick([1,2,5,10]); var B = 2e-7 * I / r;
      return mcq('magnetism','المجال حول سلك مستقيم','سلك مستقيم يمر به تيار ' + I + 'A، شدة المجال على بعد ' + r + 'm منه؟ (×10⁻⁷ T)', Math.round(B/1e-7*100)/100, '×10⁻⁷ T', 'B = μ₀I/2πr = (4π×10⁻⁷×' + I + ')/(2π×' + r + ') = ' + fmt(B/1e-7) + '×10⁻⁷ T'); },
    function () { var B = pick([0.2,0.5,1,2]), I = pick([2,3,5]), L = pick([0.5,1,2]);
      return mcq('magnetism','القوة المغناطيسية على سلك','سلك طوله ' + L + 'm يمر به تيار ' + I + 'A عموديًا على مجال ' + B + 'T، القوة المغناطيسية؟', B*I*L, 'N', 'F = BIL = ' + B + '×' + I + '×' + L + ' = ' + fmt(B*I*L) + 'N'); },
    function () { var N = pick([50,100,200]), d = pick([0.01,0.02,0.05]), t = pick([0.1,0.2,0.5]); var e = N*d/t;
      return mcq('induction-ac','القوة الدافعة المستحثة','ملف ' + N + ' لفة تغيّر الفيض خلاله بمقدار ' + d + 'Wb في ' + t + 's، القوة الدافعة المستحثة؟', Math.round(e*100)/100, 'V', '|emf| = NΔΦ/Δt = ' + N + '×' + d + '/' + t + ' = ' + fmt(e) + 'V'); },
    function () { var vm = pick([141.4,282.8,311,70.7]); var vr = vm/Math.SQRT2;
      return mcq('induction-ac','القيمة الفعالة للتيار المتردد','جهد متردد قيمته العظمى ' + vm + 'V، قيمته الفعالة تقريبًا؟', Math.round(vr*10)/10, 'V', 'Vrms = Vmax/√2 = ' + vm + '/1.414 ≈ ' + fmt(vr) + 'V'); },
    function () { var lam = pick([310,400,496,620]); var E = 1240/lam;
      return mcq('modern','طاقة الفوتون','فوتون طوله الموجي ' + lam + 'nm، طاقته؟ (hc = 1240 eV·nm)', Math.round(E*100)/100, 'eV', 'E = hc/λ = 1240/' + lam + ' = ' + fmt(E) + 'eV'); },
    function () { var E = pick([3,4,5,6]), phi = pick([1.5,2,2.5]);
      return mcq('modern','التأثير الكهروضوئي','فوتون طاقته ' + E + 'eV سقط على معدن دالة شغله ' + phi + 'eV، أقصى طاقة حركة للإلكترون المنبعث؟', E-phi, 'eV', 'Kmax = E − φ = ' + E + ' − ' + phi + ' = ' + fmt(E-phi) + 'eV'); },
    function () { var u = pick([10,20,30]), a = pick([2,3,5]), t = pick([2,3,4]);
      return mcq('mechanics','معادلات الحركة','جسم بدأ بسرعة ' + u + 'm/s بعجلة ' + a + 'm/s²، سرعته بعد ' + t + 's؟', u+a*t, 'm/s', 'v = u + at = ' + u + ' + ' + a + '×' + t + ' = ' + (u+a*t) + 'm/s'); },
    function () { var u = pick([10,20,30,40]);
      return mcq('mechanics','المقذوفات','قُذف جسم بسرعة ' + u + 'm/s بزاوية 30° (g=10)، زمن التحليق الكلي؟', u/10, 's', 'T = 2u sin30/g = 2×' + u + '×0.5/10 = ' + fmt(u/10) + 's'); },
    function () { var f = pick([2,5,10,50]), lam = pick([0.5,2,3,6]);
      return mcq('waves-optics','سرعة الموجة','موجة ترددها ' + f + 'Hz وطولها الموجي ' + lam + 'm، سرعتها؟', f*lam, 'm/s', 'v = fλ = ' + f + '×' + lam + ' = ' + (f*lam) + 'm/s'); },
    function () { var th = pick([30,45,60]), n = 1.5; var s2 = Math.sin(th*Math.PI/180)/n; var t2 = Math.asin(s2)*180/Math.PI;
      return mcq('waves-optics','قانون سنل','شعاع ضوء من الهواء (n=1) سقط بزاوية ' + th + '° على زجاج (n=1.5)، زاوية الانكسار تقريبًا؟', Math.round(t2*10)/10, '°', 'sinθ₂ = sin' + th + '°/1.5 ← θ₂ ≈ ' + fmt(t2) + '°'); },
    function () { var p1 = pick([1,2,3]), v1 = pick([4,6,8]), v2 = v1/2;
      return mcq('heat-gases','قانون بويل','غاز ضغطه ' + p1 + 'atm وحجمه ' + v1 + 'L عند ثبوت الحرارة، لو أصبح حجمه ' + v2 + 'L فالضغط؟', p1*v1/v2, 'atm', 'P₁V₁ = P₂V₂ ← P₂ = ' + p1 + '×' + v1 + '/' + v2 + ' = ' + fmt(p1*v1/v2) + 'atm'); },
    function () { var m = pick([0.5,1,2]), dT = pick([10,20,40]); var Q = m*4200*dT/1000;
      return mcq('heat-gases','كمية الحرارة','كمية الحرارة اللازمة لتسخين ' + m + 'kg ماء (c=4200 J/kg·°C) بمقدار ' + dT + '°C؟ (بالكيلوجول)', Q, 'kJ', 'Q = mcΔT = ' + m + '×4200×' + dT + ' = ' + fmt(Q) + 'kJ'); }
  ];

  /* ---------------- styles ---------------- */
  var css = document.createElement('style');
  css.textContent = [
    '.zl2{direction:rtl;font-family:inherit;color:#eef2fb;max-width:880px;margin:16px auto;padding:0 14px;box-sizing:border-box}',
    '.zl2 *{box-sizing:border-box}',
    '.zl2-card{background:linear-gradient(160deg,#0d1d3d,#0a1730);border:1.5px solid rgba(233,194,94,.45);border-radius:20px;padding:16px;margin:12px 0;box-shadow:0 8px 24px rgba(0,0,0,.25)}',
    '.zl2-card h3{margin:0 0 8px;color:#e9c25e;font-size:19px}',
    '.zl2-card p{margin:4px 0;line-height:1.9;opacity:.92}',
    '.zl2-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '@media(max-width:640px){.zl2-grid{grid-template-columns:1fr}}',
    '.zl2-btn{display:inline-block;min-height:48px;padding:10px 18px;border-radius:14px;border:1.5px solid rgba(233,194,94,.55);background:rgba(255,255,255,.06);color:#eef2fb;font-family:inherit;font-weight:800;font-size:15px;cursor:pointer;text-decoration:none;text-align:center}',
    '.zl2-btn.gold{background:linear-gradient(135deg,#e9c25e,#b98a2e);color:#101a30;border-color:transparent}',
    '.zl2-btn:disabled{opacity:.5;cursor:default}',
    '.zl2-tag{display:inline-block;padding:1px 10px;border-radius:999px;background:rgba(233,194,94,.18);color:#e9c25e;font-size:12.5px;font-weight:800;margin-inline-end:6px}',
    '.zl2-item{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:9px 0;border-bottom:1px dashed rgba(255,255,255,.16);flex-wrap:wrap}',
    '.zl2-item:last-child{border-bottom:none}',
    '.zl2-bar{height:12px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden;margin:8px 0}',
    '.zl2-bar i{display:block;height:100%;background:linear-gradient(90deg,#b98a2e,#e9c25e);border-radius:999px;transition:width .4s}',
    '.zl2-opt{display:block;width:100%;margin:8px 0;text-align:right}',
    '.zl2-opt.right{background:rgba(46,160,90,.35)!important;border-color:#2ea05a!important}',
    '.zl2-opt.wrong{background:rgba(200,60,60,.35)!important;border-color:#c83c3c!important}',
    '.zl2-timer{font-size:22px;font-weight:900;color:#e9c25e;direction:ltr;display:inline-block}',
    '.zl2-goal{border-inline-start:5px solid #e9c25e}'
  ].join('');
  document.head.appendChild(css);

  /* ---------------- UI shell ---------------- */
  var root = document.createElement('section');
  root.className = 'zl2'; root.id = 'zl2Root';
  root.innerHTML =
    '<div class="zl2-card" id="zl2Mission"></div>' +
    '<div class="zl2-grid">' +
      '<div class="zl2-card" id="zl2Review"></div>' +
      '<div class="zl2-card" id="zl2Progress"></div>' +
    '</div>' +
    '<div class="zl2-grid">' +
      '<div class="zl2-card" id="zl2Weak"></div>' +
      '<div class="zl2-card" id="zl2Exam"></div>' +
    '</div>';

  function mount() {
    if (document.getElementById('zl2Root')) return;
    var main = $('main') || document.body;
    main.appendChild(root);
    if (LAB !== 'hub' && LABS[LAB]) {
      var goal = document.createElement('div');
      goal.className = 'zl2'; goal.id = 'zl2GoalWrap';
      goal.innerHTML = '<div class="zl2-card zl2-goal" style="margin:12px 0"><h3>🎯 هدف التجربة</h3><p id="zl2GoalText"></p></div>';
      var h1 = $('h1'), header = $('header');
      var anchor = h1 || header;
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(goal, anchor.nextSibling);
      else main.insertBefore(goal, main.firstChild);
      updateGoal();
    }
    renderExamIntro();
    refresh();
  }
  function updateGoal() {
    var el = document.getElementById('zl2GoalText');
    if (!el || !LABS[LAB]) return;
    el.innerHTML = '<b>' + esc(currentLesson()) + '</b> — ' + esc(LABS[LAB].goal);
  }

  /* ---------------- renders ---------------- */
  function refresh() {
    if (!document.getElementById('zl2Root')) return;
    renderMission(); renderReview(); renderProgress(); renderWeak(); updateGoal();
  }
  function renderMission() {
    var el = document.getElementById('zl2Mission'); if (!el) return;
    var st = updateStreak(), mi = mission();
    el.innerHTML = '<h3>🔥 سلسلة أيامك: ' + st.count + ' يوم' + (st.best > st.count ? ' (الأفضل: ' + st.best + ')' : '') + '</h3>' +
      '<p>🎯 <b>مهمة النهاردة:</b> ' + esc(mi.text) + ' — ' + mi.done + '/' + mi.target +
      (mi.complete ? ' <span class="zl2-tag">خلصتها ✅</span>' : '') + '</p>' +
      '<div class="zl2-bar"><i style="width:' + Math.round(mi.done / mi.target * 100) + '%"></i></div>';
  }
  function renderReview() {
    var el = document.getElementById('zl2Review'); if (!el) return;
    var due = dueItems(), all = mistakes().filter(function (m) { return !m.done; });
    var html = '<h3>🔁 مراجعة النهاردة (' + due.length + ')</h3>' +
      '<p>غلطاتك بتظهر للمراجعة بعد يوم، ثم ٣، ثم ٧ أيام. عندك ' + all.length + ' غلطة لسه شغالة.</p>';
    if (!due.length) html += '<p>مفيش حاجة مستحقة النهاردة — كمّل تجارب وخمّن قبل ما تكشف 👏</p>';
    due.slice(0, 5).forEach(function (m) {
      var lab = LABS[m.lab] ? m.lab : 'circuit';
      html += '<div class="zl2-item"><div><span class="zl2-tag">' + esc(LABS[lab].name) + '</span><b>' + esc(m.lesson) + '</b>' +
        (m.detail ? '<div style="opacity:.85">' + esc(m.detail) + '</div>' : '') + '</div>' +
        '<div><a class="zl2-btn" href="' + hrefTo(lab) + '">راجعها في المعمل</a> ' +
        '<button class="zl2-btn gold" data-zl2-ok="' + esc(m.id) + '">راجعتها صح ✓</button> ' +
        '<button class="zl2-btn" data-zl2-no="' + esc(m.id) + '">لسه غلط ✗</button></div></div>';
    });
    if (due.length > 5) html += '<p>و' + (due.length - 5) + ' كمان مستنيينك…</p>';
    el.innerHTML = html;
    el.querySelectorAll('[data-zl2-ok]').forEach(function (b) { b.onclick = function () { advance(b.getAttribute('data-zl2-ok'), true); }; });
    el.querySelectorAll('[data-zl2-no]').forEach(function (b) { b.onclick = function () { advance(b.getAttribute('data-zl2-no'), false); }; });
  }
  function renderProgress() {
    var el = document.getElementById('zl2Progress'); if (!el) return;
    var all = masteryAll(), keys = Object.keys(all);
    var stars = keys.filter(function (k) { return markOf(all[k]) === '⭐'; }).length;
    var checks = keys.filter(function (k) { return markOf(all[k]) === '✓'; }).length;
    var html = '<h3>📈 تقدمي</h3><p>⭐ إتقان: <b>' + stars + '</b> · ✓ فهمتها: <b>' + checks + '</b> · دروس لمستها: <b>' + keys.length + '</b></p>';
    if (!keys.length) html += '<p>لسه ما بدأتش — افتح أي معمل وخمّن قبل ما تكشف الإجابة.</p>';
    keys.sort(function (a, b) { return all[b].last - all[a].last; }).slice(0, 6).forEach(function (k) {
      var m = all[k];
      html += '<div class="zl2-item"><span>' + markOf(m) + ' <b>' + esc(m.lesson) + '</b> <span class="zl2-tag">' + esc(LABS[m.lab] ? LABS[m.lab].name : m.lab) + '</span></span>' +
        '<span style="opacity:.85">صح ' + m.correct + ' · غلط ' + m.wrong + '</span></div>';
    });
    el.innerHTML = html;
  }
  function renderWeak() {
    var el = document.getElementById('zl2Weak'); if (!el) return;
    var w = weakest();
    var html = '<h3>🧭 أضعف دروسي</h3>';
    if (!w.length) html += '<p>مفيش نقاط ضعف متسجلة لسه — الغلطات اللي هتعملها هتظهر هنا عشان تبدأ منها.</p>';
    w.forEach(function (r, i) {
      html += '<div class="zl2-item"><span><b>' + (i + 1) + '. ' + esc(r.lesson) + '</b> <span class="zl2-tag">' + esc(LABS[r.lab].name) + '</span>' +
        '<div style="opacity:.85">غلطات: ' + r.wrong + ' · لسه محتاجة مراجعة: ' + r.active + '</div></span>' +
        '<a class="zl2-btn gold" href="' + hrefTo(r.lab) + '">ابدأ من هنا ←</a></div>';
    });
    el.innerHTML = html;
  }

  /* ---------------- mixed exam ---------------- */
  var exam = null, examTimer = null;
  function renderExamIntro() {
    var el = document.getElementById('zl2Exam'); if (!el || exam) return;
    el.innerHTML = '<h3>⏱️ امتحان مختلط</h3><p>١٠ أسئلة من كل المعامل في ١٠ دقائق، تصحيح فوري، وغلطاتك بتتسجل في دفترك تلقائيًا.</p>' +
      '<button class="zl2-btn gold" id="zl2ExamStart">ابدأ الامتحان</button>';
    document.getElementById('zl2ExamStart').onclick = startExam;
  }
  function startExam() {
    var qs = shuffle(BANK).slice(0, 10).map(function (f) { return f(); });
    exam = { qs: qs, i: 0, score: 0, left: 600, answered: false };
    clearInterval(examTimer);
    examTimer = setInterval(function () {
      if (!exam) { clearInterval(examTimer); return; }
      exam.left--;
      var t = document.getElementById('zl2Timer');
      if (t) t.textContent = Math.floor(exam.left / 60) + ':' + ('0' + (exam.left % 60)).slice(-2);
      if (exam.left <= 0) finishExam(true);
    }, 1000);
    renderQuestion();
    var el = document.getElementById('zl2Exam');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function renderQuestion() {
    var el = document.getElementById('zl2Exam'); if (!el || !exam) return;
    var q = exam.qs[exam.i]; exam.answered = false;
    el.innerHTML = '<h3>⏱️ امتحان مختلط — سؤال ' + (exam.i + 1) + '/10 · <span class="zl2-timer" id="zl2Timer">' +
      Math.floor(exam.left / 60) + ':' + ('0' + (exam.left % 60)).slice(-2) + '</span></h3>' +
      '<p><span class="zl2-tag">' + esc(LABS[q.lab].name) + '</span><b>' + esc(q.q) + '</b></p>' +
      q.options.map(function (o, idx) {
        return '<button class="zl2-btn zl2-opt" data-zl2-opt="' + idx + '">' + fmt(o) + ' ' + esc(q.unit) + '</button>';
      }).join('') + '<p id="zl2ExamMsg"></p>';
    el.querySelectorAll('[data-zl2-opt]').forEach(function (b) {
      b.onclick = function () { answerExam(parseInt(b.getAttribute('data-zl2-opt'), 10), b); };
    });
  }
  function answerExam(idx, btn) {
    if (!exam || exam.answered) return;
    exam.answered = true;
    var q = exam.qs[exam.i], chosen = q.options[idx], ok = chosen === q.answer;
    var el = document.getElementById('zl2Exam');
    el.querySelectorAll('[data-zl2-opt]').forEach(function (b) {
      b.disabled = true;
      if (q.options[parseInt(b.getAttribute('data-zl2-opt'), 10)] === q.answer) b.classList.add('right');
    });
    if (!ok) btn.classList.add('wrong');
    if (ok) { exam.score++; recordCorrect(q.lab, q.lesson); }
    else recordMistake(q.lab, q.lesson, 'exam', 'اخترت ' + fmt(chosen) + ' ' + q.unit + ' والصح ' + fmt(q.answer) + ' ' + q.unit + '. ' + q.why);
    var msg = document.getElementById('zl2ExamMsg');
    msg.innerHTML = (ok ? '✅ صح! ' : '❌ غلط. ') + esc(q.why) +
      '<div style="margin-top:10px"><button class="zl2-btn gold" id="zl2ExamNext">' +
      (exam.i + 1 >= exam.qs.length ? 'شوف النتيجة' : 'السؤال اللي بعده ←') + '</button></div>';
    document.getElementById('zl2ExamNext').onclick = function () {
      exam.i++;
      if (exam.i >= exam.qs.length) finishExam(false); else renderQuestion();
    };
  }
  function finishExam(timeout) {
    if (!exam) return;
    clearInterval(examTimer);
    var score = exam.score, total = exam.qs.length;
    exam = null;
    bumpStats(function (s) { s.exams++; });
    var el = document.getElementById('zl2Exam');
    if (el) {
      el.innerHTML = '<h3>⏱️ نتيجة الامتحان المختلط</h3><p style="font-size:20px"><b>' + score + '/' + total + '</b>' +
        (timeout ? ' (الوقت خلص)' : '') + '</p><p>' +
        (score >= 8 ? 'ممتاز ⭐ كمّل كده!' : score >= 5 ? 'كويس — راجع غلطاتك في «مراجعة النهاردة» بكرة.' : 'متزعلش، الغلطات اتسجلت وهنراجعها مع بعض خطوة خطوة.') +
        '</p><button class="zl2-btn gold" id="zl2ExamAgain">امتحان تاني</button>';
      document.getElementById('zl2ExamAgain').onclick = startExam;
    }
    refresh();
  }

  /* ---------------- auto-capture guess/exam answers ---------------- */
  var WRONG_RE = /(غلط|خطأ|مش صح|❌|✗|حاول تاني|إجابة خاطئة)/;
  var RIGHT_RE = /(✅|أحسنت|ممتاز|إجابة صحيحة|صح!|برافو)/;
  var lastAuto = 0;
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('button,a') : null;
    if (!btn || btn.closest('.zl2')) return;
    var sig = (btn.id || '') + ' ' + (btn.className || '') + ' ' + (btn.textContent || '');
    if (!/(reveal|guess|exam|check|اكشف|أظهر|اظهر|الإجابة|الاجابة|تحقق|صحّح|صحح|خمّن|خمن|تأكد)/i.test(sig)) return;
    var inputs = document.querySelectorAll('input[id*="guess" i],input[name*="guess" i],#guessI,#guessR');
    var hasGuess = false;
    inputs.forEach(function (inp) { if (inp.value !== '' && inp.value != null) hasGuess = true; });
    if (!hasGuess) return;
    setTimeout(function () {
      if (Date.now() - lastAuto < 3000) return;
      var fb = $('#guessFeedback') || $('[id*="feedback" i]') || $('#result') || $('[id*="result" i]');
      var txt = fb ? (fb.textContent || '') : '';
      if (!txt.trim()) return;
      if (WRONG_RE.test(txt)) { lastAuto = Date.now(); recordMistake(LAB === 'hub' ? 'circuit' : LAB, currentLesson(), 'guess', txt.trim().slice(0, 200)); }
      else if (RIGHT_RE.test(txt)) { lastAuto = Date.now(); recordCorrect(LAB === 'hub' ? 'circuit' : LAB, currentLesson()); }
    }, 400);
    setTimeout(updateGoal, 450);
  }, true);

  /* keep goal card in sync when experiment title changes */
  var goalTick = null;
  try {
    new MutationObserver(function () {
      if (goalTick) return;
      goalTick = setTimeout(function () { goalTick = null; updateGoal(); }, 600);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  } catch (e) {}

  /* ---------------- public API + boot ---------------- */
  window.ZLabLearn = {
    version: 'learn2-1.0', lab: LAB,
    recordMistake: recordMistake, recordCorrect: recordCorrect,
    recordVisit: recordVisit, completeLesson: completeLesson,
    dueCount: function () { return dueItems().length; },
    weakest: weakest,
    mastery: function () { return masteryAll(); },
    startExam: startExam, refresh: refresh
  };

  function boot() {
    updateStreak();
    if (LAB !== 'hub') recordVisit(LAB, currentLesson());
    mount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
