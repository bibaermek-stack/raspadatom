/* Шыңдар кестесі (өлшеулер бөлімі). Есептеу processing.js ішінде; мұнда тек DOM. */
(function () {
  'use strict';
  var SL = window.SL;

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function roman(c) { return c === 0 ? 'I' : 'II'; }
  function button(label, onClick, cls) {
    var b = el('button', label, cls || 'btn small');
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // data: {rows: [{peak, candidates}], total, onPeaksCSV, onSpectrumCSV, onOpen(candidate)}
  function render(data) {
    var box = el('div', undefined, 'peaks');
    var head = el('div', undefined, 'row');
    var title = data.total > data.rows.length
      ? 'Шыңдар: ең айқын ' + data.rows.length + ' / ' + data.total
      : 'Шыңдар: ' + data.total;
    head.append(el('h3', title), el('span', undefined, 'grow'));
    if (data.rows.length) head.append(button('Шыңдар CSV', data.onPeaksCSV));
    head.append(button('Өңделген спектр CSV', data.onSpectrumCSV));
    box.append(head);
    if (!data.rows.length) {
      box.append(el('p', 'Шектен жоғары шың табылмады.', 'hint'));
      return box;
    }

    var table = el('table', undefined, 'lines'), thead = el('thead'), tr = el('tr'), tbody = el('tbody');
    ['№', 'λ, нм', 'Биіктігі', 'Ені, нм', 'NIST үміткерлері (Δ = өлшенген − NIST)'].forEach(function (h) { tr.append(el('th', h)); });
    thead.append(tr);
    data.rows.forEach(function (row, k) {
      var line = el('tr'), p = row.peak, cell = el('td', undefined, 'peak-cands');
      line.append(el('td', String(k + 1), 'num'), el('td', p.wl.toFixed(3), 'num'), el('td', p.height.toFixed(2), 'num'), el('td', p.fwhm.toFixed(2), 'num'));
      if (!row.candidates.length) cell.append(el('span', '—', 'hint'));
      row.candidates.forEach(function (c) {
        var label = c.sp.sym + ' ' + roman(c.sp.charge) + ' ' + c.wl.toFixed(2) + ' (' + (c.delta >= 0 ? '+' : '−') + Math.abs(c.delta).toFixed(2) + ')';
        var chip = button(label, function () { data.onOpen(c); }, 'chip');
        chip.title = c.sp.kk + ': зертханада ашу';
        cell.append(chip);
      });
      line.append(cell);
      tbody.append(line);
    });
    table.append(thead, tbody);
    var wrap = el('div', undefined, 'table-wrap peaks-wrap');
    wrap.append(table);
    box.append(wrap, el('p', 'Үміткерлер NIST сызықтарынан 8000 K LTE күші мен алшақтық бойынша реттелген. Бұл идентификация емес, сәйкестіктер тізімі; өңдеу ЖИ талдауына әсер етпейді.', 'hint'));
    return box;
  }

  SL.peaksView = { render: render };
})();
