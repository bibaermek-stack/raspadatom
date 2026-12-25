/* Шаблонмен ыдырату (NNLS): өлшенген спектр ≈ Σ c_s·шаблон_s(T, w) + фон, c_s ≥ 0.
   spectra_ai/baseline_nnls.py-дағы «nnls_weighted29» нұсқасының JS көшірмесі: LTE шаблондары (ең биік сызығы 1),
   фон — 24 кең Гаусс (σ = 20 нм), қалдық салмағы 1/√(y + 0.01), T мен сызық ені тордан ең аз қалдық бойынша.
   Нейрондық модельден тәуелсіз «екінші пікір»; коэффициент концентрация емес. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'));
  else { root.SL = root.SL || {}; root.SL.nnls = factory(root.SL.physics); }
})(typeof window !== 'undefined' ? window : globalThis, function (P) {
  'use strict';

  var T_GRID = [6000, 8000, 10000, 12000, 14000], FWHM_GRID = [1.0, 1.6, 2.5];
  var WEIGHT_EPS = 0.01, N_BASE = 24, BASE_SIGMA = 20, MIN_POINTS = 50;
  var cache = {};

  function fullTemplate(sp, T, fwhm) {
    var key = sp.name + '|' + T + '|' + fwhm;
    if (cache[key]) return cache[key];
    var st = P.lteStrengths(sp, T), max = 0, i;
    for (i = 0; i < st.length; i++) if (st[i] > max) max = st[i];
    for (i = 0; i < st.length; i++) st[i] /= max;
    var delta = new Float64Array(P.N);
    P.addLines(delta, sp.wl, st, 0);
    var sigma = fwhm / 2.3548 / P.DX, half = Math.floor(4 * sigma) + 1, k = new Float64Array(2 * half + 1);
    for (var j = -half; j <= half; j++) k[j + half] = Math.exp(-0.5 * (j / sigma) * (j / sigma));
    return (cache[key] = P.convolveSame(delta, { k: k, half: half }));
  }

  // Lawson–Hanson NNLS қалыпты теңдеулерде: min ½xᵀGx − hᵀx, x ≥ 0 (G = AᵀA, h = Aᵀb)
  function solve(G, h, n, idx) {   // Холецкий: G[idx][idx]·s = h[idx]
    var m = idx.length, L = new Float64Array(m * m), s = new Float64Array(m), i, j, k;
    for (i = 0; i < m; i++) {
      for (j = 0; j <= i; j++) {
        var v = G[idx[i] * n + idx[j]];
        for (k = 0; k < j; k++) v -= L[i * m + k] * L[j * m + k];
        if (i === j) L[i * m + i] = Math.sqrt(Math.max(v, 1e-12 * (G[idx[i] * n + idx[i]] || 1)));
        else L[i * m + j] = v / L[j * m + j];
      }
    }
    for (i = 0; i < m; i++) { var t = h[idx[i]]; for (k = 0; k < i; k++) t -= L[i * m + k] * s[k]; s[i] = t / L[i * m + i]; }
    for (i = m - 1; i >= 0; i--) { var u = s[i]; for (k = i + 1; k < m; k++) u -= L[k * m + i] * s[k]; s[i] = u / L[i * m + i]; }
    return s;
  }
  function fnnls(G, h, n) {
    var x = new Float64Array(n), passive = [], inP = new Uint8Array(n), w = new Float64Array(n), i, j, hmax = 0;
    for (i = 0; i < n; i++) hmax = Math.max(hmax, Math.abs(h[i]));
    var tol = 1e-10 * (hmax || 1), iter = 0, maxIter = 20 * n;
    for (i = 0; i < n; i++) w[i] = h[i];
    for (;;) {
      var best = -1;
      for (i = 0; i < n; i++) if (!inP[i] && G[i * n + i] > 0 && w[i] > tol && (best < 0 || w[i] > w[best])) best = i;
      if (best < 0 || iter++ > maxIter) return x;
      passive.push(best); inP[best] = 1;
      for (;;) {
        var s = solve(G, h, n, passive), alpha = Infinity;
        for (j = 0; j < passive.length; j++) if (s[j] <= 0) alpha = Math.min(alpha, x[passive[j]] / (x[passive[j]] - s[j]));
        if (alpha === Infinity) {
          for (i = 0; i < n; i++) x[i] = 0;
          for (j = 0; j < passive.length; j++) x[passive[j]] = s[j];
          break;
        }
        for (j = 0; j < passive.length; j++) x[passive[j]] += alpha * (s[j] - x[passive[j]]);
        var keep = [];
        for (j = 0; j < passive.length; j++) {
          if (x[passive[j]] > 1e-12) keep.push(passive[j]);
          else { x[passive[j]] = 0; inP[passive[j]] = 0; }
        }
        passive = keep;
        if (!passive.length || iter++ > maxIter) break;
      }
      for (i = 0; i < n; i++) { var g = h[i]; for (j = 0; j < passive.length; j++) g -= G[i * n + passive[j]] * x[passive[j]]; w[i] = g; }
    }
  }

  // rows: өлшенген тор индекстері; cols: әр бағана — осы нүктелердегі мәндер
  function fitDesign(cols, y, weights) {
    var n = cols.length, m = y.length, G = new Float64Array(n * n), h = new Float64Array(n), idx = [], val = [], r, a, b;
    for (r = 0; r < m; r++) {
      var k = 0;
      for (a = 0; a < n; a++) { var v = cols[a][r]; if (v > 1e-12) { idx[k] = a; val[k] = v; k++; } }
      var w = weights[r];
      for (a = 0; a < k; a++) {
        h[idx[a]] += w * val[a] * y[r];
        var row = idx[a] * n;
        for (b = 0; b <= a; b++) G[row + idx[b]] += w * val[a] * val[b];
      }
    }
    for (a = 0; a < n; a++) for (b = 0; b < a; b++) G[b * n + a] = G[a * n + b];
    var x = fnnls(G, h, n), res = 0;
    for (r = 0; r < m; r++) {
      var f = 0;
      for (a = 0; a < n; a++) if (x[a]) f += x[a] * cols[a][r];
      res += weights[r] * (f - y[r]) * (f - y[r]);
    }
    return { x: x, residual: Math.sqrt(res) };
  }

  // x: 2048 нүктелік тордағы спектр (max ≈ 1), measured: өлшенген нүктелер белгісі, species: lines.js түрлері
  function decompose(x, measured, species, options) {
    var o = options || {}, temps = o.temps || T_GRID, widths = o.widths || FWHM_GRID;
    var rows = [], i, r;
    for (i = 0; i < P.N; i++) if (!measured || measured[i]) rows.push(i);
    if (rows.length < MIN_POINTS) return null;
    var y = new Float64Array(rows.length), weights = new Float64Array(rows.length);
    for (r = 0; r < rows.length; r++) { y[r] = Math.max(0, x[rows[r]]); weights[r] = 1 / (y[r] + WEIGHT_EPS); }

    var base = [];
    for (var b = 0; b < N_BASE; b++) {
      var centre = P.LO + b * (P.HI - P.LO) / (N_BASE - 1), col = new Float64Array(rows.length);
      for (r = 0; r < rows.length; r++) { var z = (P.indexToWl(rows[r]) - centre) / BASE_SIGMA; col[r] = Math.exp(-0.5 * z * z); }
      base.push(col);
    }

    var best = null;
    temps.forEach(function (T) {
      widths.forEach(function (w) {
        var cols = species.map(function (sp) {
          var full = fullTemplate(sp, T, w), c = new Float64Array(rows.length), max = 0;
          for (var q = 0; q < rows.length; q++) { c[q] = full[rows[q]]; if (c[q] > max) max = c[q]; }
          if (max > 0) for (var t = 0; t < rows.length; t++) c[t] /= max;
          return c;
        }).concat(base);
        var fit = fitDesign(cols, y, weights);
        if (!best || fit.residual < best.fit.residual) best = { fit: fit, T: T, w: w, cols: cols };
      });
    });

    var coef = Array.prototype.slice.call(best.fit.x, 0, species.length);
    var model = new Float64Array(P.N).fill(NaN), lines = new Float64Array(P.N).fill(NaN);
    var areas = coef.map(function () { return 0; }), num = 0, den = 0;
    for (r = 0; r < rows.length; r++) {
      var sp = 0, bg = 0;
      for (i = 0; i < coef.length; i++) if (coef[i]) { var part = coef[i] * best.cols[i][r]; sp += part; areas[i] += part; }
      for (i = 0; i < N_BASE; i++) bg += best.fit.x[coef.length + i] * base[i][r];
      model[rows[r]] = sp + bg;
      lines[rows[r]] = sp;
      num += (sp + bg - y[r]) * (sp + bg - y[r]);
      den += y[r] * y[r];
    }
    var total = areas.reduce(function (s, v) { return s + v; }, 0);
    var found = species.map(function (s, k) { return { name: s.name, coef: coef[k], share: total > 0 ? areas[k] / total : 0 }; })
      .filter(function (e) { return e.coef > 0; }).sort(function (a2, c2) { return c2.coef - a2.coef; });
    return { T: best.T, fwhm: best.w, coef: coef, found: found, model: model, lines: lines,
      residual: den > 0 ? Math.sqrt(num / den) : 0, points: rows.length };
  }

  return { T_GRID: T_GRID, FWHM_GRID: FWHM_GRID, fnnls: fnnls, fitDesign: fitDesign, decompose: decompose };
});
