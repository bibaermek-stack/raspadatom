/* Толқын ұзындығын калибрлеу: өлшенген шыңдар мен белгілі сызықтардан түзету.
 * Бір жұп (не 100 нм-ден жақын жұптар) тек ығысуды береді; алшақ жұптар λ' = a + b·λ түзуін ең кіші квадраттармен береді.
 * Жақын жұптардан масштаб есептелмейді: шыңдағы 0,1 нм қате 60 нм алшақтықта спектр шетінде 1 нм-ге өседі. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SL = root.SL || {}).wavecal = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var MIN_SPREAD = 100;   // нм: масштабты бағалау үшін ең аз алшақтық
  var MAX_SCALE = 0.05;   // |b − 1| шегі
  var MAX_SHIFT = 30;     // нм: деректің шетіндегі ең үлкен түзету

  function mean(a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }

  // pairs: [{measured, reference}], range: [λmin, λmax] (міндетті емес)
  function fit(pairs, range) {
    if (!pairs || !pairs.length) throw new Error('Кемінде бір жұп қосыңыз.');
    var m = [], r = [];
    pairs.forEach(function (p) {
      if (!Number.isFinite(p.measured) || !Number.isFinite(p.reference) || !(p.reference > 0)) throw new Error('Жұптағы толқын ұзындығы жарамсыз.');
      m.push(p.measured); r.push(p.reference);
    });
    var mx = mean(m), my = mean(r), b = 1, linear = false;
    if (Math.max.apply(null, m) - Math.min.apply(null, m) >= MIN_SPREAD) {
      var sxx = 0, sxy = 0;
      m.forEach(function (v, i) { sxx += (v - mx) * (v - mx); sxy += (v - mx) * (r[i] - my); });
      b = sxy / sxx; linear = true;
    }
    var a = my - b * mx;
    if (Math.abs(b - 1) > MAX_SCALE) throw new Error('Жұптар бір-біріне қайшы (масштаб ' + b.toFixed(3) + '): сызықтар дұрыс сәйкестендірілгенін тексеріңіз.');
    var ends = range || [Math.min.apply(null, m), Math.max.apply(null, m)];
    var shift = Math.max(Math.abs(a + (b - 1) * ends[0]), Math.abs(a + (b - 1) * ends[1]));
    if (shift > MAX_SHIFT) throw new Error('Түзету тым үлкен (' + shift.toFixed(1) + ' нм): жұптарды тексеріңіз.');
    var residuals = m.map(function (v, i) { return r[i] - (a + b * v); });
    var lo = Math.min.apply(null, m), hi = Math.max.apply(null, m);
    return {
      a: a, b: b, linear: linear, residuals: residuals,
      shifts: ends.map(function (v) { return a + (b - 1) * v; }),
      extrapolated: linear && Math.max(lo - ends[0], ends[1] - hi) > hi - lo,
      rms: Math.sqrt(mean(residuals.map(function (e) { return e * e; })))
    };
  }

  function apply(wavelengths, cal) {
    return Array.from(wavelengths, function (w) { return cal.a + cal.b * w; });
  }

  return { fit: fit, apply: apply, MIN_SPREAD: MIN_SPREAD };
});
