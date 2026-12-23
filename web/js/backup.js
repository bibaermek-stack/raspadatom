/* Өлшеулер тарихының резервтік көшірмесі (JSON): барлығын бір файлға шығару және қайта жүктеу.
   Әр жазба measurements.create арқылы тексеріледі; бірдей жазба екінші рет қосылмайды. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SL = root.SL || {}; root.SL.backup = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var FORMAT = 'spectra-lab-measurements', VERSION = 1;
  var MAX_BYTES = 20 * 1024 * 1024, MAX_RECORDS = 500;

  function toJSON(records, now) {
    return JSON.stringify({
      format: FORMAT, version: VERSION, exportedAt: new Date(now === undefined ? Date.now() : now).toISOString(),
      records: records.map(function (r) {
        return { name: r.name, source: r.source, createdAt: r.createdAt, wavelengths: r.wavelengths, intensity: r.intensity, peaks: r.peaks };
      })
    });
  }

  // create — measurements.create
  function parse(text, create) {
    if (text.length > MAX_BYTES) throw new Error('Көшірме файлы тым үлкен.');
    var data;
    try { data = JSON.parse(text); } catch (error) { throw new Error('Бұл JSON файлы емес.'); }
    if (!data || data.format !== FORMAT || !Array.isArray(data.records)) throw new Error('Бұл өлшеулердің көшірме файлы емес.');
    if (data.version !== VERSION) throw new Error('Көшірменің нұсқасы қолдау таппайды.');
    if (data.records.length > MAX_RECORDS) throw new Error('Көшірмеде жазба тым көп.');
    return data.records.map(function (record, i) {
      try { return create(record || {}); }
      catch (error) { throw new Error((i + 1) + '-жазба жарамсыз: ' + error.message); }
    });
  }

  function key(r) {
    var n = r.intensity.length;
    return [r.name, r.createdAt, n, r.intensity[0], r.intensity[n - 1]].join('|');
  }

  // бар жазбалармен (не файл ішінде) қайталанатындарын алып тастайды
  function newOnly(incoming, existing) {
    var seen = new Set(existing.map(key)), add = [];
    incoming.forEach(function (r) {
      var k = key(r);
      if (!seen.has(k)) { seen.add(k); add.push(r); }
    });
    return { add: add, skipped: incoming.length - add.length };
  }

  return { toJSON: toJSON, parse: parse, newOnly: newOnly, MAX_BYTES: MAX_BYTES };
});
