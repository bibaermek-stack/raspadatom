/* NNLS шешушісі мен шаблонмен ыдырату.  node --test web/tests/nnls.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../js/nnls.js');
const P = require('../js/physics.js');
const D = require('../data/lines.js');

const byName = Object.fromEntries(D.species.map(s => [s.name, s]));

test('NNLS: теріс шешім болатын есепте шектеу қосылады', () => {
  // A = [[1,0],[1,1]], b = [1,0]: шектеусіз x = (1, −1), шектеумен (0,5; 0)
  const x = N.fnnls(Float64Array.from([2, 1, 1, 1]), Float64Array.from([1, 0]), 2);
  assert.ok(Math.abs(x[0] - 0.5) < 1e-12 && x[1] === 0, String(x));
});

test('NNLS: қоспадағы түрлерді табады, концентрация ретін сақтайды', () => {
  // әр түрдің max = 1 спектрі берілген коэффициентпен қосылады
  const y = new Float64Array(P.N);
  [['Na I', 1], ['Fe I', 0.6], ['Ca II', 0.4]].forEach(([name, amount]) => {
    const one = P.emissionClean([{ sp: byName[name], conc: 1 }], 8000, 1.6, 0, 0).clean;
    for (let i = 0; i < P.N; i++) y[i] += amount * one[i];
  });
  const r = N.decompose(y, null, D.species);
  assert.equal(r.T, 8000);
  assert.equal(r.fwhm, 1.6);
  assert.deepEqual(r.found.filter(e => e.coef >= 0.05).map(e => e.name), ['Na I', 'Fe I', 'Ca II']);
  const coef = Object.fromEntries(r.found.map(e => [e.name, e.coef]));
  assert.ok(Math.abs(coef['Fe I'] / coef['Na I'] - 0.6) < 0.01, 'Fe/Na ' + coef['Fe I'] / coef['Na I']);
  assert.ok(Math.abs(coef['Ca II'] / coef['Na I'] - 0.4) < 0.01, 'Ca/Na ' + coef['Ca II'] / coef['Na I']);
  assert.ok(r.residual < 0.01, 'қалдық ' + r.residual);
  assert.ok(Math.abs(r.found.reduce((s, e) => s + e.share, 0) - 1) < 1e-9);
  assert.equal(r.model.length, P.N);
});

test('NNLS: өлшенбеген нүктелер есепке кірмейді, аз дерек — null', () => {
  const y = P.emissionClean([{ sp: byName['He I'], conc: 1 }], 10000, 1.0, 0, 0).clean;
  const measured = new Uint8Array(P.N).fill(1);
  for (let i = 0; i < P.N; i++) if (P.indexToWl(i) > 600) measured[i] = 0;
  const r = N.decompose(y, measured, D.species);
  assert.equal(r.found[0].name, 'He I');
  assert.ok(Number.isNaN(r.model[Math.round(P.wlToIndex(650))]));
  assert.ok(Number.isFinite(r.model[Math.round(P.wlToIndex(500))]));
  assert.equal(N.decompose(y, new Uint8Array(P.N), D.species), null);
});
