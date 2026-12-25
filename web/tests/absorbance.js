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

test('Standard addition: published examples (Bruce & Gill 1999) give the same concentration and error', () => {
  // мысал 1: Fe³⁺, 10 мл үлгі, 11,1 мг/л стандарттан 0…20 мл; мысал 2: Pb, ішкі стандартқа қатынас
  const cases = [
    { x: [0, 5.55, 11.1, 16.65, 22.2], y: [0.240, 0.437, 0.621, 0.809, 1.009], c: 7.01, se: 0.159, k: 0.03441, b: 0.2412 },
    { x: [0, 0.2, 0.4, 0.6, 0.8, 1.0], y: [0.86, 1.11, 1.44, 1.74, 2.04, 2.33], c: 0.564, se: 0.0160, k: 1.491, b: 0.8410 }
  ];
  for (const e of cases) {
    const fit = B.linearFit(e.x, e.y), r = B.addition(fit, 1);
    close(fit.k, e.k, e.k * 5e-4, 'slope');
    close(fit.b, e.b, e.b * 5e-4, 'intercept');
    close(r.c, e.c, e.c * 1e-3, 'concentration');
    close(r.se, e.se, e.se * 0.01, 'standard error');
    assert.equal(r.df, e.x.length - 2);
    assert.equal(r.t, B.t95(e.x.length - 2));
  }
  assert.equal(B.t95(3), 3.182);
});

test('Standard addition handles the matrix effect that external calibration misses', () => {
  const d = B.demoAddition(P.mulberry32(5));
  const points = d.additions.map(s => ({ c: s.c, r: B.absorbance(s.record, d.reference, d.dark) }));
  const A = points.map(p => B.bandMean(p.r.wl, p.r.A, 525, 5));
  const r = B.addition(B.linearFit(points.map(p => p.c), A), 1);
  close(r.c, 12, 0.3, 'standard addition');
  assert.ok(r.se > 0 && r.se < 0.3, 'se ' + r.se);
  assert.ok(Math.abs(r.c - 12) <= r.t * r.se, 'true value inside the 95 % interval');
  // таза еріткіштегі калибрлеу (k = 0,03) матрицалы үлгіні шамамен 20 % кем көрсетеді
  const cal = B.demo(P.mulberry32(5));
  const external = B.linearFit(cal.standards.map(s => s.c), cal.standards.map(s => {
    const x = B.absorbance(s.record, cal.reference, cal.dark);
    return B.bandMean(x.wl, x.A, 525, 5);
  }));
  close(B.predict(external, A[0]).c, 9.6, 0.3, 'external calibration');
  // сұйылту еселігі концентрация мен қатені бірдей көбейтеді
  const fit = B.linearFit(points.map(p => p.c), A), diluted = B.addition(fit, 5);
  close(diluted.c, 5 * r.c, 1e-9);
  close(diluted.se, 5 * r.se, 1e-9);
  assert.equal(B.addition(B.linearFit([0, 1, 2], [0.3, 0.2, 0.1]), 1), null);
  assert.equal(B.addition(B.linearFit([0, 1], [0.1, 0.2]), 1).se, null);
});

test('Detection and quantification limits (ICH Q2(R2): 3.3σ/S and 10σ/S)', () => {
  const fit = B.linearFit([0, 1, 2, 3], [0.01, 0.09, 0.21, 0.29]);
  close(fit.k, 0.096, 1e-12);
  close(fit.s, Math.sqrt(0.00016), 1e-12);
  const lim = B.limits(fit);
  close(lim.dl, 3.3 * Math.sqrt(0.00016) / 0.096, 1e-12);
  close(lim.ql, 10 * Math.sqrt(0.00016) / 0.096, 1e-12);
  close(B.limits(fit, 5).dl, 5 * lim.dl, 1e-12);
  // қалдық шашырау бағаланбайтын (n = 2 не дәл түзу) не көлбеу теріс болса, шек жоқ
  assert.equal(B.limits(B.linearFit([1, 2], [1, 2])), null);
  assert.equal(B.limits(B.linearFit([1, 2, 3], [1, 2, 3])), null);
  assert.equal(B.limits(B.linearFit([0, 1, 2], [0.3, 0.2, 0.15])), null);
});
