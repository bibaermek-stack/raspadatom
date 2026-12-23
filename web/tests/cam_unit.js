/* camera.js бірлік тесттері: калибровка, шыңдар, модель кірісі, жолақты табу. node web/tests/cam_unit.js */
'use strict';
const assert = require('assert');
const P = require('../js/physics.js');
const C = require('../js/camera.js');

const G = (x, c, s) => Math.exp(-0.5 * ((x - c) / s) ** 2);
let n = 0;
const ok = (name, fn) => { fn(); n++; };

ok('calib2: екі нүкте', () => {
  const c = C.calib2(100, 435.8, 700, 611.6);
  assert(Math.abs(c.a - 175.8 / 600) < 1e-9 && Math.abs(c.a * 100 + c.b - 435.8) < 1e-9);
  assert.strictEqual(C.calib2(5, 400, 5, 500), null);
});

ok('findPeaks: орны дәлдігі', () => {
  const y = new Float32Array(500);
  [[120, 1], [250, 0.6], [400, 0.3]].forEach(([c, a]) => { for (let i = 0; i < 500; i++) y[i] += a * G(i, c + 0.3, 3); });
  const pk = C.findPeaks(y, 0.1, 4);
  assert.strictEqual(pk.length, 3);
  [120.3, 250.3, 400.3].forEach((c, i) => assert(Math.abs(pk.find(p => Math.abs(p.x - c) < 2).x - c) < 0.25));
});

// CFL профилі: берілген сызықтық сәйкестік пен шу
function cflProfile(a, b, M, fwhm, seed) {
  const rng = P.mulberry32(seed), gs = P.gaussSource(rng), p = new Float32Array(M), s = fwhm / 2.3548;
  const lines = [[404.66, 0.12], [435.83, 0.5], [487.7, 0.3], [544.5, 1.0], [578.0, 0.18], [611.6, 0.95], [650, 0.14], [690, 0.2]];
  for (let i = 0; i < M; i++) {
    const l = a * i + b;
    let v = 0.04 + 0.4 * G(l, 450, 22);
    lines.forEach(([c, h]) => { v += h * G(l, c, s); });
    p[i] = Math.max(0, v + 0.01 * gs());
  }
  return { p };
}
ok('autoCalibrateCFL: оң және теріс бағыт', () => {
  [[0.55, 385], [-0.5, 760], [0.8, 360], [-0.35, 700]].forEach(([a, b], k) => {
    const M = Math.round(Math.abs(380 / a)) + 40, prof = cflProfile(a, b, M, 5, 10 + k);
    const c = C.autoCalibrateCFL(prof);
    assert(c, `калибровка табылмады a=${a}`);
    assert(Math.abs(c.a - a) / Math.abs(a) < 0.015 && Math.abs((c.a * (M / 2) + c.b) - (a * (M / 2) + b)) < 2.5, `a=${a}: ${c.a.toFixed(3)}, ${c.b.toFixed(1)}`);
  });
});
ok('autoCalibrateCFL: шыңсыз профиль -> null', () => {
  const p = new Float32Array(600).fill(0.1);
  assert.strictEqual(C.autoCalibrateCFL({ p }), null);
});

ok('toModelInput: шың дұрыс торға түседі, max=1', () => {
  const M = 800, a = 0.5, b = 390, p = new Float32Array(M);
  for (let i = 0; i < M; i++) p[i] = 0.05 + G(a * i + b, 589, 3);
  const inp = C.toModelInput(p, { a, b }, { smooth: 0 });
  assert(inp && inp.x.length === 1024);
  let im = 0; inp.x.forEach((v, i) => { if (v > inp.x[im]) im = i; });
  assert(Math.abs(C.WIN_LO + im * C.WIN_DX - 589) < 1.0, 'шың орны');
  assert(Math.abs(inp.x[im] - 1) < 1e-6 && Math.min(...inp.x) >= 0);
  assert(inp.coverage > 0.9);
  // қамту: профиль 380–780-нің жартысын ғана қамтиса
  const half = C.toModelInput(p.slice(0, 400), { a, b });
  assert(half.coverage < 0.55 && half.coverage > 0.35);
});

