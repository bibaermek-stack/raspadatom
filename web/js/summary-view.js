/* Өлшемдердің жиынтық кестесі: аралық, шыңдар саны, ең күшті шың және модель тапқан түрлер.
   Есептеу measurement-panel.js-тен беріледі; мұнда кесте, таңдау және CSV. */
(function () {
  'use strict';
  var SL = window.SL;
  var COLUMNS = ['', 'Өлшем', 'Аралық, нм', 'Нүкте', 'Шың саны', 'Ең күшті шың, нм', 'Модель: түрлер'];

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  // электрондық кесте формула ретінде орындамасын
  function cell(value) {
    var s = String(value);
    if (/^[=+\-@]/.test(s) && !Number.isFinite(Number(s))) s = '\'' + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) {
    var head = ['name', 'created_at', 'source', 'min_nm', 'max_nm', 'points', 'peaks', 'strongest_peak_nm', 'species'];
    return [head].concat(rows.map(function (r) {
      return [r.name, r.createdAt, r.source, r.min, r.max, r.points, r.peaks, r.strongest === null ? '' : r.strongest, r.species || ''];
    })).map(function (line) { return line.map(cell).join(','); }).join('\r\n') + '\r\n';
  }

  // o: {records, describe(record) -> {peaks, strongest}, species(record) -> string, onOpen(id), onAverage(ids), onCSV(text)}
  var token = 0;
  function render(box, o) {
    var mine = ++token;
    box.replaceChildren();
    if (!o.records.length) { box.append(el('p', 'Сақталған өлшем жоқ. CSV файлдарын импорттаңыз немесе өлшемді тарихқа сақтаңыз.', 'hint')); return; }
    var wrap = el('div', undefined, 'table-wrap sum-wrap'), table = el('table', undefined, 'lines sum-table');
    var thead = el('thead'), head = el('tr'), body = el('tbody');
    COLUMNS.forEach(function (c) { head.append(el('th', c)); });
    thead.append(head);
    table.append(thead, body);
    wrap.append(table);
    var actions = el('div', undefined, 'row');
    var average = el('button', 'Таңдалғандардың орташасы', 'btn small'), csv = el('button', 'Кесте CSV', 'btn small'), note = el('span', '', 'hint');
    average.type = csv.type = 'button';
    average.id = 'sumAverage';
    csv.id = 'sumCsv';
    average.disabled = true;
    actions.append(average, csv, note);
    box.append(wrap, actions);

    var rows = o.records.map(function (record) {
      var info = o.describe(record), wl = record.wavelengths;
      return { id: record.id, name: record.name, createdAt: record.createdAt, source: record.source, min: wl[0], max: wl[wl.length - 1],
        points: wl.length, peaks: info.peaks, strongest: info.strongest, species: null, record: record };
    });
    var selected = {};
    function sync() {
      var n = Object.keys(selected).length;
      average.disabled = n < 2;
      average.textContent = 'Таңдалғандардың орташасы' + (n ? ' (' + n + ')' : '');
    }
    rows.forEach(function (row) {
      var tr = el('tr'), pick = document.createElement('input'), first = el('td'), name = el('button', row.name, 'sum-name');
      pick.type = 'checkbox';
      pick.setAttribute('aria-label', row.name + ': орташалауға таңдау');
      pick.addEventListener('change', function () { if (pick.checked) selected[row.id] = true; else delete selected[row.id]; sync(); });
      name.type = 'button';
      name.title = 'Ашу';
      name.addEventListener('click', function () { o.onOpen(row.id); });
      first.append(pick);
      var named = el('td');
      named.append(name);
      row.cell = el('td', '…');
      tr.append(first, named, el('td', Math.round(row.min) + '–' + Math.round(row.max), 'num'), el('td', String(row.points), 'num'),
        el('td', String(row.peaks), 'num'), el('td', row.strongest === null ? '—' : row.strongest.toFixed(2), 'num'), row.cell);
      body.append(tr);
    });
    average.addEventListener('click', function () { o.onAverage(rows.filter(function (r) { return selected[r.id]; }).map(function (r) { return r.id; })); });
    csv.addEventListener('click', function () { o.onCSV(toCSV(rows)); });

    // модель бір өлшемнен кейін бір өлшем: бет қатып қалмасын
    var next = 0;
    (function step() {
      if (mine !== token || !box.isConnected) return;
      if (next >= rows.length) { note.textContent = ''; return; }
      note.textContent = 'Талдау: ' + (next + 1) + '/' + rows.length;
      var row = rows[next++];
      try { row.species = o.species(row.record); } catch (error) { row.species = null; }
      row.cell.textContent = row.species === null ? '—' : row.species || 'белгісіз';
      setTimeout(step, 0);
    })();
  }

  SL.summaryView = { render: render, toCSV: toCSV };
})();
