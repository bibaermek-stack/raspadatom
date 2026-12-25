/* Виртуал зертханалық жұмыстар: нұсқа нөмірінен деректер, қадамдар және жауапты тексеру. Интерфейсі — labs-view.js.
   Спектрлер NIST сызықтарынан (LTE интенсивтілігі, Гаусс пішіні, аз шу) жасалады; нұсқа бірдей болса, деректер де бірдей. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'), require('../data/lines.js'), require('./tools.js'), require('./absorbance.js'));
  else { root.SL = root.SL || {}; root.SL.labwork = factory(root.SL.physics, root.SL_DATA, root.SL.tools, root.SL.absorbance); }
})(typeof window !== 'undefined' ? window : globalThis, function (P, D, T, ABS) {
  'use strict';

  var FWHM = 1.2;                 // аспаптың сызық ені, нм
  var MIN_PEAK = 0.012;           // бұдан төмен биіктік шу деп саналады

  function species(name) { return D.species.find(function (s) { return s.name === name; }); }
  function rngFor(variant, lab) { return P.mulberry32((variant * 1009 + lab * 7919) | 0); }
  function round(v, n) { var f = Math.pow(10, n); return Math.round(v * f) / f; }
  var SUP = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
  function sci(v) {
    var parts = v.toExponential(2).split('e'), exp = String(Number(parts[1]));
    return parts[0] + '·10' + exp.replace(/\d/g, function (d) { return SUP[d]; });
  }

  // lines: [{wl, amp}] -> 200–900 нм торындағы спектр; noise — аддитивті Гаусс шуы
  function synth(lines, noise, rng) {
    var y = new Float64Array(P.N), sigma = FWHM / 2.3548, gauss = P.gaussSource(rng);
    lines.forEach(function (l) {
      var a = Math.max(0, Math.ceil(P.wlToIndex(l.wl - 5 * sigma))), b = Math.min(P.N - 1, Math.floor(P.wlToIndex(l.wl + 5 * sigma)));
      for (var i = a; i <= b; i++) { var z = (P.indexToWl(i) - l.wl) / sigma; y[i] += l.amp * Math.exp(-0.5 * z * z); }
    });
    for (var j = 0; j < P.N; j++) y[j] = Math.max(0, y[j] + noise * gauss());
    return y;
  }

  // wl ± half ішіндегі ең жақын шың: орны мен биіктігі үш нүктелік log-параболамен нақтыланады
  function peakAt(y, wl, half) {
    var a = Math.max(1, Math.ceil(P.wlToIndex(wl - half))), b = Math.min(P.N - 2, Math.floor(P.wlToIndex(wl + half))), best = -1;
    for (var i = a; i <= b; i++) {
      if (y[i] < MIN_PEAK || y[i] < y[i - 1] || y[i] < y[i + 1]) continue;
      if (best < 0 || Math.abs(P.indexToWl(i) - wl) < Math.abs(P.indexToWl(best) - wl)) best = i;
    }
    if (best < 0) return null;
    var l = y[best - 1], c = y[best], r = y[best + 1], d = 0, h = c;
    if (l > 0 && r > 0) {
      var L = Math.log(l), C = Math.log(c), R = Math.log(r), den = L - 2 * C + R;
      if (den < 0) { d = 0.5 * (L - R) / den; h = Math.exp(C - 0.25 * (L - R) * d); }
    }
    return { wl: P.indexToWl(best + d), height: h };
  }

  function maxPeak(y, lo, hi) {
    var a = Math.ceil(P.wlToIndex(lo)), b = Math.floor(P.wlToIndex(hi)), m = a;
    for (var i = a; i <= b; i++) if (y[i] > y[m]) m = i;
    return peakAt(y, P.indexToWl(m), 0.5);
  }

  // ---------- №1: Бальмер сериясы ----------
  var REF_LINE = 546.074;         // Hg I жасыл сызығы, калибрлеу үшін
  function balmer(variant) {
    var rng = rngFor(variant, 1);
    var offset = round((rng() < 0.5 ? -1 : 1) * (0.8 + 1.2 * rng()), 2);
    var temp = 9000 + 500 * Math.floor(rng() * 7);
    var h = species('H I'), st = P.lteStrengths(h, temp), lines = [], wl = {}, top = 0;
    for (var n = 3; n <= 8; n++) {
      for (var i = 0; i < h.wl.length; i++) {
        if (h.levels[h.lo[i]] !== '2' || h.levels[h.up[i]] !== String(n)) continue;
        wl[n] = h.wl[i]; lines.push({ wl: h.wl[i] + offset, amp: st[i] }); top = Math.max(top, st[i]);
      }
    }
    lines.forEach(function (l) { l.amp /= top; });
    lines.push({ wl: REF_LINE + offset, amp: 0.6 });
    var limit = T.vacToAir(T.seriesLimit(2));
    function line(n, name) {
      return { id: 'h' + n, type: 'number', unit: 'нм', answer: wl[n], tol: 0.3, prompt: name + ' сызығының түзетілген толқын ұзындығы',
        hint: 'Графиктен ' + name + '-ны басып, шыңның орнын оқыңыз; одан 2-қадамдағы Δ-ны шегеріңіз.' };
    }
    return {
      title: '№1. Бальмер сериясы және Ридберг тұрақтысы',
      intro: ['Сутегі шамының спектрі калибрленбеген спектрометрмен жазылды: барлық сызық бірдей Δ-ға ығысқан. ' +
        'Калибрлеу үшін сол кадрға сынаптың 546,074 нм сызығы қосылған (оң жақтағы жеке сызық).',
        'Бальмер сериясы: 1/λ = R (1/2² − 1/n²), n = 3 (Hα), 4 (Hβ), 5 (Hγ).'],
      spectrum: { y: synth(lines, 0.002, rng), lo: 380, hi: 690 },
      steps: [
        { id: 'ref', type: 'number', unit: 'нм', answer: REF_LINE + offset, tol: 0.2, prompt: 'Калибрлеу сызығы (Hg 546,074 нм) графикте қай толқында тұр?',
          hint: '546 нм маңындағы шыңды басыңыз: орны мен биіктігі графиктің астында жазылады.' },
        { id: 'delta', type: 'number', unit: 'нм', answer: offset, tol: 0.2, prompt: 'Ығысу Δ = өлшенген − 546,074 (таңбасымен)',
          hint: 'Мысалы, шың 547,00 нм-де болса, Δ = +0,93 нм.' },
        line(3, 'Hα'), line(4, 'Hβ'), line(5, 'Hγ'),
        { id: 'r', type: 'number', unit: '×10⁷ м⁻¹', answer: T.RH / 1e7, rel: 0.001, prompt: 'Ридберг тұрақтысы R (үш сызықтан алынған орташа мән)',
          hint: 'Әр сызық үшін R = 1 / (λ·(1/4 − 1/n²)), λ метрмен. Мысалы, Hα: R = 36 / (5·λ).',
          explain: 'Сутегі үшін кестелік мән R_H = 1,09678·10⁷ м⁻¹.' },
        { id: 'air', type: 'choice', answer: 0, prompt: 'Ауадағы λ-мен есептелген R кестелік R_H-тан неге шамамен 0,03 % үлкен?',
          options: ['Формулаға вакуумдағы λ керек, ал ауада λ сәл қысқа', 'Детектордың шуы R-ді әрқашан үлкейтеді', 'Ядро массасы ескерілмеген'],
          hint: 'Ауада жарық вакуумдағыдан баяу таралады (n ≈ 1,0003).' },
        { id: 'limit', type: 'number', unit: 'нм', answer: limit, tol: 0.5, prompt: 'Бальмер сериясының шегі (n → ∞) қай толқында?',
          hint: '1/λ = R/4, яғни λ = 4/R.' }
      ]
    };
  }

  // ---------- №2: белгісіз шам ----------
  var LAMPS = [['H', 'Сутегі', 10000], ['He', 'Гелий', 15000], ['Li', 'Литий', 5000], ['Na', 'Натрий', 5000],
    ['K', 'Калий', 5000], ['Hg', 'Сынап', 9000], ['Ne', 'Неон', 15000]];
  var LAMP_PAIRS = (function () {
    var pairs = [];
    for (var i = 0; i < LAMPS.length; i++) for (var j = i + 1; j < LAMPS.length; j++) pairs.push([i, j]);
    var rng = P.mulberry32(20261225);
    for (var k = pairs.length - 1; k > 0; k--) { var m = Math.floor(rng() * (k + 1)), t = pairs[k]; pairs[k] = pairs[m]; pairs[m] = t; }
    return pairs;
  })();
  function lampLines(sym, temp, scale) {
    var sp = species(sym + ' I'), st = P.lteStrengths(sp, temp), top = 0, i;
    for (i = 0; i < st.length; i++) if (sp.wl[i] >= 380 && sp.wl[i] <= 800) top = Math.max(top, st[i]);
    var out = [];
    for (i = 0; i < st.length; i++) if (sp.wl[i] >= 380 && sp.wl[i] <= 800 && st[i] >= 0.02 * top) out.push({ wl: sp.wl[i], amp: scale * st[i] / top });
    return out;
  }
  function lamp(variant) {
    var rng = rngFor(variant, 2);
    var pair = LAMP_PAIRS[(variant - 1) % LAMP_PAIRS.length];
    var first = rng() < 0.5 ? 0 : 1;
    var a = LAMPS[pair[first]], b = LAMPS[pair[1 - first]];
    var lines = lampLines(a[0], a[2], 1).concat(lampLines(b[0], b[2], 0.7));
    var y = synth(lines, 0.002, rng);
    var top = maxPeak(y, 380, 800), accept = [top.wl];
    for (var i = 1; i < P.N - 1; i++) {   // биіктігі бірдей дерлік шыңдардың кез келгені дұрыс
      if (y[i] >= 0.97 * top.height && y[i] >= y[i - 1] && y[i] >= y[i + 1]) accept.push(P.indexToWl(i));
    }
    return {
      title: '№2. Белгісіз шам',
      intro: ['Разрядтық шамда төмендегі тізімнен екі элемент бар. Сызықтарын тауып, қайсысы екенін анықтаңыз.',
        'Көмек: «Анықтамалық» бөлімінде сызықтарды толқын ұзындығы бойынша іздеуге болады.'],
      spectrum: { y: y, lo: 380, hi: 800 },
      steps: [
        { id: 'top', type: 'number', unit: 'нм', answer: top.wl, accept: accept, tol: 0.5, prompt: 'Ең биік шыңның толқын ұзындығы',
          hint: 'Ең биік шыңды басыңыз.' },
        { id: 'pair', type: 'pair', answer: [a[0], b[0]], prompt: 'Шамда қандай екі элемент бар?',
          options: LAMPS.map(function (l) { return { value: l[0], label: l[0] + ' — ' + l[1] }; }),
          hint: 'Әр элементтен кемінде екі сызық тауып тексеріңіз. Бір ғана сәйкестік жеткіліксіз.' },
        { id: 'kind', type: 'choice', answer: 1, prompt: 'Бұл қандай спектр?', options: ['Үздіксіз спектр', 'Сызықтық (эмиссиялық) спектр', 'Жұтылу спектрі'],
          hint: 'Қозған газ тек белгілі толқындарда сәуле шығарады.' }
      ]
    };
  }

  // ---------- №3: плазма температурасы ----------
  var FE_LINES = [376.554, 382.588, 388.628, 404.581, 438.354, 495.760];
  function feLine(wl) {
    var sp = species('Fe I');
    for (var i = 0; i < sp.wl.length; i++) if (Math.abs(sp.wl[i] - wl) < 0.0015) return { wl: sp.wl[i], ga: sp.ga[i], ek: sp.ek[i] };
    throw new Error('Fe I сызығы жоқ: ' + wl);
  }
  // Больцман графигі: x = E_k, y = ln(I·λ/gA); көлбеуі −1/kT
  function boltzmannFit(lines, heights) {
    var x = lines.map(function (l) { return l.ek; });
    var y = lines.map(function (l, i) { return Math.log(heights[i] * l.wl / l.ga); });
    var f = ABS.linearFit(x, y);
    return { x: x, y: y, slope: f.k, intercept: f.b, T: -1 / (P.KB * f.k), r2: f.r2 };
  }
  function plasma(variant) {
    var rng = rngFor(variant, 3);
    var temp = 8000 + 250 * Math.floor(rng() * 13);
    var lines = FE_LINES.map(feLine), top = 0;
    var amps = lines.map(function (l) { var v = l.ga / l.wl * Math.exp(-l.ek / (P.KB * temp)); top = Math.max(top, v); return v; })
      .map(function (v) { return v / top; });
    var y = synth(lines.map(function (l, i) { return { wl: l.wl, amp: amps[i] }; }), 0.0015, rng);
    return {
      title: '№3. Плазма температурасы (Больцман графигі)',
      intro: ['Темір буының плазмасы. Қабаттаспайтын алты Fe I сызығы ғана көрсетілген (толық темір спектрі әлдеқайда тығыз).',
        'LTE жағдайында I ∝ (g_k A_ki / λ)·exp(−E_k/kT), сондықтан ln(Iλ/g_kA_ki) нүктелері E_k бойынша көлбеуі −1/kT түзуге жатады.'],
      spectrum: { y: y, lo: 368, hi: 505 },
      table: { head: ['λ, нм', 'g_k·A_ki, с⁻¹', 'E_k, эВ'],
        rows: lines.map(function (l) { return [l.wl.toFixed(3), sci(l.ga), l.ek.toFixed(3)]; }) },
      lines: lines, temperature: temp,
      steps: [
        { id: 'heights', type: 'series', unit: '', prompt: 'Алты сызықтың биіктігін графиктен өлшеңіз',
          items: amps.map(function (v, i) { return { label: lines[i].wl.toFixed(2) + ' нм', answer: v, tol: Math.max(0.008, 0.08 * v) }; }),
          hint: 'Кестедегі толқынды «λ маңы» өрісіне жазып не шыңды басып, биіктігін көшіріңіз.' },
        { id: 't', type: 'number', unit: 'K', answer: temp, rel: 0.08, prompt: 'Плазма температурасы (графиктің көлбеуінен)',
          hint: 'T = −1 / (k·көлбеу), k = 8,617·10⁻⁵ эВ/K. Графикте көлбеу жазылған.' },
        { id: 'slope', type: 'choice', answer: 0, prompt: 'Температура екі есе артса, Больцман түзуі қалай өзгереді?',
          options: ['Жазықтау болады: көлбеудің модулі 2 есе кемиді', 'Тігірек болады: көлбеудің модулі 2 есе артады', 'Өзгермейді'],
          hint: 'Көлбеу −1/kT-ге тең.' }
      ]
    };
  }

  // ---------- №4: Бугер–Ламберт–Бер ----------
  var STANDARDS = [5, 10, 20, 30, 40];
  function beer(variant) {
    var rng = rngFor(variant, 4), gauss = P.gaussSource(rng);
    var k = 0.015 + 0.015 * rng(), cx = 8 + 27 * rng();
    var i0 = Math.round(38000 + 8000 * rng()), dark = Math.round(800 + 800 * rng());
    function intensity(c) { return Math.round(dark + (i0 - dark) * Math.pow(10, -k * c) + 15 * gauss()); }
    var readings = STANDARDS.map(intensity), unknown = intensity(cx);
    function absorbance(i) { return -Math.log10((i - dark) / (i0 - dark)); }
    var A = readings.map(absorbance), fit = ABS.linearFit(STANDARDS, A), ax = absorbance(unknown);
    var rows = [['Таза еріткіш (эталон) I₀', '0', String(i0)], ['Қараңғы кадр D', '—', String(dark)]];
    STANDARDS.forEach(function (c, i) { rows.push(['Стандарт ' + (i + 1), String(c), String(readings[i])]); });
    rows.push(['Белгісіз ерітінді', '?', String(unknown)]);
    return {
      title: '№4. Бугер–Ламберт–Бер заңы',
      intro: ['Боялған ерітіндінің жұтылу максимумындағы қарқындылықтар өлшенді. Белгісіз ерітіндінің концентрациясын табыңыз.',
        'Жұтылу: A = −lg((I − D)/(I₀ − D)). Заң бойынша A = ε·l·c, сондықтан A–c графигі түзу.'],
      table: { head: ['Ерітінді', 'c, мг/л', 'I, санақ'], rows: rows },
      concentrations: STANDARDS,
      steps: [
        { id: 'a', type: 'series', unit: '', prompt: 'Бес стандарттың жұтылуын есептеңіз (үтірден кейін 3 таңба)',
          items: A.map(function (v, i) { return { label: STANDARDS[i] + ' мг/л', answer: v, tol: 0.006 }; }),
          hint: 'Алдымен I₀ − D мен I − D айырмаларын есептеңіз.' },
        { id: 'k', type: 'number', unit: 'л/мг', answer: fit.k, rel: 0.03, prompt: 'Калибрлеу түзуінің көлбеуі k',
          hint: 'A = k·c + b. Ең кіші квадраттар не графиктегі екі алыс нүкте: k ≈ ΔA/Δc.' },
        { id: 'ax', type: 'number', unit: '', answer: ax, tol: 0.006, prompt: 'Белгісіз ерітіндінің жұтылуы A',
          hint: 'Дәл стандарттардағыдай формуламен.' },
        { id: 'cx', type: 'number', unit: 'мг/л', answer: (ax - fit.b) / fit.k, rel: 0.04, prompt: 'Белгісіз ерітіндінің концентрациясы',
          hint: 'c = (A − b)/k; b — түзудің бос мүшесі (нөлге жуық).' },
        { id: 'path', type: 'choice', answer: 0, prompt: 'Кюветадағы оптикалық жолды l екі есе арттырса, A қалай өзгереді?',
          options: ['2 есе артады', '4 есе артады', 'Өзгермейді'], hint: 'A = ε·l·c.' }
      ]
    };
  }

  var LABS = [
    { id: 'balmer', title: '№1. Бальмер сериясы және Ридберг тұрақтысы', build: balmer },
    { id: 'lamp', title: '№2. Белгісіз шам', build: lamp },
    { id: 'boltzmann', title: '№3. Плазма температурасы', build: plasma },
    { id: 'beer', title: '№4. Бугер–Ламберт–Бер заңы', build: beer }
  ];

  function variantNumber(v) {
    var n = Math.floor(Number(v));
    return n >= 1 && n <= 999 ? n : 1;
  }
  function build(id, variant) {
    var lab = LABS.find(function (l) { return l.id === id; });
    if (!lab) throw new Error('Белгісіз жұмыс: ' + id);
    var out = lab.build(variantNumber(variant));
    out.id = id;
    out.variant = variantNumber(variant);
    return out;
  }

  // қазақша жазуда ондық бөлгіш үтір болуы мүмкін
  function parseNumber(text) {
    var s = String(text === undefined || text === null ? '' : text).replace(/\s/g, '').replace(/[−–]/g, '-').replace(',', '.');
    return /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN;
  }
  function near(v, answers, tol, rel) {
    return answers.some(function (a) { return Math.abs(v - a) <= (tol !== undefined ? tol : rel * Math.abs(a)); });
  }
  // value: сан мәтіні / таңдау индексі / [екі мән] / [мәндер]
  function check(step, value) {
    if (step.type === 'choice') {
      var i = parseNumber(value);
      if (isNaN(i)) return { ok: false, message: 'Жауапты таңдаңыз.' };
      return { ok: i === step.answer };
    }
    if (step.type === 'pair') {
      if (!value || !value[0] || !value[1]) return { ok: false, message: 'Екі элементті де таңдаңыз.' };
      if (value[0] === value[1]) return { ok: false, message: 'Екі түрлі элемент таңдаңыз.' };
      var parts = value.map(function (v) { return step.answer.indexOf(v) >= 0; });
      return { ok: parts[0] && parts[1], parts: parts };
    }
    if (step.type === 'series') {
      var nums = step.items.map(function (it, k) { return parseNumber(value && value[k]); });
      if (nums.some(isNaN)) return { ok: false, message: 'Барлық өрісті толтырыңыз.' };
      var good = nums.map(function (v, k) { return near(v, [step.items[k].answer], step.items[k].tol, step.items[k].rel); });
      return { ok: good.every(Boolean), parts: good };
    }
    var n = parseNumber(value);
    if (isNaN(n)) return { ok: false, message: 'Сан енгізіңіз.' };
    return { ok: near(n, step.accept || [step.answer], step.tol, step.rel) };
  }

  function score(lab, record) {
    var done = (record && record.steps) || {};
    return { correct: lab.steps.filter(function (s) { return done[s.id] && done[s.id].ok; }).length, total: lab.steps.length };
  }

  return { LABS: LABS, build: build, check: check, score: score, parseNumber: parseNumber, peakAt: peakAt,
    boltzmannFit: boltzmannFit, variantNumber: variantNumber };
});