// сурет: айналған түсті жолақ + қаныққан ақ жарқыл
// o: {noise, seed, stray (шағылыс жарықтылығы), off (жарық көзі өшірулі: тек фон мен шағылыс)}
function bandImage(W, H, thetaDeg, withBlob, curvature = 0, blobGap = 50, o = {}) {
  const d = new Uint8ClampedArray(W * H * 4), th = thetaDeg * Math.PI / 180, ct = Math.cos(th), st = Math.sin(th);
  const cx = W * 0.55, cy = H * 0.5, L = W * 0.55, sv = 6, rng = P.mulberry32(o.seed || 3), gs = P.gaussSource(rng);
  const noise = o.noise === undefined ? 0.004 : o.noise;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x - cx, dy = y - cy, t = dx * ct + dy * st, s = -dx * st + dy * ct, tau = t / L + 0.5;
    let r = 0.02, g = 0.02, b = 0.02;
    if (tau >= 0 && tau <= 1 && !o.off) {
      const v = Math.exp(-0.5 * ((s - curvature * t * t) / sv) ** 2) * (0.35 + 0.65 * Math.sin(tau * 14) ** 2);
      r = 0.02 + v * (0.2 + 0.8 * tau); g = 0.02 + v * (1 - Math.abs(tau - 0.5) * 1.6); b = 0.02 + v * (1 - tau);
    }
    if (withBlob) { const bx = cx - (L / 2 + blobGap) * ct, by = cy - (L / 2 + blobGap) * st, d2 = (x - bx) ** 2 + (y - by) ** 2; const br = 3 * Math.exp(-d2 / (2 * 8 * 8)) + 0.25 * Math.exp(-Math.sqrt(d2) / 40); r += br; g += br; b += br; }
    if (o.stray) {            // жарық өшкенде де қалатын, жолақтың ішіндегі шағылыс (τ = 0.3)
      const sx = cx + (0.3 - 0.5) * L * ct, sy = cy + (0.3 - 0.5) * L * st, br = o.stray * Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) / (2 * 5 * 5));
      r += br; g += br; b += br;
    }
    const k = (y * W + x) * 4, q = v => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
    d[k] = q(r + noise * gs()); d[k + 1] = q(g + noise * gs()); d[k + 2] = q(b + noise * gs()); d[k + 3] = 255;
  }
  return { data: d, width: W, height: H };
}
ok('detectBand: бұрыш және жарқылды кесу', () => {
  [-14, -3, 0, 6, 17].forEach(a => {
    const img = bandImage(480, 360, a, true), roi = C.detectBand(img);
    assert(roi, `ROI жоқ ${a}°`);
    assert(Math.abs(roi.theta * 180 / Math.PI - a) < 1.5, `${a}° -> ${(roi.theta * 180 / Math.PI).toFixed(2)}`);
    // жолақтың басынан (жарқыл жағы) 50 пиксель бұрын ROI басталмауы керек
    assert(roi.t1 - roi.t0 > 150 && roi.t1 - roi.t0 < 420, 'ROI ұзындығы ' + (roi.t1 - roi.t0));
  });
  assert.strictEqual(C.detectBand({ data: new Uint8ClampedArray(100 * 100 * 4).fill(10), width: 100, height: 100 }), null);
});

ok('extractProfile: толқындылық орны сақталады', () => {
  const img = bandImage(480, 360, 8, false), roi = C.detectBand(img), pr = C.extractProfile(img, roi);
  // sin(14τ)² -> 14·τ/π ≈ 4.46 период: тербеліс бар
  const y = C.gauss(pr.p, 1.5), pk = C.findPeaks(y, 0.1 * Math.max(...y), 8);
  assert(pk.length >= 3, 'шыңдар саны ' + pk.length);
});

