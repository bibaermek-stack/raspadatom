/* Камераның спектрлік сезімталдығы: белгілі түс температуралы қыздыру (галоген) шамы бойынша.
 *   r(λ) = I_өлшенген(λ) / B(λ, T), ең үлкені 1: тор, объектив, Байер сүзгілері, ИҚ-сүзгі және виньетка бірге.
 * Вольфрам шамы Планк сәулешісіне жақын: CIE A стандартты жарықтандырғышы (ISO/CIE 11664-2) қыздыру шамын
 * ~2856 K Планк сәулешісімен береді, ал түс температурасы шамның спектр пішініне сай келетін T.
 * Бұл жуықтау: камераның тон қисығы мен шамның нақты спектрі толық ескерілмейді. Қисық тек сол қондырғыға жарайды. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'));
  else (root.SL = root.SL || {}).response = factory(root.SL.physics);
})(typeof window !== 'undefined' ? window : globalThis, function (P) {
  'use strict';

  var LO = 380, HI = 780, STEP = 2;          // нм
  var SMOOTH = 5;                            // нм: Гаусс σ
  var MIN_R = 0.1;                           // одан төмен болса, түзету шуды тым күшейтеді
  var MIN_SIGNAL = 0.03;                     // сызықтық жарық бірлігінде: одан төмен сигнал шуға тең
  var MIN_WIDTH = 150;                       // нм
  var TRIM = 3;                              // аралықтың әр шетінен алынатын тор қадамы: тегістеу мен сүзгі көлбеуі шетте ығысу береді
  var MIN_T = 1800, MAX_T = 6500, MAX_SATURATED = 0.02;
  var MAX_LINENESS = 0.3;                    // camera.lineness: қыздыру шамында ≈0.1, сызықты көзде не LED-те ≥0.6
  var STORAGE_KEY = 'raspadatom.response.v1';

  // λ өспелі болмауы мүмкін (суретте қызыл сол жақта): тор бойынша орташалап, бос ұяларды интерполяциялау
  function onGrid(wl, v) {
    var lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < wl.length; i++) { if (wl[i] < lo) lo = wl[i]; if (wl[i] > hi) hi = wl[i]; }
    lo = Math.max(LO, Math.ceil(lo / STEP) * STEP); hi = Math.min(HI, Math.floor(hi / STEP) * STEP);
    var n = Math.max(0, Math.round((hi - lo) / STEP) + 1), sum = new Float64Array(n), cnt = new Float64Array(n), k;
    for (i = 0; i < wl.length; i++) {
      k = Math.round((wl[i] - lo) / STEP);
      if (k >= 0 && k < n) { sum[k] += v[i]; cnt[k]++; }
    }
    var out = new Float64Array(n), prev = -1;
    for (k = 0; k < n; k++) {
      if (!cnt[k]) continue;
      out[k] = sum[k] / cnt[k];
      if (prev >= 0 && k - prev > 1) for (var j = prev + 1; j < k; j++) out[j] = out[prev] + (out[k] - out[prev]) * (j - prev) / (k - prev);
      else if (prev < 0) for (var q = 0; q < k; q++) out[q] = out[k];
      prev = k;
    }
    if (prev >= 0) for (k = prev + 1; k < n; k++) out[k] = out[prev];
    return { lo: lo, v: out };
  }

  function smooth(v) {
    var s = SMOOTH / STEP, R = Math.ceil(3 * s), out = new Float64Array(v.length);
    for (var i = 0; i < v.length; i++) {
      var acc = 0, w = 0;
      for (var k = -R; k <= R; k++) {
        var j = i + k;
        if (j < 0 || j >= v.length) continue;
        var g = Math.exp(-0.5 * (k / s) * (k / s));
        acc += g * v[j]; w += g;
      }
      out[i] = acc / w;
    }
    return out;
  }

  // wl, intensity: калибрленген спектр (сызықтық, фон алынған); T: шамның түс температурасы, K;
  // opts.sat: ұяшықтағы қаныққан пиксель үлесі; opts.lineness: SL.camera.lineness(p, cal) (болса)
  function estimate(wl, intensity, T, opts) {
    if (!wl || !intensity || wl.length !== intensity.length || wl.length < 32) throw new Error('Спектр жеткіліксіз.');
    if (!Number.isFinite(T) || T < MIN_T || T > MAX_T) throw new Error('Шамның түс температурасы ' + MIN_T + '–' + MAX_T + ' K болуы керек.');
    var sat = opts && opts.sat, i;
    if (opts && opts.lineness >= MAX_LINENESS) throw new Error('Бұл үздіксіз спектр емес: қыздыру (галоген) шамы тегіс спектр береді. Басқа жарық көзі түсірілген сияқты.');
    if (sat) {
      var bad = 0;
      for (i = 0; i < sat.length; i++) if (sat[i] > 0.5) bad++;
      if (bad > MAX_SATURATED * sat.length) throw new Error('Сигнал қаныққан: ұстау уақытын не жарықтықты азайтыңыз.');
    }
    for (i = 0; i < wl.length; i++) if (!Number.isFinite(wl[i]) || !Number.isFinite(intensity[i])) throw new Error('Спектрде жарамсыз мән бар.');
    var grid = onGrid(wl, intensity), signal = smooth(grid.v), ratio = new Float64Array(signal.length), max = 0;
    for (i = 0; i < ratio.length; i++) {
      ratio[i] = Math.max(0, signal[i]) / P.planck(grid.lo + i * STEP, T);
      if (signal[i] >= MIN_SIGNAL && ratio[i] > max) max = ratio[i];
    }
    if (!(max > 0)) throw new Error('Сигнал тым әлсіз: шамды жақындатыңыз не ұстау уақытын арттырыңыз.');
    // ең ұзын үздіксіз сенімді аралық
    var best = [0, -1], start = -1;
    for (i = 0; i <= ratio.length; i++) {
      var ok = i < ratio.length && signal[i] >= MIN_SIGNAL && ratio[i] >= MIN_R * max;
      if (ok && start < 0) start = i;
      if (!ok && start >= 0) { if (i - 1 - start > best[1] - best[0]) best = [start, i - 1]; start = -1; }
    }
    best = [best[0] + TRIM, best[1] - TRIM];
    if ((best[1] - best[0]) * STEP < MIN_WIDTH) throw new Error('Сенімді аралық ' + MIN_WIDTH + ' нм-ден тар: шамды не калибровканы тексеріңіз.');
    var r = [];
    for (i = best[0]; i <= best[1]; i++) r.push(Math.min(1, ratio[i] / max));
    return { T: T, lo: grid.lo + best[0] * STEP, hi: grid.lo + best[1] * STEP, step: STEP, r: r };
  }

  function check(resp) {
    if (!resp || !Number.isFinite(resp.T) || !Number.isFinite(resp.lo) || !Number.isFinite(resp.hi) || !(resp.step > 0) ||
        !Array.isArray(resp.r) || resp.r.length !== Math.round((resp.hi - resp.lo) / resp.step) + 1 || resp.r.length < 2 ||
        !resp.r.every(function (v) { return Number.isFinite(v) && v >= MIN_R / 2 && v <= 1.0001; })) {
      throw new Error('Сезімталдық қисығының деректері жарамсыз.');
    }
    return resp;
  }

  // r(λ), аралықтан тыс болса null
  function at(resp, l) {
    if (l < resp.lo || l > resp.hi) return null;
    var f = (l - resp.lo) / resp.step, i = Math.min(resp.r.length - 2, Math.floor(f)), t = f - i;
    return resp.r[i] * (1 - t) + resp.r[i + 1] * t;
  }

  // тек сенімді аралықтағы нүктелер (index — бастапқы массивтегі орны); масштаб сол нүктелердің ең үлкенін сақтайды
  function correct(wl, intensity, resp) {
    var w = [], v = [], index = [], raw = 0, mx = 0;
    for (var i = 0; i < wl.length; i++) {
      var r = at(resp, wl[i]);
      if (r === null) continue;
      w.push(wl[i]); v.push(intensity[i] / r); index.push(i);
      raw = Math.max(raw, intensity[i]); mx = Math.max(mx, intensity[i] / r);
    }
    var k = mx > 0 ? raw / mx : 1;
    return { wavelengths: w, intensity: v.map(function (x) { return x * k; }), index: index };
  }

  function load(storage) {
    try {
      var raw = storage.getItem(STORAGE_KEY);
      return raw ? check(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  }
  function save(storage, resp) { storage.setItem(STORAGE_KEY, JSON.stringify(check(resp))); }
  function clear(storage) { storage.removeItem(STORAGE_KEY); }

  return { estimate: estimate, at: at, correct: correct, check: check, load: load, save: save, clear: clear,
    MIN_R: MIN_R, MIN_WIDTH: MIN_WIDTH };
});
