/* «Құралдар» бөлімінің есептеулері: бірліктер, сутегі сериялары, қара дене, Доплер.
   h, c, e, k — SI-дің дәл мәндері. R∞ мен mₚ/mₑ — CODATA 2022 (NIST). Ауа ↔ вакуум — Peck & Reeder (1972),
   NIST ASD мен spectra_ai/elements.py:vac_to_air қолданатын формула. Атомдық салмақтар — CIAAW
   (аралық берілген элементтерде IUPAC шартты мәні). Доплер ені — NIST Atomic Spectroscopy compendium, 40-теңдеу. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SL = root.SL || {}; root.SL.tools = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var H = 6.62607015e-34, C = 299792458, KB = 1.380649e-23, E = 1.602176634e-19;
  var HC_EV_NM = H * C / E * 1e9;
  var RINF = 10973731.568157, MP_ME = 1836.152673426;
  var RH = RINF / (1 + 1 / MP_ME);                 // сутегі үшін (ядро массасы ескерілген), м⁻¹
  var WIEN = 2.897771955e-3, SIGMA = 5.670374419e-8; // м·K; Вт·м⁻²·K⁻⁴
  var AIR_LO = 200, AIR_HI = 2000;                 // формула қолданылатын аралық (NIST ASD дәстүрі)

  var MASS = {
    H: 1.008, He: 4.002602, Li: 6.94, C: 12.011, N: 14.007, O: 15.999, Ne: 20.1797, Na: 22.98976928, Mg: 24.305,
    Al: 26.9815384, Si: 28.085, Ar: 39.95, K: 39.0983, Ca: 40.078, Ti: 47.867, Cr: 51.9961, Mn: 54.938043,
    Fe: 55.845, Ni: 58.6934, Cu: 63.546, Zn: 65.38, Kr: 83.798, Sr: 87.62, Cd: 112.414, Xe: 131.293,
    Ba: 137.327, Hg: 200.592
  };

  // ---------- ауа ↔ вакуум ----------
  function airIndex(vacNm) {
    var s2 = Math.pow(1e3 / vacNm, 2);             // σ², мкм⁻²
    return 1 + 1e-8 * (8060.51 + 2480990 / (132.274 - s2) + 17455.7 / (39.32957 - s2));
  }
  function vacToAir(vacNm) { return vacNm / airIndex(vacNm); }
  function airToVac(airNm) {
    var v = airNm;
    for (var i = 0; i < 4; i++) v = airNm * airIndex(v);   // n−1 ≈ 3·10⁻⁴: төрт қадам жеткілікті
    return v;
  }

  function region(vacNm) {
    if (vacNm < 10) return 'рентген';
    if (vacNm < 100) return 'шеткі УК';
    if (vacNm < 280) return 'УК-C';
    if (vacNm < 315) return 'УК-B';
    if (vacNm < 380) return 'УК-A';
    if (vacNm < 450) return 'көрінетін, күлгін';
    if (vacNm < 495) return 'көрінетін, көк';
    if (vacNm < 570) return 'көрінетін, жасыл';
    if (vacNm < 590) return 'көрінетін, сары';
    if (vacNm < 620) return 'көрінетін, қызғылт сары';
    if (vacNm < 780) return 'көрінетін, қызыл';
    if (vacNm < 1400) return 'жақын ИҚ';
    return 'ИҚ';
  }

  // kind: 'air' | 'vac' | 'ev' | 'thz' | 'cm' -> {vac, air|null, ev, thz, cm, region} немесе null
  function convert(kind, value) {
    var v = Number(value), vac;
    if (!(v > 0) || !isFinite(v)) return null;
    if (kind === 'vac') vac = v;
    else if (kind === 'air') { if (v < AIR_LO || v > AIR_HI) return null; vac = airToVac(v); }
    else if (kind === 'ev') vac = HC_EV_NM / v;
    else if (kind === 'thz') vac = C / (v * 1e12) * 1e9;
    else if (kind === 'cm') vac = 1e7 / v;
    else return null;
    var air = vacToAir(vac);
    return { vac: vac, air: vac >= AIR_LO && air <= AIR_HI ? air : null, ev: HC_EV_NM / vac, thz: C / (vac * 1e-9) / 1e12,
      cm: 1e7 / vac, region: region(vac) };
  }

  // ---------- сутегі ----------
  var SERIES = [
    { n1: 1, name: 'Лайман' }, { n1: 2, name: 'Бальмер' }, { n1: 3, name: 'Пашен' },
    { n1: 4, name: 'Брэкет' }, { n1: 5, name: 'Пфунд' }, { n1: 6, name: 'Хэмфри' }
  ];
  function rydberg(n1, n2) { return 1e9 / (RH * (1 / (n1 * n1) - 1 / (n2 * n2))); }   // вакуумдағы λ, нм
  function seriesLimit(n1) { return 1e9 * n1 * n1 / RH; }
  function series(n1, count) {
    var out = [];
    for (var n2 = n1 + 1; n2 <= n1 + count; n2++) {
      var vac = rydberg(n1, n2);
      out.push({ n1: n1, n2: n2, vac: vac, air: vac >= AIR_LO && vac <= AIR_HI ? vacToAir(vac) : null, ev: HC_EV_NM / vac });
    }
    return out;
  }

  // ---------- қара дене ----------
  // Спектрлік энергетикалық жарықтық B_λ, Вт·ср⁻¹·м⁻³
  function planck(wlNm, T) {
    var l = wlNm * 1e-9;
    return 2 * H * C * C / Math.pow(l, 5) / Math.expm1(H * C / (l * KB * T));
  }
  function wienPeak(T) { return WIEN / T * 1e9; }
  function exitance(T) { return SIGMA * Math.pow(T, 4); }
  // π∫B dλ [lo, hi] нм аралығында (ln λ бойынша Симпсон)
  function bandExitance(T, lo, hi, intervals) {
    var n = intervals || 400;
    if (n % 2) n++;
    var a = Math.log(lo), h = (Math.log(hi) - a) / n, sum = 0;
    for (var i = 0; i <= n; i++) {
      var w = Math.exp(a + i * h), f = planck(w, T) * w * 1e-9;   // dλ = λ d(ln λ)
      sum += f * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2);
    }
    return Math.PI * sum * h / 3;
  }
  function visibleFraction(T) { return bandExitance(T, 380, 780, 200) / exitance(T); }

  // ---------- Доплер ----------
  var DOPPLER = 7.16e-7;
  function dopplerFWHM(wlNm, T, massU) { return DOPPLER * wlNm * Math.sqrt(T / massU); }
  // релятивистік; оң жылдамдық — алыстау (қызылға ығысу), м/с
  function velocity(observedNm, restNm) {
    var r2 = Math.pow(observedNm / restNm, 2);
    return C * (r2 - 1) / (r2 + 1);
  }
  function shifted(velocityMs, restNm) {
    var b = velocityMs / C;
    return restNm * Math.sqrt((1 + b) / (1 - b));
  }

  return { H: H, C: C, KB: KB, E: E, HC_EV_NM: HC_EV_NM, RINF: RINF, RH: RH, WIEN: WIEN, SIGMA: SIGMA, MASS: MASS,
    airIndex: airIndex, vacToAir: vacToAir, airToVac: airToVac, region: region, convert: convert,
    SERIES: SERIES, rydberg: rydberg, seriesLimit: seriesLimit, series: series,
    planck: planck, wienPeak: wienPeak, exitance: exitance, bandExitance: bandExitance, visibleFraction: visibleFraction,
    DOPPLER: DOPPLER, dopplerFWHM: dopplerFWHM, velocity: velocity, shifted: shifted };
});
