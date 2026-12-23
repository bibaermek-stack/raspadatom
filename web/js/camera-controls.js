/* Тікелей камераның экспозициясын, фокусын және ақ түс балансын бекіту (DOM-сыз бөлік).
 * Атаулар W3C «MediaStream Image Capture» бойынша: exposureMode, focusMode, whiteBalanceMode = "manual" | "continuous" | ...,
 * exposureTime 100 мкс бірлігімен. Тек track.getCapabilities() көрсеткен мүмкіндіктер қолданылады,
 * ал нәтиже getSettings() арқылы тексеріледі: advanced шектеулерді браузер үнсіз елемеуі мүмкін. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SL = root.SL || {}).camControls = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var FEATURES = [
    { key: 'exposureMode', title: 'экспозиция', value: 'exposureTime' },
    { key: 'focusMode', title: 'фокус', value: 'focusDistance' },
    { key: 'whiteBalanceMode', title: 'ақ түс балансы', value: 'colorTemperature' }
  ];

  function supports(caps, key, mode) {
    return Boolean(caps && Array.isArray(caps[key]) && caps[key].indexOf(mode) >= 0);
  }
  function validRange(r) {
    return Boolean(r && Number.isFinite(r.min) && Number.isFinite(r.max) && r.max >= r.min);
  }
  // мәнді камера рұқсат еткен аралық пен қадамға келтіру (әйтпесе OverconstrainedError)
  function clampStep(v, r) {
    v = Math.min(r.max, Math.max(r.min, v));
    if (r.step > 0) v = r.min + Math.round((v - r.min) / r.step) * r.step;
    return Math.min(r.max, Math.max(r.min, v));
  }

  function lockable(caps) {
    return FEATURES.filter(function (f) { return supports(caps, f.key, 'manual'); });
  }

  // қазіргі (автоматты таңдалған) мәндерді қолмен режимде ұстап қалу
  function lockSet(caps, settings) {
    var set = {};
    lockable(caps).forEach(function (f) {
      set[f.key] = 'manual';
      var r = caps[f.value], v = settings ? settings[f.value] : undefined;
      if (validRange(r) && Number.isFinite(v) && v > 0) set[f.value] = clampStep(v, r);
    });
    return set;
  }

  function unlockSet(caps) {
    var set = {};
    FEATURES.forEach(function (f) { if (supports(caps, f.key, 'continuous')) set[f.key] = 'continuous'; });
    return set;
  }

  // mode — сұралған режим; failed-тегілер оған өтпеген (құрылғы үнсіз елемеуі мүмкін)
  function check(settings, features, mode) {
    var done = [], failed = [];
    features.forEach(function (f) { (settings && settings[f.key] === (mode || 'manual') ? done : failed).push(f.title); });
    return { locked: done, failed: failed };
  }

  // ұстау уақытының аралығы (болса): жүгірткі үшін
  function exposureRange(caps) {
    var r = caps && caps.exposureTime;
    return supports(caps, 'exposureMode', 'manual') && validRange(r) && r.max > r.min ? { min: r.min, max: r.max, step: r.step || 0 } : null;
  }
  // жүгірткі орны 0…1 ↔ уақыт: ауқым кең болғандықтан логарифмдік
  function fromSlider(pos, r) {
    var p = Math.min(1, Math.max(0, pos));
    return clampStep(r.min > 0 ? r.min * Math.pow(r.max / r.min, p) : r.min + p * (r.max - r.min), r);
  }
  function toSlider(v, r) {
    v = Math.min(r.max, Math.max(r.min, v));
    return r.min > 0 ? Math.log(v / r.min) / Math.log(r.max / r.min) : (v - r.min) / (r.max - r.min);
  }
  function milliseconds(exposureTime) { return exposureTime / 10; }

  return {
    lockable: lockable, lockSet: lockSet, unlockSet: unlockSet, check: check, clampStep: clampStep,
    exposureRange: exposureRange, fromSlider: fromSlider, toSlider: toSlider, milliseconds: milliseconds
  };
});
