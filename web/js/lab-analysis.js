/* Кең диапазонды (200–900 нм) өлшенген спектрді зертхана моделімен талдау.
   Алдын ала өңдеу spectra_ai/eval_libs_species.py-дағы rebin_to_grid-пен бірдей (тест: tests/test_csv_lab.py),
   яғни SuperLIBS-та тексерілген жол. Модельдің болжамы NIST сызықтарының спектрде бар-жоғымен тексеріледі. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'));
  else { root.SL = root.SL || {}; root.SL.labAnalysis = factory(root.SL.physics); }
})(typeof window !== 'undefined' ? window : globalThis, function (P) {
  'use strict';

  var LO = 200, HI = 900, N = 2048, DX = (HI - LO) / (N - 1);
  var SMOOTH_FWHM = 1.3, MAX_INTERP = 2;   // нм
  var MIN_COVERAGE = 0.6;                  // 200–900 нм-нің осы бөлігінен аз өлшенсе — камера моделінің аймағы
  var LINE_TOL = 1.0;                      // нм: шың мен NIST сызығының рұқсат етілген айырмасы
  var EXPECTED_MIN = 0.1, EXPECTED_MAX_LINES = 6, CONFIRM_RATIO = 0.4;
  // шың шектері: ең күшті сызыққа қатысты биіктік пен айқындылық, шу деңгейінен төмен емес
  var PEAK_HEIGHT = 0.005, PEAK_PROM = 0.003, NOISE_HEIGHT = 3, NOISE_PROM = 3;

  // wavelengths өсу ретімен (measurements.create сұрыптайды) -> {x, measured, coverage, noise}
  function toLabGrid(wavelengths, intensity) {
    var n = wavelengths.length, sum = new Float64Array(N), count = new Uint32Array(N);
    var raw = new Float64Array(N), measured = new Uint8Array(N), i, b;
    for (i = 0; i < n; i++) {
      b = Math.floor((wavelengths[i] - (LO - DX / 2)) / DX);
      if (b >= 0 && b < N) { sum[b] += intensity[i]; count[b]++; }
    }
    var right = 0;
    for (b = 0; b < N; b++) {
      var g = LO + b * DX;
      if (count[b]) { raw[b] = sum[b] / count[b]; measured[b] = 1; continue; }
      while (right < n && wavelengths[right] < g) right++;
      if (right > 0 && right < n && wavelengths[right] - wavelengths[right - 1] <= MAX_INTERP) {
        var f = (g - wavelengths[right - 1]) / (wavelengths[right] - wavelengths[right - 1]);
        raw[b] = intensity[right - 1] * (1 - f) + intensity[right] * f;
        measured[b] = 1;
      }
    }
    var covered = 0;
    for (b = 0; b < N; b++) { if (raw[b] < 0) raw[b] = 0; covered += measured[b]; }

    var sigma = SMOOTH_FWHM / 2.3548 / DX, half = Math.floor(4 * sigma) + 1, kernel = [], norm = 0;
    for (var k = -half; k <= half; k++) { var v = Math.exp(-0.5 * (k / sigma) * (k / sigma)); kernel.push(v); norm += v; }
    var smooth = new Float64Array(N), max = 0;
    for (b = 0; b < N; b++) {
      var s = 0;
      for (k = -half; k <= half; k++) if (b + k >= 0 && b + k < N) s += raw[b + k] * kernel[k + half];
      smooth[b] = s / norm;
      if (smooth[b] > max) max = smooth[b];
    }
    var x = new Float32Array(N);
    for (b = 0; b < N; b++) x[b] = smooth[b] / (max + 1e-12);
    return { x: x, measured: measured, coverage: covered / N, max: max, noise: noiseLevel(raw, measured, max, kernel, norm) };
  }

  // тегістеуден кейінгі шу (нормаланған бірлікте): көршілес айырмалардың медианасынан
  function noiseLevel(raw, measured, max, kernel, norm) {
    var d = [];
    for (var b = 1; b < N; b++) if (measured[b] && measured[b - 1]) d.push(Math.abs(raw[b] - raw[b - 1]));
    if (!d.length || !(max > 0)) return 0;
    d.sort(function (a, c) { return a - c; });
    var sigma = 1.4826 * d[d.length >> 1] / Math.SQRT2, gain = 0;
    for (var k = 0; k < kernel.length; k++) gain += (kernel[k] / norm) * (kernel[k] / norm);
    return sigma * Math.sqrt(gain) / max;
  }

  // жергілікті максимумдар: биіктігі мен айқындылығы (prominence) шектен жоғары
  function findPeaks(x, minHeight, minProm) {
    var out = [];
    for (var i = 1; i < x.length - 1; i++) {
      var h = x[i];
      if (h < minHeight || !(h > x[i - 1] && h >= x[i + 1])) continue;
      var left = h, right = h, j;
      for (j = i - 1; j >= 0 && x[j] <= h; j--) if (x[j] < left) left = x[j];
      for (j = i + 1; j < x.length && x[j] <= h; j++) if (x[j] < right) right = x[j];
      var prom = h - Math.max(left, right);
      if (prom >= minProm) out.push({ wl: LO + i * DX, h: h, prom: prom });
    }
    return out;
  }

  // түрдің өлшенген аймақтағы күтілетін сызықтары: LTE күші бойынша, ажыратылмайтын жақын сызықтар біріктіріледі
  function expectedLines(sp, T, measured) {
    var st = P.lteStrengths(sp, T), lines = [], max = 0, i;
    for (i = 0; i < st.length; i++) {
      var b = Math.round((sp.wl[i] - LO) / DX);
      if (b < 0 || b >= N || !measured[b]) continue;
      lines.push({ wl: sp.wl[i], st: st[i] });
      if (st[i] > max) max = st[i];
    }
    lines.sort(function (a, c) { return c.st - a.st; });
    var picked = [];
    for (i = 0; i < lines.length && picked.length < EXPECTED_MAX_LINES; i++) {
      var line = { wl: lines[i].wl, st: lines[i].st / max };
      if (line.st < EXPECTED_MIN) break;
      if (!picked.some(function (p) { return Math.abs(p.wl - line.wl) <= LINE_TOL; })) picked.push(line);
    }
    return picked;
  }

  function near(peaks, wl) {
    for (var i = 0; i < peaks.length; i++) if (Math.abs(peaks[i].wl - wl) <= LINE_TOL) return true;
    return false;
  }

  function measuredRanges(measured) {
    var out = [], start = -1;
    for (var b = 0; b <= N; b++) {
      if (b < N && measured[b]) { if (start < 0) start = b; }
      else if (start >= 0) {
        if ((b - start) * DX >= 1) out.push([LO + start * DX, LO + (b - 1) * DX]);
        start = -1;
      }
    }
    return out;
  }

  // species: SL_DATA.species (lines.js). null — спектр тар диапазонды (камера моделі қолданылады).
  function assess(snapshot, model, species) {
    var grid = toLabGrid(snapshot.wavelengths, snapshot.intensity);
    if (grid.coverage < MIN_COVERAGE) return null;
    var ranges = measuredRanges(grid.measured);
    var base = { grid: grid, coverage: grid.coverage, ranges: ranges, tempK: null, peaks: [] };
    if (!(grid.max > 0)) {
      return Object.assign(base, { status: 'unknown', reasons: ['no-signal'], supported: [], uncertain: [], unexplainedCount: 0 });
    }
    var res = model.predict(grid.x);
    var T = Math.min(15000, Math.max(4000, res.tempK));
    var peaks = findPeaks(grid.x, Math.max(PEAK_HEIGHT, NOISE_HEIGHT * grid.noise), Math.max(PEAK_PROM, NOISE_PROM * grid.noise));
    var byName = {};
    species.forEach(function (s) { byName[s.name] = s; });

    var candidates = [];
    model.species.forEach(function (name, k) { if (res.probs[k] > 0.5 && byName[name]) candidates.push(k); });
    candidates.sort(function (a, b) { return res.probs[b] - res.probs[a]; });

    var supported = [], uncertain = [], explained = [];
    candidates.forEach(function (k) {
      var sp = byName[model.species[k]], lines = expectedLines(sp, T, grid.measured);
      var found = lines.filter(function (l) { return near(peaks, l.wl); }).length;
      var entry = { index: k, name: sp.name, score: res.probs[k], found: found, expected: lines.length };
      // ең күшті күтілетін сызық көрінбесе, түр расталмайды
      if (lines.length && near(peaks, lines[0].wl) && found >= CONFIRM_RATIO * lines.length) supported.push(entry);
      else uncertain.push(entry);
      var st = P.lteStrengths(sp, T), max = 0, i;
      for (i = 0; i < st.length; i++) if (st[i] > max) max = st[i];
      for (i = 0; i < st.length; i++) if (st[i] >= 0.02 * max) explained.push(sp.wl[i]);
    });

    var unexplained = peaks.filter(function (p) {
      return p.h >= 0.15 && !explained.some(function (wl) { return Math.abs(wl - p.wl) <= LINE_TOL; });
    });
    var reasons = [];
    if (!peaks.length) reasons.push('no-narrow-lines');
    if (!candidates.length) reasons.push('no-model-candidates');
    if (uncertain.length) reasons.push('unverified-candidates');
    if (unexplained.length) reasons.push('unexplained-peaks');
    var status = !supported.length ? 'unknown' : reasons.length ? 'partial' : 'supported';
    return Object.assign(base, {
      tempK: res.tempK, peaks: peaks, status: status, reasons: reasons,
      supported: supported, uncertain: uncertain, unexplainedCount: unexplained.length
    });
  }

  return {
    MIN_COVERAGE: MIN_COVERAGE, LINE_TOL: LINE_TOL, toLabGrid: toLabGrid, findPeaks: findPeaks,
    expectedLines: expectedLines, measuredRanges: measuredRanges, assess: assess
  };
});
