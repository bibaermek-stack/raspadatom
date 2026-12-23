/* ЖИ болжамын түсіндіру (occlusion): шыңды жергілікті түзу сызықпен ауыстырып, модельді қайта шақырамыз
   және түрдің ықтималдығы қаншаға төмендейтінін өлшейміз. Шуға сезімталдық: бірнеше шу нұсқасы бойынша min–max.
   Екеуі де модельдің мінез-құлқын көрсетеді, химиялық дәлел не калибрленген белгісіздік емес. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'), require('./lab-analysis.js'));
  else { root.SL = root.SL || {}; root.SL.explain = factory(root.SL.physics, root.SL.labAnalysis); }
})(typeof window !== 'undefined' ? window : globalThis, function (P, L) {
  'use strict';

  var MIN_HEIGHT = 0.03, MIN_PROM = 0.02;   // модель кірісі 0..1
  var MAX_SPAN = 3;      // нм: шыңның бір жағынан алынатын ең үлкен ен
  var TOL = 0.01;        // бұдан кіші өрлеу (шу) шыңның шетін тоқтатпайды
  var LINE_TOL = 1.0;    // нм

  // ең биік шыңдар және олардың шеттері (lo, hi — индекстер). Бір-бірінің ішіне кіретіндер бір шың.
  function peaksOf(x, maxCount) {
    var span = Math.round(MAX_SPAN / P.DX), out = [];
    var found = L.findPeaks(x, MIN_HEIGHT, MIN_PROM).sort(function (a, b) { return b.h - a.h; });
    for (var k = 0; k < found.length && out.length < (maxCount || 20); k++) {
      var i = Math.round(P.wlToIndex(found[k].wl));
      if (out.some(function (p) { return i >= p.lo && i <= p.hi; })) continue;
      var lo = i, hi = i, m = x[i];
      while (lo > 0 && i - lo < span && x[lo - 1] <= m + TOL) { lo--; if (x[lo] < m) m = x[lo]; }
      m = x[i];
      while (hi < x.length - 1 && hi - i < span && x[hi + 1] <= m + TOL) { hi++; if (x[hi] < m) m = x[hi]; }
      out.push({ i: i, wl: P.indexToWl(i), h: x[i], lo: lo, hi: hi });
    }
    return out;
  }

  // аралықтар [lo, hi] түзу сызықпен ауыстырылып, спектр қайта max = 1-ге келтіріледі (модель кірісіндей)
  function occlude(x, ranges) {
    var y = Float32Array.from(x), merged = [], max = 0, i;
    ranges.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (r) {
      var last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push([r[0], r[1]]);
    });
    merged.forEach(function (r) {
      for (var j = r[0] + 1; j < r[1]; j++) y[j] = x[r[0]] + (x[r[1]] - x[r[0]]) * (j - r[0]) / (r[1] - r[0]);
    });
    for (i = 0; i < y.length; i++) if (y[i] > max) max = y[i];
    if (max > 0) for (i = 0; i < y.length; i++) y[i] /= max;
    return y;
  }

  // түрдің байқалуы мүмкін NIST сызықтары (ең күшті сызықтың ≥2 %-ы)
  function speciesLines(sp, T) {
    var st = P.lteStrengths(sp, T), max = 0, out = [], i;
    for (i = 0; i < st.length; i++) if (st[i] > max) max = st[i];
    for (i = 0; i < st.length; i++) if (st[i] >= 0.02 * max) out.push(sp.wl[i]);
    return out;
  }

  // генератор: әр модель шақыруынан кейін тоқтайды, сондықтан бет қатып қалмайды
  function* explainSteps(model, x, k, opts) {
    var base = model.predict(x), peaks = peaksOf(x, opts && opts.maxPeaks), lines = (opts && opts.lines) || [];
    var near = peaks.filter(function (p) { return lines.some(function (wl) { return Math.abs(wl - p.wl) <= LINE_TOL; }); });
    var total = peaks.length + (near.length > 1 ? 1 : 0), rows = [], together = null;
    for (var i = 0; i < peaks.length; i++) {
      var p = peaks[i], r = model.predict(occlude(x, [[p.lo, p.hi]]));
      rows.push({ wl: p.wl, h: p.h, lo: p.lo, hi: p.hi, prob: r.probs[k], drop: base.logits[k] - r.logits[k] });
      yield { done: i + 1, total: total };
    }
    if (near.length > 1) {
      var all = model.predict(occlude(x, near.map(function (q) { return [q.lo, q.hi]; })));
      together = { count: near.length, prob: all.probs[k], drop: base.logits[k] - all.logits[k] };
      yield { done: total, total: total };
    }
    rows.sort(function (a, b) { return b.drop - a.drop; });
    return { prob: base.probs[k], rows: rows, together: together };
  }

  // sample(s) — s-нөмірлі шу нұсқасы
  function* sensitivitySteps(model, sample, n) {
    var K = model.species.length, min = new Float32Array(K).fill(1), max = new Float32Array(K);
    var logitMin = new Float32Array(K).fill(Infinity), logitMax = new Float32Array(K).fill(-Infinity);
    for (var s = 0; s < n; s++) {
      var r = model.predict(sample(s));
      for (var i = 0; i < K; i++) {
        min[i] = Math.min(min[i], r.probs[i]); max[i] = Math.max(max[i], r.probs[i]);
        logitMin[i] = Math.min(logitMin[i], r.logits[i]); logitMax[i] = Math.max(logitMax[i], r.logits[i]);
      }
      yield { done: s + 1, total: n };
    }
    return { min: min, max: max, logitMin: logitMin, logitMax: logitMax, n: n };
  }

  // өлшенген спектрге қосымша гаусс шуы
  function addGaussian(x, sigma, rng) {
    var y = new Float32Array(x.length), max = 0, i, u, v;
    for (i = 0; i < x.length; i++) {
      u = 1 - rng(); v = rng();
      y[i] = Math.max(0, x[i] + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v));
      if (y[i] > max) max = y[i];
    }
    if (max > 0) for (i = 0; i < y.length; i++) y[i] /= max;
    return y;
  }

  // синхронды орындау (тестте)
  function finish(steps) {
    var s = steps.next();
    while (!s.done) s = steps.next();
    return s.value;
  }

  return {
    peaksOf: peaksOf, occlude: occlude, speciesLines: speciesLines, addGaussian: addGaussian,
    explainSteps: explainSteps, sensitivitySteps: sensitivitySteps, finish: finish
  };
});
