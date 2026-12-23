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
  var STORAGE_KEY = 'raspadatom.wavecal-profiles.v1';
  var MAX_PAIRS = 40, MAX_NAME = 60, MAX_PROFILES = 50;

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

  // ---------- сақталатын түзетулер (бір спектрометрдің келесі файлдарына) ----------
  // Жұптар сақталады, түзету әр қолданыста қайта есептеледі: бұзылған мән fit() тексерулерінен өтпейді.
  function makeProfile(name, pairs) {
    name = typeof name === 'string' ? name.trim() : '';
    if (!name || name.length > MAX_NAME) throw new Error('Түзетуге 1–' + MAX_NAME + ' таңбалы атау беріңіз.');
    if (!Array.isArray(pairs) || pairs.length > MAX_PAIRS) throw new Error('Жұптар тізімі жарамсыз.');
    fit(pairs);
    return { name: name, pairs: pairs.map(function (p) { return { measured: p.measured, reference: p.reference }; }) };
  }

  function list(storage) {
    var raw, entries;
    try {
      raw = storage.getItem(STORAGE_KEY);
      entries = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(entries)) throw new Error('format');
      return entries.map(function (e) { return makeProfile(e.name, e.pairs); });
    } catch (error) {
      throw new Error('Сақталған түзетулерді браузер қоймасынан оқу мүмкін болмады.');
    }
  }

  function write(storage, profiles) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(profiles)); }
    catch (error) { throw new Error('Түзетуді браузер қоймасына жазу мүмкін болмады.'); }
    return profiles;
  }

  function save(storage, name, pairs) {
    var profile = makeProfile(name, pairs), profiles = list(storage);
    if (profiles.some(function (p) { return p.name === profile.name; })) throw new Error('Бұл атаумен түзету бар.');
    if (profiles.length >= MAX_PROFILES) throw new Error('Сақталған түзетулер тым көп: біреуін өшіріңіз.');
    profiles.push(profile);
    return write(storage, profiles);
  }

  function remove(storage, name) {
    return write(storage, list(storage).filter(function (p) { return p.name !== name; }));
  }

  return { fit: fit, apply: apply, makeProfile: makeProfile, list: list, save: save, remove: remove, MIN_SPREAD: MIN_SPREAD };
});
