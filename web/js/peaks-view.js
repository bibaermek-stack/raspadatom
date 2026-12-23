/* Шыңдар кестесі (өлшеулер бөлімі). Есептеу processing.js ішінде; мұнда тек DOM. */
(function () {
  'use strict';
  var SL = window.SL;

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function roman(c) { return c === 0 ? 'I' : 'II'; }
  function button(label, onClick, cls) {
    var b = el('button', label, cls || 'btn small');
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // data: {rows: [{peak, candidates}], total, onPeaksCSV, onSpectrumCSV, onOpen(candidate)}
  function render(data) {
    var box = el('div', undefined, 'peaks');
    var head = el('div', undefined, 'row');
    var title = data.total > data.rows.length
      ? 'Шыңдар: ең айқын ' + data.rows.length + ' / ' + data.total
      : 'Шыңдар: ' + data.total;
    head.append(el('h3', title), el('span', undefined, 'grow'));
    if (data.rows.length) head.append(button('Шыңдар CSV', data.onPeaksCSV));
    head.append(button('Өңделген спектр CSV', data.onSpectrumCSV));
    box.append(head);
    if (!data.rows.length) {
      box.append(el('p', 'Шектен жоғары шың табылмады.', 'hint'));
      return box;
    }

    var table = el('table', undefined, 'lines'), thead = el('thead'), tr = el('tr'), tbody = el('tbody');
    ['№', 'λ, нм', 'Биіктігі', 'Ені, нм', 'NIST үміткерлері (Δ = өлшенген − NIST)', ''].forEach(function (h) { tr.append(el('th', h)); });
    thead.append(tr);
    data.rows.forEach(function (row, k) {
      var line = el('tr'), p = row.peak, cell = el('td', undefined, 'peak-cands');
      line.append(el('td', String(k + 1), 'num'), el('td', p.wl.toFixed(3), 'num'), el('td', p.height.toFixed(2), 'num'), el('td', p.fwhm.toFixed(2), 'num'));
      if (!row.candidates.length) cell.append(el('span', '—', 'hint'));
      row.candidates.forEach(function (c) {
        var label = c.sp.sym + ' ' + roman(c.sp.charge) + ' ' + c.wl.toFixed(2) + ' (' + (c.delta >= 0 ? '+' : '−') + Math.abs(c.delta).toFixed(2) + ')';
        var chip = button(label, function () { data.onOpen(c); }, 'chip');
        chip.title = c.sp.kk + ': зертханада ашу';
        cell.append(chip);
      });
      var fit = el('td');
      var fitButton = button('Аппрокс.', function () { data.onFit(k); }, 'btn small ghost');
      fitButton.title = 'Шыңды pseudo-Voigt профилімен аппроксимациялау';
      fit.append(fitButton);
      line.append(cell, fit);
      tbody.append(line);
    });
    table.append(thead, tbody);
    var wrap = el('div', undefined, 'table-wrap peaks-wrap');
    wrap.append(table);
    box.append(wrap, el('p', 'Үміткерлер NIST сызықтарынан 8000 K LTE күші мен алшақтық бойынша реттелген. Бұл идентификация емес, сәйкестіктер тізімі; өңдеу ЖИ талдауына әсер етпейді.', 'hint'));
    return box;
  }

  var WARNINGS = {
    'no-instrument': 'Аспап ені берілмеген, сондықтан n_e асыра бағаланады.',
    'below-instrument': 'Штарк үлесі аспап енінен әлдеқайда кіші, баға сенімсіз.',
    'out-of-range': 'Мән қолдану аралығынан (10¹⁶–10¹⁹ см⁻³) тыс.',
    'poor-fit': 'Аппроксимация нашар (R² < 0,95): шың басқасымен қабаттасқан болуы мүмкін.'
  };

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function sci(v) {
    var e = Math.floor(Math.log10(v));
    return (v / Math.pow(10, e)).toFixed(2) + ' × 10' + String(e).replace(/[0-9]/g, function (d) { return '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]; });
  }
  function stat(k, v, error) {
    var box = el('div', undefined, 'stat'), value = el('div', v, 'v');
    if (error) value.append(el('small', '± ' + error.toFixed(3)));
    box.append(el('div', k, 'k'), value);
    return box;
  }

  function drawFit(canvas, fit) {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = css('--graph-bg'); ctx.fillRect(0, 0, w, h);
    var x0 = fit.x[0], x1 = fit.x[fit.x.length - 1], lo = Infinity, hi = -Infinity;
    fit.x.forEach(function (v, i) {
      lo = Math.min(lo, fit.y[i], fit.baseline(v));
      hi = Math.max(hi, fit.y[i], fit.at(v));
    });
    var L = 8, R = 8, T = 8, B = 20, pw = w - L - R, ph = h - T - B;
    function X(v) { return L + (v - x0) / (x1 - x0) * pw; }
    function Y(v) { return T + ph - (v - lo) / (hi - lo || 1) * ph; }
    ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = css('--graph-axis'); ctx.strokeStyle = css('--graph-grid');
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    var span = (x1 - x0) / Math.max(2, Math.floor(pw / 64)), mag = Math.pow(10, Math.floor(Math.log10(span)));
    var step = mag * [1, 2, 5, 10].filter(function (m) { return m * mag >= span; })[0], digits = Math.max(0, -Math.floor(Math.log10(step)));
    for (var i = Math.ceil(x0 / step); i * step <= x1 + 1e-9; i++) {
      ctx.beginPath(); ctx.moveTo(X(i * step), T); ctx.lineTo(X(i * step), T + ph); ctx.stroke();
      ctx.fillText((i * step).toFixed(digits), X(i * step), T + ph + 5);
    }
    function curve(f) {
      ctx.beginPath();
      for (var j = 0; j <= pw; j++) {
        var v = x0 + j / pw * (x1 - x0);
        if (j) ctx.lineTo(L + j, Y(f(v))); else ctx.moveTo(L, Y(f(v)));
      }
      ctx.stroke();
    }
    ctx.strokeStyle = css('--graph-axis'); ctx.setLineDash([3, 3]); ctx.lineWidth = 1; curve(fit.baseline);
    ctx.setLineDash([]); ctx.strokeStyle = css('--accent'); ctx.lineWidth = 1.8; curve(fit.at);
    ctx.fillStyle = css('--graph-curve');
    fit.x.forEach(function (v, i) { ctx.beginPath(); ctx.arc(X(v), Y(fit.y[i]), 1.8, 0, 2 * Math.PI); ctx.fill(); });
  }

  // data: {index, fit, stark (null — Hα емес), instrument, onInstrument(value)}. Қайтарады: {node, draw}
  function renderFit(data) {
    var fit = data.fit, node = el('div', undefined, 'fit-card');
    node.append(el('h3', 'Шың №' + (data.index + 1) + ': pseudo-Voigt + сызықтық фон (шикі дерек)'));
    var canvas = el('canvas', undefined, 'fit-graph');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Шың нүктелері мен аппроксимация қисығы');
    var stats = el('div', undefined, 'fit-stats');
    stats.append(stat('Орталық, нм', fit.x0.toFixed(3), fit.se.x0), stat('FWHM, нм', fit.w.toFixed(3), fit.se.w),
      stat('Лоренц үлесі η', fit.eta.toFixed(2)), stat('Биіктігі', fit.A.toPrecision(4)),
      stat('Ауданы', fit.area.toPrecision(4)), stat('R²', fit.r2.toFixed(4)));
    node.append(canvas, stats);

    var row = el('div', undefined, 'row fit-instrument');
    var label = el('label', 'Аспап ені (FWHM), нм ', 'hint');
    var input = el('input', undefined, 'num-in');
    input.type = 'number'; input.min = '0'; input.step = '0.01'; input.value = data.instrument > 0 ? data.instrument : '';
    input.addEventListener('change', function () { data.onInstrument(Number(input.value) || 0); });
    label.append(input);
    row.append(label, button('Осы енді аспап ені ету', function () { data.onInstrument(Math.round(fit.w * 1000) / 1000); }));
    node.append(row);

    if (data.stark) {
      var s = data.stark, box = el('div', undefined, 'fit-stark');
      box.append(el('p', 'Электрон тығыздығы (Hα Штарк кеңеюі): Лоренц ені ' + s.width.toFixed(3) + ' нм → n_e ≈ ' +
        (s.ne ? sci(s.ne) + ' см⁻³' : '—')));
      s.warnings.forEach(function (w) { box.append(el('p', WARNINGS[w], 'hint warn-text')); });
      box.append(el('p', 'n_e = 10¹⁷·(w/1,098 нм)^1,4713 (Gigosos т.б., 2003; бастапқы жұмыста ені жартылай аудан бойынша берілген). Аспап ені Гаусс деп шегеріледі (Olivero–Longbothum). Өзіндік жұтылу енді үлкейтеді; Допплер ені (10 000 K үшін ≈ 0,05 нм) шегерілмейді.', 'hint'));
      node.append(box);
    } else {
      node.append(el('p', 'Электрон тығыздығы тек Hα (656,3 нм) шыңынан есептеледі. Аспап енін тар сызықтан (мысалы, Hg шамының 546,07 нм сызығы) алыңыз.', 'hint'));
    }
    return { node: node, draw: function () { drawFit(canvas, fit); } };
  }

  SL.peaksView = { render: render, renderFit: renderFit, sci: sci };
})();
