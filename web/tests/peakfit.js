'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const P = require('../js/physics.js');
const W = require('../js/processing.js');
const F = require('../js/peakfit.js');

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);
const axis = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

function make(x, p, noise, seed) {
  const rng = P.mulberry32(seed || 1);
  return x.map(v => F.value(v, p) + (noise || 0) * (rng() - 0.5));
}

test('Fit recovers a pseudo-Voigt on a sloped baseline', () => {
  const truth = [3.2, 656.41, 0.82, 0.4, 0.5, 0.03];
  const x = axis(653, 660, 0.07);
  const r = F.fit(x, make(x, truth), { x0: 656.3, w: 1.2, A: 2.5, b0: 0.4 });
  close(r.x0, 656.41, 1e-4, 'centre');
  close(r.w, 0.82, 1e-4, 'width');
  close(r.A, 3.2, 1e-3, 'height');
  close(r.eta, 0.4, 1e-3, 'eta');
  close(r.b1, 0.03, 1e-4, 'slope');
  assert.ok(r.r2 > 0.999999);
});

test('Fit with noise keeps centre and width within their errors', () => {
  const truth = [100, 500.2, 1.1, 0.2, 20, 0];
  const x = axis(496, 504.4, 0.1);
  const r = F.fit(x, make(x, truth, 3, 5), { x0: 500, w: 1, A: 80, b0: 20 });
  close(r.x0, 500.2, Math.max(0.01, 4 * r.se.x0), 'centre');
  close(r.w, 1.1, Math.max(0.03, 4 * r.se.w), 'width');
  assert.ok(r.se.x0 > 0 && r.se.x0 < 0.02 && r.se.w > 0 && r.se.w < 0.05, JSON.stringify(r.se));
});

test('Gaussian and Lorentzian shapes are told apart', () => {
  const x = axis(595, 605, 0.05);
  for (const eta of [0, 1]) {
    const r = F.fit(x, make(x, [1, 600, 1.5, eta, 0, 0]), { x0: 600.2, w: 1, A: 0.7, b0: 0 });
    close(r.eta, eta, 0.02, 'eta');
    close(r.w, 1.5, 0.01, 'width');
  }
});

test('Area formula matches numerical integration', () => {
  for (const eta of [0, 0.35, 1]) {
    let sum = 0;
    const h = 0.005;
    for (let v = -2000; v < 2000; v += h) sum += 2 * F.profile(v + h / 2, 0, 0.9, eta) * h;
    const tail = 2 * eta * 0.81 / 4000;   // ±2000-нан тыс Лоренц құйрығы: A·η·w²/(2·2000)
    close(F.area(2, 0.9, eta), sum + tail, 1e-6, 'eta ' + eta);
  }
});

test('Lorentz width is recovered from a Voigt width', () => {
  for (const [wL, wG] of [[0.5, 0.2], [0.1, 0.6], [2, 0.3]]) {
    const w = 0.5346 * wL + Math.sqrt(0.2166 * wL * wL + wG * wG);
    close(F.lorentzWidth(w, wG), wL, 1e-9);
  }
  assert.equal(F.lorentzWidth(0.4, 0), 0.4);
  assert.equal(F.lorentzWidth(0.3, 0.5), 0);
});

test('Electron density inverts the H-alpha width relation and warns outside its range', () => {
  const width = ne => 1.098 * (ne / 1e17) ** 0.67965;
  for (const ne of [2e16, 1e17, 3e18]) close(F.electronDensity(width(ne)) / ne, 1, 1e-12);
  assert.equal(F.electronDensity(0), 0);
  const wL = width(2e17), wG = 0.4, total = 0.5346 * wL + Math.sqrt(0.2166 * wL * wL + wG * wG);
  const ok = F.stark({ w: total, r2: 0.999 }, wG);
  close(ok.width, wL, 1e-9);
  close(ok.ne / 2e17, 1, 1e-6);
  assert.deepEqual(ok.warnings, []);
  assert.deepEqual(F.stark({ w: total, r2: 0.999 }, 0).warnings, ['no-instrument']);
  assert.deepEqual(F.stark({ w: 0.45, r2: 0.9 }, 0.4).warnings, ['below-instrument', 'out-of-range', 'poor-fit']);
  assert.ok(F.isHalpha(656.45) && !F.isHalpha(653));
});

test('A found peak is fitted on the raw data with its own window', () => {
  const x = axis(600, 700, 0.1);
  const y = x.map(v => F.value(v, [5, 656.28, 0.9, 0.5, 1, 0]) + F.value(v, [2, 668, 0.5, 0, 0, 0]));
  const peaks = W.analyse(x, y, {}).peaks;
  assert.equal(peaks.length, 2);
  const r = F.fitPeak(x, y, peaks[0], peaks);
  close(r.x0, 656.28, 0.005);
  close(r.w, 0.9, 0.02);
  assert.ok(r.x[r.x.length - 1] < 668 - 0.5, 'window reaches the neighbour');
});
