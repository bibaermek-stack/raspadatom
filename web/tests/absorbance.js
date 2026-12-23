'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const P = require('../js/physics.js');
const B = require('../js/absorbance.js');

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('Demo data gives back the unknown concentration and the absorption band', () => {
  const d = B.demo(P.mulberry32(3));
  const points = d.standards.map(s => ({ c: s.c, r: B.absorbance(s.record, d.reference, d.dark) }));
  const wl = B.bestWavelength(points[4].r.wl, points[4].r.A, 5);
  close(wl, 525, 4, 'band centre');
  const fit = B.linearFit(points.map(p => p.c), points.map(p => B.bandMean(p.r.wl, p.r.A, wl, 5)));
  assert.ok(fit.r2 > 0.999, 'r2 ' + fit.r2);
  close(fit.k, 0.03, 0.001, 'slope');   // 525 нм маңында орташаланған Гаусс жолағы
  const u = B.absorbance(d.unknown, d.reference, d.dark);
  const est = B.predict(fit, B.bandMean(u.wl, u.A, wl, 5));
  close(est.c, 17, 0.3, 'unknown');
  assert.ok(est.se > 0 && est.se < 0.5, 'se ' + est.se);
});

test('Without the dark frame the concentration is underestimated', () => {
  const d = B.demo(P.mulberry32(3));
  const run = dark => {
    const r = d.standards.map(s => B.absorbance(s.record, d.reference, dark));
    const fit = B.linearFit(d.standards.map(s => s.c), r.map(x => B.bandMean(x.wl, x.A, 525, 5)));
    return fit.k;
  };
  assert.ok(run(null) < 0.97 * run(d.dark));
});

test('Different wavelength grids are interpolated; no value where the reference is dark', () => {
  const sample = { wavelengths: [500, 505, 510, 700], intensity: [0.5, 0.5, 0.5, 0.5] };
  const reference = { wavelengths: [500, 510, 700, 710], intensity: [1, 1, 0.001, 0.001] };
  const r = B.absorbance(sample, reference, null);
  close(r.A[0], -Math.log10(0.5), 1e-12);
  close(r.A[1], -Math.log10(0.5), 1e-12);
  assert.ok(Number.isNaN(r.A[3]), 'weak reference must not give a value');
  assert.equal(B.bandMean(r.wl, r.A, 700, 2), null);
  assert.ok(Number.isNaN(B.interp([1, 2], [3, 4], 2.5)));
});

test('Line fit and inverse prediction on exact points', () => {
  const fit = B.linearFit([1, 2, 3, 4], [0.15, 0.25, 0.35, 0.45]);
  close(fit.k, 0.1, 1e-12);
  close(fit.b, 0.05, 1e-12);
  close(fit.r2, 1, 1e-12);
  close(B.predict(fit, 0.3).c, 2.5, 1e-12);
  assert.equal(B.linearFit([2, 2], [1, 2]), null);
  assert.equal(B.predict(B.linearFit([1, 2], [1, 2]), 1.5).se, null);
});
