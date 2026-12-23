/* Анықтамалық: NIST сызықтарын іздеу, периодтық кестедегі орын және CSV.
   «Күші» — сол түрдің T кезіндегі ең күшті LTE сызығына қатынасы (NIST Rel мәндері элементтер арасында салыстырылмайды). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'));
  else { root.SL = root.SL || {}; root.SL.reference = factory(root.SL.physics); }
})(typeof window !== 'undefined' ? window : globalThis, function (P) {
  'use strict';

  var SYMBOLS = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
    'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
    'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn').split(' ');

  // {row, col} — 18 бағанды кестедегі орын; лантаноидтар (58–71) көрсетілмейді
  function position(z) {
    if (z === 1) return { row: 1, col: 1 };
    if (z === 2) return { row: 1, col: 18 };
    if (z <= 10) return { row: 2, col: z <= 4 ? z - 2 : z + 8 };
    if (z <= 18) return { row: 3, col: z <= 12 ? z - 10 : z };
    if (z <= 36) return { row: 4, col: z - 18 };
    if (z <= 54) return { row: 5, col: z - 36 };
    if (z <= 57) return { row: 6, col: z - 54 };
    if (z <= 71) return null;
    return { row: 6, col: z - 68 };
  }

  var cache = {};
  function relative(sp, T) {
    var key = sp.name + '@' + T;
    if (!cache[key]) {
      var st = P.lteStrengths(sp, T), top = 0;
      for (var i = 0; i < st.length; i++) if (st[i] > top) top = st[i];
      for (i = 0; i < st.length; i++) st[i] /= top || 1;
      cache[key] = st;
    }
    return cache[key];
  }

  // opts: {name|'', lo, hi, center, tol, T, sort: 'wl'|'strength'}
  function search(species, opts) {
    var T = opts.T || 8000, lo = opts.lo, hi = opts.hi;
    if (isFinite(opts.center) && opts.center > 0) {
      var tol = opts.tol > 0 ? opts.tol : 0.5;
      lo = opts.center - tol; hi = opts.center + tol;
    }
    if (!(lo > 0)) lo = 0;
    if (!(hi > 0)) hi = Infinity;
    var rows = [];
    species.forEach(function (sp) {
      if (opts.name && sp.name !== opts.name) return;
      var rel = relative(sp, T);
      for (var i = 0; i < sp.wl.length; i++) {
        if (sp.wl[i] >= lo && sp.wl[i] <= hi) rows.push({ sp: sp, i: i, wl: sp.wl[i], strength: rel[i] });
      }
    });
    rows.sort(opts.sort === 'strength'
      ? function (a, b) { return b.strength - a.strength || a.wl - b.wl; }
      : function (a, b) { return a.wl - b.wl || b.strength - a.strength; });
    return rows;
  }

  function topVisible(sp, T, n) {
    return search([sp], { T: T, lo: 380, hi: 780, sort: 'strength' }).slice(0, n);
  }

  function level(sp, j) { return P.parseLevel(sp.levels[j]).label; }

  function toCSV(rows) {
    var q = function (v) { return /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v); };
    var out = ['species,wavelength_nm,relative_strength,aki_s-1,ei_ev,ek_ev,lower_level,upper_level,nist_rel'];
    rows.forEach(function (r) {
      var sp = r.sp, i = r.i;
      out.push([sp.name, r.wl, r.strength.toPrecision(4), sp.aki[i] || '', sp.ei[i], sp.ek[i],
        q(level(sp, sp.lo[i])), q(level(sp, sp.up[i])), sp.rel[i]].join(','));
    });
    return out.join('\r\n') + '\r\n';
  }

  return { SYMBOLS: SYMBOLS, position: position, relative: relative, search: search, topVisible: topVisible, level: level, toCSV: toCSV };
});
