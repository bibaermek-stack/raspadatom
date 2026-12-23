/* Спектрдің көрінетін түсі (CIE 1931 2° бақылаушысы).
   x̄, ȳ, z̄ — Wyman, Sloan, Shirley, «Simple Analytic Approximations to the CIE XYZ Color Matching Functions»,
   JCGT 2(2), 2013, Listing 1 (көпбөлікті Гаусс жуықтауы). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SL = root.SL || {}; root.SL.color = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var VIS_LO = 380, VIS_HI = 780;
  var WHITE = { x: 0.3127, y: 0.3290 };          // D65

  function lobe(w, mu, below, above) { var t = (w - mu) * (w < mu ? below : above); return Math.exp(-0.5 * t * t); }
  function cmf(w) {
    var x = 0.362 * lobe(w, 442.0, 0.0624, 0.0374) + 1.056 * lobe(w, 599.8, 0.0264, 0.0323) - 0.065 * lobe(w, 501.1, 0.0490, 0.0382);
    var y = 0.821 * lobe(w, 568.8, 0.0213, 0.0247) + 0.286 * lobe(w, 530.9, 0.0613, 0.0322);
    var z = 1.217 * lobe(w, 437.0, 0.0845, 0.0278) + 0.681 * lobe(w, 459.0, 0.0385, 0.0725);
    // Жуықтау спектрдің шетінде қатынасты бұзады (мыс. 700 нм-де x, y ≈ 0.57, 0.43 болып шығады),
    // сондықтан онда CIE 1931 кестелік түстілігі қолданылады: ұзын шетте (0.726, 0.274), қысқада (0.173, 0.005).
    if (w > 645) return [x, x * 0.3774, 0];
    if (w < 420) return [z * 0.210, z * 0.0061, z];
    return [x, y, z];
  }

  // spec[i] — λ = lo + i·dx нүктесіндегі қуат. Тек 380–780 нм бөлігі есепке алынады.
  function xyz(spec, lo, dx) {
    var X = 0, Y = 0, Z = 0;
    for (var i = 0; i < spec.length; i++) {
      var w = lo + i * dx;
      if (w < VIS_LO || w > VIS_HI || !(spec[i] > 0)) continue;
      var c = cmf(w);
      X += spec[i] * c[0] * dx; Y += spec[i] * c[1] * dx; Z += spec[i] * c[2] * dx;
    }
    return [X, Y, Z];
  }
  function toXY(v) { var s = v[0] + v[1] + v[2]; return s > 0 ? { x: v[0] / s, y: v[1] / s } : null; }

  function gamma(c) { return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
  // XYZ -> экранда көрсетуге болатын sRGB (0..1). Жарықтық ең үлкен арна = 1 болатындай келтіріледі;
  // экран гаммасынан тыс түс ақ қосып қанықсыздандырылады (басым толқын ұзындығы сақталады).
  function toSRGB(v) {
    var X = v[0], Y = v[1], Z = v[2];
    var rgb = [
      3.2406 * X - 1.5372 * Y - 0.4986 * Z,
      -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
      0.0557 * X - 0.2040 * Y + 1.0570 * Z
    ];
    var low = Math.min(rgb[0], rgb[1], rgb[2]);
    if (low < 0) rgb = rgb.map(function (c) { return c - low; });
    var high = Math.max(rgb[0], rgb[1], rgb[2]);
    if (!(high > 0)) return [0, 0, 0];
    return rgb.map(function (c) { return gamma(c / high); });
  }

  var LOCUS = (function () {
    var out = [];
    for (var w = VIS_LO; w <= 700; w += 1) {
      var c = cmf(w), s = c[0] + c[1] + c[2];
      out.push({ wl: w, x: c[0] / s, y: c[1] / s });
    }
    return out;
  })();

  // ақ нүктеден (dx, dy) бағытымен шыққан сәуленің [a, b] кесіндісімен қиылысуы: {t, u} немесе null
  function hit(dx, dy, a, b) {
    var ex = b.x - a.x, ey = b.y - a.y, den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) return null;
    var ax = a.x - WHITE.x, ay = a.y - WHITE.y;
    var t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
    return t > 0 && u >= 0 && u <= 1 ? { t: t, u: u } : null;
  }
  function cast(dx, dy) {
    var best = null;
    for (var i = 1; i < LOCUS.length; i++) {
      var h = hit(dx, dy, LOCUS[i - 1], LOCUS[i]);
      if (h && (!best || h.t > best.t)) best = { t: h.t, wl: LOCUS[i - 1].wl + h.u * (LOCUS[i].wl - LOCUS[i - 1].wl) };
    }
    if (best) return best;
    var p = hit(dx, dy, LOCUS[LOCUS.length - 1], LOCUS[0]);      // күлгін сызық
    return p ? { t: p.t, purple: true } : null;
  }
  // {wl, purity, purple}: purple болса wl — қосымша (complementary) толқын ұзындығы. Ақ түсте null.
  function dominant(xy) {
    var dx = xy.x - WHITE.x, dy = xy.y - WHITE.y;
    if (Math.hypot(dx, dy) < 0.005) return null;
    var h = cast(dx, dy);
    if (!h) return null;
    var purity = Math.min(1, 1 / h.t);
    if (!h.purple) return { wl: h.wl, purity: purity, purple: false };
    var back = cast(-dx, -dy);
    return back && !back.purple ? { wl: back.wl, purity: purity, purple: true } : null;
  }

  function css(rgb) { return 'rgb(' + rgb.map(function (c) { return Math.round(c * 255); }).join(',') + ')'; }

  // spec -> түстің толық сипаттамасы; көрінетін жарық жоқ болса null
  function describe(spec, lo, dx) {
    var v = xyz(spec, lo, dx), xy = toXY(v);
    var total = 0; for (var i = 0; i < spec.length; i++) total += spec[i] > 0 ? spec[i] * dx : 0;
    if (!xy || !(v[1] > 1e-4 * total)) return null;
    var rgb = toSRGB(v);
    return { XYZ: v, x: xy.x, y: xy.y, rgb: rgb, css: css(rgb), dominant: dominant(xy) };
  }

  return { VIS_LO: VIS_LO, VIS_HI: VIS_HI, WHITE: WHITE, LOCUS: LOCUS, cmf: cmf, xyz: xyz, toXY: toXY, toSRGB: toSRGB, dominant: dominant, describe: describe, css: css };
});
