/* Жұтылу өлшеу панелі (өлшеулер бөлімі). Есептеу absorbance.js ішінде; мұнда таңдау, графиктер, CSV. */
(function () {
  'use strict';
  var SL = window.SL, B = SL.absorbance, P = SL.physics, M = window.SL_MEASUREMENTS;
  var KEY = 'spectra-absorbance';
  var demoRecords = [], cache = null;

  function $(id) { return document.getElementById(id); }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function emptyState() { return { ref: '', dark: '', unknown: '', wl: '', band: 5, unit: 'мг/л', standards: [{ id: '', c: '' }, { id: '', c: '' }, { id: '', c: '' }] }; }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && Array.isArray(s.standards)) return Object.assign(emptyState(), s);
    } catch (e) { /* бұзылған дерек: басынан */ }
    return emptyState();
  }
  var state = load();
  function save() {
    var ids = [state.ref, state.dark, state.unknown].concat(state.standards.map(function (s) { return s.id; }));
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
    var list = records();
    fill($('absRef'), list, 'Таңдаңыз', state.ref);
    fill($('absDark'), list, 'Жоқ', state.dark);
    fill($('absUnknown'), list, 'Таңдаңыз', state.unknown);
    $('absWl').value = state.wl;
    $('absBand').value = state.band;
    $('absUnit').value = state.unit;
    var body = document.querySelector('#absTable tbody');
    body.replaceChildren();
    state.standards.forEach(function (std, k) {
      var tr = document.createElement('tr'), td1 = tr.insertCell(), td2 = tr.insertCell(), td3 = tr.insertCell(), td4 = tr.insertCell();
      var select = document.createElement('select');
      select.setAttribute('aria-label', 'Стандарт ' + (k + 1) + ' өлшемі');
      fill(select, list, 'Өлшем таңдаңыз', std.id);
      select.addEventListener('change', function () { std.id = select.value; update(); });
      var input = document.createElement('input');
      input.type = 'number'; input.min = '0'; input.step = 'any'; input.value = std.c; input.className = 'num-in';
      input.setAttribute('aria-label', 'Стандарт ' + (k + 1) + ' концентрациясы');
      input.addEventListener('input', function () { std.c = input.value; update(); });
      var remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'btn small ghost'; remove.textContent = '✕';
      remove.setAttribute('aria-label', 'Стандарт ' + (k + 1) + ' жолын өшіру');
      remove.addEventListener('click', function () { state.standards.splice(k, 1); renderSetup(); update(); });
      td1.append(select); td2.append(input); td3.className = 'num abs-a'; td4.append(remove);
      body.append(tr);
    });
  }

  // барлық есеп: таңдалған өлшеулерден A, калибрлеу және белгісіз үлгі
  function compute() {
    var list = records(), find = function (id) { return list.filter(function (r) { return r.id === id; })[0]; };
    var ref = find(state.ref), dark = find(state.dark) || null;
    var out = { ref: ref, standards: [], unknown: null, fit: null, wl: null, half: Math.max(0, Number(state.band) || 0) };
    if (!ref) return out;
    out.standards = state.standards.map(function (s, k) {
      var record = find(s.id), c = s.c === '' ? NaN : Number(s.c);
      return record ? { k: k, record: record, c: c, r: B.absorbance(record, ref, dark) } : null;
    }).filter(Boolean);
    var unknown = find(state.unknown);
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
    if (out.fit && out.unknown && out.unknown.A !== null) out.estimate = B.predict(out.fit, out.unknown.A);
    return out;
  }

  function warnings(x) {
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
  function withError(c, se) {
    if (!(se > 0)) return Number(c.toPrecision(4)).toString();
    var d = Math.min(6, Math.max(0, -Math.floor(Math.log10(se))));
    return c.toFixed(d) + ' ± ' + se.toFixed(d);
  }

  function renderResult(x) {
    var cells = document.querySelectorAll('#absTable .abs-a');
    Array.prototype.forEach.call(cells, function (c) { c.textContent = '—'; });
    x.standards.forEach(function (s) { if (cells[s.k] && s.A !== undefined && s.A !== null) cells[s.k].textContent = s.A.toFixed(3); });
    var box = $('absResult');
    box.replaceChildren();
    function line(text, cls) { var p = document.createElement('p'); p.textContent = text; if (cls) p.className = cls; box.append(p); }
    if (!x.ref) { line('Эталон (I₀) таңдаңыз немесе «Демо деректер» түймесін басыңыз.', 'hint'); return; }
    if (x.wl === null) { line('Кемінде бір стандарт не белгісіз үлгі таңдаңыз.', 'hint'); return; }
    var head = 'λ = ' + x.wl.toFixed(1) + ' нм (±' + x.half + ' нм)';
    if (!x.fit) { line(head + '. Калибрлеу үшін кемінде 2 стандарттың концентрациясын енгізіңіз.', 'hint'); }
    else {
      line(head + '. Калибрлеу: A = ' + x.fit.k.toPrecision(3) + '·c ' + (x.fit.b < 0 ? '− ' : '+ ') + Math.abs(x.fit.b).toFixed(4) +
        '; R² = ' + x.fit.r2.toFixed(4) + ' (n = ' + x.fit.n + ').');
      if (x.estimate) line('Белгісіз үлгі: A = ' + x.unknown.A.toFixed(3) + ' → c = ' + withError(x.estimate.c, x.estimate.se) + ' ' + state.unit, 'abs-answer');
      if (x.estimate && x.estimate.se !== null) line('± — калибрлеу нүктелерінің шашырауынан есептелген стандартты қате; сынаманы дайындау қатесі кірмейді.', 'hint');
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
        var label = isUnknown ? '?' : Number.isFinite(s.c) ? String(s.c) : '';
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

  function drawCalibration(x) {
    var c = fit($('absCal'));
    if (!c) return;
    var used = x.used || [];
    if (!used.length) return;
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
    ctx.fillStyle = css('--focus'); ctx.strokeStyle = css('--graph-bg'); ctx.lineWidth = 2;
    used.forEach(function (s) { ctx.beginPath(); ctx.arc(ax.X(s.c), ax.Y(s.A), 4.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); });
    if (x.estimate) {
      var px = ax.X(x.estimate.c), py = ax.Y(x.unknown.A);
      ctx.strokeStyle = css('--accent'); ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(ax.L, py); ctx.lineTo(px, py); ctx.lineTo(px, ax.Y(y0)); ctx.stroke(); ctx.setLineDash([]);
      if (x.estimate.se !== null) {
        ctx.lineWidth = 1.6; ctx.beginPath();
        ctx.moveTo(ax.X(x.estimate.c - x.estimate.se), py); ctx.lineTo(ax.X(x.estimate.c + x.estimate.se), py); ctx.stroke();
      }
      ctx.fillStyle = css('--accent'); ctx.strokeStyle = css('--graph-bg'); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, py - 7); ctx.lineTo(px + 7, py); ctx.lineTo(px, py + 7); ctx.lineTo(px - 7, py); ctx.closePath(); ctx.fill(); ctx.stroke();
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
    var x = cache, rows = ['role,name,concentration,unit,absorbance,wavelength_nm,band_nm,slope,intercept,r2'];
    var q = function (v) { return /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v); };
    function row(role, name, c, a) {
      rows.push([role, q(name), c, q(state.unit), a, x.wl.toFixed(2), x.half, x.fit.k.toPrecision(6), x.fit.b.toPrecision(6), x.fit.r2.toFixed(6)].join(','));
    }
    x.used.forEach(function (s) { row('standard', s.record.name, s.c, s.A.toFixed(5)); });
    if (x.estimate) row('unknown', x.unknown.record.name, x.estimate.c.toPrecision(5), x.unknown.A.toFixed(5));
    var url = URL.createObjectURL(new Blob([rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'absorbance.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function loadDemo() {
    var d = B.demo(P.mulberry32(17));
    var records_ = [['demo-ref', d.reference], ['demo-dark', d.dark]].concat(d.standards.map(function (s, i) { return ['demo-std-' + i, s.record]; }), [['demo-unknown', d.unknown]]);
    demoRecords = records_.map(function (pair) { return Object.assign({ id: pair[0] }, pair[1]); });
    state = Object.assign(emptyState(), { ref: 'demo-ref', dark: 'demo-dark', unknown: 'demo-unknown' });
    state.standards = d.standards.map(function (s, i) { return { id: 'demo-std-' + i, c: String(s.c) }; });
    renderSetup();
    update();
  }

  function init() {
    ['absRef', 'absDark', 'absUnknown'].forEach(function (id) {
      $(id).addEventListener('change', function () { state[{ absRef: 'ref', absDark: 'dark', absUnknown: 'unknown' }[id]] = this.value; update(); });
    });
    ['absWl', 'absBand', 'absUnit'].forEach(function (id) {
      $(id).addEventListener('change', function () { state[{ absWl: 'wl', absBand: 'band', absUnit: 'unit' }[id]] = this.value; update(); });
    });
    $('absAdd').addEventListener('click', function () { state.standards.push({ id: '', c: '' }); renderSetup(); update(); });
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
