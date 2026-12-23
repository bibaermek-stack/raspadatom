/* «Неге бұл түр?» картасы және қадамдап орындау (әр модель шақыруынан кейін бет жаңарады). */
(function () {
  'use strict';
  var SL = window.SL, E = SL.explain, P = SL.physics;
  var SHOWN = 6;

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function pct(p) { return Math.round(p * 100) + ' %'; }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  // alive() false болса, есеп тоқтайды (спектр өзгерді не карта жабылды)
  function run(steps, onProgress, onDone, alive) {
    function tick() {
      if (!alive()) return;
      var s = steps.next();
      if (s.done) onDone(s.value);
      else { onProgress(s.value); setTimeout(tick, 0); }
    }
    setTimeout(tick, 30);
  }

  function influential(rows) {
    var top = rows.length ? Math.max(rows[0].drop, 0) : 0;
    return rows.filter(function (r) { return r.drop >= Math.max(0.5, 0.1 * top); }).slice(0, SHOWN);
  }

  function drawGraph(canvas, x, rows) {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = css('--graph-bg'); ctx.fillRect(0, 0, w, h);
    var first = 0, last = x.length - 1;
    while (first < last && x[first] <= 0.03) first++;
    while (last > first && x[last] <= 0.03) last--;
    var lo = Math.max(P.LO, P.indexToWl(first) - 15), hi = Math.min(P.HI, P.indexToWl(last) + 15);
    var L = 8, R = 8, T = 26, B = 20, pw = w - L - R, ph = h - T - B;
    function X(v) { return L + (v - lo) / (hi - lo) * pw; }
    function Y(v) { return T + (1 - v) * ph; }
    var top = influential(rows), max = top.length ? top[0].drop : 1;
    ctx.fillStyle = css('--accent');
    top.forEach(function (r) {
      ctx.globalAlpha = 0.15 + 0.35 * r.drop / max;
      var a = X(P.indexToWl(r.lo)), b = X(P.indexToWl(r.hi));
      ctx.fillRect(a, T, Math.max(3, b - a), ph);
    });
    ctx.globalAlpha = 1;
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.strokeStyle = css('--graph-grid'); ctx.fillStyle = css('--graph-axis');
    var span = (hi - lo) / Math.max(2, Math.floor(pw / 64)), mag = Math.pow(10, Math.floor(Math.log10(span)));
    var step = mag * [1, 2, 5, 10].filter(function (m) { return m * mag >= span; })[0];
    for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
      ctx.beginPath(); ctx.moveTo(X(v), T); ctx.lineTo(X(v), T + ph); ctx.stroke();
      ctx.fillText(String(Math.round(v * 10) / 10), X(v), T + ph + 4);
    }
    ctx.strokeStyle = css('--graph-curve'); ctx.lineWidth = 1.2;
    ctx.beginPath();
    var i0 = Math.max(0, Math.floor(P.wlToIndex(lo))), i1 = Math.min(x.length - 1, Math.ceil(P.wlToIndex(hi)));
    for (var i = i0; i <= i1; i++) {
      var px = X(P.indexToWl(i)), py = Y(x[i]);
      if (i === i0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    // ең әсерлі үш шыңның толқын ұзындығы (қабаттаспайтындай)
    var used = [];
    ctx.textBaseline = 'bottom'; ctx.fillStyle = css('--accent'); ctx.font = '600 11px system-ui, sans-serif';
    top.slice(0, 3).forEach(function (r) {
      var text = r.wl.toFixed(1), tw = ctx.measureText(text).width + 6;
      var tx = Math.min(w - R - tw / 2, Math.max(L + tw / 2, X(r.wl)));
      var row = 0;
      while (used.some(function (u) { return u.row === row && Math.abs(u.x - tx) < (u.w + tw) / 2; })) row++;
      if (row > 1) return;
      used.push({ x: tx, w: tw, row: row });
      ctx.fillText(text, tx, T - 2 - row * 12);
    });
  }

  function fillCard(card, label, x, result) {
    card.querySelector('.why-title').textContent = 'Неге ' + label + '? ЖИ ықтималдығы ' + pct(result.prob);
    card.querySelector('.why-progress').remove();
    var rows = result.rows, top = influential(rows);
    var canvas = el('canvas', undefined, 'why-graph');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Спектрдегі ' + label + ' болжамына ең әсерлі шыңдар');
    var summary = el('p', undefined, 'why-summary');
    if (top.length) summary.textContent = 'Ең әсерлі шың ' + top[0].wl.toFixed(1) + ' нм: онсыз ' + label + ' — ' + pct(top[0].prob) + '.';
    else summary.textContent = 'Бірде-бір жеке шың шешуші емес: кез келгенін алып тастасаңыз, болжам аз өзгереді.';
    if (result.together) summary.textContent += ' NIST сызықтарына сәйкес ' + result.together.count + ' шыңның бәрінсіз — ' + pct(result.together.prob) + '.';
    card.append(canvas, summary);

    var shown = rows.slice(0, Math.max(3, Math.min(SHOWN, top.length)));
    var max = Math.max(shown.length ? shown[0].drop : 0, 1e-9);
    var table = el('table', undefined, 'lines why-table'), head = el('thead'), body = el('tbody');
    var tr = el('tr');
    ['λ, нм', 'Биіктігі', 'Онсыз', 'Әсері'].forEach(function (t) { tr.append(el('th', t)); });
    head.append(tr);
    shown.forEach(function (r) {
      var row = el('tr'), bar = el('span', undefined, 'why-bar');
      bar.style.width = Math.max(0, r.drop / max) * 100 + '%';
      var cell = el('td'), track = el('span', undefined, 'why-track');
      track.title = 'логит өзгерісі ' + (-r.drop).toFixed(1);
      track.append(bar); cell.append(track);
      row.append(el('td', r.wl.toFixed(1), 'num'), el('td', r.h.toFixed(2), 'num'), el('td', pct(r.prob), 'num'), cell);
      body.append(row);
    });
    table.append(head, body);
    var wrap = el('div', undefined, 'table-wrap');
    wrap.append(table);
    card.append(wrap, el('p', 'Шың орнына оның шеттерін қосатын түзу қойылып, модель қайта шақырылады. Бұл модель неге сүйенетінін көрсетеді, түрдің бар екенінің дәлелі емес.', 'hint'));
    card.draw = function () { drawGraph(canvas, x, rows); };
    card.draw();
  }

  // container ішіне карта қояды. o: {model, x, name, label, lines, onClose}
  function why(container, o) {
    var card = el('div', undefined, 'why-card');
    var head = el('div', undefined, 'row why-head');
    var title = el('h3', 'Неге ' + o.label + '?', 'why-title grow');
    var close = el('button', 'Жабу', 'btn small ghost');
    close.type = 'button';
    close.addEventListener('click', function () { card.remove(); if (o.onClose) o.onClose(); });
    head.append(title, close);
    var progress = el('p', 'Шыңдар кезекпен алып тасталуда…', 'hint why-progress');
    card.append(head, progress);
    container.replaceChildren(card);
    run(E.explainSteps(o.model, o.x, o.model.species.indexOf(o.name), { lines: o.lines }),
      function (s) { progress.textContent = 'Шыңдар кезекпен алып тасталуда: ' + s.done + '/' + s.total; },
      function (result) { fillCard(card, o.label, o.x, result); card.scrollIntoView({ block: 'nearest' }); },
      function () { return card.isConnected; });
    return card;
  }

  function redraw() {
    document.querySelectorAll('.why-card').forEach(function (c) { if (c.draw) c.draw(); });
  }
  window.addEventListener('resize', redraw);
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  SL.explainView = { why: why, run: run };
})();
