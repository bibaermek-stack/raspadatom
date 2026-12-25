/* Жұтылу өлшеу панелі (өлшеулер бөлімі). Есептеу absorbance.js ішінде; мұнда таңдау, графиктер, CSV. */
(function () {
  'use strict';
  var SL = window.SL, B = SL.absorbance, P = SL.physics, M = window.SL_MEASUREMENTS;
  var KEY = 'spectra-absorbance';
  var demoRecords = [], cache = null;

  function $(id) { return document.getElementById(id); }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  var HINT = {
    calib: 'Таза еріткішті (I₀) және концентрациясы белгілі 3–5 үлгіні камерадан не CSV-ден өлшеулер тарихына сақтап, төменде таңдаңыз. Камераның экспозициясы мен ақ балансы барлық өлшеуде бірдей болуы керек.',
    add: 'Бірдей көлемге дейін жеткізілген бірнеше ерітіндіні сақтаңыз: біреуіне тек үлгі (қосылған концентрация 0), қалғандарына үлгі мен белгілі мөлшерде стандарт. «Қосылған концентрация» — стандарттан өлшенетін ерітіндіге түскен мөлшер. Үлгі V_x мл-ден V_t мл-ге сұйылтылса, сұйылту еселігіне V_t/V_x жазыңыз. Әдіс матрицаның жұтылу коэффициентіне әсерін өтейді, матрицаның өз жұтылуын (фонды) өтемейді.'
  };

  function emptyRows() { return [{ id: '', c: '' }, { id: '', c: '' }, { id: '', c: '' }]; }
  function emptyState() {
    var additions = emptyRows();
    additions[0].c = '0';
    return { method: 'calib', ref: '', dark: '', unknown: '', wl: '', band: 5, unit: 'мг/л', factor: 1, standards: emptyRows(), additions: additions };
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && Array.isArray(s.standards)) {
        var st = Object.assign(emptyState(), s);
        if (!Array.isArray(st.additions)) st.additions = emptyState().additions;
        if (st.method !== 'add') st.method = 'calib';
        return st;
      }
    } catch (e) { /* бұзылған дерек: басынан */ }
    return emptyState();
  }
  var state = load();
  function rows() { return state.method === 'add' ? state.additions : state.standards; }
  // демо таңдалып тұрғанда пайдаланушының сақталған баптауы өзгермейді
  function save() {
    var ids = [state.ref, state.dark, state.method === 'add' ? '' : state.unknown].concat(rows().map(function (s) { return s.id; }));
    if (ids.some(function (id) { return /^demo-/.test(id); })) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* сақталмаса да жұмыс істейді */ }
  }

  function records() {
    var list;
    try { list = M.list(); } catch (e) { list = []; }
    return demoRecords.concat(list);
  }

  function fill(select, list, blank, value) {
    select.replaceChildren(new Option(blank, ''));
    list.forEach(function (r) { select.add(new Option(r.name, r.id)); });
    select.value = list.some(function (r) { return r.id === value; }) ? value : '';
  }

  function renderSetup() {
    var list = records(), add = state.method === 'add', word = add ? 'Қоспа ' : 'Стандарт ';
    $('absMethod').value = state.method;
    $('absHint').textContent = HINT[state.method];
    $('absFactorField').hidden = !add;
    $('absFactor').value = state.factor;
    $('absUnknownField').hidden = add;
    $('absColRecord').textContent = add ? 'Ерітінді өлшемі' : 'Стандарт өлшемі';
    $('absColConc').textContent = add ? 'Қосылған концентрация' : 'Концентрация';
    $('absAdd').textContent = add ? '+ Ерітінді' : '+ Стандарт';
    fill($('absRef'), list, 'Таңдаңыз', state.ref);
    fill($('absDark'), list, 'Жоқ', state.dark);
    fill($('absUnknown'), list, 'Таңдаңыз', state.unknown);
    $('absWl').value = state.wl;
    $('absBand').value = state.band;
    $('absUnit').value = state.unit;
    var body = document.querySelector('#absTable tbody');
    body.replaceChildren();
    rows().forEach(function (std, k) {
      var tr = document.createElement('tr'), td1 = tr.insertCell(), td2 = tr.insertCell(), td3 = tr.insertCell(), td4 = tr.insertCell();
      var select = document.createElement('select');
      select.setAttribute('aria-label', word + (k + 1) + ' өлшемі');
      fill(select, list, 'Өлшем таңдаңыз', std.id);
      select.addEventListener('change', function () { std.id = select.value; update(); });
      var input = document.createElement('input');
      input.type = 'number'; input.min = '0'; input.step = 'any'; input.value = std.c; input.className = 'num-in';
      input.setAttribute('aria-label', word + (k + 1) + ' концентрациясы');
      input.addEventListener('input', function () { std.c = input.value; update(); });
      var remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'btn small ghost'; remove.textContent = '✕';
      remove.setAttribute('aria-label', word + (k + 1) + ' жолын өшіру');
      remove.addEventListener('click', function () { rows().splice(k, 1); renderSetup(); update(); });
      td1.append(select); td2.append(input); td3.className = 'num abs-a'; td4.append(remove);
      body.append(tr);
    });
  }

  // барлық есеп: таңдалған өлшеулерден A, түзу және белгісіз үлгі
  function compute() {
    var list = records(), find = function (id) { return list.filter(function (r) { return r.id === id; })[0]; };
    var ref = find(state.ref), dark = find(state.dark) || null, add = state.method === 'add';
    var out = { add: add, ref: ref, standards: [], unknown: null, fit: null, wl: null, half: Math.max(0, Number(state.band) || 0) };
    if (!ref) return out;
    out.standards = rows().map(function (s, k) {
      var record = find(s.id), c = s.c === '' || (add && Number(s.c) < 0) ? NaN : Number(s.c);
      return record ? { k: k, record: record, c: c, r: B.absorbance(record, ref, dark) } : null;
    }).filter(Boolean);
    var unknown = add ? null : find(state.unknown);
    if (unknown) out.unknown = { record: unknown, r: B.absorbance(unknown, ref, dark) };
    var strongest = out.standards.filter(function (s) { return Number.isFinite(s.c); }).sort(function (a, b) { return b.c - a.c; })[0] || out.standards[0] || out.unknown;
    var manual = Number(state.wl);
    out.wl = manual > 0 ? manual : strongest ? B.bestWavelength(strongest.r.wl, strongest.r.A, out.half) : null;
    if (out.wl === null) return out;
    out.standards.forEach(function (s) { s.A = B.bandMean(s.r.wl, s.r.A, out.wl, out.half); });
    if (out.unknown) out.unknown.A = B.bandMean(out.unknown.r.wl, out.unknown.r.A, out.wl, out.half);
    var used = out.standards.filter(function (s) { return Number.isFinite(s.c) && s.A !== null; });
    out.used = used;
    out.fit = B.linearFit(used.map(function (s) { return s.c; }), used.map(function (s) { return s.A; }));
    if (add) {
      out.factor = Number(state.factor) > 0 ? Number(state.factor) : 1;
      out.addition = B.addition(out.fit, out.factor);
      var r = out.addition;
      if (r) { var h = r.se === null ? 0 : r.t * r.se; r.lo = r.c - h; r.hi = r.c + h; }
    } else if (out.fit && out.unknown && out.unknown.A !== null) out.estimate = B.predict(out.fit, out.unknown.A);
    return out;
  }

  function additionWarnings(x) {
    var list = [], r = x.addition;
    if (x.fit && x.fit.n < 3) list.push('Қатені бағалау үшін кемінде 3 ерітінді керек.');
    if (x.fit && !(x.fit.k > 0)) list.push('Қоспа артқан сайын A өспейді: өлшемдер мен концентрацияларды тексеріңіз.');
    else if (x.fit && x.fit.n >= 3 && x.fit.r2 < 0.99) list.push('Түзу нашар (R² < 0,99): ерітінділер мен толқын ұзындығын тексеріңіз.');
    if ((x.used || []).some(function (s) { return s.A > 1.5; })) list.push('A > 1,5: шашыраған жарық нәтижені бұрмалайды, ерітінділерді сұйылтыңыз.');
    if (r && r.hi < 0) list.push('Кесінді теріс шықты: I₀ мен қараңғы кадр дұрыс таңдалғанын тексеріңіз.');
    else if (r && r.se !== null && r.lo <= 0) list.push('95 % сенім аралығы нөлді қамтиды: үлгіде аналит бар екені дәлелденбеді.');
    return list;
  }

  function warnings(x) {
    if (x.add) return additionWarnings(x);
    var list = [];
    if (x.fit && x.fit.n < 3) list.push('Калибрлеуге кемінде 3 стандарт керек.');
    if (x.fit && x.fit.n >= 3 && x.fit.r2 < 0.99) list.push('Калибрлеу түзуі нашар (R² < 0,99): стандарттар мен толқын ұзындығын тексеріңіз.');
    var values = (x.used || []).map(function (s) { return s.A; });
    if (x.unknown && x.unknown.A > 1.5 || values.some(function (a) { return a > 1.5; })) list.push('A > 1,5: шашыраған жарық нәтижені бұрмалайды, ерітіндіні сұйылтыңыз.');
    if (x.estimate && values.length && (x.unknown.A < Math.min.apply(null, values) || x.unknown.A > Math.max.apply(null, values))) {
      list.push('Белгісіз үлгі калибрлеу аралығынан тыс: бұл экстраполяция.');
    }
    return list;
  }

  // қателіктің бірінші мәнді цифрына дейін (екеуі бірдей дәлдікпен)
  function decimals(se) { return Math.min(6, Math.max(0, -Math.floor(Math.log10(se)))); }
  function withError(c, se) {
    if (!(se > 0)) return Number(c.toPrecision(4)).toString();
    var d = decimals(se);
    return c.toFixed(d) + ' ± ' + se.toFixed(d);
  }

  // DL/QL және белгісіз концентрацияның олардан төмен болуы туралы ескерту
  function limitLines(line, x, c) {
    var lim = B.limits(x.fit, x.add ? x.factor : 1);
    if (!lim) return;
    var fmt = function (v) { return Number(v.toPrecision(2)).toString(); };
    line('Анықтау шегі DL = 3,3σ/S ≈ ' + fmt(lim.dl) + ' ' + state.unit + ', сандық анықтау шегі QL = 10σ/S ≈ ' + fmt(lim.ql) + ' ' + state.unit + '.');
    line('ICH Q2(R2): σ — түзуден қалдық стандартты ауытқу, S — көлбеу. Бағалау DL/QL маңындағы стандарттармен құрылған түзуге ' +
      'сүйенуі керек, әрі өлшеумен расталуы тиіс.', 'hint');
    if (c !== null && c < lim.dl) line('Белгісіз концентрация DL-ден төмен: аналит сенімді анықталмады.', 'hint warn-text');
    else if (c !== null && c < lim.ql) line('Белгісіз концентрация QL-ден төмен: оның сандық мәні сенімді емес.', 'hint warn-text');
  }

  function renderResult(x) {
    var cells = document.querySelectorAll('#absTable .abs-a');
    Array.prototype.forEach.call(cells, function (c) { c.textContent = '—'; });
    x.standards.forEach(function (s) { if (cells[s.k] && s.A !== undefined && s.A !== null) cells[s.k].textContent = s.A.toFixed(3); });
    var box = $('absResult');
    box.replaceChildren();
    function line(text, cls) { var p = document.createElement('p'); p.textContent = text; if (cls) p.className = cls; box.append(p); }
    if (!x.ref) { line('Эталон (I₀) таңдаңыз немесе «Демо деректер» түймесін басыңыз.', 'hint'); return; }
    if (x.wl === null) { line(x.add ? 'Кемінде бір ерітінді өлшемін таңдаңыз.' : 'Кемінде бір стандарт не белгісіз үлгі таңдаңыз.', 'hint'); return; }
    var head = 'λ = ' + x.wl.toFixed(1) + ' нм (±' + x.half + ' нм)';
    var equation = x.fit && 'A = ' + x.fit.k.toPrecision(3) + (x.add ? '·c_қос ' : '·c ') + (x.fit.b < 0 ? '− ' : '+ ') + Math.abs(x.fit.b).toFixed(4) +
      '; R² = ' + x.fit.r2.toFixed(4) + ' (n = ' + x.fit.n + ').';
    if (x.add) {
      if (!x.fit) line(head + '. Түзу үшін қосылған концентрациясы әртүрлі кемінде 2 ерітінді керек.', 'hint');
      else {
        line(head + '. Стандартты қоспа: ' + equation);
        var r = x.addition;
        if (r && r.hi >= 0) {
          line('Белгісіз үлгі: c = ' + withError(r.c, r.se) + ' ' + state.unit + (x.factor !== 1 ? ' (сұйылту еселігі ' + x.factor + ' ескерілген)' : ''), 'abs-answer');
          if (r.se > 0) {
            var d = decimals(r.se);
            line('95 % сенім аралығы: ' + r.lo.toFixed(d) + ' … ' + r.hi.toFixed(d) + ' ' + state.unit + ' (t = ' + r.t.toFixed(3) + ', n − 2 = ' + r.df + ').');
            line('± — түзуді x осіне дейін созудың стандартты қатесі (Bruce & Gill, J. Chem. Educ. 1999); сынаманы дайындау қатесі кірмейді.', 'hint');
          }
        }
        limitLines(line, x, r && r.hi >= 0 ? r.c : null);
      }
    } else if (!x.fit) { line(head + '. Калибрлеу үшін кемінде 2 стандарттың концентрациясын енгізіңіз.', 'hint'); }
    else {
      line(head + '. Калибрлеу: ' + equation);
      if (x.estimate) line('Белгісіз үлгі: A = ' + x.unknown.A.toFixed(3) + ' → c = ' + withError(x.estimate.c, x.estimate.se) + ' ' + state.unit, 'abs-answer');
      if (x.estimate && x.estimate.se !== null) line('± — калибрлеу нүктелерінің шашырауынан есептелген стандартты қате; сынаманы дайындау қатесі кірмейді.', 'hint');
      limitLines(line, x, x.estimate ? x.estimate.c : null);
    }
    warnings(x).forEach(function (w) { line(w, 'hint warn-text'); });
  }

  function fit(canvas) {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = css('--graph-bg'); ctx.fillRect(0, 0, w, h);
    ctx.font = '11px system-ui, sans-serif';
    return { ctx: ctx, w: w, h: h };
  }
  function ticks(lo, hi, px, gap) {
    var span = (hi - lo) / Math.max(2, Math.floor(px / gap)), mag = Math.pow(10, Math.floor(Math.log10(span)));
    var step = mag * [1, 2, 5, 10].filter(function (m) { return m * mag >= span; })[0], out = [];
    var digitsN = Math.max(0, -Math.floor(Math.log10(step)));
    for (var i = Math.ceil(lo / step); i * step <= hi + 1e-9; i++) out.push({ v: i * step, label: (i * step).toFixed(digitsN) });
    return out;
  }
  function axes(c, x0, x1, y0, y1, titleX, titleY) {
    var ctx = c.ctx, L = 40, R = 12, T = 20, B_ = 34, pw = c.w - L - R, ph = c.h - T - B_;
    function X(v) { return L + (v - x0) / (x1 - x0) * pw; }
    function Y(v) { return T + ph - (v - y0) / (y1 - y0) * ph; }
    ctx.strokeStyle = css('--graph-grid'); ctx.fillStyle = css('--graph-axis'); ctx.lineWidth = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ticks(x0, x1, pw, 56).forEach(function (t) { ctx.beginPath(); ctx.moveTo(X(t.v), T); ctx.lineTo(X(t.v), T + ph); ctx.stroke(); ctx.fillText(t.label, X(t.v), T + ph + 4); });
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ticks(y0, y1, ph, 40).forEach(function (t) { ctx.beginPath(); ctx.moveTo(L, Y(t.v)); ctx.lineTo(L + pw, Y(t.v)); ctx.stroke(); ctx.fillText(t.label, L - 5, Y(t.v)); });
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right'; ctx.fillText(titleX, L + pw, c.h - 4);
    ctx.textAlign = 'left'; ctx.fillText(titleY, 4, 13);
    return { X: X, Y: Y, L: L, T: T, pw: pw, ph: ph };
  }

  // стандарттар — бір түстің қоюлығы (концентрация), белгісіз — акцент түсі
  function drawSpectra(x) {
    var c = fit($('absSpectra'));
    if (!c) return;
    var curves = x.standards.slice().sort(function (a, b) { return (a.c || 0) - (b.c || 0); });
    if (x.unknown) curves.push(x.unknown);
    var x0 = Infinity, x1 = -Infinity, top = 0.1;
    curves.forEach(function (s) {
      for (var i = 0; i < s.r.wl.length; i++) {
        var a = s.r.A[i];
        if (!Number.isFinite(a)) continue;
        x0 = Math.min(x0, s.r.wl[i]); x1 = Math.max(x1, s.r.wl[i]); top = Math.max(top, a);
      }
    });
    $('absSpectra').dataset.range = '';
    if (!(x1 > x0)) return;
    top = Math.min(3, top * 1.08);
    var ax = axes(c, x0, x1, Math.min(0, -0.02), top, 'λ, нм', 'Жұтылу A(λ)'), ctx = c.ctx;
    if (x.wl !== null) {
      ctx.fillStyle = css('--accent'); ctx.globalAlpha = 0.14;
      var half = Math.max(x.half, 0.5);
      ctx.fillRect(ax.X(x.wl - half), ax.T, Math.max(2, ax.X(x.wl + half) - ax.X(x.wl - half)), ax.ph);
      ctx.globalAlpha = 1;
    }
    ctx.save(); ctx.beginPath(); ctx.rect(ax.L, ax.T, ax.pw, ax.ph); ctx.clip();
    var n = curves.length - (x.unknown ? 1 : 0);
    curves.forEach(function (s, j) {
      var isUnknown = x.unknown && s === x.unknown;
      ctx.strokeStyle = css(isUnknown ? '--accent' : '--focus');
      ctx.globalAlpha = isUnknown ? 1 : 0.3 + 0.7 * (j + 1) / Math.max(1, n);
      ctx.lineWidth = isUnknown ? 2 : 1.4;
      ctx.beginPath();
      var pen = false;
      for (var i = 0; i < s.r.wl.length; i++) {
        if (!Number.isFinite(s.r.A[i])) { pen = false; continue; }
        if (pen) ctx.lineTo(ax.X(s.r.wl[i]), ax.Y(s.r.A[i])); else ctx.moveTo(ax.X(s.r.wl[i]), ax.Y(s.r.A[i]));
        pen = true;
      }
      ctx.stroke();
    });
    ctx.restore(); ctx.globalAlpha = 1;
    // тікелей жазулар: λ тұсындағы мәннің жанында концентрация
    if (x.wl !== null) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 3; ctx.strokeStyle = css('--graph-bg'); ctx.lineJoin = 'round';
      var used = [];
      curves.slice().reverse().forEach(function (s) {   // белгісіз бірінші: оның белгісі әрқашан көрінеді
        if (s.A === null || s.A === undefined) return;
        var isUnknown = x.unknown && s === x.unknown;
        var label = isUnknown ? '?' : Number.isFinite(s.c) ? (x.add ? '+' : '') + s.c : '';
        var y = ax.Y(s.A) - 3, lx = ax.X(x.wl + Math.max(x.half, 0.5)) + 4;
        if (!label || used.some(function (u) { return Math.abs(u - y) < 11; })) return;
        used.push(y);
        ctx.fillStyle = css(isUnknown ? '--accent' : '--graph-axis');
        ctx.strokeText(label, lx, y);
        ctx.fillText(label, lx, y);
      });
    }
    $('absSpectra').dataset.range = [x0, x1, ax.L, ax.pw].join(',');
  }

  function diamond(ctx, px, py) {
    ctx.fillStyle = css('--accent'); ctx.strokeStyle = css('--graph-bg'); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, py - 7); ctx.lineTo(px + 7, py); ctx.lineTo(px, py + 7); ctx.lineTo(px - 7, py); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  function points(ctx, ax, used) {
    ctx.fillStyle = css('--focus'); ctx.strokeStyle = css('--graph-bg'); ctx.lineWidth = 2;
    used.forEach(function (s) { ctx.beginPath(); ctx.arc(ax.X(s.c), ax.Y(s.A), 4.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); });
  }

  // стандартты қоспа: өлшенген нүктелер бойынша түзу (тұтас) және x осіне дейін созылуы (үзік)
  function drawAddition(c, x, used) {
    var f = x.fit, ok = f && f.k > 0 && x.addition && x.addition.hi >= 0;
    var root = ok ? -f.b / f.k : 0;
    var cs = used.map(function (s) { return s.c; }), as = used.map(function (s) { return s.A; });
    // сол жақта қиылысу нүктесінің жазуына орын қалдырылады
    var x1 = Math.max.apply(null, cs.concat([0])) * 1.12 || 1, x0 = ok ? Math.min(root * 1.6, -0.15 * x1) : 0;
    var y1 = Math.max.apply(null, as.concat([0.05])) * 1.15, y0 = Math.min(0, Math.min.apply(null, as));
    var ax = axes(c, x0, x1, y0, y1, 'қосылған c, ' + state.unit, 'A'), ctx = c.ctx;
    ctx.save(); ctx.beginPath(); ctx.rect(ax.L, ax.T, ax.pw, ax.ph); ctx.clip();
    ctx.strokeStyle = css('--graph-axis'); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(ax.X(0), ax.T); ctx.lineTo(ax.X(0), ax.T + ax.ph); ctx.stroke();
    if (f) {
      var from = Math.max(0, x0);
      ctx.strokeStyle = css('--focus'); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ax.X(from), ax.Y(f.k * from + f.b)); ctx.lineTo(ax.X(x1), ax.Y(f.k * x1 + f.b)); ctx.stroke();
      if (ok) {
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(ax.X(root), ax.Y(0)); ctx.lineTo(ax.X(from), ax.Y(f.k * from + f.b)); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.restore();
    points(ctx, ax, used);
    if (!ok) return;
    var px = ax.X(root), py = ax.Y(0);
    if (x.addition.se !== null) {
      var half = x.addition.se / x.factor;   // графиктегі өс — өлшенетін ерітіндінің концентрациясы
      ctx.strokeStyle = css('--accent'); ctx.lineWidth = 1.6; ctx.beginPath();
      ctx.moveTo(ax.X(root - half), py); ctx.lineTo(ax.X(root + half), py); ctx.stroke();
    }
    diamond(ctx, px, py);
    ctx.fillStyle = css('--graph-axis'); ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText('x = ' + (root < 0 ? '−' : '') + Number(Math.abs(root).toPrecision(3)), Math.max(px - 9, ax.L + 44), py - 2);
  }

  function drawCalibration(x) {
    var c = fit($('absCal'));
    if (!c) return;
    var used = x.used || [];
    $('absCal').setAttribute('aria-label', x.add ? 'Стандартты қоспа түзуі' : 'Калибрлеу түзуі');
    if (!used.length) return;
    if (x.add) return drawAddition(c, x, used);
    var cs = used.map(function (s) { return s.c; }), as = used.map(function (s) { return s.A; });
    if (x.estimate) { cs.push(x.estimate.c); as.push(x.unknown.A); }
    var x1 = Math.max.apply(null, cs.concat([0])) * 1.12 || 1, x0 = Math.min(0, Math.min.apply(null, cs));
    var y1 = Math.max.apply(null, as.concat([0.05])) * 1.15, y0 = Math.min(0, Math.min.apply(null, as));
    var ax = axes(c, x0, x1, y0, y1, 'c, ' + state.unit, 'A'), ctx = c.ctx;
    ctx.save(); ctx.beginPath(); ctx.rect(ax.L, ax.T, ax.pw, ax.ph); ctx.clip();
    if (x.fit) {
      ctx.strokeStyle = css('--focus'); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ax.X(x0), ax.Y(x.fit.k * x0 + x.fit.b)); ctx.lineTo(ax.X(x1), ax.Y(x.fit.k * x1 + x.fit.b)); ctx.stroke();
    }
    ctx.restore();
    points(ctx, ax, used);
    if (x.estimate) {
      var px = ax.X(x.estimate.c), py = ax.Y(x.unknown.A);
      ctx.strokeStyle = css('--accent'); ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(ax.L, py); ctx.lineTo(px, py); ctx.lineTo(px, ax.Y(y0)); ctx.stroke(); ctx.setLineDash([]);
      if (x.estimate.se !== null) {
        ctx.lineWidth = 1.6; ctx.beginPath();
        ctx.moveTo(ax.X(x.estimate.c - x.estimate.se), py); ctx.lineTo(ax.X(x.estimate.c + x.estimate.se), py); ctx.stroke();
      }
      diamond(ctx, px, py);
      // түзу солдан оңға көтеріледі, сондықтан нүктенің сол жақ жоғарысы бос
      ctx.fillStyle = css('--graph-axis'); ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      ctx.fillText('белгісіз', Math.max(px - 8, ax.L + 50), py - 4);
    }
  }

  function draw() {
    if (!cache || $('viewMeasure').hidden) return;
    drawSpectra(cache);
    drawCalibration(cache);
  }

  function update() {
    save();
    cache = compute();
    renderResult(cache);
    $('absCsv').disabled = !(cache.fit && cache.used.length);
    draw();
  }

  // меңзер астындағы толқын ұзындығында барлық қисықтың A мәні
  function hover(e) {
    var range = ($('absSpectra').dataset.range || '').split(',').map(Number);
    if (range.length !== 4 || !cache) return;
    var rect = e.target.getBoundingClientRect(), px = e.clientX - rect.left;
    var wl = range[0] + (px - range[2]) / range[3] * (range[1] - range[0]);
    if (wl < range[0] || wl > range[1]) { $('absReadout').textContent = ''; return; }
    var parts = cache.standards.map(function (s) {
      var a = B.interp(s.r.wl, s.r.A, wl);
      return Number.isFinite(a) ? (Number.isFinite(s.c) ? s.c : '?') + ' → ' + a.toFixed(3) : null;
    });
    if (cache.unknown) {
      var a = B.interp(cache.unknown.r.wl, cache.unknown.r.A, wl);
      if (Number.isFinite(a)) parts.push('белгісіз → ' + a.toFixed(3));
    }
    $('absReadout').textContent = 'λ = ' + wl.toFixed(1) + ' нм: ' + parts.filter(Boolean).join(' · ');
  }

  function exportCSV() {
    var x = cache, lines = ['role,name,concentration,unit,absorbance,wavelength_nm,band_nm,slope,intercept,r2' + (x.add ? ',std_error,dilution_factor' : '')];
    var q = function (v) { return /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v); };
    function row(role, name, c, a, extra) {
      var cells = [role, q(name), c, q(state.unit), a, x.wl.toFixed(2), x.half, x.fit.k.toPrecision(6), x.fit.b.toPrecision(6), x.fit.r2.toFixed(6)];
      lines.push(cells.concat(x.add ? extra || ['', ''] : []).join(','));
    }
    x.used.forEach(function (s) { row(x.add ? 'addition' : 'standard', s.record.name, s.c, s.A.toFixed(5)); });
    var r = x.addition;
    if (r && r.hi >= 0) row('unknown_by_addition', '', r.c.toPrecision(5), '', [r.se === null ? '' : r.se.toPrecision(3), x.factor]);
    if (x.estimate) row('unknown', x.unknown.record.name, x.estimate.c.toPrecision(5), x.unknown.A.toFixed(5));
    var url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = x.add ? 'standard_addition.csv' : 'absorbance.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function loadDemo() {
    var add = state.method === 'add', d = add ? B.demoAddition(P.mulberry32(5)) : B.demo(P.mulberry32(17));
    var prefix = add ? 'demo-add-' : 'demo-', items = add ? d.additions : d.standards;
    var item = function (i) { return prefix + 'std-' + i; };
    var pairs = [[prefix + 'ref', d.reference], [prefix + 'dark', d.dark]].concat(items.map(function (s, i) { return [item(i), s.record]; }));
    if (!add) pairs.push(['demo-unknown', d.unknown]);
    // екінші әдістің демосы мен пайдаланушы жолдары сақталып қалады
    demoRecords = demoRecords.filter(function (r) { return /^demo-add-/.test(r.id) !== add; })
      .concat(pairs.map(function (pair) { return Object.assign({ id: pair[0] }, pair[1]); }));
    var next = Object.assign(emptyState(), { method: state.method, ref: prefix + 'ref', dark: prefix + 'dark' });
    var filled = items.map(function (s, i) { return { id: item(i), c: String(s.c) }; });
    if (add) { next.additions = filled; next.standards = state.standards; next.unknown = state.unknown; }
    else { next.standards = filled; next.unknown = 'demo-unknown'; next.additions = state.additions; }
    state = next;
    renderSetup();
    update();
  }

  function init() {
    ['absRef', 'absDark', 'absUnknown'].forEach(function (id) {
      $(id).addEventListener('change', function () { state[{ absRef: 'ref', absDark: 'dark', absUnknown: 'unknown' }[id]] = this.value; update(); });
    });
    ['absWl', 'absBand', 'absUnit', 'absFactor'].forEach(function (id) {
      $(id).addEventListener('change', function () { state[{ absWl: 'wl', absBand: 'band', absUnit: 'unit', absFactor: 'factor' }[id]] = this.value; update(); });
    });
    $('absMethod').addEventListener('change', function () { state.method = this.value === 'add' ? 'add' : 'calib'; renderSetup(); update(); });
    $('absAdd').addEventListener('click', function () { rows().push({ id: '', c: '' }); renderSetup(); update(); });
    $('absDemo').addEventListener('click', loadDemo);
    $('absCsv').addEventListener('click', exportCSV);
    $('absSpectra').addEventListener('pointermove', hover);
    $('absSpectra').addEventListener('pointerleave', function () { $('absReadout').textContent = ''; });
    document.addEventListener('spectra-measurements', function () { renderSetup(); update(); });
    window.addEventListener('resize', draw);
    new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    renderSetup();
    update();
  }

  init();
})();
