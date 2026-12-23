/* Тест: синтетикалық спектрден элементті табу. Сұрақ таза функциямен құралады (rng берілсе, қайталанады).
   easy — бір элемент, көрінетін аймақ, аз шу; medium — кез келген элемент, толық аралық; hard — екі элементтің қоспасы. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./reference.js'));
  else { root.SL = root.SL || {}; root.SL.quiz = factory(root.SL.reference); }
})(typeof window !== 'undefined' ? window : globalThis, function (R) {
  'use strict';

  var LEVELS = {
    easy: { label: 'Жеңіл', points: 1, mix: 1, noise: [0.001, 0.004], T: [8000, 10000], range: [380, 780] },
    medium: { label: 'Орта', points: 2, mix: 1, noise: [0.005, 0.015], T: [6000, 11000], range: [200, 900] },
    hard: { label: 'Қиын', points: 3, mix: 2, noise: [0.01, 0.025], T: [6000, 12000], range: [200, 900] }
  };

  function pick(list, rng) { return list[Math.floor(rng() * list.length)]; }
  function between(range, rng) { return range[0] + rng() * (range[1] - range[0]); }
  function sample(list, n, rng) {
    var pool = list.slice(), out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return out;
  }
  function shuffle(list, rng) { return sample(list, list.length, rng); }
  function key(names) { return names.slice().sort().join('+'); }

  // Жеңіл деңгей үшін: T кезіндегі ең күшті сызығы көрінетін аймақта болатын элементтер
  function easyPool(species) {
    return species.filter(function (s) {
      var rel = R.relative(s, 9000);
      for (var i = 0; i < rel.length; i++) if (rel[i] === 1) return s.wl[i] >= 380 && s.wl[i] <= 780;
      return false;
    });
  }

  function options(truth, pool, rng) {
    var names = pool.map(function (s) { return s.name; });
    if (truth.length === 1) {
      return shuffle([truth].concat(sample(names.filter(function (n) { return n !== truth[0]; }), 3, rng).map(function (n) { return [n]; })), rng);
    }
    // қоспада жалған нұсқалардың екеуі бір элементі дұрыс болатындай: жай алып тастау әдісі жұмыс істемесін
    var others = names.filter(function (n) { return truth.indexOf(n) < 0; });
    var out = [truth], seen = {};
    seen[key(truth)] = true;
    var guard = 0;
    while (out.length < 4 && guard++ < 100) {
      var cand = out.length < 3 ? [truth[out.length - 1], pick(others, rng)] : sample(others, 2, rng);
      if (!seen[key(cand)]) { seen[key(cand)] = true; out.push(cand); }
    }
    return shuffle(out, rng);
  }

  function makeQuestion(species, level, rng) {
    var L = LEVELS[level] || LEVELS.easy;
    var pool = L === LEVELS.easy ? easyPool(species) : species;
    var chosen = sample(pool, L.mix, rng);
    var truth = chosen.map(function (s) { return s.name; });
    return {
      level: level, truth: truth, options: options(truth, pool, rng),
      sel: chosen.map(function (s, k) { return { name: s.name, conc: k ? 0.5 + 0.5 * rng() : 1 }; }),
      T: Math.round(between(L.T, rng) / 100) * 100, fwhm: 0.9 + rng() * 0.8, eta: rng(), noise: between(L.noise, rng),
      seed: 1 + Math.floor(rng() * 1e6), range: L.range.slice(), points: L.points
    };
  }

  function isCorrect(question, option) { return key(question.truth) === key(option); }

  // score: {points, asked, right, streak, best}
  function answer(score, question, option) {
    var ok = isCorrect(question, option), streak = ok ? score.streak + 1 : 0;
    return {
      points: score.points + (ok ? question.points : 0), asked: score.asked + 1, right: score.right + (ok ? 1 : 0),
      streak: streak, best: Math.max(score.best, streak)
    };
  }

  function emptyScore() { return { points: 0, asked: 0, right: 0, streak: 0, best: 0 }; }
  function readScore(storage) {
    try {
      var v = JSON.parse(storage.getItem('spectra-quiz') || 'null'), base = emptyScore();
      if (v) Object.keys(base).forEach(function (k) { if (Number.isFinite(v[k]) && v[k] >= 0) base[k] = v[k]; });
      return base;
    } catch (e) { return emptyScore(); }
  }

  return { LEVELS: LEVELS, easyPool: easyPool, makeQuestion: makeQuestion, isCorrect: isCorrect, answer: answer, emptyScore: emptyScore, readScore: readScore };
});
