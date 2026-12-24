'use strict';
const test = require('node:test');
const assert = require('node:assert');
const RS = require('../js/response.js');
const P = require('../js/physics.js');
const C = require('../js/camera.js');
const CS = require('../js/camsim.js');
const D = require('../data/lines.js');

// белгілі «камера» сезімталдығы: 560 нм-де ең үлкен, шеттерінде әлсіз
const truth = l => 0.2 + 0.8 * Math.exp(-(((l - 560) / 110) ** 2));
const grid = (n, lo, hi) => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));
const lamp = (wl, T, scale) => wl.map(l => scale * truth(l) * P.planck(l, T) / P.planck(700, T));

// орташасы 1-ге келтірілген пішіннің салыстырмалы ауытқуы
function relRms(wl, v, ref) {
  const q = wl.map((l, i) => v[i] / ref(l)), m = q.reduce((a, b) => a + b, 0) / q.length;
  return Math.sqrt(q.reduce((a, b) => a + (b / m - 1) ** 2, 0) / q.length);
}

test('A lamp of known temperature gives back the sensitivity curve', () => {
  for (const [lo, hi] of [[400, 700], [700, 400]]) {                  // суретте қызыл сол жақта болуы да мүмкін
    const wl = grid(1024, lo, hi), resp = RS.estimate(wl, lamp(wl, 2856, 0.9), 2856);
    assert.ok(resp.lo >= 400 && resp.hi <= 700 && resp.hi - resp.lo >= 260);
    const mx = Math.max(...wl.map(truth));
    for (const l of [430, 480, 560, 620, 690]) assert.ok(Math.abs(RS.at(resp, l) - truth(l) / mx) < 0.03, l + ': ' + RS.at(resp, l));
    assert.strictEqual(RS.at(resp, resp.lo - 1), null);
  }
});

test('Correction restores the shape of another source and keeps the original scale', () => {
  const wl = grid(1024, 400, 700), resp = RS.estimate(wl, lamp(wl, 2856, 0.5), 2856);
  const other = lamp(wl, 4500, 0.4), ref = l => P.planck(l, 4500);
  const c = RS.correct(wl, other, resp);
  assert.ok(relRms(wl, other, ref) > 0.2);
  assert.ok(relRms(c.wavelengths, c.intensity, ref) < 0.02);
  assert.strictEqual(c.index.length, c.wavelengths.length);
  assert.strictEqual(c.wavelengths[0], wl[c.index[0]]);
  assert.ok(Math.abs(Math.max(...c.intensity) - Math.max(...c.index.map(i => other[i]))) < 1e-9);
});

test('Unsuitable lamp shots are refused', () => {
  const wl = grid(1024, 400, 700), good = lamp(wl, 2856, 0.5);
  assert.throws(() => RS.estimate(wl, good, 1000), /температурасы/);
  assert.throws(() => RS.estimate(wl, good, 2856, { sat: wl.map((_, i) => (i < 100 ? 1 : 0)) }), /қаныққан/);
  assert.throws(() => RS.estimate(wl, good, 2856, { lineness: 0.6 }), /үздіксіз/);
  assert.throws(() => RS.estimate(wl, good.map(v => v * 0.02), 2856), /әлсіз/);
  assert.throws(() => RS.estimate(grid(1024, 500, 620), lamp(grid(1024, 500, 620), 2856, 0.5), 2856), /тар/);
  assert.throws(() => RS.estimate(wl, good.map((v, i) => (i === 5 ? NaN : v)), 2856), /жарамсыз/);
});

test('The curve survives storage, and broken data is ignored', () => {
  const data = new Map(), store = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
  assert.strictEqual(RS.load(store), null);
  const wl = grid(512, 400, 700), resp = RS.estimate(wl, lamp(wl, 2856, 0.5), 2856);
  RS.save(store, resp);
  assert.deepStrictEqual(RS.load(store), resp);
  data.set([...data.keys()][0], '{"T":2856,"lo":400,"hi":700,"step":2,"r":[1,2]}');
  assert.strictEqual(RS.load(store), null);
  RS.clear(store);
  assert.strictEqual(data.size, 0);
  assert.throws(() => RS.save(store, { T: 1 }), /жарамсыз/);
});

test('Virtual camera: CFL calibration, lamp shot, then another source', () => {
  const g = CS.render(CS.SOURCES[0], D.species, {}, P.mulberry32(5 * 7919)).geo;
  const setup = { theta: g.theta * 180 / Math.PI, Lb: g.Lb, fixCx: g.cx, fixCy: g.cy, sigv: g.sigv, lamLo: g.lamLo, lamHi: g.lamHi, flip: g.flip,
    fwhm: g.fwhm, curv: g.curv, cutR: g.cutR, blobR: g.blobR, blobOff: g.blobOff, amb: g.amb, gradA: g.gradA, gradDir: g.gradDir, peak: 0.45 };
  const shot = (source, k) => CS.render(source, D.species, setup, P.mulberry32(500 + k)).img;
  const cfl = shot(CS.SOURCES[0], 1), roi = C.detectBand(cfl), cal = C.autoCalibrateCFL(C.extractProfile(cfl, roi));
  assert.ok(cal);
  const axis = prof => Array.from(prof.p, (_, i) => C.lam(cal, i));
  const bulb = C.extractProfile(shot(CS.SOURCES.find(s => s.id === 'bulb'), 2), roi);
  const resp = RS.estimate(axis(bulb), bulb.p, 2800, { sat: bulb.sat, lineness: C.lineness(bulb.p, cal) });
  const hot = { title: 'T = 4500 K', truth: [], build: () => ({ lines: [], cont: l => P.planck(l, 4500) / P.planck(550, 4500) * 0.8, truth: [] }) };
  const prof = C.extractProfile(shot(hot, 3), roi), wl = axis(prof), smooth = C.gauss(prof.p, 2), ref = l => P.planck(l, 4500);
  const inside = w => w >= resp.lo + 5 && w <= resp.hi - 5;
  const c = RS.correct(wl, smooth, resp);
  const raw = relRms(wl.filter(inside), Array.from(smooth).filter((_, i) => inside(wl[i])), ref);
  const fixed = relRms(c.wavelengths.filter(inside), c.intensity.filter((_, i) => inside(c.wavelengths[i])), ref);
  assert.ok(raw > 0.1 && fixed < 0.03, raw + ' → ' + fixed);
  // сызықты көз мен LED қыздыру шамы ретінде қабылданбайды
  for (const id of ['ne', 'led']) {
    const p = C.extractProfile(shot(CS.SOURCES.find(s => s.id === id), 4), roi);
    assert.throws(() => RS.estimate(axis(p), p.p, 2800, { lineness: C.lineness(p.p, cal) }), /үздіксіз/);
  }
});
