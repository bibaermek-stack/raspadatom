'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const P = require('../js/physics.js');
const E = require('../js/explain.js');
const AI = require('../js/ai.js');
const D = require('../data/lines.js');
const model = new AI.Model(require('../data/model.js'));

const by = Object.fromEntries(D.species.map(s => [s.name, s]));
const clean = names => P.emissionClean(names.map(([name, conc]) => ({ sp: by[name], conc })), 9000, 1.2, 0.5, 0).clean;
const noisy = (c, noise, seed) => P.addNoise(c, { read: noise, shot: noise * 0.7, baseline: 0.0005 + noise * 0.5 }, seed);
const k = name => model.species.indexOf(name);

test('Occlusion removes a peak by a straight line and renormalises', () => {
  const x = new Float32Array(10);
  x.set([0.1, 0.1, 0.5, 1, 0.5, 0.3, 0.3, 0.3, 0.6, 0.1]);
  const y = E.occlude(x, [[1, 5]]);
  assert.ok(Math.abs(y[3] - (0.1 + 0.2 * 0.5) / 0.6) < 1e-6, 'interpolated, then divided by the new maximum 0.6');
  assert.equal(Math.max(...y), 1);
  assert.deepEqual(Array.from(E.occlude(x, [[1, 3], [2, 5]])), Array.from(y), 'overlapping ranges are merged');
});

test('Removing the 589 nm peak explains Na I but not Ca II', () => {
  const x = noisy(clean([['Na I', 1], ['Ca II', 0.6]]), 0.01, 3);
  const lines = E.speciesLines(by['Na I'], 9000);
  const na = E.finish(E.explainSteps(model, x, k('Na I'), { lines }));
  assert.ok(na.prob > 0.9, 'Na I found: ' + na.prob);
  assert.ok(Math.abs(na.rows[0].wl - 589.3) < 1.5, 'most important peak ' + na.rows[0].wl);
  assert.ok(na.rows[0].prob < 0.5, 'without it ' + na.rows[0].prob);
  const ca = E.finish(E.explainSteps(model, x, k('Ca II'), { lines: E.speciesLines(by['Ca II'], 9000) }));
  const without589 = ca.rows.find(r => Math.abs(r.wl - 589.3) < 1.5);
  assert.ok(without589.prob > 0.9, 'Ca II does not depend on the Na peak: ' + without589.prob);
  assert.ok(ca.together && ca.together.count >= 2 && ca.together.prob < ca.prob, 'all Ca II peaks together');
});

test('The probability range widens with more noise', () => {
  const c = clean([['Mg I', 1], ['Fe I', 0.3], ['H I', 0.2]]);
  const spread = noise => {
    const r = E.finish(E.sensitivitySteps(model, s => noisy(c, noise, 100 + s), 8));
    return r.logitMax.reduce((sum, v, i) => sum + v - r.logitMin[i], 0);
  };
  const low = spread(0.003), high = spread(0.04);
  assert.ok(high > 1.5 * low, low + ' vs ' + high);
});
