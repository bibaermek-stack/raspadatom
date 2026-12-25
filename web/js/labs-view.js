/* «Жұмыстар» бөлімі: виртуал зертханалық жұмыстар. Деректер мен тексеру — labwork.js.
   Жауаптар осы браузерде сақталады, есеп басып шығарылады. */
(function () {
  'use strict';
  var SL = window.SL, L = SL.labwork, P = SL.physics;
  var KEY = 'sl.labs.v1';

  function $(id) { return document.getElementById(id); }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function button(text, cls, onClick) {
    var b = el('button', text, cls || 'btn small');
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && typeof s === 'object') return { name: String(s.name || ''), variant: L.variantNumber(s.variant), records: s.records || {} };
    } catch (e) { /* жеке режим не бүлінген дерек: бастапқы күй */ }
    return { name: '', variant: 1, records: {} };
  }
  var store = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* сақтау мүмкін болмаса, жұмыс жалғаса береді */ } }

  var cache = {};
  function labOf(id) { var k = id + ':' + store.variant; return cache[k] || (cache[k] = L.build(id, store.variant)); }
  function recordOf(id) { var k = id + ':' + store.variant; return store.records[k] || (store.records[k] = { steps: {} }); }

  var current = 'balmer', zoom = null, read = null;

  // ---------- жұмыстар тізімі ----------
  function renderList() {
    var box = $('labList');
    box.replaceChildren.apply(box, L.LABS.map(function (l) {
      var lab = labOf(l.id), s = L.score(lab, store.records[l.id + ':' + store.variant]);
      var b = button('', 'btn lab-item', function () { open(l.id); });
      b.append(el('span', l.title), el('span', s.correct + '/' + s.total, 'lab-mark'));
      b.setAttribute('aria-pressed', l.id === current ? 'true' : 'false');
      return b;
    }));
  }
  function updateScore() {
    var s = L.score(labOf(current), recordOf(current));
    $('labScore').textContent = s.correct + ' / ' + s.total + (s.correct === s.total ? ' ✓' : '');
    renderList();
  }

  // ---------- график ----------
  function yTop(y, lo, hi) {
    var a = Math.max(0, Math.ceil(P.wlToIndex(lo))), b = Math.min(P.N - 1, Math.floor(P.wlToIndex(hi))), m = 0.05;
    for (var i = a; i <= b; i++) if (y[i] > m) m = y[i];
    return m * 1.12;
  }
  function niceStep(span, count) {
    var raw = span / count, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }
  var PAD = { l: 34, r: 10, t: 8, b: 22 };
  function drawSpectrum(ctx, w, h, lab, range, mark, col) {
    var y = lab.spectrum.y, lo = range[0], hi = range[1], top = yTop(y, lo, hi), W = w - PAD.l - PAD.r, H = h - PAD.t - PAD.b;
    var X = function (wl) { return PAD.l + (wl - lo) / (hi - lo) * W; }, Y = function (v) { return PAD.t + H * (1 - v / top); };
    ctx.font = '11px ' + col.font;
    ctx.lineWidth = 1;
    ctx.strokeStyle = col.grid;
    ctx.fillStyle = col.axis;
    var step = niceStep(hi - lo, Math.max(3, Math.floor(W / 70)));
    ctx.textAlign = 'center';
    for (var t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) {
      ctx.beginPath(); ctx.moveTo(X(t), PAD.t); ctx.lineTo(X(t), PAD.t + H); ctx.stroke();
      if (X(t) > PAD.l + 6 && X(t) < w - 26) ctx.fillText(String(+t.toFixed(2)), X(t), h - 6);
    }
    ctx.textAlign = 'right';
    ctx.fillText('нм', w - 2, h - 6);
    var ys = niceStep(top, 4);
    for (var v = 0; v <= top; v += ys) {
      ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(PAD.l + W, Y(v)); ctx.stroke();
      ctx.fillText(String(+v.toFixed(2)), PAD.l - 4, Y(v) + 4);
    }
    var a = Math.max(0, Math.floor(P.wlToIndex(lo))), b = Math.min(P.N - 1, Math.ceil(P.wlToIndex(hi))), i;
    ctx.save();
    ctx.beginPath(); ctx.rect(PAD.l, PAD.t, W, H); ctx.clip();
    ctx.strokeStyle = col.curve;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (i = a; i <= b; i++) {
      var px = X(P.indexToWl(i)), py = Y(y[i]);
      if (i === a) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    if (mark && mark.wl >= lo && mark.wl <= hi) {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = col.accent;
      ctx.beginPath(); ctx.moveTo(X(mark.wl), PAD.t); ctx.lineTo(X(mark.wl), PAD.t + H); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = col.accent;
      ctx.beginPath(); ctx.arc(X(mark.wl), Y(mark.height), 4, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.restore();
  }
  function themeColors() {
    return { grid: css('--graph-grid'), axis: css('--graph-axis'), curve: css('--graph-curve'), accent: css('--accent'), font: css('--font-mono') };
  }
  var PRINT_COLORS = { grid: '#d9dde3', axis: '#333', curve: '#111', accent: '#b35c00', font: 'monospace' };

  function fit(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return null;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }
  function range() {
    var sp = labOf(current).spectrum;
    return zoom || [sp.lo, sp.hi];
  }
  function drawFigure() {
    var lab = labOf(current);
    if (!lab.spectrum) return;
    var f = fit($('labCanvas'));
    if (f) drawSpectrum(f.ctx, f.w, f.h, lab, range(), read, themeColors());
  }
  function probe(wl, half) {
    var lab = labOf(current), peak = L.peakAt(lab.spectrum.y, wl, half);
    read = peak;
    $('labReadout').textContent = peak ? 'Шың: λ = ' + peak.wl.toFixed(2) + ' нм, биіктігі ' + peak.height.toFixed(3)
      : wl.toFixed(1) + ' нм маңында шың жоқ.';
    drawFigure();
  }
  function onCanvasClick(e) {
    var cv = $('labCanvas'), box = cv.getBoundingClientRect(), r = range();
    var W = box.width - PAD.l - PAD.r, x = e.clientX - box.left - PAD.l;
    if (x < 0 || x > W) return;
    var wl = r[0] + x / W * (r[1] - r[0]);
    probe(wl, Math.max(2.5, 14 / W * (r[1] - r[0])));
  }
  function setZoom(on) {
    var sp = labOf(current).spectrum;
    if (on) {
      var c = read ? read.wl : (sp.lo + sp.hi) / 2;
      zoom = [Math.max(sp.lo, c - 10), Math.min(sp.hi, c + 10)];
    } else zoom = null;
    $('labUnzoom').disabled = !zoom;
    drawFigure();
  }

  // ---------- Больцман және калибрлеу графиктері ----------
  function seriesValues(lab, id) {
    var rec = recordOf(current).steps[id];
    return rec && rec.ok ? rec.value.map(L.parseNumber) : null;
  }
  function plotData() {
    var lab = labOf(current);
    if (current === 'boltzmann') {
      var h = seriesValues(lab, 'heights');
      if (!h) return null;
      var f = L.boltzmannFit(lab.lines, h);
      return { x: f.x, y: f.y, k: f.slope, b: f.intercept, xLabel: 'E_k, эВ', yLabel: 'ln(Iλ / g_kA_ki)',
        note: 'көлбеу = ' + f.slope.toFixed(4).replace('-', '−') + ' эВ⁻¹, R² = ' + f.r2.toFixed(4) };
    }
    if (current === 'beer') {
      var a = seriesValues(lab, 'a');
      if (!a) return null;
      var g = SL.absorbance.linearFit(lab.concentrations, a);
      return { x: lab.concentrations, y: a, k: g.k, b: g.b, xLabel: 'c, мг/л', yLabel: 'A', zero: true, note: 'R² = ' + g.r2.toFixed(4) };
    }
    return null;
  }
  function drawPlot(ctx, w, h, d, col) {
    var l = 52, r = 12, t = 24, b = 34, W = w - l - r, H = h - t - b;
    var xmin = d.zero ? 0 : Math.min.apply(null, d.x) - 0.3, xmax = Math.max.apply(null, d.x) * (d.zero ? 1.08 : 1) + (d.zero ? 0 : 0.3);
    var ymin = d.zero ? 0 : Math.min.apply(null, d.y), ymax = Math.max.apply(null, d.y);
    var pad = (ymax - ymin) * 0.1 || 1;
    if (!d.zero) ymin -= pad;
    ymax += pad;
    var X = function (v) { return l + (v - xmin) / (xmax - xmin) * W; }, Y = function (v) { return t + H * (1 - (v - ymin) / (ymax - ymin)); };
    ctx.font = '11px ' + col.font;
    ctx.strokeStyle = col.grid;
    ctx.fillStyle = col.axis;
    ctx.lineWidth = 1;
    var xs = niceStep(xmax - xmin, 6), ys = niceStep(ymax - ymin, 5);
    ctx.textAlign = 'center';
    for (var v = Math.ceil(xmin / xs) * xs; v <= xmax + 1e-9; v += xs) {
      ctx.beginPath(); ctx.moveTo(X(v), t); ctx.lineTo(X(v), t + H); ctx.stroke();
      ctx.fillText(String(+v.toFixed(3)), X(v), t + H + 14);
    }
    ctx.fillText(d.xLabel, l + W / 2, h - 4);
    ctx.textAlign = 'right';
    for (v = Math.ceil(ymin / ys) * ys; v <= ymax + 1e-9; v += ys) {
      ctx.beginPath(); ctx.moveTo(l, Y(v)); ctx.lineTo(l + W, Y(v)); ctx.stroke();
      ctx.fillText(String(+v.toFixed(3)), l - 4, Y(v) + 4);
    }
    ctx.textAlign = 'left';
    ctx.fillText(d.yLabel, 4, 14);
    ctx.textAlign = 'right';
    ctx.fillText(d.note, w - r, 14);
    ctx.save();
    ctx.beginPath(); ctx.rect(l, t, W, H); ctx.clip();
    ctx.strokeStyle = col.accent;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(X(xmin), Y(d.k * xmin + d.b)); ctx.lineTo(X(xmax), Y(d.k * xmax + d.b)); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = col.curve;
    d.x.forEach(function (xv, i) { ctx.beginPath(); ctx.arc(X(xv), Y(d.y[i]), 4.5, 0, 2 * Math.PI); ctx.fill(); });
  }
  function renderPlot() {
    var d = plotData(), box = $('labPlotBox');
    box.hidden = !d;
    if (!d) return;
    $('labPlot').setAttribute('aria-label', d.yLabel + ' тәуелділігі ' + d.xLabel + ' бойынша; ' + d.note);
    var f = fit($('labPlot'));
    if (f) drawPlot(f.ctx, f.w, f.h, d, themeColors());
  }

  // ---------- қадамдар ----------
  function inputBox(value) {
    var i = document.createElement('input');
    i.type = 'text';
    i.inputMode = 'decimal';
    i.autocomplete = 'off';
    i.value = value === undefined ? '' : value;
    return i;
  }
  function select(options, value, label) {
    var s = el('select');
    var none = el('option', '— таңдаңыз —');
    none.value = '';
    s.append(none);
    options.forEach(function (o) {
      var opt = el('option', o.label);
      opt.value = o.value;
      s.append(opt);
    });
    s.value = value || '';
    s.setAttribute('aria-label', label);
    return s;
  }
  function stepControls(step, saved) {
    var row = el('div', undefined, 'lab-row'), fields = [];
    if (step.type === 'choice') {
      var sel = select(step.options.map(function (o, i) { return { value: String(i), label: o }; }), saved, step.prompt);
      sel.classList.add('lab-wide');
      fields.push(sel);
      row.append(sel);
    } else if (step.type === 'pair') {
      [0, 1].forEach(function (k) {
        var s = select(step.options, saved && saved[k], (k + 1) + '-элемент');
        fields.push(s);
        row.append(s);
      });
    } else if (step.type === 'series') {
      var grid = el('div', undefined, 'lab-series');
      step.items.forEach(function (it, k) {
        var label = el('label', it.label), input = inputBox(saved && saved[k]);
        label.append(input);
        fields.push(input);
        grid.append(label);
      });
      row.append(grid);
    } else {
      var input = inputBox(saved);
      input.setAttribute('aria-label', step.prompt);
      fields.push(input);
      row.append(input);
      if (step.unit) row.append(el('span', step.unit, 'lab-unit'));
    }
    return { row: row, fields: fields };
  }
  function valueOf(step, fields) {
    if (step.type === 'pair' || step.type === 'series') return fields.map(function (f) { return f.value; });
    return fields[0].value;
  }
  function showResult(step, msg, fields, result) {
    msg.className = 'lab-msg ' + (result.ok ? 'ok' : 'bad');
    fields.forEach(function (f) { f.removeAttribute('aria-invalid'); });
    if (result.ok) msg.textContent = '✓ Дұрыс.' + (step.explain ? ' ' + step.explain : '');
    else if (result.message) msg.textContent = result.message;
    else if (step.type === 'series') {
      result.parts.forEach(function (ok, k) { if (!ok) fields[k].setAttribute('aria-invalid', 'true'); });
      msg.textContent = '✗ Белгіленген мәндерді қайта тексеріңіз.';
    } else if (step.type === 'pair') msg.textContent = result.parts && (result.parts[0] || result.parts[1]) ? '✗ Элементтердің біреуі ғана дұрыс.' : '✗ Екі элемент те дұрыс емес.';
    else msg.textContent = '✗ Дұрыс емес, қайта тексеріңіз.';
  }
  function stepItem(step) {
    var rec = recordOf(current).steps[step.id], li = el('li', undefined, 'lab-step');
    li.dataset.step = step.id;
    var c = stepControls(step, rec && rec.value), msg = el('p', '', 'lab-msg'), hint = el('p', 'Кеңес: ' + step.hint, 'lab-hint');
    hint.hidden = !(rec && rec.hint);
    msg.setAttribute('role', 'status');
    var check = function () {
      var value = valueOf(step, c.fields), result = L.check(step, value), r = recordOf(current);
      var entry = r.steps[step.id] || (r.steps[step.id] = { tries: 0, hint: false });
      entry.value = value;
      entry.ok = result.ok;
      if (!result.message) entry.tries += 1;
      save();
      showResult(step, msg, c.fields, result);
      updateScore();
      if (step.type === 'series') renderPlot();
    };
    c.fields.forEach(function (f) { f.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); check(); } }); });
    c.row.append(button('Тексеру', 'btn small lab-check', check), button('Кеңес', 'btn small', function () {
      var r = recordOf(current), entry = r.steps[step.id] || (r.steps[step.id] = { tries: 0 });
      entry.hint = true;
      save();
      hint.hidden = false;
    }));
    li.append(el('p', step.prompt, 'lab-prompt'), c.row, hint, msg);
    if (rec && rec.value !== undefined && rec.ok !== undefined) showResult(step, msg, c.fields, L.check(step, rec.value));
    return li;
  }

  // ---------- жұмысты ашу ----------
  function dataTable(t) {
    var table = el('table', undefined, 'lines lab-data'), head = el('tr');
    t.head.forEach(function (h) { head.append(el('th', h)); });
    var body = el('tbody');
    t.rows.forEach(function (row) {
      var tr = el('tr');
      row.forEach(function (c) { tr.append(el('td', c, 'num')); });
      body.append(tr);
    });
    var thead = el('thead');
    thead.append(head);
    table.append(thead, body);
    return table;
  }
  function open(id) {
    current = id;
    zoom = null;
    read = null;
    var lab = labOf(id);
    $('labTitle').textContent = lab.title;
    var intro = $('labIntro');
    intro.replaceChildren.apply(intro, lab.intro.map(function (t) { return el('p', t); }));
    $('labFigure').hidden = !lab.spectrum;
    $('labReadout').textContent = 'Шыңды басыңыз немесе «λ маңы» өрісіне толқын ұзындығын жазыңыз.';
    $('labUnzoom').disabled = true;
    $('labProbe').value = '';
    var box = $('labTable');
    box.hidden = !lab.table;
    box.replaceChildren.apply(box, lab.table ? [dataTable(lab.table)] : []);
    var steps = $('labSteps');
    steps.replaceChildren.apply(steps, lab.steps.map(stepItem));
    updateScore();
    drawFigure();
    renderPlot();
  }

  // ---------- есеп ----------
  function answerText(step, rec) {
    if (!rec || rec.value === undefined) return '—';
    if (step.type === 'choice') return step.options[Number(rec.value)] || '—';
    if (step.type === 'pair') return rec.value.filter(Boolean).join(' + ') || '—';
    if (step.type === 'series') return step.items.map(function (it, k) { return it.label + ': ' + (rec.value[k] || '—'); }).join('; ');
    return (rec.value || '—') + (rec.value && step.unit ? ' ' + step.unit : '');
  }
  function image(w, h, draw, alt) {
    var cv = document.createElement('canvas');
    cv.width = w * 2; cv.height = h * 2;
    var ctx = cv.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    draw(ctx, w, h);
    var img = el('img');
    img.alt = alt;
    img.src = cv.toDataURL('image/png');
    return img;
  }
  function reportTable(head, rows) {
    var t = dataTable({ head: head, rows: rows });
    t.className = '';
    return t;
  }
  function printReport() {
    var lab = labOf(current), rec = recordOf(current), s = L.score(lab, rec), box = $('printReport');
    box.replaceChildren(el('h1', 'Зертханалық жұмыс есебі'), el('p', lab.title, 'report-name'),
      reportTable(['Сипаттама', 'Мәні'], [['Аты-жөні', store.name || '______________________'], ['Нұсқа', String(store.variant)],
        ['Күні', new Date().toLocaleDateString('kk-KZ')], ['Дұрыс қадамдар', s.correct + ' / ' + s.total]]));
    if (lab.spectrum) box.append(el('h2', 'Спектр'), image(760, 260, function (ctx, w, h) {
      drawSpectrum(ctx, w, h, lab, [lab.spectrum.lo, lab.spectrum.hi], null, PRINT_COLORS);
    }, 'Жұмыстың спектрі'));
    if (lab.table) box.append(el('h2', 'Деректер'), reportTable(lab.table.head, lab.table.rows));
    var d = plotData();
    if (d) box.append(el('h2', 'График'), image(560, 260, function (ctx, w, h) { drawPlot(ctx, w, h, d, PRINT_COLORS); }, d.yLabel + ' — ' + d.xLabel));
    box.append(el('h2', 'Жауаптар'), reportTable(['№', 'Тапсырма', 'Жауап', 'Нәтиже', 'Әрекет', 'Кеңес'], lab.steps.map(function (step, i) {
      var r = rec.steps[step.id];
      return [String(i + 1), step.prompt, answerText(step, r), r && r.ok ? '✓' : r && r.tries ? '✗' : '—', r && r.tries ? String(r.tries) : '0', r && r.hint ? 'қолданылды' : '—'];
    })));
    box.append(el('p', 'Спектр зертханасы. Сызықтар: NIST ASD. Спектр — модельденген дерек.', 'report-foot'),
      el('p', 'Орындаған: ______________________    Тексерген: ______________________', 'report-sign'));
    var imgs = Array.prototype.slice.call(box.querySelectorAll('img'));
    Promise.all(imgs.map(function (img) { return img.complete ? null : new Promise(function (done) { img.onload = img.onerror = done; }); })).then(function () {
      document.body.classList.add('printing-report');
      window.print();
    });
  }

  // ---------- іске қосу ----------
  function redraw() { if (!$('viewLabs').hidden) { drawFigure(); renderPlot(); } }
  function init() {
    $('labName').value = store.name;
    $('labVariant').value = store.variant;
    $('labName').addEventListener('input', function () { store.name = this.value; save(); });
    $('labVariant').addEventListener('change', function () {
      store.variant = L.variantNumber(this.value);
      this.value = store.variant;
      save();
      open(current);
    });
    $('labCanvas').addEventListener('click', onCanvasClick);
    var onProbe = function () {
      var wl = L.parseNumber($('labProbe').value);
      if (isNaN(wl)) $('labReadout').textContent = 'Толқын ұзындығын нанометрмен жазыңыз.';
      else probe(wl, 3);
    };
    $('labRead').addEventListener('click', onProbe);
    $('labProbe').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); onProbe(); } });
    $('labZoom').addEventListener('click', function () { setZoom(true); });
    $('labUnzoom').addEventListener('click', function () { setZoom(false); });
    $('labPrint').addEventListener('click', printReport);
    $('labReset').addEventListener('click', function () {
      if (!window.confirm('Осы жұмыстың (' + store.variant + '-нұсқа) жауаптарын өшіру керек пе?')) return;
      delete store.records[current + ':' + store.variant];
      save();
      open(current);
    });
    window.addEventListener('resize', redraw);
    new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    open(current);
  }
  init();
})();