ok('detectBand: ақ жарқыл жанындағы қисық жолақ', () => {
  [0.0024, -0.0024].forEach(curvature => {
    const theta = 11 * Math.PI / 180, ct = Math.cos(theta), st = Math.sin(theta);
    const img = bandImage(480, 360, 11, true, curvature, 8);
    const roi = C.detectBand(img);
    assert(roi && roi.info.blobs > 0 && roi.curve, 'Ақ жарқыл мен иілген жолақ табылуы керек');
    const rt = Math.cos(roi.theta), rs = Math.sin(roi.theta);
    const toRoi = t => {
      const s = curvature * t * t;
      const dx = 480 * 0.55 + t * ct - s * st - roi.cx;
      const dy = 360 * 0.5 + t * st + s * ct - roi.cy;
      return { along: dx * rt + dy * rs, across: -dx * rs + dy * rt };
    };
    [-105, -60, 0, 60, 105].forEach(t => {
      const { along, across } = toRoi(t);
      assert(along > roi.t0 && along < roi.t1, 'Жолақтың шеті сақталуы керек');
      assert(Math.abs(C.bandOffset(roi, along) - across) < 6, 'Жолақ ортасының ауытқуы 6 px-ден аз');
    });
    const profile = C.extractProfile(img, roi);
    const smooth = C.gauss(profile.p, 1.5);
    const peaks = C.findPeaks(smooth, 0.15 * Math.max(...smooth), 12);
    for (let k = 0; k < 4; k++) {
      const t = 480 * 0.55 * ((k + 0.5) * Math.PI / 14 - 0.5);
      const expected = (toRoi(t).along - profile.t0) / profile.step;
      assert(peaks.some(peak => Math.abs(peak.x - expected) < 5), 'Қисық жолақтағы спектр шыңы сақталуы керек');
    }
  });
});

ok('colorDirection: көк оң жақта болса flip', () => {
  const M = 200, mk = (rev) => {
    const o = { M, p: new Float32Array(M).fill(1), R: new Float32Array(M), G: new Float32Array(M), B: new Float32Array(M) };
    for (let i = 0; i < M; i++) { const t = rev ? 1 - i / (M - 1) : i / (M - 1); o.R[i] = t; o.B[i] = 1 - t; o.G[i] = 0.5 * (1 - Math.abs(2 * t - 1)); }   // t=0: көк, t=1: қызыл
    return o;
  };
  assert.strictEqual(C.colorDirection(mk(false)).flip, false);
  assert.strictEqual(C.colorDirection(mk(true)).flip, true);
});

