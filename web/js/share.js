/* Зертхана күйін сілтемеге жазу және оқу:  #lab?s=Na_I:0.8,Hg_I:1&T=8000&fwhm=1.2&...
   Сілтемеден келген мәндер тексеріледі: бейтаныс түр алынып тасталады, сандар сырғытпа шегіне қысылады. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SL = root.SL || {}; root.SL.share = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var PREFIX = '#lab?';
  var MAX_SPECIES = 3, CONC_MIN = 0.1, CONC_MAX = 1;
  // [күйдегі атау, сілтемедегі атау, ең аз, ең көп, таңба саны] — шектер web/index.html сырғытпаларымен бірдей
  var NUMBERS = [
    ['T', 'T', 4000, 15000, 0], ['fwhm', 'w', 0.6, 3, 2], ['eta', 'eta', 0, 1, 2], ['noise', 'n', 0, 0.06, 5],
    ['shift', 'sh', -1, 1, 2], ['tau', 'tau', 0.2, 6, 1], ['exposure', 'ex', 0.3, 4, 1], ['seed', 'seed', 0, 1e7, 0]
  ];
  var CHOICES = [
    ['mode', 'm', { e: 'emission', a: 'absorption' }],
    ['range', 'r', { full: 'full', vis: 'vis' }],
    ['scale', 'y', { lin: 'lin', log: 'log' }]
  ];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function trim(v, digits) { return String(+v.toFixed(digits)); }
  function keyOf(map, value) { return Object.keys(map).filter(function (k) { return map[k] === value; })[0]; }

  function encode(state) {
    var parts = ['s=' + state.sel.map(function (s) {
      return encodeURIComponent(s.name.replace(/ /g, '_')) + ':' + trim(s.conc, 2);
    }).join(',')];
    NUMBERS.forEach(function (f) {
      var v = state[f[0]];
      if (typeof v === 'number' && isFinite(v)) parts.push(f[1] + '=' + trim(v, f[4]));
    });
    CHOICES.forEach(function (c) {
      var k = keyOf(c[2], state[c[0]]);
      if (k) parts.push(c[1] + '=' + k);
    });
    return PREFIX + parts.join('&');
  }

  // known: түр аты -> кез келген мән (жоқ түр алынып тасталады). Жарамсыз болса null.
  function decode(hash, known) {
    if (typeof hash !== 'string' || hash.indexOf(PREFIX) !== 0) return null;
    var params = {};
    hash.slice(PREFIX.length).split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) params[kv.slice(0, i)] = kv.slice(i + 1);
    });
    var sel = [], seen = {};
    String(params.s || '').split(',').forEach(function (item) {
      var bits = item.split(':'), name;
      try { name = decodeURIComponent(bits[0]).replace(/_/g, ' '); } catch (e) { return; }
      var conc = bits.length > 1 ? Number(bits[1]) : 1;
      if (!Object.prototype.hasOwnProperty.call(known, name) || seen[name] || !isFinite(conc) || sel.length >= MAX_SPECIES) return;
      seen[name] = true;
      sel.push({ name: name, conc: clamp(conc, CONC_MIN, CONC_MAX) });
    });
    if (!sel.length) return null;
    var out = { sel: sel };
    NUMBERS.forEach(function (f) {
      if (params[f[1]] === undefined || params[f[1]] === '') return;
      var v = Number(params[f[1]]);
      if (!isFinite(v)) return;
      v = clamp(v, f[2], f[3]);
      out[f[0]] = f[4] === 0 ? Math.round(v) : v;
    });
    CHOICES.forEach(function (c) {
      var v = params[c[1]];
      if (v !== undefined && Object.prototype.hasOwnProperty.call(c[2], v)) out[c[0]] = c[2][v];
    });
    return out;
  }

  return { PREFIX: PREFIX, encode: encode, decode: decode };
});
