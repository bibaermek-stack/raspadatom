/* Өлшенген спектрді өңдеу: Савицкий–Голей тегістеу, SNIP фоны, шыңдарды табу, NIST үміткерлері.
   SNIP: C.G. Ryan және т.б., Nucl. Instrum. Methods B 34 (1988) 396; M. Morháč, V. Matoušek, Appl. Spectrosc. 62 (2008) 91
   (LLS түрлендіруі, кемімелі терезе). Савицкий–Голей: A. Savitzky, M.J.E. Golay, Anal. Chem. 36 (1964) 1627.
   Нәтиже тек көрсету мен шыңдар кестесіне арналған: ЖИ талдауы шикі деректе жасалады. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./reference.js'));
  else { root.SL = root.SL || {}; root.SL.processing = factory(root.SL.reference); }
})(typeof window !== 'undefined' ? window : globalThis, function (R) {
  'use strict';

  var ORDER = 3, MAX_HALF = 3000;

  function median(values) {
    var s = Float64Array.from(values).sort();
    return s.length ? s[s.length >> 1] : 0;
  }

  // толқын торындағы үзілістер: [бастапқы, соңғы] индекс жұптары
  function segments(wl) {
    var n = wl.length, steps = [];
    for (var i = 1; i < n; i++) steps.push(wl[i] - wl[i - 1]);
    var limit = Math.max(2, 5 * median(steps)), out = [], a = 0;
    for (i = 1; i < n; i++) if (wl[i] - wl[i - 1] > limit) { out.push([a, i - 1]); a = i; }
    out.push([a, n - 1]);
    return out;
  }

  function solve(A, b) {
    var n = b.length, i, j, k;
    for (k = 0; k < n; k++) {
      var p = k;
      for (i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
      var row = A[k]; A[k] = A[p]; A[p] = row;
      var v = b[k]; b[k] = b[p]; b[p] = v;
      for (i = k + 1; i < n; i++) {
        var f = A[i][k] / A[k][k];
        for (j = k; j < n; j++) A[i][j] -= f * A[k][j];
        b[i] -= f * b[k];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) {
      var s = b[i];
      for (j = i + 1; j < n; j++) s -= A[i][j] * x[j];
      x[i] = s / A[i][i];
    }
    return x;
  }

  // 2·half+1 терезеге order дәрежелі көпмүше сәйкестендіріп, at нүктесіндегі мәнін беретін салмақтар
  function sgWeights(half, order, at) {
    var A = [], v = [], i, j, k;
    for (i = 0; i <= order; i++) { A.push(new Array(order + 1).fill(0)); v.push(Math.pow(at, i)); }
    for (k = -half; k <= half; k++) for (i = 0; i <= order; i++) for (j = 0; j <= order; j++) A[i][j] += Math.pow(k, i + j);
    var z = solve(A, v), w = [];
    for (k = -half; k <= half; k++) {
      var s = 0;
      for (j = 0; j <= order; j++) s += z[j] * Math.pow(k, j);
      w.push(s);
    }
    return w;
  }

  // шеттерде бірінші/соңғы терезеге сәйкестендірілген көпмүше қолданылады
  function savitzkyGolay(y, window, order) {
    var n = y.length, W = Math.min(window, n % 2 ? n : n - 1), half = (W - 1) / 2;
    var out = Float64Array.from(y);
    order = Math.min(order === undefined ? ORDER : order, W - 1);
    if (W < 3) return out;
    var center = sgWeights(half, order, 0);
    for (var i = 0; i < n; i++) {
      var start = Math.min(Math.max(i - half, 0), n - W);
      var w = start === i - half ? center : sgWeights(half, order, i - start - half);
      var s = 0;
      for (var k = 0; k < W; k++) s += w[k] * y[start + k];
      out[i] = s;
    }
    return out;
  }

  function lls(v) { return Math.log(Math.log(Math.sqrt(v + 1) + 1) + 1); }
  function unlls(v) { var a = Math.exp(Math.exp(v) - 1) - 1; return a * a - 1; }

  // half — терезенің жартылай ені (нүктемен). Нәтиже бірлікке тәуелсіз: дерек 0..1000 аралығына келтіріледі.
  function snip(y, half) {
    var n = y.length, lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < n; i++) { if (y[i] < lo) lo = y[i]; if (y[i] > hi) hi = y[i]; }
    var base = new Float64Array(n);
    if (n < 3 || !(hi > lo)) return base.fill(lo);
    var scale = 1000 / (hi - lo);
    half = Math.max(1, Math.min(Math.round(half), n - 1, MAX_HALF));
    var m = n + 2 * half, v = new Float64Array(m), next = new Float64Array(m);
    for (i = 0; i < m; i++) {
      var j = i - half;
      j = j < 0 ? -j : j >= n ? 2 * (n - 1) - j : j;   // шеттерде айналық жалғау
      v[i] = lls((y[j] - lo) * scale);
    }
    for (var p = half; p >= 1; p--) {
      next.set(v);
      for (i = p; i < m - p; i++) { var a = 0.5 * (v[i - p] + v[i + p]); if (a < next[i]) next[i] = a; }
      v.set(next);
    }
    for (i = 0; i < n; i++) base[i] = unlls(v[i + half]) / scale + lo;
    return base;
  }

  // шикі деректің көршілес айырмаларынан шу (тегістелсе, сүзгінің күшейту коэффициентіне көбейтіледі)
  function noiseOf(y, segs, window) {
    var d = [];
    // нөлге қиылған фон (қараңғы кадрдан кейінгі 0, 0 жұптары) шуды кемітіп көрсетпеуі үшін есептелмейді
    segs.forEach(function (s) { for (var i = s[0] + 1; i <= s[1]; i++) if (y[i] !== 0 || y[i - 1] !== 0) d.push(Math.abs(y[i] - y[i - 1])); });
    var sigma = 1.4826 * median(d) / Math.SQRT2;
    if (window >= 3) {
      var w = sgWeights((window - 1) / 2, Math.min(ORDER, window - 1), 0);
      sigma *= Math.sqrt(w.reduce(function (s, x) { return s + x * x; }, 0));
    }
    return sigma;
  }

  function vertex(x0, y0, x1, y1, x2, y2) {
    var p = (x1 - x0) * (y1 - y2), q = (x1 - x2) * (y1 - y0), den = p - q;
    if (!den) return x1;
    var x = x1 - 0.5 * ((x1 - x0) * p - (x1 - x2) * q) / den;
    return Math.min(x2, Math.max(x0, x));
  }

  // [a, b] кесіндісіндегі i шыңының жартылай айқындылық деңгейіндегі ені
  function width(wl, y, i, a, b, level) {
    var j = i, left, right;
    while (j > a && y[j] > level) j--;
    left = y[j] <= level && j < i ? wl[j] + (level - y[j]) / (y[j + 1] - y[j]) * (wl[j + 1] - wl[j]) : wl[j];
    j = i;
    while (j < b && y[j] > level) j++;
    right = y[j] <= level && j > i ? wl[j] - (level - y[j]) / (y[j - 1] - y[j]) * (wl[j] - wl[j - 1]) : wl[j];
    return right - left;
  }

  var NOISE_SIGMA = 4.5;   // шыңның ең аз биіктігі мен айқындылығы (шу σ-сымен)

  function findPeaks(wl, y, segs, noise, minRel) {
    var max = 0, i, out = [];
    for (i = 0; i < y.length; i++) if (y[i] > max) max = y[i];
    if (!(max > 0)) return out;
    var minHeight = Math.max(minRel * max, NOISE_SIGMA * noise), minProm = Math.max(minRel * max / 2, NOISE_SIGMA * noise);
    segs.forEach(function (s) {
      var a = s[0], b = s[1];
      for (var i = a + 1; i < b; i++) {
        var h = y[i];
        if (h < minHeight || !(h > y[i - 1] && h >= y[i + 1])) continue;
        var left = h, right = h, j;
        for (j = i - 1; j >= a && y[j] <= h; j--) if (y[j] < left) left = y[j];
        for (j = i + 1; j <= b && y[j] <= h; j++) if (y[j] < right) right = y[j];
        var prom = h - Math.max(left, right);
        if (prom < minProm) continue;
        out.push({
          index: i, wl: vertex(wl[i - 1], y[i - 1], wl[i], h, wl[i + 1], y[i + 1]),
          value: h, height: h / max, prominence: prom / max, fwhm: width(wl, y, i, a, b, h - prom / 2)
        });
      }
    });
    return out;
  }

  // opts: {smooth: SG терезесі (нүкте, 0 — жоқ), baseline: SNIP терезесінің жартылай ені (нм, 0 — жоқ), minRel}
  function analyse(wl, y, opts) {
    var o = opts || {}, n = wl.length, segs = segments(wl);
    var signal = new Float64Array(n), base = o.baseline > 0 ? new Float64Array(n) : null;
    segs.forEach(function (s) {
      var a = s[0], b = s[1], i, part = new Float64Array(b - a + 1), steps = [];
      for (i = a; i <= b; i++) { part[i - a] = y[i]; if (i > a) steps.push(wl[i] - wl[i - 1]); }
      var smooth = o.smooth >= 3 ? savitzkyGolay(part, o.smooth) : part;
      var bg = base ? snip(smooth, o.baseline / (median(steps) || 1)) : null;
      for (i = a; i <= b; i++) {
        signal[i] = smooth[i - a] - (bg ? bg[i - a] : 0);
        if (bg) base[i] = bg[i - a];
      }
    });
    var noise = noiseOf(y, segs, o.smooth);
    return { signal: signal, baseline: base, noise: noise, peaks: findPeaks(wl, signal, segs, noise, o.minRel > 0 ? o.minRel : 0.02) };
  }

  // ең айқын count шың, толқын ұзындығы бойынша реттелген
  function strongest(peaks, count) {
    return peaks.slice().sort(function (a, b) { return b.prominence - a.prominence; }).slice(0, count)
      .sort(function (a, b) { return a.wl - b.wl; });
  }

  // шыңға жақын NIST сызықтары: күшті әрі жақыны алда. Δ = өлшенген − NIST.
  // Бір түрдің 0,1 нм-ден жақын (жұқа құрылым) сызықтарының тек біріншісі қалады.
  function candidates(wl, species, tol, T, count) {
    var sorted = R.search(species, { center: wl, tol: tol, T: T || 8000, sort: 'strength' })
      .filter(function (r) { return r.strength >= 1e-3; })
      .map(function (r) {
        var delta = wl - r.wl;
        return { sp: r.sp, i: r.i, wl: r.wl, delta: delta, strength: r.strength, score: r.strength * Math.exp(-Math.pow(delta / tol, 2)) };
      })
      .sort(function (a, b) { return b.score - a.score; });
    var picked = [];
    for (var i = 0; i < sorted.length && picked.length < (count || 3); i++) {
      var c = sorted[i];
      if (!picked.some(function (p) { return p.sp === c.sp && Math.abs(p.wl - c.wl) < 0.1; })) picked.push(c);
    }
    return picked;
  }

  function csvText(v) { return /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v); }

  // rows: [{peak, candidates}] — үміткерсіз шың бір жолмен, бос өрістермен
  function peaksCSV(rows) {
    var out = ['peak_nm,rel_height,fwhm_nm,species,line_nm,delta_nm,line_strength,transition'];
    rows.forEach(function (row) {
      var head = [row.peak.wl.toFixed(4), row.peak.height.toFixed(4), row.peak.fwhm.toFixed(4)];
      if (!row.candidates.length) { out.push(head.concat(['', '', '', '', '']).join(',')); return; }
      row.candidates.forEach(function (c) {
        var sp = c.sp;
        out.push(head.concat([sp.name, c.wl, c.delta.toFixed(4), c.strength.toPrecision(3),
          csvText(R.level(sp, sp.up[c.i]) + ' → ' + R.level(sp, sp.lo[c.i]))]).join(','));
      });
    });
    return out.join('\r\n') + '\r\n';
  }

  // «intensity» — өңделген мән, сондықтан файлды қайта импорттауға болады
  function spectrumCSV(wl, raw, signal, base) {
    var out = ['wavelength_nm,intensity,raw_intensity,baseline'];
    for (var i = 0; i < wl.length; i++) out.push([wl[i], signal[i], raw[i], base ? base[i] : 0].join(','));
    return out.join('\r\n') + '\r\n';
  }

  return {
    segments: segments, solve: solve, sgWeights: sgWeights, savitzkyGolay: savitzkyGolay, snip: snip, analyse: analyse,
    strongest: strongest, candidates: candidates, peaksCSV: peaksCSV, spectrumCSV: spectrumCSV
  };
});
