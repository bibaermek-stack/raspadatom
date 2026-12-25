'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const L = require('../js/labwork.js');
const ABS = require('../js/absorbance.js');
const D = require('../data/lines.js');

const VARIANTS = Array.from({ length: 60 }, (_, i) => i + 1).concat([500, 999]);

function right(step) {
  if (step.type === 'choice') return String(step.answer);
  if (step.type === 'pair') return step.answer.slice().reverse();   // реті маңызды емес
  if (step.type === 'series') return step.items.map(i => i.answer.toPrecision(6).replace('.', ','));
  return String(step.answer).replace('.', ',');
}
function wrong(step) {
  if (step.type === 'choice') return String((step.answer + 1) % step.options.length);
  if (step.type === 'pair') return [step.answer[0], step.options.map(o => o.value).find(v => !step.answer.includes(v))];
  if (step.type === 'series') return step.items.map(i => String(i.answer + 3 * (i.tol ?? i.rel * Math.abs(i.answer))));
  const tol = step.tol ?? step.rel * Math.abs(step.answer);
  return String(Math.max(...(step.accept || [step.answer])) + 3 * tol);
}
const step = (lab, id) => lab.steps.find(s => s.id === id);
const ok = (lab, id, value, msg) => assert.ok(L.check(step(lab, id), value).ok, `${lab.id} v${lab.variant} ${id} ${msg || ''} ${value}`);

test('Every variant accepts the right answers and rejects wrong or empty ones', () => {
  for (const { id } of L.LABS) {
    for (const v of VARIANTS) {
      const lab = L.build(id, v);
      for (const s of lab.steps) {
        assert.ok(L.check(s, right(s)).ok, `${id} v${v} ${s.id} right`);
        assert.ok(!L.check(s, wrong(s)).ok, `${id} v${v} ${s.id} wrong`);
        assert.ok(!L.check(s, s.type === 'pair' ? ['', ''] : s.type === 'series' ? [] : '').ok, `${id} v${v} ${s.id} empty`);
      }
      assert.deepEqual(L.score(lab, {}), { correct: 0, total: lab.steps.length });
      const record = { steps: Object.fromEntries(lab.steps.map(s => [s.id, { ok: true }])) };
      assert.equal(L.score(lab, record).correct, lab.steps.length);
    }
  }
});

test('Variants are reproducible and differ from each other', () => {
  const a = L.build('balmer', 7), b = L.build('balmer', 7), c = L.build('balmer', 8);
  assert.deepEqual(a.steps.map(s => s.answer), b.steps.map(s => s.answer));
  assert.deepEqual(Array.from(a.spectrum.y), Array.from(b.spectrum.y));
  assert.notEqual(step(a, 'delta').answer, step(c, 'delta').answer);
  const pairs = new Set(VARIANTS.slice(0, 21).map(v => step(L.build('lamp', v), 'pair').answer.slice().sort().join()));
  assert.equal(pairs.size, 21);
  assert.equal(L.build('beer', 'abc').variant, 1);
  assert.equal(L.build('beer', 1000).variant, 1);
});

test('Balmer: values read from the graph pass, uncalibrated ones do not', () => {
  for (const v of VARIANTS) {
    const lab = L.build('balmer', v), y = lab.spectrum.y;
    const ref = L.peakAt(y, 546, 3).wl, delta = ref - 546.074;
    ok(lab, 'ref', ref.toFixed(2));
    ok(lab, 'delta', delta.toFixed(2));
    const R = [], raw = [];
    for (const [id, n, air] of [['h3', 3, 656.279], ['h4', 4, 486.135], ['h5', 5, 434.047]]) {
      const read = L.peakAt(y, air + delta, 2).wl;
      ok(lab, id, (read - delta).toFixed(2), 'graph');
      const f = 1 / 4 - 1 / (n * n);
      R.push(1 / ((read - delta) * 1e-9 * f));
      raw.push(1 / (read * 1e-9 * f));
    }
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length / 1e7;
    ok(lab, 'r', mean(R).toFixed(4));
    assert.ok(!L.check(step(lab, 'r'), mean(raw).toFixed(4)).ok, `v${v}: калибрлеусіз R өтпеуі керек`);
  }
});

test('Lamp: the tallest peak and both elements are visible in the spectrum', () => {
  for (const v of VARIANTS) {
    const lab = L.build('lamp', v), y = lab.spectrum.y;
    let top = 0;
    for (let i = 0; i < y.length; i++) if (y[i] > y[top]) top = i;
    ok(lab, 'top', L.peakAt(y, 200 + top * 700 / 2047, 0.5).wl.toFixed(1));
    for (const sym of step(lab, 'pair').answer) {
      const sp = D.species.find(s => s.name === sym + ' I');
      const seen = sp.wl.filter(w => w >= 380 && w <= 800 && (L.peakAt(y, w, 0.6) || { height: 0 }).height >= 0.1);
      assert.ok(seen.length >= 1, `v${v}: ${sym} сызығы көрінбейді`);
    }
  }
});

test('Boltzmann: peak heights from the graph give the temperature', () => {
  for (const v of VARIANTS) {
    const lab = L.build('boltzmann', v), y = lab.spectrum.y;
    const heights = lab.lines.map(l => L.peakAt(y, l.wl, 1).height);
    ok(lab, 'heights', heights.map(h => h.toFixed(3)));
    const fit = L.boltzmannFit(lab.lines, heights);
    ok(lab, 't', String(Math.round(fit.T)), `(шын T = ${lab.temperature})`);
    assert.ok(fit.r2 > 0.98, `v${v}: R² ${fit.r2}`);
  }
});

test('Beer–Lambert: the answers follow from the table of intensities', () => {
  for (const v of VARIANTS) {
    const lab = L.build('beer', v), rows = lab.table.rows.map(r => Number(r[2]));
    const [i0, dark, ...readings] = rows, unknown = readings.pop();
    const A = i => -Math.log10((i - dark) / (i0 - dark));
    ok(lab, 'a', readings.map(i => A(i).toFixed(3)));
    const fit = ABS.linearFit(lab.concentrations, readings.map(i => Number(A(i).toFixed(3))));
    ok(lab, 'k', fit.k.toPrecision(3));
    const ax = Number(A(unknown).toFixed(3));
    ok(lab, 'ax', String(ax));
    ok(lab, 'cx', ((ax - fit.b) / fit.k).toFixed(1));
    const truth = step(lab, 'cx').answer;
    assert.ok(truth > 5 && truth < 40, `v${v}: концентрация калибрлеу аралығында ${truth}`);
  }
});

test('The line table carries the NIST values used by the graph', () => {
  const lab = L.build('boltzmann', 3);
  assert.equal(lab.table.rows.length, lab.lines.length);
  assert.equal(lab.table.rows[3][1], '7.76·10⁸');
});

test('Numbers accept a decimal comma and reject text', () => {
  assert.equal(L.parseNumber(' 656,28 '), 656.28);
  assert.equal(L.parseNumber('−0,93'), -0.93);
  assert.equal(L.parseNumber('1e3'), 1000);
  for (const bad of ['', 'abc', '1,2,3', '5 нм', null, undefined]) assert.ok(Number.isNaN(L.parseNumber(bad)), String(bad));
});
