'use strict';
const test = require('node:test');
const assert = require('node:assert');
const W = require('../js/wavecal.js');

test('One pair gives a pure shift', () => {
  const cal = W.fit([{ measured: 588.55, reference: 588.995 }]);
  assert.strictEqual(cal.b, 1);
  assert.ok(!cal.linear);
  assert.ok(Math.abs(W.apply([500], cal)[0] - 500.445) < 1e-9);
});

test('Spread pairs recover a linear correction exactly', () => {
  const a = -1.8, b = 1.004;
  const pairs = [404.66, 486.13, 589.0, 656.28].map(ref => ({ reference: ref, measured: (ref - a) / b }));
  const cal = W.fit(pairs, [200, 900]);
  assert.ok(cal.linear);
  assert.ok(Math.abs(cal.a - a) < 1e-8 && Math.abs(cal.b - b) < 1e-10, JSON.stringify(cal));
  assert.ok(cal.rms < 1e-9);
  assert.ok(!cal.extrapolated);
  assert.ok(Math.abs(cal.shifts[0] - (a + (b - 1) * 200)) < 1e-9);
});

test('A far spectrum edge is flagged as extrapolation', () => {
  const cal = W.fit([{ measured: 486, reference: 486.13 }, { measured: 656, reference: 656.28 }], [200, 900]);
  assert.ok(cal.linear && cal.extrapolated);
});

test('Pairs closer than the minimum spread do not set a scale', () => {
  const cal = W.fit([{ measured: 589.0, reference: 589.4 }, { measured: 589.6, reference: 590.2 }]);
  assert.strictEqual(cal.b, 1);
  assert.ok(Math.abs(cal.a - 0.5) < 1e-9);
  assert.ok(Math.abs(cal.rms - 0.1) < 1e-9);
});

test('Inconsistent or oversized corrections are rejected', () => {
  assert.throws(() => W.fit([]), /жұп/);
  assert.throws(() => W.fit([{ measured: 400, reference: 450 }, { measured: 600, reference: 589 }]), /масштаб/);
  assert.throws(() => W.fit([{ measured: 500, reference: 550 }]), /тым үлкен/);
  assert.throws(() => W.fit([{ measured: NaN, reference: 500 }]), /жарамсыз/);
});

const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('Saved corrections round-trip and refit on apply', () => {
  const st = memory(), a = -1.8, b = 1.004;
  const pairs = [404.66, 589.0].map(ref => ({ reference: ref, measured: (ref - a) / b }));
  W.save(st, '  CD спектрометрі ', pairs);
  const [p] = W.list(st);
  assert.strictEqual(p.name, 'CD спектрометрі');
  const cal = W.fit(p.pairs, [300, 800]);
  assert.ok(Math.abs(W.apply([(656.28 - a) / b], cal)[0] - 656.28) < 1e-8);
  assert.throws(() => W.save(st, 'CD спектрометрі', pairs), /бар/);
  W.save(st, 'Екінші', [pairs[0]]);
  assert.deepStrictEqual(W.remove(st, 'CD спектрометрі').map(x => x.name), ['Екінші']);
});

test('Saved corrections are validated on write and on read', () => {
  const st = memory();
  assert.throws(() => W.save(st, '', [{ measured: 500, reference: 500.2 }]), /атау/);
  assert.throws(() => W.save(st, 'x'.repeat(61), [{ measured: 500, reference: 500.2 }]), /атау/);
  assert.throws(() => W.save(st, 'бос', []), /жұп/);
  assert.throws(() => W.save(st, 'тым үлкен', [{ measured: 500, reference: 560 }]), /тым үлкен/);
  st.setItem('raspadatom.wavecal-profiles.v1', '[{"name":"бұзылған","pairs":[{"measured":"x","reference":1}]}]');
  assert.throws(() => W.list(st), /оқу мүмкін болмады/);
});
