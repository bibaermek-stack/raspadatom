'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const D = require('../data/lines.js');
const M = require('../data/model.js');
const P = require('../js/physics.js');
const AI = require('../js/ai.js');
const LA = require('../js/lab-analysis.js');

const model = new AI.Model(M);
const byName = Object.fromEntries(D.species.map(s => [s.name, s]));
const grid = Array.from({ length: 2048 }, (_, i) => P.indexToWl(i));

function spectrum(sel, T = 9000, keep = () => true) {
  const r = P.emissionClean(sel.map(([name, conc]) => ({ sp: byName[name], conc })), T, 1.2, 0.5, 0);
  const wavelengths = grid.filter(keep);
  return { wavelengths, intensity: Array.from(r.clean).filter((_, i) => keep(grid[i])) };
}
const fake = names => ({ species: names, predict: () => ({ probs: names.map(() => 0.99), tempK: 9000 }) });

test('A wide-range spectrum goes to the lab model and its lines confirm the species', () => {
  const out = LA.assess(spectrum([['Fe I', 1], ['Ca II', 0.8]]), model, D.species);
  const supported = out.supported.map(c => c.name);
  assert.ok(supported.includes('Fe I') && supported.includes('Ca II'), supported.join());
  assert.ok(out.coverage > 0.99);
});

test('A camera-range spectrum is left to the camera model', () => {
  assert.equal(LA.assess(spectrum([['Na I', 1]], 9000, w => w >= 380 && w <= 780), model, D.species), null);
});

test('A candidate whose lines are missing is never confirmed', () => {
  const out = LA.assess(spectrum([['Na I', 1]]), fake(['Na I', 'Hg I']), D.species);
  assert.deepEqual(out.supported.map(c => c.name), ['Na I']);
  assert.deepEqual(out.uncertain.map(c => c.name), ['Hg I']);
  assert.ok(out.reasons.includes('unverified-candidates'));
});

test('Unmeasured gaps are reported and a zero signal stays unknown', () => {
  const wavelengths = grid.filter(w => !(w > 340 && w < 385));
  const out = LA.assess({ wavelengths, intensity: wavelengths.map(() => 0) }, model, D.species);
  assert.deepEqual(out.reasons, ['no-signal']);
  assert.equal(out.ranges.length, 2);
  assert.ok(Math.abs(out.ranges[0][1] - 340) < 1 && Math.abs(out.ranges[1][0] - 385) < 1, JSON.stringify(out.ranges));
});
