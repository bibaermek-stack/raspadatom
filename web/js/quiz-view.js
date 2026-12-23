/* Тест бөлімі: спектрді салу, жауап қабылдау, түсіндірме. Логикасы quiz.js ішінде. */
(function () {
  'use strict';
  var SL = window.SL, D = window.SL_DATA, P = SL.physics, R = SL.reference, Q = SL.quiz;
  var species = D.species, byName = {};
  species.forEach(function (s) { byName[s.name] = s; });
  var MARK = ['#f0b64a', '#4fd1ff'];

  function $(s) { return document.querySelector(s); }
  function roman(c) { return c === 0 ? 'I' : 'II'; }
  function sname(n) { var s = byName[n]; return s.sym + ' ' + roman(s.charge); }
  function label(names) { return names.map(function (n) { return byName[n].kk + ' (' + sname(n) + ')'; }).join(' + '); }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  var storage = null;
  try { storage = window.localStorage; } catch (e) { /* жабық орта: ұпай тек осы бетте */ }
  var state = { level: 'easy', q: null, spec: null, chosen: null, score: storage ? Q.readScore(storage) : Q.emptyScore() };

  function fit(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return null;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h, dpr: dpr };
  }

  // [lo, hi] нм кесіндісінің ең үлкен мәні: тар сызық пиксель арасында жоғалып кетпесін
  function peakIn(spec, lo, hi) {
    var a = Math.max(0, Math.floor(P.wlToIndex(lo))), b = Math.min(spec.length - 1, Math.ceil(P.wlToIndex(hi))), m = 0;
    for (var i = a; i <= b; i++) if (spec[i] > m) m = spec[i];
    return m;
  }

  function drawStrip() {
    var f = fit($('#quizStrip')); if (!f) return;
    var ctx = f.ctx, W = f.w, H = f.h, r = state.q.range, n = Math.round(W * f.dpr), step = (r[1] - r[0]) / n;
    var top = peakIn(state.spec, Math.max(380, r[0]), Math.min(780, r[1])) || 1;
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, W, H);
    for (var x = 0; x < n; x++) {
      var lo = r[0] + x * step, v = Math.min(1, peakIn(state.spec, lo, lo + step) / top);
      if (v < 0.01 || !P.isVisible(lo)) continue;
      ctx.globalAlpha = Math.min(1, Math.sqrt(v) * 1.15);
      ctx.fillStyle = P.rgbCss(P.wlColor(lo), 1);
      ctx.fillRect(x / f.dpr, 0, 1 / f.dpr + 0.3, H);
    }
    ctx.globalAlpha = 1;
  }

  function drawGraph() {
    var f = fit($('#quizGraph')); if (!f) return;
    var ctx = f.ctx, W = f.w, H = f.h, r = state.q.range, ML = 14, MR = 14, MT = 18, MB = 22;
    var pw = W - ML - MR, ph = H - MT - MB, bot = MT + ph;
    var top = peakIn(state.spec, r[0], r[1]) || 1;
    function X(wl) { return ML + (wl - r[0]) / (r[1] - r[0]) * pw; }
    function Y(v) { return bot - Math.min(1.05, v / top) / 1.05 * ph; }
    ctx.fillStyle = css('--graph-bg'); ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = css('--graph-grid'); ctx.fillStyle = css('--graph-axis');
    ctx.font = '11px "JetBrains Mono", ui-monospace, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (var wl = Math.ceil(r[0] / 100) * 100; wl <= r[1]; wl += 100) {
      ctx.beginPath(); ctx.moveTo(X(wl), MT); ctx.lineTo(X(wl), bot); ctx.stroke();
      ctx.fillText(String(wl), X(wl), bot + 6);
    }
    var i0 = Math.ceil(P.wlToIndex(r[0])), i1 = Math.floor(P.wlToIndex(r[1]));
    ctx.beginPath();
    for (var i = i0; i <= i1; i++) { var x = X(P.indexToWl(i)), y = Y(state.spec[i]); if (i === i0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.strokeStyle = css('--graph-curve'); ctx.lineWidth = 1.2; ctx.stroke();
    if (!state.chosen) return;

    // жауаптан кейін: дұрыс түрлердің ең күшті сызықтары
    var placed = [];
    ctx.textBaseline = 'bottom'; ctx.font = '600 10.5px Inter, system-ui, sans-serif';
    state.q.truth.forEach(function (name, k) {
      R.search([byName[name]], { lo: r[0], hi: r[1], T: state.q.T, sort: 'strength' }).slice(0, 5).forEach(function (row) {
        var x = X(row.wl), y = Y(peakIn(state.spec, row.wl - 0.6, row.wl + 0.6));
        ctx.strokeStyle = MARK[k]; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, bot); ctx.lineTo(x, bot - 10); ctx.stroke();
        if (placed.some(function (p) { return Math.abs(p - x) < 46; }) || x < 24 || x > W - 24) return;
        placed.push(x);
        ctx.fillStyle = MARK[k]; ctx.fillText(sname(name) + ' ' + Math.round(row.wl), x, Math.max(MT - 2, y - 3));
      });
    });
  }

  function renderScore() {
    var s = state.score;
    $('#quizScore').textContent = 'Ұпай: ' + s.points + ' · Дұрыс: ' + s.right + '/' + s.asked + ' · Серия: ' + s.streak + ' · Үздік серия: ' + s.best;
  }

  function draw() { if (state.q) { drawStrip(); drawGraph(); } }

  function next() {
    var q = Q.makeQuestion(species, state.level, Math.random);
    state.q = q; state.chosen = null;
    var clean = P.emissionClean(q.sel.map(function (s) { return { sp: byName[s.name], conc: s.conc }; }), q.T, q.fwhm, q.eta, 0).clean;
    state.spec = P.addNoise(clean, { read: q.noise, shot: q.noise * 0.7, baseline: 0.0005 + q.noise * 0.5 }, q.seed);
    $('#quizOptions').innerHTML = q.options.map(function (names, k) {
      return '<button type="button" class="quiz-opt" data-k="' + k + '"><span class="num">' + (k + 1) + '</span> ' + label(names) + '</button>';
    }).join('');
    $('#quizVerdict').textContent = q.level === 'hard' ? 'Қоспада екі элемент бар. Қай жұп?' : 'Бұл қай элементтің спектрі?';
    $('#quizNext').hidden = true; $('#quizOpen').hidden = true;
    draw();
  }

  function choose(k) {
    var q = state.q;
    if (!q || state.chosen || !q.options[k]) return;
    state.chosen = q.options[k];
    var ok = Q.isCorrect(q, state.chosen);
    state.score = Q.answer(state.score, q, state.chosen);
    try { if (storage) storage.setItem('spectra-quiz', JSON.stringify(state.score)); } catch (e) { /* сақталмаса да ойын жалғасады */ }
    Array.prototype.forEach.call(document.querySelectorAll('.quiz-opt'), function (b) {
      var opt = q.options[+b.dataset.k];
      b.disabled = true;
      if (Q.isCorrect(q, opt)) b.classList.add('right');
      else if (+b.dataset.k === k) b.classList.add('wrong');
    });
    var lines = q.truth.map(function (n) {
      var top = R.topVisible(byName[n], q.T, 3).map(function (r) { return r.wl.toFixed(1); });
      return byName[n].kk + (top.length ? ': ' + top.join(', ') + ' нм' : '');
    });
    $('#quizVerdict').innerHTML = (ok ? '<span class="good">Дұрыс! +' + q.points + ' ұпай.</span> ' : '<span class="bad">Қате.</span> ') +
      'Жауабы: <b>' + label(q.truth) + '</b>, T = ' + q.T + ' K. Ең күшті көрінетін сызықтар: ' + lines.join('; ') + '.';
    $('#quizNext').hidden = false; $('#quizOpen').hidden = false;
    $('#quizNext').focus();
    renderScore(); drawGraph();
  }

  function setLevel(level) {
    state.level = level;
    Array.prototype.forEach.call(document.querySelectorAll('#quizLevel button'), function (b) { b.setAttribute('aria-pressed', b.dataset.level === level ? 'true' : 'false'); });
    next();
  }

  function init() {
    $('#quizLevel').addEventListener('click', function (e) { var b = e.target.closest('button[data-level]'); if (b) setLevel(b.dataset.level); });
    $('#quizOptions').addEventListener('click', function (e) { var b = e.target.closest('.quiz-opt'); if (b) choose(+b.dataset.k); });
    $('#quizNext').addEventListener('click', next);
    $('#quizOpen').addEventListener('click', function () { SL.lab.open(state.q.sel.slice()); });
    document.addEventListener('keydown', function (e) {
      if ($('#viewQuiz').hidden || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (/^[1-4]$/.test(e.key)) choose(+e.key - 1);
      else if (e.key === 'Enter' && state.chosen && e.target.tagName !== 'BUTTON') next();
    });
    window.addEventListener('resize', function () { if (!$('#viewQuiz').hidden) { if (!state.q) next(); else draw(); } });
    new MutationObserver(function () { if (!$('#viewQuiz').hidden) draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    renderScore();
    window.__SL.quiz = state;
  }

  init();
})();
