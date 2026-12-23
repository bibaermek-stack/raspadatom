/* Больцман графигінен алынған температураның дәлдігі, T белгілі синтетикалық спектрлерде (lab_bench.js-тегідей).
   node web/tests/boltzmann_bench.js [N] [KMAX]  ->  JSON: қолжетімділік, T қатесі, модель T-сымен салыстыру */
'use strict';
const D = require('../data/lines.js');
const M = require('../data/model.js');
const P = require('../js/physics.js');
const AI = require('../js/ai.js');
const LA = require('../js/lab-analysis.js');
const BZ = require('../js/boltzmann.js');

const N = +process.argv[2] || 200, KMAX = +process.argv[3] || 3;
const rng = P.mulberry32(314159), gauss = P.gaussSource(rng);
const U = (a, b) => a + (b - a) * rng();
const model = new AI.Model(M);
const names = model.species, byName = Object.fromEntries(D.species.map(s => [s.name, s]));
const grid = Array.from({ length: 2048 }, (_, i) => P.indexToWl(i));
const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? Math.round(s[s.length >> 1]) : null; };

const errors = [], modelErrors = [];
for (let n = 0; n < N; n++) {
  const k = 1 + Math.floor(rng() * KMAX), chosen = [];
  while (chosen.length < k) { const j = Math.floor(rng() * names.length); if (!chosen.includes(j)) chosen.push(j); }
  const T = U(P.T_MIN, P.T_MAX);
  const sel = chosen.map(j => ({ sp: byName[names[j]], conc: Math.pow(10, U(-1, 0)) }));
  const r = P.emissionClean(sel, T, U(0.6, 3.0), rng(), gauss() * 0.3);
  const spec = P.addNoise(r.clean, { read: U(0.002, 0.03), shot: U(0, 0.02), baseline: 0.02 }, 1 + Math.floor(rng() * 1e9));
  const out = LA.assess({ wavelengths: grid, intensity: Array.from(spec) }, model, D.species);
  const pick = list => list.map(c => byName[c.name]);
  const bz = BZ.analyse(out.grid, out.peaks, pick(out.supported), pick(out.uncertain), out.tempK);
  if (bz.T !== null) { errors.push(Math.abs(bz.T - T)); modelErrors.push(Math.abs(out.tempK - T)); }
}
console.log(JSON.stringify({
  n: N, kmax: KMAX, available: errors.length / N,
  boltzmann: { medianAbsError: median(errors), over2000K: errors.filter(e => e > 2000).length / Math.max(errors.length, 1) },
  modelSameSpectra: { medianAbsError: median(modelErrors), over2000K: modelErrors.filter(e => e > 2000).length / Math.max(modelErrors.length, 1) }
}));
