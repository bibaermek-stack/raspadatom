/* Өлшеулерге амалдар: A − B, A / B және орташа. Барлық спектр A-ның толқын торына сызықтық интерполяцияланады,
   нәтижеде тек бәрі өлшенген ортақ аралық қалады. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SL = root.SL || {}; root.SL.ops = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var MIN_DIVISOR = 1e-3;   // бөлгіш өз максимумының осы бөлігінен аз болса, қатынас есептелмейді (шуға бөлу)

  // wl өсу ретімен; аралықтан тыс болса NaN
  function at(wl, y, x, hint) {
    var n = wl.length;
    if (x < wl[0] || x > wl[n - 1]) return NaN;
    var i = hint.i;
    while (i < n - 2 && wl[i + 1] < x) i++;
    hint.i = i;
    var f = wl[i + 1] === wl[i] ? 0 : (x - wl[i]) / (wl[i + 1] - wl[i]);
    return y[i] * (1 - f) + y[i + 1] * f;
  }

  function maxAbs(values) {
    var m = 0;
    for (var i = 0; i < values.length; i++) m = Math.max(m, Math.abs(values[i]));
    return m;
  }

  // records: {wavelengths, intensity}; A-ның торы. -> {wavelengths, values: [A, B, …]}
  function align(records, normalize) {
    var first = records[0], out = { wavelengths: [], values: records.map(function () { return []; }) };
    var scales = records.map(function (r) { return normalize ? maxAbs(r.intensity) || 1 : 1; });
    var hints = records.map(function () { return { i: 0 }; });
    for (var i = 0; i < first.wavelengths.length; i++) {
      var x = first.wavelengths[i], row = [];
      for (var k = 0; k < records.length; k++) {
        var v = k === 0 ? first.intensity[i] : at(records[k].wavelengths, records[k].intensity, x, hints[k]);
        if (!Number.isFinite(v)) break;
        row.push(v / scales[k]);
      }
      if (row.length !== records.length) continue;
      out.wavelengths.push(x);
      row.forEach(function (v2, j) { out.values[j].push(v2); });
    }
    return out;
  }

  // op: 'sub' (A − B), 'div' (A / B), 'avg' (барлығының орташасы)
  function combine(op, records, options) {
    if (!records || records.length < 2) throw new Error('Амал үшін кемінде екі өлшем керек.');
    if (op !== 'avg' && records.length !== 2) throw new Error('A − B және A / B екі өлшемге ғана қолданылады.');
    var normalize = !!(options && options.normalize);
    var a = align(records, normalize), wl = [], y = [];
    var divisorTop = op === 'div' ? maxAbs(a.values[1]) : 0;
    for (var i = 0; i < a.wavelengths.length; i++) {
      var value;
      if (op === 'sub') value = a.values[0][i] - a.values[1][i];
      else if (op === 'div') {
        if (!(Math.abs(a.values[1][i]) > MIN_DIVISOR * divisorTop)) continue;
        value = a.values[0][i] / a.values[1][i];
      } else value = a.values.reduce(function (s, v) { return s + v[i]; }, 0) / records.length;
      wl.push(a.wavelengths[i]);
      y.push(value);
    }
    if (wl.length < 2) throw new Error('Спектрлердің ортақ аралығы жоқ (не бөлгіш нөлге тең).');
    return { wavelengths: wl, intensity: y, skipped: records[0].wavelengths.length - wl.length };
  }

  function title(op, names) {
    var text = op === 'sub' ? names[0] + ' − ' + names[1] : op === 'div' ? names[0] + ' / ' + names[1] : 'Орташа (' + names.length + '): ' + names.join(', ');
    return text.length > 120 ? text.slice(0, 119) + '…' : text;
  }

  return { align: align, combine: combine, title: title, MIN_DIVISOR: MIN_DIVISOR };
});
