/* Больцман графигі: өлшенген спектрдің оқшау сызықтарынан плазма температурасы.
   LTE, оптикалық жұқа плазмада ln(I·λ / g_k·A_ki) = const − E_k / (k·T).
   Тек NIST-те A_ki бар сызықтар алынады (бағаланған A_ki графикті бұзады), ал I — шыңның жергілікті фоннан биіктігі.
   Спектрометрдің спектрлік сезімталдығы түзетілген деп есептеледі; өзіндік жұтылу ескерілмейді. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'));
  else { root.SL = root.SL || {}; root.SL.boltzmann = factory(root.SL.physics); }
})(typeof window !== 'undefined' ? window : globalThis, function (P) {
  'use strict';

  var LO = P.LO, DX = P.DX, N = P.N, KB = P.KB;
  var TOL = 1.0;                       // нм: шың мен NIST сызығының айырмасы
  var FWHM_RANGE = [1.3, 6];           // нм: шыңдардың ені осы аралықта бағаланады (1.3 — тегістеу ені)
  var SAME_EK = 0.15;                  // эВ: бір шыңдағы E_k-сы жақын сызықтар (мультиплет) бірге алынады
  var BLEND = 0.25;                    // бөгде сызықтардың болжамды үлесі осы топтың өзінен осыдан аспауы керек
  var BASE_WINDOW = 5;                 // нм: жергілікті фон — осы терезедегі мәндердің 10-перцентилі
  var MIN_SNR = 5, MIN_HEIGHT = 0.01;  // қабылданатын шың: шудан 5 есе жоғары және ең күшті сызықтың 1 %-ынан үлкен
  var MODEL_ERR = 0.1;                 // ln I-дің шуға тәуелсіз қатесі (A_ki дәлдігі, сызық араласуы)
  var MIN_POINTS = 4, MIN_SPAN = 1.5;  // эВ
  var MIN_LEVELS = 3, LEVEL_GAP = 0.1; // екі деңгей ғана болса, түзу кез келген нүктеден өтеді: заң тексерілмейді
  var MAX_REL_ERR = 0.15;              // T-ның салыстырмалы стандарт қатесі
  var T_RANGE = [3000, 25000];
  var MIN_R2 = 0.85;                   // нүктелер түзуге осыдан нашар жатса, Больцман моделі сипаттамайды

  function baseline(x, measured, wl) {
    var a = Math.max(0, Math.round((wl - BASE_WINDOW - LO) / DX)), b = Math.min(N - 1, Math.round((wl + BASE_WINDOW - LO) / DX));
    var v = [];
    for (var i = a; i <= b; i++) if (measured[i]) v.push(x[i]);
    if (!v.length) return 0;
    v.sort(function (p, q) { return p - q; });
    return v[Math.floor(0.1 * (v.length - 1))];
  }

  function nearestPeak(peaks, wl) {
    var best = null, d = TOL;
    for (var i = 0; i < peaks.length; i++) {
      var e = Math.abs(peaks[i].wl - wl);
      if (e <= d) { d = e; best = peaks[i]; }
    }
    return best;
  }

  // шыңдардың жарты айқындылық деңгейіндегі ені (араласу аз болатын тар жағы бойынша), медианасы
  function peakWidth(x, peaks) {
    var widths = [], limit = Math.round(FWHM_RANGE[1] / DX);
    peaks.slice().sort(function (a, c) { return c.prom - a.prom; }).slice(0, 20).forEach(function (pk) {
      var i = Math.round((pk.wl - LO) / DX), level = pk.h - pk.prom / 2, l = 0, r = 0;
      while (l < limit && i - l - 1 >= 0 && x[i - l - 1] > level) l++;
      while (r < limit && i + r + 1 < N && x[i + r + 1] > level) r++;
      widths.push((2 * Math.min(l, r) + 1) * DX);
    });
    widths.sort(function (a, c) { return a - c; });
    var w = widths.length ? widths[widths.length >> 1] : FWHM_RANGE[0];
    return Math.min(FWHM_RANGE[1], Math.max(FWHM_RANGE[0], w));
  }

  // түрдің өлшенген аймақтағы LTE күші (ең күштісі = 1) және шыңдардан алынған масштабы (концентрация бағасы)
  function prepare(sp, T, grid, peaks) {
    var st = P.lteStrengths(sp, T), lines = [], max = 0, i;
    for (i = 0; i < st.length; i++) {
      var b = Math.round((sp.wl[i] - LO) / DX);
      if (b < 0 || b >= N || !grid.measured[b]) continue;
      lines.push({ i: i, wl: sp.wl[i], p: st[i] });
      if (st[i] > max) max = st[i];
    }
    lines.forEach(function (l) { l.p /= max || 1; });
    var ratios = [];
    lines.slice().sort(function (a, c) { return c.p - a.p; }).slice(0, 6).forEach(function (l) {
      var pk = nearestPeak(peaks, l.wl);
      if (pk && l.p > 0.05) ratios.push(Math.max(pk.h - baseline(grid.x, grid.measured, l.wl), 0) / l.p);
    });
    ratios.sort(function (a, c) { return a - c; });
    return { sp: sp, lines: lines, scale: ratios.length ? ratios[Math.floor((ratios.length - 1) / 2)] : 0 };
  }

  // group сызықтарына басқа сызықтар (кез келген түрдікі) қосатын болжамды интенсивтілік
  function interference(all, own, group, wl, sigma) {
    var sum = 0;
    for (var s = 0; s < all.length; s++) {
      var e = all[s];
      if (!e.scale) continue;
      for (var j = 0; j < e.lines.length; j++) {
        var l = e.lines[j], d = (l.wl - wl) / sigma;
        if (e === own && group.has(l.i)) continue;
        if (d > -3 && d < 3) sum += e.scale * l.p * Math.exp(-0.5 * d * d);
      }
    }
    return sum;
  }

  // бір шыңға түсетін A_ki белгілі, E_k-сы жақын сызықтардың тобы: негізгісі — ең күштісі
  function groups(entry, peaks) {
    var sp = entry.sp, byPeak = new Map();
    entry.lines.forEach(function (l) {
      var pk = sp.aki[l.i] > 0 && l.p >= 0.001 && nearestPeak(peaks, l.wl);
      if (!pk) return;
      if (!byPeak.has(pk)) byPeak.set(pk, []);
      byPeak.get(pk).push(l);
    });
    var out = [];
    byPeak.forEach(function (lines, pk) {
      lines.sort(function (a, c) { return c.p - a.p; });
      var main = lines[0];
      if (main.p >= 0.005) {
        out.push({ peak: pk, main: main, lines: lines.filter(function (l) { return Math.abs(sp.ek[l.i] - sp.ek[main.i]) <= SAME_EK; }) });
      }
    });
    return out;
  }

  // оқшау, анықталған нүктелер: y = ln(I / Σ g_k·A_ki/λ)
  function selectPoints(entry, all, grid, peaks, sigma) {
    var sp = entry.sp, points = [];
    groups(entry, peaks).forEach(function (g) {
      var wl = g.main.wl, I = g.peak.h - baseline(grid.x, grid.measured, wl);
      if (!(I >= MIN_HEIGHT && I >= MIN_SNR * grid.noise)) return;
      var strength = 0, expected = 0, ek = 0, ids = new Set();
      g.lines.forEach(function (l) {
        var s = sp.gk[l.i] * sp.aki[l.i] / l.wl;
        strength += s; ek += s * sp.ek[l.i]; expected += l.p; ids.add(l.i);
      });
      if (interference(all, entry, ids, wl, sigma) > BLEND * entry.scale * expected) return;
      points.push({
        wl: wl, ek: ek / strength, resonance: sp.ei[g.main.i] < 0.05, I: I, count: g.lines.length,
        y: Math.log(I / strength), w: 1 / (Math.pow(grid.noise / I, 2) + MODEL_ERR * MODEL_ERR)
      });
    });
    // резонанс сызықтары өзіндік жұтылудан әлсірейді: қалғандары жеткілікті болса, алынып тасталады
    var others = points.filter(function (p) { return !p.resonance; });
    if (others.length >= MIN_POINTS) points = others;
    return points.sort(function (a, b) { return a.ek - b.ek; });
  }

  function weightedLine(pts, w) {
    var S = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0;
    pts.forEach(function (p, i) { S += w[i]; Sx += w[i] * p.ek; Sy += w[i] * p.y; Sxx += w[i] * p.ek * p.ek; Sxy += w[i] * p.ek * p.y; });
    var det = S * Sxx - Sx * Sx;
    var slope = (S * Sxy - Sx * Sy) / det;
    return { slope: slope, intercept: (Sy - slope * Sx) / S, det: det, S: S, Sy: Sy };
  }

  // Huber салмақтарымен қайталанатын түзу: бірлі-жарым араласқан не жұтылған сызық графикті бұрмаламайды
  function fit(pts) {
    var w = pts.map(function (p) { return p.w; }), line = weightedLine(pts, w);
    for (var it = 0; it < 4; it++) {
      var r = pts.map(function (p) { return (p.y - line.intercept - line.slope * p.ek) * Math.sqrt(p.w); });
      var a = r.map(Math.abs).sort(function (p, q) { return p - q; });
      var scale = Math.max(1.4826 * a[Math.floor(a.length / 2)], 1);
      w = pts.map(function (p, i) { return p.w * Math.min(1, 1.5 * scale / Math.max(Math.abs(r[i]), 1e-12)); });
      line = weightedLine(pts, w);
    }
    // қате мен R² бастапқы салмақтармен есептеледі: түзуден алыс нүктелер (араласу, жұтылу, сезімталдық) сенімді төмендетеді
    var base = pts.map(function (p) { return p.w; }), ref = weightedLine(pts, base), mean = ref.Sy / ref.S;
    var chi = 0, tot = 0;
    pts.forEach(function (p, i) {
      p.fit = line.intercept + line.slope * p.ek;
      var e = p.y - p.fit;
      chi += base[i] * e * e;
      tot += base[i] * (p.y - mean) * (p.y - mean);
    });
    var chiRed = chi / Math.max(pts.length - 2, 1);
    return {
      slope: line.slope, intercept: line.intercept,
      // нүктелер аз болғанда шашырау кездейсоқ кіші болуы мүмкін: болжамды қатеден дәлірек деп есептемейміз
      slopeErr: Math.sqrt(Math.max(chiRed, 1) * ref.S / ref.det), r2: tot > 0 ? 1 - chi / tot : 0
    };
  }

  function evaluate(name, points) {
    var out = { name: name, points: points, T: null, sigmaT: null, r2: null, reason: null };
    if (points.length < MIN_POINTS) { out.reason = 'few-lines'; return out; }
    var span = points[points.length - 1].ek - points[0].ek;
    if (span < MIN_SPAN) { out.reason = 'narrow-range'; return out; }
    var levels = points.reduce(function (n, q, i) { return n + (i === 0 || q.ek - points[i - 1].ek > LEVEL_GAP ? 1 : 0); }, 0);
    if (levels < MIN_LEVELS) { out.reason = 'two-levels'; return out; }
    var f = fit(points);
    out.slope = f.slope; out.intercept = f.intercept; out.r2 = f.r2;
    if (!(f.slope < 0)) { out.reason = 'bad-slope'; return out; }
    if (!(f.r2 >= MIN_R2)) { out.reason = 'poor-fit'; return out; }
    out.T = -1 / (KB * f.slope);
    out.sigmaT = out.T * f.slopeErr / -f.slope;
    if (out.sigmaT > MAX_REL_ERR * out.T) out.reason = 'uncertain';
    else if (out.T < T_RANGE[0] || out.T > T_RANGE[1]) out.reason = 'bad-slope';
    return out;
  }

  // targets: бағаланатын түрлер; context: сол спектрдегі басқа табылған түрлер (сызық араласуы үшін)
  // -> { species: [evaluate()], T, sigmaT } (T — сәтті графиктердің салмақталған орташасы, болмаса null)
  function analyse(grid, peaks, targets, context, T0) {
    var T = Math.min(P.T_MAX, Math.max(P.T_MIN, T0 || 10000)), results = [], combined = null, sigma = null;
    var width = peakWidth(grid.x, peaks) / 2.3548;
    // екі рет: бірінші бағалаудың T-сы сызықтарды іріктеуді нақтылайды
    for (var pass = 0; pass < 2; pass++) {
      var all = targets.concat(context).map(function (sp) { return prepare(sp, T, grid, peaks); });
      results = all.slice(0, targets.length).map(function (e) { return evaluate(e.sp.name, selectPoints(e, all, grid, peaks, width)); });
      var good = results.filter(function (r) { return !r.reason; });
      if (!good.length) { combined = sigma = null; break; }
      var W = 0, WT = 0;
      good.forEach(function (r) { var w = 1 / Math.pow(Math.max(r.sigmaT, 0.03 * r.T), 2); W += w; WT += w * r.T; });
      combined = WT / W;
      sigma = Math.sqrt(1 / W);
      T = Math.min(P.T_MAX, Math.max(P.T_MIN, combined));
    }
    return { species: results, T: combined, sigmaT: sigma, fwhm: width * 2.3548 };
  }

  return { MIN_POINTS: MIN_POINTS, MIN_SPAN: MIN_SPAN, analyse: analyse };
});
