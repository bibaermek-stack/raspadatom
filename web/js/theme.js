/* Тақырып: жүйе → қараңғы → ашық. CSS data-theme арқылы ауысады; canvas-тар MutationObserver-мен қайта салынады. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SL = root.SL || {}; root.SL.theme = factory(); root.SL.theme.init(root); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var ORDER = ['system', 'dark', 'light'], KEY = 'spectra-theme';
  var LABEL = { system: 'Жүйе', dark: 'Қараңғы', light: 'Ашық' };

  function next(t) { return ORDER[(ORDER.indexOf(t) + 1) % ORDER.length]; }
  function read(storage) {
    try { var v = storage.getItem(KEY); return ORDER.indexOf(v) >= 0 ? v : 'system'; } catch (e) { return 'system'; }
  }
  function apply(doc, t) {
    if (t === 'system') doc.documentElement.removeAttribute('data-theme');
    else doc.documentElement.setAttribute('data-theme', t);
  }

  function init(win) {
    var doc = win.document, btn = doc.getElementById('themeBtn'), storage = null;
    try { storage = win.localStorage; } catch (e) { /* жабық орта: тақырып тек осы бетте */ }
    var t = storage ? read(storage) : 'system';
    function show() {
      apply(doc, t);
      if (!btn) return;
      btn.textContent = '◐ ' + LABEL[t];
      btn.setAttribute('aria-label', 'Тақырып: ' + LABEL[t] + '. Ауыстыру үшін басыңыз');
    }
    if (btn) btn.addEventListener('click', function () {
      t = next(t);
      try { if (storage) storage.setItem(KEY, t); } catch (e) { /* сақталмаса да ауысады */ }
      show();
    });
    show();
  }

  return { ORDER: ORDER, KEY: KEY, next: next, read: read, apply: apply, init: init };
});