// ---------- түс бойынша калибровка, квадраттық дисперсия, CFL көз класы ----------
function bruton(l) {           // толқын ұзындығы -> [r,g,b] 0..1 (түс шкаласы)
  let r = 0, g = 0, b = 0;
  if (l >= 380 && l < 440) { r = -(l - 440) / 60; b = 1; } else if (l < 490) { g = (l - 440) / 50; b = 1; } else if (l < 510) { g = 1; b = -(l - 510) / 20; }
  else if (l < 580) { r = (l - 510) / 70; g = 1; } else if (l < 645) { r = 1; g = -(l - 645) / 65; } else if (l <= 780) { r = 1; }
  return [r, g, b];
}
ok('hueLambda: түс -> толқын ұзындығы реті және null жағдайлары', () => {
  const L = [[0.3, 0.1, 1], [0, 0.8, 1], [0, 1, 0.1], [1, 1, 0], [1, 0.2, 0]].map(c => C.hueLambda(...c));
  assert(L.every(v => v !== null) && L.every((v, i) => i === 0 || v > L[i - 1]), 'өсу реті: ' + L.map(v => v && v.toFixed(0)));
  assert(Math.abs(C.hueLambda(0, 1, 0) - 510) < 1 && Math.abs(C.hueLambda(1, 0, 0) - 645) < 1);
  assert.strictEqual(C.hueLambda(0.8, 0.8, 0.8), null, 'ақ/сұр');
  assert.strictEqual(C.hueLambda(1, 0, 1), null, 'қызыл-күлгін екіұшты');
  assert.strictEqual(C.hueLambda(0, 0, 0), null);
});
function rainbowProfile(a, b, M, c) {
  const o = { M, p: new Float32Array(M).fill(1), R: new Float32Array(M), G: new Float32Array(M), B: new Float32Array(M) };
  for (let i = 0; i < M; i++) { const [r, g, bb] = bruton(a * i + b + (c || 0) * i * i); o.R[i] = 0.8 * r; o.G[i] = 0.8 * g; o.B[i] = 0.8 * bb; }   // 0.8: қанығусыз
  return o;
}
ok('calibrateByHue: сызықтық түс шкаласы ±20 нм', () => {
  [[0.5, 400], [-0.45, 700], [0.7, 380]].forEach(([a, b]) => {
    const M = 560, c = C.calibrateByHue(rainbowProfile(a, b, M)), mid = (M / 2);
    assert(c && c.kind === 'hue' && c.approx, 'калибровка жоқ ' + a);
    const err = Math.abs(C.lam(c, mid) - (a * mid + b)), errA = Math.abs(c.a - a) / Math.abs(a);
    assert(err < 20 && errA < 0.2, `a=${a}: орта қателік ${err.toFixed(1)} нм, масштаб ${errA.toFixed(2)}`);
  });
  assert.strictEqual(C.calibrateByHue({ M: 300, p: new Float32Array(300).fill(1), R: new Float32Array(300).fill(0.7), G: new Float32Array(300).fill(0.7), B: new Float32Array(300).fill(0.7) }), null, 'ақ жарық: түс жоқ');
});
ok('lam/idx: квадраттық калибровка өзара кері', () => {
  const cal = { a: 0.5, b: 385, c: -3e-5 };
  [0, 100, 450, 899].forEach(i => assert(Math.abs(C.idx(cal, C.lam(cal, i), 900) - i) < 1e-6, 'idx(lam(i)) = i'));
  assert(Math.abs(C.localDisp(cal, 450) - (0.5 - 2 * 3e-5 * 450)) < 1e-9);
  assert(Math.abs(C.disp(cal, 900) - Math.abs((C.lam(cal, 899) - C.lam(cal, 0)) / 899)) < 1e-12);
});
function cflProfileQ(cal, M, fwhm, seed) {       // CFL профилі: ixd бойынша кері есептеу (квадраттық калибровка)
  const rng = P.mulberry32(seed), gs = P.gaussSource(rng), p = new Float32Array(M), s = fwhm / 2.3548;
  const lines = [[404.66, 0.12], [435.83, 0.5], [487.7, 0.3], [544.5, 1.0], [578.0, 0.18], [611.6, 0.95], [650, 0.14], [690, 0.2]];
  for (let i = 0; i < M; i++) {
    const l = C.lam(cal, i); let v = 0.04 + 0.4 * G(l, 450, 22);
    lines.forEach(([c, h]) => { v += h * G(l, c, s); });
    p[i] = Math.max(0, v + 0.01 * gs());
  }
  return { p };
}
ok('autoCalibrateCFL: квадраттық дисперсия (объектив/перспектива)', () => {
  const tru = { a: 0.5, b: 385, c: -3.3e-5 }, M = 900, prof = cflProfileQ(tru, M, 5, 21), c = C.autoCalibrateCFL(prof);
  assert(c, 'калибровка табылмады');
  // қалыпты индекске нақты сызықтар түскен жерде сызықтық емес үлгі дәл болуы керек
  let worst = 0;
  [435.83, 544.5, 611.6, 690].forEach(wl => { const i = C.idx(tru, wl, M); worst = Math.max(worst, Math.abs(C.lam(c, i) - wl)); });
  assert(worst < 3, 'ең үлкен қателік ' + worst.toFixed(2) + ' нм, c=' + c.c + ', rms=' + c.rms.toFixed(2));
  assert(c.c && c.c < 0, 'квадраттық мүше табылуы керек: ' + c.c);
});
ok('verify: CFL көз класы (Hg + Tb/Eu) сызықтармен расталады', () => {
  const cal = { a: 0.55, b: 385 }, prof = cflProfile(cal.a, cal.b, 760, 5, 31);
  const v = C.verify(prof, cal, 5, [{ sp: C.CFL_SPECIES, conc: 1 }], [], 8000), ps = v.perSpecies[0];
  assert(ps.name === 'CFL' && ps.expected.length >= 6, 'күтілетін сызықтар ' + ps.expected.length);
  assert(ps.found / ps.expected.length >= 0.5, `табылғаны ${ps.found}/${ps.expected.length}`);   // сынақ профилінде Eu 593 мен 700 жоқ: 8 күтілгеннен ≤ 6 бар
  const bad = C.verify(cflProfile(cal.a, cal.b + 40, 760, 5, 32), { a: cal.a, b: cal.b }, 5, [{ sp: C.CFL_SPECIES, conc: 1 }], [], 8000).perSpecies[0];
  assert(bad.found < ps.found, 'ығысқан (40 нм) профильде сәйкестік төмендейді');
});

