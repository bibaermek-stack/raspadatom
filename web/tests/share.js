'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const S = require('../js/share.js');
const T = require('../js/theme.js');

const known = { 'Na I': 1, 'Hg I': 1, 'Ca II': 1, 'Fe I': 1 };
const state = {
  sel: [{ name: 'Na I', conc: 0.8 }, { name: 'Ca II', conc: 1 }],
  T: 8200, fwhm: 1.35, eta: 0.4, noise: 0.0123, shift: -0.25, tau: 3.5, exposure: 1.4, seed: 17,
  mode: 'absorption', range: 'vis', scale: 'log'
};

test('A shared link restores the whole lab state', () => {
  const link = S.encode(state);
  assert.ok(link.startsWith('#lab?s=Na_I:0.8,Ca_II:1&'), link);
  assert.deepEqual(S.decode(link, known), state);
});

test('Out-of-range numbers are clamped to the slider limits', () => {
  const out = S.decode('#lab?s=Na_I:9,Hg_I:0.001&T=99999&w=0&n=1&sh=-7', known);
  assert.deepEqual(out.sel, [{ name: 'Na I', conc: 1 }, { name: 'Hg I', conc: 0.1 }]);
  assert.equal(out.T, 15000);
  assert.equal(out.fwhm, 0.6);
  assert.equal(out.noise, 0.06);
  assert.equal(out.shift, -1);
});

test('Unknown species, duplicates and a fourth species are dropped', () => {
  const out = S.decode('#lab?s=Xx_I:1,Na_I:1,Na_I:0.5,Hg_I:1,Ca_II:1,Fe_I:1', known);
  assert.deepEqual(out.sel.map(s => s.name), ['Na I', 'Hg I', 'Ca II']);
});

test('Broken or unrelated links are ignored', () => {
  for (const bad of ['', '#lab', '#camera', '#lab?s=', '#lab?s=%E0%A4%A', '#lab?T=8000', '#lab?s=Na_I:abc', null]) {
    assert.equal(S.decode(bad, known), null, String(bad));
  }
  assert.equal(S.decode('#lab?s=constructor:1', known), null);
});

test('Theme cycles system, dark, light and survives a broken storage', () => {
  assert.equal(T.next('system'), 'dark');
  assert.equal(T.next('dark'), 'light');
  assert.equal(T.next('light'), 'system');
  assert.equal(T.read({ getItem: () => 'light' }), 'light');
  assert.equal(T.read({ getItem: () => 'purple' }), 'system');
  assert.equal(T.read({ getItem() { throw new Error('denied'); } }), 'system');
});
