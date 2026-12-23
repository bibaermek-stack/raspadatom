'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const C = require('../js/color.js');
const D = require('../data/lines.js');
const P = require('../js/physics.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} != ${b} ± ${tol}`);
const flat = new Float64Array(401).fill(1);                    // 380..780 нм, 1 нм қадам
const line = wl => { const s = new Float64Array(401); s[Math.round(wl) - 380] = 1; return s; };

test('An equal-energy spectrum sits at the white point of illuminant E', () => {
  const d = C.describe(flat, 380, 1);
  near(d.x, 1 / 3, 0.005, 'x');
  near(d.y, 1 / 3, 0.005, 'y');
});

test('A single wavelength lies on the spectral locus and is its own dominant wavelength', () => {
  for (const wl of [470, 520, 589, 620]) {
    const d = C.describe(line(wl), 380, 1);
    near(d.dominant.wl, wl, 1, 'dominant ' + wl);
    assert.ok(d.dominant.purity > 0.97 && !d.dominant.purple, 'purity ' + wl + ' ' + d.dominant.purity);
  }
});

test('Known CIE 1931 chromaticities are reproduced', () => {
  // CIE 1931 кестелік мәндері (жуықтаудың өзі ≈0.01–0.02 дәлдікпен қайталайды)
  for (const [wl, x, y] of [[420, 0.1714, 0.0051], [470, 0.1241, 0.0578], [520, 0.0743, 0.8338], [590, 0.5752, 0.4242], [700, 0.7347, 0.2653]]) {
    const d = C.describe(line(wl), 380, 1);
    near(d.x, x, 0.02, 'x' + wl);
    near(d.y, y, 0.02, 'y' + wl);
  }
});

test('Purple mixtures report a complementary wavelength', () => {
  const s = new Float64Array(401); s[400 - 380] = 3; s[700 - 380] = 3;
  const d = C.describe(s, 380, 1);
  assert.equal(d.dominant.purple, true);
  assert.ok(d.dominant.wl > 490 && d.dominant.wl < 570, 'complementary ' + d.dominant.wl);
});

test('A sodium lamp looks yellow-orange at about 589 nm', () => {
  const na = D.species.find(s => s.name === 'Na I');
  const spec = P.emissionClean([{ sp: na, conc: 1 }], 6000, 1.2, 0.5, 0).clean;
  const d = C.describe(spec, P.LO, P.DX);
  near(d.dominant.wl, 589, 3, 'sodium');
  assert.ok(d.rgb[0] > 0.95 && d.rgb[1] > 0.4 && d.rgb[2] < 0.4, d.css);
});

test('Ultraviolet-only light has no visible colour', () => {
  const spec = new Float64Array(P.N);
  spec[Math.round(P.wlToIndex(254))] = 1;
  assert.equal(C.describe(spec, P.LO, P.DX), null);
});
