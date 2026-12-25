/* Өлшеулерге амалдар.  node --test web/tests/ops.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../js/spectrum-ops.js');

const rec = (wavelengths, intensity) => ({ wavelengths, intensity });
const close = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-12, `${i}: ${v} vs ${b[i]}`));

test('B толқыны A торына интерполяцияланады, ортақ аралық қана қалады', () => {
  const a = rec([400, 401, 402, 403, 404], [1, 2, 3, 4, 5]);
  const b = rec([400.5, 402.5], [10, 30]);   // 401 → 15, 402 → 25
  const d = O.combine('sub', [a, b]);
  assert.deepEqual(d.wavelengths, [401, 402]);
  close(d.intensity, [2 - 15, 3 - 25]);
  assert.equal(d.skipped, 3);
});

test('Қатынас: бөлгіш тым аз болса нүкте өткізіледі', () => {
  const d = O.combine('div', [rec([1, 2, 3, 4], [2, 4, 6, 8]), rec([1, 2, 3, 4], [1, 0, 2, 100])]);
  assert.deepEqual(d.wavelengths, [1, 3, 4]);   // 2 нм: B = 0
  close(d.intensity, [2, 3, 0.08]);
  assert.equal(d.skipped, 1);
});

test('Орташа бірнеше өлшемнен; нормалау әрқайсысын өз максимумына бөледі', () => {
  const list = [rec([1, 2, 3], [1, 2, 4]), rec([1, 2, 3], [2, 4, 8]), rec([1, 2, 3], [3, 0, 3])];
  close(O.combine('avg', list).intensity, [2, 2, 5]);
  close(O.combine('avg', list.slice(0, 2), { normalize: true }).intensity, [0.25, 0.5, 1]);
});

test('Қате кірістер түсінікті хабар береді', () => {
  const a = rec([1, 2, 3], [1, 1, 1]);
  assert.throws(() => O.combine('avg', [a]), /кемінде екі/);
  assert.throws(() => O.combine('sub', [a, a, a]), /екі өлшемге ғана/);
  assert.throws(() => O.combine('sub', [a, rec([10, 11], [1, 1])]), /ортақ аралығы жоқ/);
  assert.throws(() => O.combine('div', [a, rec([1, 2, 3], [0, 0, 0])]), /ортақ аралығы жоқ/);
});

test('Нәтиже атауы 120 таңбадан аспайды', () => {
  assert.equal(O.title('sub', ['а', 'б']), 'а − б');
  assert.equal(O.title('div', ['а', 'б']), 'а / б');
  const long = O.title('avg', Array.from({ length: 40 }, (_, i) => 'өлшем ' + i));
  assert.equal(long.length, 120);
  assert.ok(long.startsWith('Орташа (40): '));
});
