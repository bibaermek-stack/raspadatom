'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const D = require('../data/lines.js');
const R = require('../js/reference.js');

const byName = Object.fromEntries(D.species.map(s => [s.name, s]));

test('Searching around 589 nm finds the sodium D lines first', () => {
  const rows = R.search(D.species, { center: 589.2, tol: 0.8, sort: 'strength', T: 8000 });
  assert.equal(rows[0].sp.name, 'Na I');
  assert.ok(rows.slice(0, 2).every(r => r.sp.name === 'Na I' && r.wl > 588.5 && r.wl < 590), rows[0].wl);
  assert.equal(rows[0].strength, 1);
  assert.ok(rows.every(r => r.wl >= 588.4 && r.wl <= 590));
});

test('Filtering by species and range keeps only those lines in wavelength order', () => {
  const rows = R.search(D.species, { name: 'H I', lo: 400, hi: 700 });
  assert.ok(rows.length >= 4);
  assert.ok(rows.every(r => r.sp.name === 'H I' && r.wl >= 400 && r.wl <= 700));
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].wl >= rows[i - 1].wl);
  assert.ok(rows.some(r => Math.abs(r.wl - 656.28) < 0.05), 'H-alpha');
});

test('Top visible lines of an element are inside 380–780 nm and ranked', () => {
  const top = R.topVisible(byName['Hg I'], 9000, 5);
  assert.equal(top.length, 5);
  assert.ok(top.every(r => r.wl >= 380 && r.wl <= 780));
  assert.ok(top[0].strength >= top[4].strength);
});

test('Every element of the database has one cell in the periodic table', () => {
  const cells = new Set();
  for (let z = 1; z <= 86; z++) {
    const p = R.position(z);
    if (!p) continue;
    assert.ok(p.col >= 1 && p.col <= 18 && p.row >= 1 && p.row <= 6, z + ' ' + JSON.stringify(p));
    const key = p.row + ':' + p.col;
    assert.ok(!cells.has(key), 'two elements in ' + key);
    cells.add(key);
  }
  for (const s of D.species) {
    assert.ok(R.position(s.z), s.name);
    assert.equal(R.SYMBOLS[s.z - 1], s.sym, s.name);
  }
});

test('CSV has one row per line and quotes level labels that need it', () => {
  const rows = R.search(D.species, { name: 'Na I', lo: 588, hi: 590 });
  const lines = R.toCSV(rows).trim().split('\r\n');
  assert.equal(lines.length, rows.length + 1);
  assert.ok(lines[0].startsWith('species,wavelength_nm'));
  assert.ok(lines[1].startsWith('Na I,588.'), lines[1]);
});
