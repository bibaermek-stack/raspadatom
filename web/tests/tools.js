'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const T = require('../js/tools.js');
const C = require('../js/color.js');
const D = require('../data/lines.js');

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('Air and vacuum wavelengths match the data and round-trip through every unit', () => {
  close(T.vacToAir(656.46), 656.2787, 1e-4, 'H alpha air');     // lines.js мәні
  close(T.airToVac(656.2787), 656.46, 1e-4, 'H alpha vacuum');
  const a = T.convert('air', 589.0);
  for (const kind of ['vac', 'ev', 'thz', 'cm']) {
    const b = T.convert(kind, a[kind]);
    close(b.air, 589.0, 1e-9, kind);
  }
  close(a.ev * a.vac, T.HC_EV_NM, 1e-9);
  close(T.HC_EV_NM, 1239.84198, 1e-5);
  assert.equal(T.convert('vac', 150).air, null);                 // 200 нм-ден төмен ауа мәні жоқ
  assert.equal(T.convert('air', 150), null);
  assert.equal(T.convert('ev', 0), null);
  assert.equal(T.convert('nm', 500), null);
  assert.equal(a.region, 'көрінетін, сары');
});

test('The Rydberg formula agrees with the NIST Balmer lines', () => {
  const h = D.species.find(s => s.name === 'H I');
  let found = 0;
  for (const line of T.series(2, 5)) {
    const i = h.wl.findIndex((w, k) => h.levels[h.lo[k]] === '2' && h.levels[h.up[k]] === String(line.n2));
    assert.ok(i >= 0, 'NIST line n=' + line.n2);
    close(line.air, h.wl[i], 0.02, 'n=' + line.n2);
    found++;
  }
  assert.equal(found, 5);
  close(T.RH, 10967758.3, 0.5);
  close(T.series(1, 1)[0].vac, 121.568, 0.002, 'Lyman alpha');
  assert.equal(T.series(1, 1)[0].air, null);
  close(T.seriesLimit(2), 364.71, 0.01, 'Balmer limit');
});

test('Planck spectrum peaks at Wien, integrates to Stefan–Boltzmann and gives CIE illuminant A', () => {
  for (const temp of [1500, 5772, 30000]) {
    const peak = T.wienPeak(temp);
    let best = 0, arg = 0;
    for (let w = peak * 0.5; w < peak * 1.6; w += peak * 1e-4) { const v = T.planck(w, temp); if (v > best) { best = v; arg = w; } }
    close(arg / peak, 1, 2e-4, 'peak ' + temp);
    close(T.bandExitance(temp, peak / 30, peak * 500, 4000) / T.exitance(temp), 1, 1e-4, 'integral ' + temp);
  }
  const spec = [];
  for (let w = 380; w <= 780; w++) spec.push(T.planck(w, 2856));
  const col = C.describe(spec, 380, 1);
  close(col.x, 0.4476, 0.005, 'x');
  close(col.y, 0.4074, 0.005, 'y');
  const sun = T.visibleFraction(5772);
  assert.ok(sun > 0.4 && sun < 0.5, 'sun visible ' + sun);
  assert.ok(T.visibleFraction(2856) < 0.15, 'lamp visible');
});

test('Doppler width and velocity', () => {
  close(T.DOPPLER, Math.sqrt(8 * Math.LN2 * T.KB / 1.66053906892e-27) / T.C, 2e-9, 'NIST coefficient');
  close(T.dopplerFWHM(656.28, 10000, T.MASS.H), 0.0468, 0.0001);
  const rest = 656.279;
  for (const v of [-3e6, -30e3, 0, 250e3, 5e7]) close(T.velocity(T.shifted(v, rest), rest), v, 1e-3, 'v ' + v);
  close(T.velocity(rest * 1.0001, rest), 0.0001 * T.C, 2, 'small shift limit');
  for (const s of D.species) assert.ok(T.MASS[s.sym] > 0, 'mass of ' + s.sym);
});
