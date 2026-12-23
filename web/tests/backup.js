'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const M = require('../js/measurements.js');
const B = require('../js/backup.js');

const record = (name, k) => M.create({ name, wavelengths: [400, 500, 600], intensity: [0, k, 1], peaks: [{ wavelength: 500, intensity: k }], source: 'camera', createdAt: '2026-05-01T10:00:00Z' });

test('A backup restores the same records and skips duplicates', () => {
  const a = record('Неон', 0.5), b = record('Сынап', 0.25);
  const text = B.toJSON([{ ...a, id: 'x1' }, { ...b, id: 'x2' }]);
  assert.ok(!text.includes('"id"'), 'ids are local to one browser');
  const restored = B.parse(text, M.create);
  assert.deepEqual(restored, [a, b]);
  const merge = B.newOnly(restored.concat(restored), [a]);
  assert.deepEqual(merge.add, [b]);
  assert.equal(merge.skipped, 3);
});

test('Wrong files are refused with a reason', () => {
  assert.throws(() => B.parse('not json', M.create), /JSON/);
  assert.throws(() => B.parse('{"records":[]}', M.create), /көшірме файлы емес/);
  assert.throws(() => B.parse('{"format":"spectra-lab-measurements","version":2,"records":[]}', M.create), /нұсқасы/);
  assert.throws(() => B.parse(JSON.stringify({ format: 'spectra-lab-measurements', version: 1, records: [{ name: 'x' }] }), M.create), /1-жазба/);
});
