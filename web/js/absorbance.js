/* Жұтылу өлшеу (Бер–Ламберт): A = −lg((I − D)/(I₀ − D)), I₀ — таза еріткіш, D — қараңғы кадр.
   Калибрлеу: концентрациясы белгілі үлгілер бойынша A = k·c + b (ең кіші квадраттар), белгісіз c = (A − b)/k. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SL = root.SL || {}; root.SL.absorbance = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var MIN_REFERENCE = 0.05;   // эталон сигналы ең үлкеннің осы бөлігінен аз болса, A есептелмейді

  // wl өсу ретімен; аралықтан тыс — NaN
  function interp(wl, y, x) {
    var n = wl.length;
    if (x < wl[0] || x > wl[n - 1]) return NaN;
    var lo = 0, hi = n - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (wl[mid] <= x) lo = mid; else hi = mid; }
    var f = wl[hi] === wl[lo] ? 0 : (x - wl[lo]) / (wl[hi] - wl[lo]);
    return y[lo] * (1 - f) + y[hi] * f;
  }

  // sample, reference, dark: {wavelengths, intensity}; dark міндетті емес
  function absorbance(sample, reference, dark) {
    var wl = sample.wavelengths, n = wl.length;
    var i0 = new Float64Array(n), d = new Float64Array(n), top = 0, i;
    for (i = 0; i < n; i++) {
      var dv = dark ? interp(dark.wavelengths, dark.intensity, wl[i]) : 0;
      d[i] = Number.isFinite(dv) ? dv : 0;
      i0[i] = interp(reference.wavelengths, reference.intensity, wl[i]) - d[i];
      if (i0[i] > top) top = i0[i];
    }
    var A = new Float64Array(n);
    for (i = 0; i < n; i++) {
      var s = sample.intensity[i] - d[i];
      A[i] = i0[i] > MIN_REFERENCE * top && s > 0 ? -Math.log10(s / i0[i]) : NaN;
    }
    return { wl: wl, A: A };
  }

  // [center − half, center + half] ішіндегі орташа A; нүкте жоқ болса null. half = 0 — интерполяция
  function bandMean(wl, A, center, half) {
    if (!(half > 0)) {
      var v = interp(wl, A, center);
      return Number.isFinite(v) ? v : null;
    }
    var sum = 0, count = 0;
    for (var i = 0; i < wl.length; i++) {
      if (wl[i] < center - half || wl[i] > center + half || !Number.isFinite(A[i])) continue;
      sum += A[i]; count++;
    }
    return count ? sum / count : null;
  }

  // ең үлкен жұтылу толқыны (орташалау терезесімен, жеке шу нүктесі таңдалмайды)
  function bestWavelength(wl, A, half) {
    var best = null, top = -Infinity;
    for (var i = 0; i < wl.length; i++) {
      if (!Number.isFinite(A[i])) continue;
      var v = bandMean(wl, A, wl[i], Math.max(half || 0, 1));
      if (v !== null && v > top) { top = v; best = wl[i]; }
    }
    return best;
  }

  function linearFit(c, a) {
    var n = c.length;
    if (n < 2) return null;
    var cbar = c.reduce(function (s, v) { return s + v; }, 0) / n, abar = a.reduce(function (s, v) { return s + v; }, 0) / n;
    var sxx = 0, sxy = 0, syy = 0, i;
    for (i = 0; i < n; i++) { sxx += (c[i] - cbar) * (c[i] - cbar); sxy += (c[i] - cbar) * (a[i] - abar); syy += (a[i] - abar) * (a[i] - abar); }
    if (!(sxx > 0)) return null;
    var k = sxy / sxx, b = abar - k * cbar, res = 0;
    for (i = 0; i < n; i++) res += Math.pow(a[i] - k * c[i] - b, 2);
    return { k: k, b: b, n: n, cbar: cbar, abar: abar, sxx: sxx, r2: syy > 0 ? 1 - res / syy : 0, s: n > 2 ? Math.sqrt(res / (n - 2)) : null };
  }

  // кері болжам және оның стандартты қателігі (бір өлшеу, калибрлеу шашырауы бойынша)
  function predict(fit, a) {
    if (!fit || !fit.k) return null;
    var c = (a - fit.b) / fit.k, se = null;
    if (fit.s !== null) se = fit.s / Math.abs(fit.k) * Math.sqrt(1 + 1 / fit.n + Math.pow(a - fit.abar, 2) / (fit.k * fit.k * fit.sxx));
    return { c: c, se: se };
  }

  // демо: синтетикалық бояғыш (жұтылу жолағы 525 нм, k = 0,03 л/мг), жарық көзі мен шу қосылған
  function demo(rng) {
    var wl = [], lamp = [], i;
    for (i = 0; i <= 740; i++) {
      var x = 380 + i * 0.5;
      wl.push(x);
      lamp.push(0.75 * Math.exp(-Math.pow((x - 455) / 28, 2)) + 0.6 * Math.exp(-Math.pow((x - 570) / 85, 2)) + 0.03);
    }
    function frame(name, c) {
      return {
        name: name, wavelengths: wl,
        intensity: wl.map(function (x, i) {
          var A = c === null ? Infinity : 0.03 * c * Math.exp(-0.5 * Math.pow((x - 525) / 32, 2));
          return 0.012 + lamp[i] * Math.pow(10, -A) + 0.003 * (rng() - 0.5);
        })
      };
    }
    return {
      reference: frame('Демо: еріткіш (I₀)', 0),
      dark: frame('Демо: қараңғы (D)', null),
      standards: [5, 10, 20, 30, 40].map(function (c) { return { record: frame('Демо: стандарт ' + c + ' мг/л', c), c: c }; }),
      unknown: frame('Демо: белгісіз үлгі', 17)
    };
  }

  return { interp: interp, absorbance: absorbance, bandMean: bandMean, bestWavelength: bestWavelength, linearFit: linearFit, predict: predict, demo: demo };
});
