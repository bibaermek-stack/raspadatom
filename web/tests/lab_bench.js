/* CSV талдау жолының сапасы: модель болжамы мен NIST сызықтарымен расталғаны (web/js/lab-analysis.js).
   node web/tests/lab_bench.js [N] [KMAX] [gaps]  ->  JSON
   gaps — SuperCam-ға ұқсас саңылаулар: 340–385 және 465–535 нм нүктелері файлда жоқ. */
'use strict';
const D = require('../data/lines.js');
const M = require('../data/model.js');
const P = require('../js/physics.js');
const AI = require('../js/ai.js');
const LA = require('../js/lab-analysis.js');

const N = +process.argv[2] || 200, KMAX = +process.argv[3] || 3, GAPS = process.argv[4] === 'gaps';
const rng = P.mulberry32(20261223), gauss = P.gaussSource(rng);
const U = (a, b) => a + (b - a) * rng();
const model = new AI.Model(M);
const names = model.species, byName = Object.fromEntries(D.species.map(s => [s.name, s]));
const grid = Array.from({ length: 2048 }, (_, i) => P.indexToWl(i));
const keep = grid.map(w => !GAPS || !((w > 340 && w < 385) || (w > 465 && w < 535)));

const count = () => ({ tp: 0, fp: 0, fn: 0 });
const model05 = count(), confirmed = count();
function add(c, predicted, truth) {
  names.forEach((nm, j) => {
    const p = predicted.has(j), t = truth.includes(j);
    if (p && t) c.tp++; else if (p) c.fp++; else if (t) c.fn++;
  });
}
const prf = c => {
  const precision = c.tp / Math.max(c.tp + c.fp, 1), recall = c.tp / Math.max(c.tp + c.fn, 1);
  return { precision, recall, f1: 2 * precision * recall / Math.max(precision + recall, 1e-9) };
};

for (let n = 0; n < N; n++) {
  const k = 1 + Math.floor(rng() * KMAX), chosen = [];
  while (chosen.length < k) { const j = Math.floor(rng() * names.length); if (!chosen.includes(j)) chosen.push(j); }
  const sel = chosen.map(j => ({ sp: byName[names[j]], conc: Math.pow(10, U(-1, 0)) }));
  const r = P.emissionClean(sel, U(P.T_MIN, P.T_MAX), U(0.6, 3.0), rng(), gauss() * 0.3);
  const spec = P.addNoise(r.clean, { read: U(0.002, 0.03), shot: U(0, 0.02), baseline: 0.02 }, 1 + Math.floor(rng() * 1e9));
  const wavelengths = grid.filter((_, i) => keep[i]), intensity = Array.from(spec).filter((_, i) => keep[i]);
  const out = LA.assess({ wavelengths, intensity }, model, D.species);
  add(model05, new Set(out.supported.concat(out.uncertain).map(c => c.index)), chosen);
  add(confirmed, new Set(out.supported.map(c => c.index)), chosen);
}
console.log(JSON.stringify({ n: N, kmax: KMAX, gaps: GAPS, candidates: prf(model05), supported: prf(confirmed) }));
