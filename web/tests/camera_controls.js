'use strict';
const test = require('node:test');
const assert = require('node:assert');
const K = require('../js/camera-controls.js');

const caps = {
  exposureMode: ['manual', 'continuous'], exposureTime: { min: 10, max: 100, step: 5 },
  focusMode: ['continuous', 'single-shot'], focusDistance: { min: 10, max: 100, step: 5 },
  whiteBalanceMode: ['manual', 'continuous'], colorTemperature: { min: 2500, max: 6500, step: 100 }
};

test('Only features with a manual mode are locked, at their current values', () => {
  assert.deepStrictEqual(K.lockable(caps).map(f => f.title), ['экспозиция', 'ақ түс балансы']);
  const set = K.lockSet(caps, { exposureTime: 33, focusDistance: 50, colorTemperature: 7000 });
  assert.deepStrictEqual(set, { exposureMode: 'manual', exposureTime: 35, whiteBalanceMode: 'manual', colorTemperature: 6500 });
  assert.deepStrictEqual(K.lockSet({}, {}), {});
  assert.deepStrictEqual(K.lockSet({ exposureMode: ['manual'] }, { exposureTime: 20 }), { exposureMode: 'manual' });
});

test('Unlocking restores continuous modes where offered', () => {
  assert.deepStrictEqual(K.unlockSet(caps), { exposureMode: 'continuous', focusMode: 'continuous', whiteBalanceMode: 'continuous' });
  assert.deepStrictEqual(K.unlockSet({}), {});
});

test('The result is taken from the settings, not from the request', () => {
  const r = K.check({ exposureMode: 'manual', whiteBalanceMode: 'continuous' }, K.lockable(caps));
  assert.deepStrictEqual(r, { locked: ['экспозиция'], failed: ['ақ түс балансы'] });
  assert.deepStrictEqual(K.check({ exposureMode: 'manual', whiteBalanceMode: 'continuous' }, K.lockable(caps), 'continuous').failed, ['экспозиция']);
});

test('The exposure slider is logarithmic, stepped and bounded', () => {
  const range = K.exposureRange(caps);
  assert.deepStrictEqual(range, { min: 10, max: 100, step: 5 });
  assert.strictEqual(K.fromSlider(0, range), 10);
  assert.strictEqual(K.fromSlider(1, range), 100);
  assert.strictEqual(K.fromSlider(0.5, range), 30);
  assert.ok(Math.abs(K.fromSlider(K.toSlider(60, range), range) - 60) < 1e-9);
  assert.strictEqual(K.exposureRange({ exposureMode: ['continuous'], exposureTime: { min: 1, max: 9 } }), null);
  assert.strictEqual(K.milliseconds(100), 10);
});
