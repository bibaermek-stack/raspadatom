'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const D = require('../data/lines.js');
const P = require('../js/physics.js');
const LA = require('../js/lab-analysis.js');
const BZ = require('../js/boltzmann.js');

const byName = Object.fromEntries(D.species.map(s => [s.name, s]));
const grid = Array.from({ length: 2048 }, (_, i) => P.indexToWl(i));

function analyse(names, T, context = []) {
  const r = P.emissionClean(names.map(name => ({ sp: byName[name], conc: 1 })), T, 1.2, 0.5, 0);
  const g = LA.toLabGrid(grid, Array.from(r.clean));
  const peaks = LA.findPeaks(g.x, 0.005, 0.003);
  return BZ.analyse(g, peaks, names.map(n => byName[n]), context.map(n => byName[n]), 10000);
}

test('Temperature of a clean synthetic spectrum is recovered from its Boltzmann plot', () => {
  for (const T of [7000, 11000]) {
    for (const name of ['Fe I', 'Ne I', 'Ba I', 'Cr I']) {
      const out = analyse([name], T);
      const s = out.species[0];
      assert.equal(s.reason, null, `${name} ${T}: ${s.reason}`);
      assert.ok(Math.abs(s.T - T) < 0.08 * T, `${name} ${T}: ${s.T}`);
      assert.ok(s.points.length >= BZ.MIN_POINTS && s.r2 > 0.9);
      assert.ok(Math.abs(out.T - T) < 0.08 * T);
    }
  }
});

test('Every plotted line has a measured transition rate and a detected peak', () => {
  const s = analyse(['Fe I', 'Ca II'], 9000).species[0];
  const fe = byName['Fe I'];
  for (const p of s.points) {
    const i = fe.wl.findIndex(w => w === p.wl);
    assert.ok(i >= 0 && fe.aki[i] > 0, `line ${p.wl}`);
    assert.ok(p.I > 0);
  }
  const ek = s.points.map(p => p.ek);
  assert.deepEqual(ek, ek.slice().sort((a, b) => a - b));
});

test('A species with too few lines gives no temperature', () => {
  const out = analyse(['Na I'], 7000);
  assert.equal(out.species[0].reason, 'few-lines');
  assert.equal(out.species[0].T, null);
  assert.equal(out.T, null);
});

test('A featureless spectrum gives no temperature', () => {
  const rng = P.mulberry32(5), gauss = P.gaussSource(rng);
  const g = LA.toLabGrid(grid, grid.map(() => 1 + 0.02 * gauss()));
  const out = BZ.analyse(g, LA.findPeaks(g.x, 0.005, 0.003), [byName['Fe I']], [], 9000);
  assert.equal(out.T, null);
});
