'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const D = require('../data/lines.js');
const P = require('../js/physics.js');
const M = require('../js/measurements.js');
const W = require('../js/processing.js');

const byName = Object.fromEntries(D.species.map(s => [s.name, s]));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

// 200–900 нм, 2048 нүкте: берілген түрлердің синтетикалық спектрі (макс = 1)
function synthetic(names, T = 8000) {
  const clean = P.emissionClean(names.map(n => ({ sp: byName[n], conc: 1 })), T, 1.3, 0.5, 0).clean;
  const max = Math.max(...clean);
  return { wl: Array.from({ length: P.N }, (_, i) => P.indexToWl(i)), y: Array.from(clean, v => v / max) };
}

test('Savitzky–Golay weights match the published table', () => {
  W.sgWeights(2, 2, 0).forEach((w, i) => close(w * 35, [-3, 12, 17, 12, -3][i], 1e-9));
  W.sgWeights(3, 2, 0).forEach((w, i) => close(w * 21, [-2, 3, 6, 7, 6, 3, -2][i], 1e-9));
});

test('Smoothing keeps a cubic exactly, edges included', () => {
  const y = Array.from({ length: 40 }, (_, i) => 1 + 0.5 * i - 0.02 * i * i + 0.0003 * i * i * i);
  W.savitzkyGolay(y, 9).forEach((v, i) => close(v, y[i], 1e-8, 'at ' + i));
});

test('Smoothing lowers noise and keeps a symmetric peak in place', () => {
  const rng = P.mulberry32(2);
  const clean = Array.from({ length: 201 }, (_, i) => Math.exp(-0.5 * ((i - 100) / 6) ** 2));
  const noisy = clean.map(v => v + 0.05 * (rng() - 0.5));
  const out = W.savitzkyGolay(noisy, 11);
  const rms = a => Math.sqrt(a.reduce((s, v, i) => s + (v - clean[i]) ** 2, 0) / a.length);
  assert.ok(rms(out) < 0.65 * rms(noisy), `${rms(out)} vs ${rms(noisy)}`);
  const symmetric = W.savitzkyGolay(clean, 11);
  assert.equal(symmetric.indexOf(Math.max(...symmetric)), 100);
});

test('SNIP removes a sloped background and keeps peak heights', () => {
  const n = 1000, base = i => 0.3 + 0.2 * i / n + 0.15 * Math.exp(-0.5 * ((i - 600) / 180) ** 2);
  const peaks = [[120, 1], [400, 0.5], [405, 0.3], [770, 0.8], [990, 0.4]];
  const y = Array.from({ length: n }, (_, i) => base(i) + peaks.reduce((s, [c, h]) => s + h * Math.exp(-0.5 * ((i - c) / 3) ** 2), 0));
  const bg = W.snip(y, 25);
  for (let i = 0; i < n; i++) {
    assert.ok(bg[i] <= y[i] + 1e-9, 'baseline above data at ' + i);
    if (peaks.every(([c]) => Math.abs(i - c) > 20)) close(bg[i], base(i), 0.02, 'baseline at ' + i);
  }
  for (const [c, h] of peaks) close(y[c] - bg[c], h + (c === 400 ? 0.3 * Math.exp(-0.5 * (5 / 3) ** 2) : c === 405 ? 0.5 * Math.exp(-0.5 * (5 / 3) ** 2) : 0), 0.06, 'peak ' + c);
});

test('Peaks of a sodium spectrum on a background are found and matched to Na I', () => {
  const s = synthetic(['Na I']);
  const rng = P.mulberry32(9);
  const y = s.y.map((v, i) => v + 0.2 + 0.1 * (i / P.N) + 0.004 * (rng() - 0.5));
  const r = W.analyse(s.wl, y, { baseline: 10, smooth: 5 });
  const d = r.peaks.filter(p => p.wl > 587 && p.wl < 591);
  assert.ok(d.length >= 1, 'no D-line peak');
  const main = r.peaks.reduce((a, b) => (b.value > a.value ? b : a));
  close(main.wl, 589.2, 0.3, 'strongest peak');
  close(main.height, 1, 1e-9);
  assert.ok(main.fwhm > 1 && main.fwhm < 3, 'fwhm ' + main.fwhm);
  const c = W.candidates(main.wl, D.species, 0.5, 8000);
  assert.equal(c[0].sp.name, 'Na I');
  close(c[0].delta, main.wl - c[0].wl, 1e-12);
  // Na I 568.819 пен 568.821 бір үміткер болып есептеледі
  const fine = W.candidates(568.82, D.species, 0.5, 8000).filter(x => x.sp.name === 'Na I');
  assert.equal(fine.length, 1, fine.map(x => x.wl).join());
  assert.ok(r.peaks.length < 25, 'noise turned into ' + r.peaks.length + ' peaks');
});

test('A wavelength gap splits processing into separate pieces', () => {
  const wl = [], y = [];
  for (let i = 0; i < 50; i++) { wl.push(400 + i * 0.5); y.push(1); }
  for (let i = 0; i < 50; i++) { wl.push(600 + i * 0.5); y.push(5); }
  assert.deepEqual(W.segments(wl), [[0, 49], [50, 99]]);
  const r = W.analyse(wl, y, { baseline: 5 });
  assert.ok(r.signal.every(v => Math.abs(v) < 1e-9), 'step between pieces leaked into the signal');
  assert.equal(r.peaks.length, 0);
});

test('Peak and processed-spectrum CSV exports read back', () => {
  const s = synthetic(['Na I']);
  const r = W.analyse(s.wl, s.y, { baseline: 10 });
  const rows = W.strongest(r.peaks, 5).map(peak => ({ peak, candidates: W.candidates(peak.wl, D.species, 0.5, 8000) }));
  const lines = W.peaksCSV(rows).trim().split('\r\n');
  assert.ok(lines[0].startsWith('peak_nm,rel_height'));
  assert.ok(lines.some(l => l.includes('Na I')));
  const back = M.fromCSV(W.spectrumCSV(s.wl, s.y, r.signal, r.baseline), 'x');
  assert.equal(back.wavelengths.length, P.N);
  close(back.intensity[1000], r.signal[1000], 1e-9);
});

test('A background clipped at zero does not shrink the noise estimate', () => {
  // қараңғы кадрды шегергенде фонның көбі 0-ге қиылады: (0, 0) жұптары шуды 3-6 есе кеміткен еді
  const rng = P.mulberry32(5), sigma = 0.006, wl = [], y = [];
  const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-12)) * Math.cos(2 * Math.PI * rng());
  for (let i = 0; i < 2048; i++) { wl.push(200 + i * 700 / 2047); y.push(Math.max(0, sigma * gauss() - 0.3 * sigma)); }
  y[1000] = 1;
  const r = W.analyse(wl, y, {});
  assert.ok(r.noise > 0.45 * sigma && r.noise < 1.2 * sigma, 'noise ' + r.noise);
  assert.ok(r.peaks.length <= 4, 'noise turned into ' + r.peaks.length + ' peaks');
});
