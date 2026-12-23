/* Жеке шыңды pseudo-Voigt профилі мен сызықтық фонмен аппроксимациялау (Levenberg–Marquardt).
   f(x) = A·[η·L + (1−η)·G] + b0 + b1·(x − x0), L = 1/(1 + 4u²), G = exp(−4·ln2·u²), u = (x − x0)/w, w — FWHM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./processing.js'));
  else { root.SL = root.SL || {}; root.SL.peakfit = factory(root.SL.processing); }
})(typeof window !== 'undefined' ? window : globalThis, function (W) {
  'use strict';

  var LN2 = Math.LN2, GAUSS_AREA = Math.sqrt(Math.PI / (4 * Math.LN2));

  function profile(x, x0, w, eta) {
    var u2 = ((x - x0) / w) * ((x - x0) / w);
    return eta / (1 + 4 * u2) + (1 - eta) * Math.exp(-4 * LN2 * u2);
  }
  // p = [A, x0, w, eta, b0, b1]
  function value(x, p) { return p[0] * profile(x, p[1], p[2], p[3]) + p[4] + p[5] * (x - p[1]); }
  function area(A, w, eta) { return A * w * (eta * Math.PI / 2 + (1 - eta) * GAUSS_AREA); }

  function invert(M) {
    var n = M.length, out = [];
    for (var c = 0; c < n; c++) {
      var col = W.solve(M.map(function (r) { return r.slice(); }), M.map(function (_, i) { return i === c ? 1 : 0; }));
      out.push(col);
    }
    return out;
  }

  // x, y — терезедегі нүктелер; init — {x0, w, A, b0}
  function fit(x, y, init) {
    var n = x.length, i, j, k;
    if (n < 7) throw new Error('Аппроксимацияға нүктелер жеткіліксіз.');
    var shift = init.x0, step = (x[n - 1] - x[0]) / (n - 1), span = x[n - 1] - x[0];
    var t = x.map(function (v) { return v - shift; });
    var lo = Math.min.apply(null, y), hi = Math.max.apply(null, y), scale = hi - lo || 1;
    var d = y.map(function (v) { return (v - lo) / scale; });
    var bounds = [[0, 10], [t[0], t[n - 1]], [step / 2, span], [0, 1], [-10, 10], [-10 / span, 10 / span]];
    function clamp(p) { return p.map(function (v, i) { return Math.min(bounds[i][1], Math.max(bounds[i][0], v)); }); }
    function residuals(p) { return t.map(function (v, i) { return value(v, p) - d[i]; }); }
    function sumSquares(r) { return r.reduce(function (s, v) { return s + v * v; }, 0); }
    function jacobian(p) {
      return t.map(function (v) {
        return p.map(function (_, k) {
          var h = 1e-6 * Math.max(1e-3, Math.abs(p[k])), a = p.slice(), b = p.slice();
          a[k] += h; b[k] -= h;
          return (value(v, a) - value(v, b)) / (2 * h);
        });
      });
    }
    function normal(J, r) {
      var H = [], g = [];
      for (j = 0; j < 6; j++) {
        H.push(new Array(6).fill(0)); g.push(0);
        for (i = 0; i < n; i++) g[j] += J[i][j] * r[i];
        for (k = 0; k < 6; k++) for (i = 0; i < n; i++) H[j][k] += J[i][j] * J[i][k];
      }
      return { H: H, g: g };
    }

    var p = clamp([init.A / scale, 0, init.w, 0.5, (init.b0 - lo) / scale, 0]);
    var r = residuals(p), cost = sumSquares(r), lambda = 1e-3;
    for (var iter = 0; iter < 200 && lambda < 1e9; iter++) {
      var N = normal(jacobian(p), r);
      var A = N.H.map(function (row, a) {
        return row.map(function (v, b) { return a === b ? v + lambda * (v || 1) + 1e-12 : v; });
      });
      var delta = W.solve(A, N.g.map(function (v) { return -v; }));
      var next = clamp(p.map(function (v, a) { return v + (Number.isFinite(delta[a]) ? delta[a] : 0); }));
      var nr = residuals(next), nc = sumSquares(nr);
      if (nc < cost) {
        var gain = cost - nc;
        p = next; r = nr; cost = nc; lambda /= 10;
        if (gain < 1e-14 + 1e-10 * cost) break;
      } else lambda *= 10;
    }

    var mean = d.reduce(function (s, v) { return s + v; }, 0) / n;
    var total = d.reduce(function (s, v) { return s + (v - mean) * (v - mean); }, 0);
    var se = { x0: null, w: null };
    try {
      var cov = invert(normal(jacobian(p), r).H), s2 = cost / (n - 6);
      if (cov[1][1] > 0) se.x0 = Math.sqrt(s2 * cov[1][1]);
      if (cov[2][2] > 0) se.w = Math.sqrt(s2 * cov[2][2]);
    } catch (e) { /* вырожденный матрица: қателік көрсетілмейді */ }

    var params = [p[0] * scale, p[1] + shift, p[2], p[3], p[4] * scale + lo, p[5] * scale];
    return {
      A: params[0], x0: params[1], w: params[2], eta: params[3], b0: params[4], b1: params[5],
      area: area(params[0], params[2], params[3]), r2: total > 0 ? 1 - cost / total : 0, se: se,
      at: function (v) { return value(v, params); },
      baseline: function (v) { return params[4] + params[5] * (v - params[1]); }
    };
  }

  // шыңның айналасындағы терезе: ±3·FWHM, бірақ көрші шыңдардың орта нүктесінен аспайды (кемінде ±FWHM)
  function windowOf(wl, peak, peaks) {
    var n = wl.length, i = peak.index, step = (wl[Math.min(n - 1, i + 1)] - wl[Math.max(0, i - 1)]) / 2;
    var half = Math.max(3 * peak.fwhm, 6 * step), min = Math.max(peak.fwhm, 4 * step);
    var from = peak.wl - half, to = peak.wl + half;
    (peaks || []).forEach(function (q) {
      if (q === peak) return;
      var mid = (q.wl + peak.wl) / 2;
      if (q.wl < peak.wl) from = Math.max(from, Math.min(mid, peak.wl - min));
      else to = Math.min(to, Math.max(mid, peak.wl + min));
    });
    var a = i, b = i;
    while (a > 0 && wl[a - 1] >= from && wl[a] - wl[a - 1] < 2) a--;
    while (b < n - 1 && wl[b + 1] <= to && wl[b + 1] - wl[b] < 2) b++;
    return [a, b];
  }

  // бір шыңды шикі деректе аппроксимациялау
  function fitPeak(wl, y, peak, peaks) {
    var win = windowOf(wl, peak, peaks), x = wl.slice(win[0], win[1] + 1), v = y.slice(win[0], win[1] + 1);
    var base = Math.min.apply(null, v);
    var result = fit(x, v, { x0: peak.wl, w: peak.fwhm || (x[x.length - 1] - x[0]) / 6, A: y[peak.index] - base, b0: base });
    result.x = x;
    result.y = v;
    return result;
  }

  // Voigt енінен Гаусс (аспап) үлесін шегеріп, Лоренц енін табу: w ≈ 0,5346·wL + √(0,2166·wL² + wG²)
  // (Olivero, Longbothum, JQSRT 17 (1977) 233; қателігі ≈ 0,02 %)
  function lorentzWidth(w, wG) {
    if (!(wG > 0)) return w;
    if (wG >= w) return 0;
    var a = 0.5346 * 0.5346 - 0.2166, b = -2 * 0.5346 * w, c = w * w - wG * wG;
    return (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  }

  // Hα (656,3 нм) Штарк ені → электрон тығыздығы, см⁻³:
  // FWHM = 1,098 нм × (n_e / 10²³ м⁻³)^0,67965. Gigosos, González, Cardeñoso, Spectrochim. Acta B 58 (2003) 1489
  // (бастапқы жұмыста жартылай аудан бойынша ені, FWHA); FWHM түрінде: Burger, Hermann, SAB 122 (2016) 118;
  // Manelski т.б., Spectrochim. Acta B (2024), SuperCam LIBS.
  var HALPHA = 656.28, NE_RANGE = [1e16, 1e19];
  function electronDensity(width) { return width > 0 ? 1e17 * Math.pow(width / 1.098, 1 / 0.67965) : 0; }
  function isHalpha(x0) { return Math.abs(x0 - HALPHA) <= 1.5; }

  // instrument — аспаптың Гаусс ені (FWHM, нм). Нәтиже: {width, ne, warnings: кілттер}
  function stark(result, instrument) {
    var width = lorentzWidth(result.w, instrument), ne = electronDensity(width), warnings = [];
    if (!(instrument > 0)) warnings.push('no-instrument');
    else if (width < 0.5 * instrument) warnings.push('below-instrument');
    if (ne && (ne < NE_RANGE[0] || ne > NE_RANGE[1])) warnings.push('out-of-range');
    if (result.r2 < 0.95) warnings.push('poor-fit');
    return { width: width, ne: ne, warnings: warnings };
  }

  return { electronDensity: electronDensity, isHalpha: isHalpha, stark: stark, profile: profile, value: value, area: area, fit: fit, windowOf: windowOf, fitPeak: fitPeak, lorentzWidth: lorentzWidth };
});