ok('сызықтық кадр мен нөлдік қараңғы кадр профильді өзгертпейді', () => {
  const img = bandImage(480, 360, 6, false), roi = C.detectBand(img), a = C.extractProfile(img, roi);
  const zero = C.toLinear({ data: new Uint8ClampedArray(480 * 360 * 4), width: 480, height: 360 });
  [C.extractProfile(C.toLinear(img), roi), C.extractProfile(img, roi, { dark: zero })].forEach(b => {
    assert.strictEqual(b.M, a.M);
    for (let i = 0; i < a.M; i++) assert(Math.abs(a.p[i] - b.p[i]) < 1e-5 && Math.abs(a.R[i] - b.R[i]) < 1e-5, 'i=' + i);
  });
  assert.throws(() => C.extractProfile(img, roi, { dark: C.toLinear({ data: new Uint8ClampedArray(4), width: 1, height: 1 }) }), /өлшемі/);
  assert.throws(() => C.addFrame(C.addFrame(null, img), { data: new Uint8ClampedArray(4), width: 1, height: 1 }), /өлшемі/);
});

const rmsOf = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / a.length); };

ok('16 кадрды орташалау кездейсоқ шуды азайтады', () => {
  const clean = bandImage(480, 360, 4, false, 0, 50, { noise: 0 }), roi = C.detectBand(clean);
  const noisy = f => bandImage(480, 360, 4, false, 0, 50, { noise: 0.03, seed: 50 + f });
  // тәуелсіз екі өлшеудің айырмасы тек кездейсоқ шуды көрсетеді (қиылудың тұрақты ығысуы қысқарады)
  const average = from => { let acc = null; for (let f = 0; f < 16; f++) acc = C.addFrame(acc, noisy(from + f)); return C.meanFrame(acc); };
  const a = average(0), b = average(16);
  assert.strictEqual(a.frames, 16);
  const single = rmsOf(C.extractProfile(noisy(0), roi).p, C.extractProfile(noisy(1), roi).p);
  const averaged = rmsOf(C.extractProfile(a, roi).p, C.extractProfile(b, roi).p);
  assert(averaged < single / 3, `шу ${single.toFixed(4)} → ${averaged.toFixed(4)}`);
});

ok('қараңғы кадр жолақ ішіндегі шағылысты алып тастайды', () => {
  const clean = bandImage(480, 360, 0, false), roi = C.detectBand(clean), ref = C.extractProfile(clean, roi);
  const lit = bandImage(480, 360, 0, false, 0, 50, { stray: 0.35 });
  const dark = C.toLinear(bandImage(480, 360, 0, false, 0, 50, { stray: 0.35, off: true, seed: 9 }));
  const raw = C.extractProfile(lit, roi), fixed = C.extractProfile(lit, roi, { dark });
  // шағылыс τ = 0.3 нүктесінде; қараңғы кадрсыз профиль сол жерде көтеріледі
  const i = Math.round((480 * 0.55 * (0.3 - 0.5) + 480 * 0.55 - roi.cx - ref.t0) / ref.step);
  assert(raw.p[i] - ref.p[i] > 0.1, 'шағылыс көрінуі керек: ' + (raw.p[i] - ref.p[i]).toFixed(3));
  assert(Math.abs(fixed.p[i] - ref.p[i]) < 0.02, 'шегерілуі керек: ' + (fixed.p[i] - ref.p[i]).toFixed(3));
});

console.log(JSON.stringify({ ok: true, tests: n }));
