/* «Құралдар» бөлімі: бірлік түрлендіргіш, сутегі сериялары, қара дене, Доплер. Есептеулері — tools.js. */
(function () {
  'use strict';
  var SL = window.SL, D = window.SL_DATA, T = SL.tools, P = SL.physics, C = SL.color;
  var species = D.species, byName = {};
  species.forEach(function (s) { byName[s.name] = s; });

  function $(id) { return document.getElementById(id); }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  function sup(n) { return String(n).replace(/[-0-9]/g, function (c) { return SUP[c]; }); }
  function sci(v, digits) {
    var e = Math.floor(Math.log10(v));
    return (v / Math.pow(10, e)).toFixed(digits === undefined ? 2 : digits) + '×10' + sup(e);
  }
  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function fit(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return null;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }
  function niceStep(span, count) {
    var raw = span / count, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }

  // ================= түрлендіргіш =================
  var CONV = { air: ['convAir', 3], vac: ['convVac', 3], ev: ['convEv', 5], thz: ['convThz', 3], cm: ['convCm', 2] };
  var lastVac = null;
  function showConv(kind, result) {
    Object.keys(CONV).forEach(function (key) {
      if (key === kind) return;
      $(CONV[key][0]).value = result && result[key] !== null ? result[key].toFixed(CONV[key][1]) : '';
    });
    var swatch = $('convSwatch'), info = $('convInfo');
    lastVac = result ? result.vac : null;
    if (!result) {
      swatch.style.background = 'transparent';
      info.textContent = kind === 'air' ? 'Ауадағы мән 200–2000 нм аралығында ғана анықталады.' : 'Оң сан енгізіңіз.';
      return;
    }
    swatch.style.background = P.rgbCss(P.wlColor(result.vac), 1);
    var visible = result.vac >= 380 && result.vac <= 780;
    info.textContent = 'Аймақ: ' + result.region + (visible ? '' : ' (көзге көрінбейді, үлгі түсі шартты)') +
      (result.air === null ? '. Ауа мәні берілмейді: формула 200–2000 нм-ге арналған.' : '.');
  }
  function onConv(e) {
    var input = e.target, kind = input.dataset.kind;
    showConv(kind, input.value === '' ? null : T.convert(kind, input.value));
  }

  // ================= сутегі =================
  var hydrogen = byName['H I'];
  function nistIndex(n1, n2) {
    if (!hydrogen) return -1;
    for (var i = 0; i < hydrogen.wl.length; i++) {
      if (hydrogen.levels[hydrogen.lo[i]] === String(n1) && hydrogen.levels[hydrogen.up[i]] === String(n2)) return i;
    }
    return -1;
  }
  var COUNT = 7;
  function hydrogenTable() {
    var n1 = Number($('hydSeries').value), body = $('hydTable').querySelector('tbody');
    var rows = T.series(n1, COUNT).map(function (line) {
      var tr = el('tr'), i = nistIndex(n1, line.n2), name = P.hydrogenName(n1, line.n2);
      var sw = el('span', '', 'sw');
      sw.style.background = P.rgbCss(P.wlColor(line.vac), 1);
      var first = el('td');
      first.append(sw, document.createTextNode(line.n2 + ' → ' + n1));
      if (name) first.append(el('span', ' · ' + name.replace(/^\S+ /, ''), 'tool-name'));
      tr.append(first, el('td', line.vac.toFixed(3), 'num'), el('td', line.air === null ? '—' : line.air.toFixed(3), 'num'),
        el('td', line.ev.toFixed(4), 'num'));
      tr.append(el('td', i >= 0 ? hydrogen.wl[i].toFixed(3) : '—', 'num'),
        el('td', i >= 0 ? (line.air - hydrogen.wl[i] >= 0 ? '+' : '−') + Math.abs(line.air - hydrogen.wl[i]).toFixed(3) : '—', 'num'));
      var cell = el('td');
      if (i >= 0) {
        var btn = el('button', 'Зертханада', 'btn small');
        btn.type = 'button';
        btn.addEventListener('click', function () { SL.lab.open([{ name: 'H I', conc: 1 }], { name: 'H I', i: i }); });
        cell.append(btn);
        tr.addEventListener('click', function (e) {
          if (!e.target.closest('button')) SL.lab.open([{ name: 'H I', conc: 1 }], { name: 'H I', i: i });
        });
        tr.classList.add('tool-link');
      }
      tr.append(cell);
      return tr;
    });
    var limit = T.seriesLimit(n1), lr = el('tr');
    lr.append(el('td', '∞ → ' + n1 + ' (серия шегі)'), el('td', limit.toFixed(3), 'num'),
      el('td', limit >= 200 && limit <= 2000 ? T.vacToAir(limit).toFixed(3) : '—', 'num'), el('td', (T.HC_EV_NM / limit).toFixed(4), 'num'),
      el('td', '—'), el('td', '—'), el('td'));
    rows.push(lr);
    body.replaceChildren.apply(body, rows);
    $('hydNote').textContent = '1/λ = R_H (1/n₁² − 1/n₂²), R_H = R∞/(1 + mₑ/mₚ) = ' + Math.round(T.RH).toLocaleString('ru-RU') +
      ' м⁻¹ (CODATA 2022). NIST мәні — нәзік құрылымы біріккен өлшенген сызық, сондықтан айырма мыңнан бірнеше нанометр болады. ' +
      'Деректегі сызықтар тек 200–900 нм аралығында; NIST мәні бар жолды басып, зертханада ашуға болады.';
    drawSeries();
  }
  function drawSeries() {
    var f = fit($('hydStrip'));
    if (!f) return;
    var n1 = Number($('hydSeries').value), lines = T.series(n1, COUNT), limit = T.seriesLimit(n1);
    var lo = limit - (lines[0].vac - limit) * 0.04, hi = lines[0].vac + (lines[0].vac - limit) * 0.04;
    var ctx = f.ctx, plotH = f.h - 18;
    var X = function (w) { return (w - lo) / (hi - lo) * f.w; };
    ctx.fillStyle = '#05080c';
    ctx.fillRect(0, 0, f.w, plotH);
    lines.forEach(function (line, k) {
      ctx.strokeStyle = P.rgbCss(P.wlColor(line.vac), 1);
      ctx.lineWidth = k < 3 ? 3 : 1.5;
      ctx.beginPath(); ctx.moveTo(X(line.vac), 0); ctx.lineTo(X(line.vac), plotH); ctx.stroke();
    });
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = '#8b9db2';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(X(limit), 0); ctx.lineTo(X(limit), plotH); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = css('--graph-axis');
    ctx.font = '11px ' + css('--font-mono');
    ctx.textBaseline = 'alphabetic';
    var step = niceStep(hi - lo, Math.max(2, Math.floor(f.w / 90)));
    ctx.textAlign = 'center';
    for (var w = Math.ceil(lo / step) * step; w <= hi; w += step) {
      var x = X(w);
      if (x > 20 && x < f.w - 20) ctx.fillText(Math.round(w) + ' нм', x, f.h - 4);
    }
  }

  // ================= қара дене =================
  var PRESETS = [
    ['Балауыз шам ≈1850 K', 1850], ['Қыздыру шамы 2856 K', 2856], ['Күн 5772 K', 5772],
    ['Сириус ≈9900 K', 9900], ['Ригель ≈12000 K', 12000], ['Ыстық жұлдыз 30000 K', 30000]
  ];
  var TMIN = 1000, TMAX = 40000;
  function toSlider(t) { return Math.round(1000 * Math.log(t / TMIN) / Math.log(TMAX / TMIN)); }
  function fromSlider(v) { return Math.round(TMIN * Math.pow(TMAX / TMIN, v / 1000)); }
  var temp = 5772;
  function setTemp(t, source) {
    if (!(t >= TMIN && t <= TMAX)) return;
    temp = Math.round(t);
    if (source !== 'number') $('planckT').value = temp;
    if (source !== 'range') $('planckRange').value = toSlider(temp);
    planck();
  }
  function planck() {
    var peak = T.wienPeak(temp), spec = [];
    for (var w = 380; w <= 780; w++) spec.push(T.planck(w, temp));
    var color = C.describe(spec, 380, 1);
    var stats = [
      ['Вин максимумы', peak >= 1000 ? (peak / 1000).toFixed(2) + ' мкм' : peak.toFixed(0) + ' нм'],
      ['Толық қуат σT⁴', sci(T.exitance(temp)) + ' Вт/м²'],
      ['Көрінетін үлес', (100 * T.visibleFraction(temp)).toFixed(1) + ' %'],
      ['CIE (x; y)', color ? color.x.toFixed(3) + '; ' + color.y.toFixed(3) : '—']
    ];
    var box = $('planckStats');
    box.replaceChildren.apply(box, stats.map(function (s) {
      var d = el('div', undefined, 'stat');
      d.append(el('div', s[0], 'k'), el('div', s[1], 'v'));
      return d;
    }));
    var sw = el('div', undefined, 'stat');
    var chip = el('div', undefined, 'swatch small');
    chip.style.background = color ? color.css : '#000';
    chip.setAttribute('role', 'img');
    chip.setAttribute('aria-label', 'Қара дененің түсі');
    sw.append(el('div', 'Түсі', 'k'), chip);
    box.append(sw);
    drawPlanck();
  }
  function drawPlanck() {
    var f = fit($('planckGraph'));
    if (!f) return;
    var ctx = f.ctx, L = 34, R = 10, Top = 8, B = 22, W = f.w - L - R, H = f.h - Top - B;
    var peak = T.wienPeak(temp), xmax = Math.min(Math.max(peak * 5, 800), 15000), top = T.planck(peak, temp);
    var X = function (w) { return L + w / xmax * W; }, Y = function (v) { return Top + H * (1 - v / (top * 1.08)); };
    // көрінетін жолақтың астын өз түсімен, қалғанын сұр түспен бояу
    for (var px = 0; px < W; px++) {
      var w = (px + 0.5) / W * xmax, y = Y(T.planck(Math.max(w, 1), temp));
      ctx.fillStyle = w >= 380 && w <= 780 ? P.rgbCss(P.wlColor(w), 0.75) : 'rgba(139,157,178,0.22)';
      ctx.fillRect(L + px, y, 1.2, Top + H - y);
    }
    ctx.strokeStyle = css('--graph-grid');
    ctx.fillStyle = css('--graph-axis');
    ctx.lineWidth = 1;
    ctx.font = '11px ' + css('--font-mono');
    var step = niceStep(xmax, Math.max(3, Math.floor(W / 80)));
    ctx.textAlign = 'center';
    for (var t = 0; t <= xmax + 1e-9; t += step) {
      ctx.beginPath(); ctx.moveTo(X(t), Top); ctx.lineTo(X(t), Top + H); ctx.stroke();
      if (X(t) > L + 8 && X(t) < f.w - 18) ctx.fillText(String(Math.round(t)), X(t), f.h - 6);
    }
    ctx.textAlign = 'right';
    ctx.fillText('нм', f.w - 2, f.h - 6);
    [0, 0.5, 1].forEach(function (v) {
      ctx.fillText(v.toFixed(1), L - 4, Y(v * top) + 4);
      ctx.beginPath(); ctx.moveTo(L, Y(v * top)); ctx.lineTo(L + W, Y(v * top)); ctx.stroke();
    });
    ctx.strokeStyle = css('--graph-curve');
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var i = 0; i <= W; i++) {
      var wl = Math.max(i / W * xmax, 1), yy = Y(T.planck(wl, temp));
      if (i) ctx.lineTo(L + i, yy); else ctx.moveTo(L + i, yy);
    }
    ctx.stroke();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = css('--accent');
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(X(peak), Top); ctx.lineTo(X(peak), Top + H); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = css('--fg');
    ctx.textAlign = X(peak) > f.w * 0.6 ? 'right' : 'left';
    ctx.fillText('λ_max ' + peak.toFixed(0) + ' нм', X(peak) + (ctx.textAlign === 'right' ? -6 : 6), Top + 12);
  }

  // ================= Доплер =================
  var elements = [];
  species.forEach(function (s) { if (!elements.some(function (e) { return e.sym === s.sym; })) elements.push({ sym: s.sym, kk: s.kk, z: s.z }); });
  elements.sort(function (a, b) { return a.z - b.z; });

  // элементтің бейтарап түрінің 10000 K-дегі ең күшті көрінетін сызығы
  function mainLine(sym) {
    var sp = byName[sym + ' I'];
    if (!sp) return null;
    var st = P.lteStrengths(sp, 10000), best = -1, visible = -1;
    for (var i = 0; i < st.length; i++) {
      if (best < 0 || st[i] > st[best]) best = i;
      if (sp.wl[i] >= 400 && sp.wl[i] <= 700 && (visible < 0 || st[i] > st[visible])) visible = i;
    }
    return sp.wl[visible >= 0 ? visible : best];
  }
  function thermal() {
    var sym = $('dopElement').value, wl = Number($('dopWl').value), t = Number($('dopT').value), instr = Number($('dopInstr').value);
    var out = $('dopResult');
    if (!(wl > 0 && t > 0)) { out.textContent = 'Сызық толқыны мен температураны енгізіңіз.'; return; }
    var width = T.dopplerFWHM(wl, t, T.MASS[sym]);
    var text = 'Жылулық ен (FWHM): ' + (width < 0.01 ? (width * 1000).toFixed(2) + ' пм' : width.toFixed(4) + ' нм') +
      ' (' + sym + ', M = ' + T.MASS[sym] + ').';
    if (instr > 0) {
      var ratio = instr / width;
      text += ratio > 3 ? ' Аспаптың ' + instr + ' нм ені одан ' + Math.round(ratio) + ' есе үлкен: бұл кеңею спектрометрде көрінбейді.'
        : ' Аспап енімен шамалас не одан үлкен: кеңеюді өлшеуге болады.';
    }
    out.textContent = text;
  }
  function onElement() {
    var wl = mainLine($('dopElement').value);
    if (wl !== null) $('dopWl').value = wl.toFixed(3);
    thermal();
  }
  function velocityFromLines() {
    var rest = Number($('velRest').value), obs = Number($('velObs').value), out = $('velResult');
    if (!(rest > 0 && obs > 0)) { $('velV').value = ''; out.textContent = 'Екі толқын ұзындығын енгізіңіз.'; return; }
    var v = T.velocity(obs, rest);
    $('velV').value = (v / 1000).toFixed(1);
    describeVelocity(v, rest, obs);
  }
  function linesFromVelocity() {
    var rest = Number($('velRest').value), v = Number($('velV').value) * 1000, out = $('velResult');
    if (!(rest > 0) || $('velV').value === '' || !(Math.abs(v) < T.C)) { out.textContent = 'Жылдамдық жарық жылдамдығынан аз болуы керек.'; return; }
    var obs = T.shifted(v, rest);
    $('velObs').value = obs.toFixed(3);
    describeVelocity(v, rest, obs);
  }
  function describeVelocity(v, rest, obs) {
    var shift = obs - rest, km = v / 1000;
    $('velResult').textContent = Math.abs(km) < 0.05 ? 'Ығысу жоқ: көз бақылаушыға қатысты сәулелік бағытта қозғалмайды.'
      : 'v = ' + (km > 0 ? '+' : '−') + Math.abs(km).toFixed(1) + ' км/с: көз ' + (km > 0 ? 'алыстап' : 'жақындап') + ' барады (' +
        (km > 0 ? 'қызыл' : 'көк') + ' ығысу Δλ = ' + (shift >= 0 ? '+' : '−') + Math.abs(shift).toFixed(3) + ' нм). Жуық формула c·Δλ/λ: ' +
        (shift >= 0 ? '+' : '−') + Math.abs(shift / rest * T.C / 1000).toFixed(1) + ' км/с.';
  }

  // ================= іске қосу =================
  function redraw() { if (!$('viewTools').hidden) { drawSeries(); drawPlanck(); } }
  function init() {
    Object.keys(CONV).forEach(function (key) { $(CONV[key][0]).addEventListener('input', onConv); });
    $('convAir').value = '656.279';
    showConv('air', T.convert('air', 656.279));

    var series = $('hydSeries');
    T.SERIES.slice(0, 5).forEach(function (s) {
      var opt = el('option', s.name + ' (n₁ = ' + s.n1 + ')');
      opt.value = String(s.n1);
      series.append(opt);
    });
    series.value = '2';
    series.addEventListener('change', hydrogenTable);
    hydrogenTable();

    var box = $('planckPresets');
    PRESETS.forEach(function (p) {
      var btn = el('button', p[0], 'chip');
      btn.type = 'button';
      btn.addEventListener('click', function () { setTemp(p[1]); });
      box.append(btn);
    });
    $('planckRange').addEventListener('input', function () { setTemp(fromSlider(Number(this.value)), 'range'); });
    $('planckT').addEventListener('input', function () { setTemp(Number(this.value), 'number'); });
    $('planckT').addEventListener('change', function () { this.value = temp; });
    setTemp(temp);

    var elSel = $('dopElement');
    elements.forEach(function (e) {
      var opt = el('option', e.sym + ' — ' + e.kk);
      opt.value = e.sym;
      elSel.append(opt);
    });
    elSel.value = 'H';
    elSel.addEventListener('change', onElement);
    ['dopWl', 'dopT', 'dopInstr'].forEach(function (id) { $(id).addEventListener('input', thermal); });
    onElement();
    ['velRest', 'velObs'].forEach(function (id) { $(id).addEventListener('input', velocityFromLines); });
    $('velV').addEventListener('input', linesFromVelocity);
    velocityFromLines();

    window.addEventListener('resize', redraw);
    new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
  init();
})();
