'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const D = require('../data/lines.js');
const P = require('../js/physics.js');
const Q = require('../js/quiz.js');

test('Every question offers four distinct options including the right one', () => {
  const rng = P.mulberry32(7);
  for (const level of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 300; i++) {
      const q = Q.makeQuestion(D.species, level, rng);
      assert.equal(q.options.length, 4);
      assert.equal(new Set(q.options.map(o => o.slice().sort().join('+'))).size, 4, 'duplicate option');
      assert.equal(q.options.filter(o => Q.isCorrect(q, o)).length, 1);
      assert.ok(q.options.every(o => o.length === (level === 'hard' ? 2 : 1)));
      assert.ok(q.options.every(o => new Set(o).size === o.length), 'same element twice');
    }
  }
});

test('Hard options cannot be solved by spotting a single element', () => {
  const rng = P.mulberry32(11);
  for (let i = 0; i < 200; i++) {
    const q = Q.makeQuestion(D.species, 'hard', rng);
    for (const name of q.truth) {
      const withName = q.options.filter(o => o.includes(name));
      assert.ok(withName.length >= 2, name + ' only in the right option');
    }
  }
});

test('Easy questions use elements whose strongest line is visible', () => {
  const pool = Q.easyPool(D.species).map(s => s.name);
  assert.ok(pool.includes('Na I') && pool.includes('H I'));
  assert.ok(!pool.includes('Mg I'), 'Mg I peaks in the UV (285 nm)');
  const rng = P.mulberry32(3);
  for (let i = 0; i < 100; i++) {
    const q = Q.makeQuestion(D.species, 'easy', rng);
    assert.ok(pool.includes(q.truth[0]));
    assert.deepEqual(q.range, [380, 780]);
  }
});

test('Scoring counts points, streak and best streak', () => {
  const q = Q.makeQuestion(D.species, 'medium', P.mulberry32(5));
  const right = q.options.find(o => Q.isCorrect(q, o));
  const wrong = q.options.find(o => !Q.isCorrect(q, o));
  let s = Q.emptyScore();
  s = Q.answer(s, q, right);
  s = Q.answer(s, q, right);
  assert.deepEqual([s.points, s.streak, s.best], [4, 2, 2]);
  s = Q.answer(s, q, wrong);
  assert.deepEqual([s.points, s.asked, s.right, s.streak, s.best], [4, 3, 2, 0, 2]);
});

test('A damaged stored score starts from zero', () => {
  assert.deepEqual(Q.readScore({ getItem: () => '{bad' }), Q.emptyScore());
  assert.deepEqual(Q.readScore({ getItem: () => '{"points":5,"best":-3,"streak":"x"}' }),
    Object.assign(Q.emptyScore(), { points: 5 }));
});
