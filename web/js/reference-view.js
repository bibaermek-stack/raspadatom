/* Анықтамалық бөлімі: периодтық кесте, элемент картасы, NIST сызықтарын іздеу. Логикасы reference.js ішінде. */
(function () {
  'use strict';
  var SL = window.SL, D = window.SL_DATA, P = SL.physics, R = SL.reference, C = SL.color;
  var species = D.species, byName = {}, byZ = {}, SHOWN = 200, CARD_T = 8000;
  species.forEach(function (s) { byName[s.name] = s; (byZ[s.z] = byZ[s.z] || []).push(s); });
  Object.keys(byZ).forEach(function (z) { byZ[z].sort(function (a, b) { return a.charge - b.charge; }); });

  function $(s) { return document.querySelector(s); }
  function html(el, s) { el.innerHTML = s; }
  function roman(c) { return c === 0 ? 'I' : c === 1 ? 'II' : 'III'; }
  function sname(s) { return s.sym + ' ' + roman(s.charge); }
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  function sci(a) {
    if (!a) return '—';
    var e = Math.floor(Math.log10(a));
    return (a / Math.pow(10, e)).toFixed(2) + '×10' + String(e).replace(/./g, function (c) { return SUP[c]; });
  }
  function colorOf(wl) { return P.rgbCss(P.wlColor(wl), 1); }

  var state = { z: 11, charge: 0, rows: [] };

  function buildTable() {
    var out = '';
    for (var z = 1; z <= 86; z++) {
      var p = R.position(z); if (!p) continue;
      var style = 'style="grid-row:' + p.row + ';grid-column:' + p.col + '"', inner = z + '<b>' + R.SYMBOLS[z - 1] + '</b>';
      out += byZ[z]
        ? '<button type="button" class="pt-cell" data-z="' + z + '" ' + style + ' title="' + byZ[z][0].kk + '" aria-pressed="false">' + inner + '</button>'
        : '<span class="pt-cell off" ' + style + '>' + inner + '</span>';
    }
    html($('#ptable'), out);
  }

  function colourInfo(sp) {
    var spec = P.emissionClean([{ sp: sp, conc: 1 }], CARD_T, 1.2, 0.5, 0).clean;
    return C.describe(spec, P.LO, P.DX);
  }

  function drawStrip(sp) {
    var cv = $('#elStrip'); if (!cv || !cv.clientWidth) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d'); ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, w, h);
    var rel = R.relative(sp, CARD_T);
    for (var i = 0; i < sp.wl.length; i++) {
      var wl = sp.wl[i]; if (wl < 380 || wl > 780 || rel[i] < 1e-4) continue;
      ctx.globalAlpha = Math.min(1, 0.15 + Math.pow(rel[i], 0.35));
      ctx.fillStyle = colorOf(wl);
      ctx.fillRect(Math.round((wl - 380) / 400 * w), 0, Math.max(1, Math.round(1.5 * dpr)), h);
    }
    ctx.globalAlpha = 1;
  }

  function current() {
    var list = byZ[state.z];
    return list.filter(function (s) { return s.charge === state.charge; })[0] || list[0];
  }

  function renderCard() {
    var list = byZ[state.z], sp = current();
    state.charge = sp.charge;
    var visible = sp.wl.filter(function (w) { return w >= 380 && w <= 780; }).length;
    var info = colourInfo(sp), colourText = 'Көрінетін жарық жоқ дерлік';
    if (info) {
      var d = info.dominant;
      colourText = !d ? 'Ақ түске жақын' : (d.purple ? 'Күлгін реңк, қосымша толқын ' : 'Басым толқын ') + Math.round(d.wl) + ' нм';
    }
    var top = R.topVisible(sp, CARD_T, 6);
    function stat(k, v, u) { return '<div class="stat"><div class="k">' + k + '</div><div class="v">' + v + (u ? '<small>' + u + '</small>' : '') + '</div></div>'; }
    html($('#elementCard'),
      '<div class="el-head"><div class="el-sym">' + sp.sym + '</div><div><b>' + sp.kk + '</b><br><span class="hint">Z = ' + sp.z + '</span></div>' +
      (list.length > 1 ? '<span class="grow"></span><div class="seg" id="elCharge" role="group" aria-label="Иондану сатысы">' + list.map(function (s) {
        return '<button type="button" data-c="' + s.charge + '" aria-pressed="' + (s === sp) + '">' + roman(s.charge) + '</button>';
      }).join('') + '</div>' : '') + '</div>' +
      '<div class="el-stats">' + stat('Иондану энергиясы', sp.ion.toFixed(3), 'эВ') + stat('Сызық саны', sp.wl.length, '') + stat('Көрінетін', visible, '') + '</div>' +
      '<div class="el-color"><span class="swatch small" style="background:' + (info ? info.css : '#000') + '"></span><span class="hint">' + CARD_T + ' K спектрінің түсі: ' + colourText + '</span></div>' +
      '<canvas id="elStrip" class="el-strip" role="img" aria-label="Көрінетін сызықтар 380–780 нм"></canvas>' +
      '<p class="hint" style="margin:0 0 6px">Ең күшті көрінетін сызықтар (' + CARD_T + ' K):</p><div class="presets">' +
      (top.length ? top.map(function (r) { return '<button type="button" class="chip" data-line="' + r.i + '"><span class="sw" style="background:' + colorOf(r.wl) + '"></span>' + r.wl.toFixed(2) + '</button>'; }).join('') : '<span class="hint">жоқ</span>') +
      '</div><div class="row" style="margin-top:10px"><button type="button" class="btn small primary" id="elOpen">Зертханада ашу</button>' +
      '<button type="button" class="btn small" id="elLines">Барлық сызықтары</button></div>');
    drawStrip(sp);
    Array.prototype.forEach.call(document.querySelectorAll('#ptable button'), function (b) { b.setAttribute('aria-pressed', +b.dataset.z === state.z ? 'true' : 'false'); });
  }

  function options() {
    return {
      name: $('#refSpecies').value,
      lo: parseFloat($('#refLo').value), hi: parseFloat($('#refHi').value),
      center: parseFloat($('#refCenter').value), tol: parseFloat($('#refTol').value),
      T: +$('#refT').value, sort: $('#refSort').value
    };
  }
  function search() {
    var opts = options(), rows = R.search(species, opts);
    state.rows = rows;
    $('#refCount').textContent = rows.length + ' сызық' + (rows.length > SHOWN ? ' (алғашқы ' + SHOWN + ' көрсетілген)' : '');
    $('#refCsv').disabled = !rows.length;
    var out = rows.slice(0, SHOWN).map(function (r, k) {
      var sp = r.sp, i = r.i;
      return '<tr data-k="' + k + '" tabindex="0"><td>' + sname(sp) + '</td>' +
        '<td class="num"><span class="sw" style="border-radius:2px;background:' + colorOf(r.wl) + '"></span>' + r.wl.toFixed(3) + '</td>' +
        '<td><span class="ibar" style="width:' + Math.max(2, Math.round(r.strength * 40)) + 'px"></span> <span class="num">' + (r.strength >= 0.01 ? r.strength.toFixed(2) : r.strength.toExponential(1)) + '</span></td>' +
        '<td class="num">' + sci(sp.aki[i]) + '</td><td class="num">' + sp.ei[i].toFixed(3) + '</td><td class="num">' + sp.ek[i].toFixed(3) + '</td>' +
        '<td>' + R.level(sp, sp.up[i]) + ' → ' + R.level(sp, sp.lo[i]) + '</td></tr>';
    }).join('');
    html($('#refTable tbody'), out || '<tr><td colspan="7" class="hint" style="padding:14px 8px">Бұл шарттарға сай сызық жоқ</td></tr>');
  }

  function openRow(e) {
    var tr = e.target.closest('tr[data-k]'); if (!tr) return;
    var r = state.rows[+tr.dataset.k];
    SL.lab.open([{ name: r.sp.name, conc: 1 }], { name: r.sp.name, i: r.i });
  }

  function init() {
    buildTable();
    html($('#refSpecies'), '<option value="">Барлығы</option>' + species.slice().sort(function (a, b) { return a.z - b.z || a.charge - b.charge; })
      .map(function (s) { return '<option value="' + s.name + '">' + sname(s) + ' — ' + s.kk + '</option>'; }).join(''));
    $('#ptable').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-z]'); if (!b) return;
      state.z = +b.dataset.z; state.charge = 0; renderCard();
    });
    $('#elementCard').addEventListener('click', function (e) {
      var sp = current(), c = e.target.closest('[data-c]'), line = e.target.closest('[data-line]');
      if (c) { state.charge = +c.dataset.c; renderCard(); }
      else if (line) SL.lab.open([{ name: sp.name, conc: 1 }], { name: sp.name, i: +line.dataset.line });
      else if (e.target.id === 'elOpen') SL.lab.open([{ name: sp.name, conc: 1 }]);
      else if (e.target.id === 'elLines') {
        $('#refSpecies').value = sp.name; $('#refCenter').value = ''; $('#refLo').value = ''; $('#refHi').value = ''; $('#refSort').value = 'wl';
        search(); $('#refTable').scrollIntoView({ block: 'nearest' });
      }
    });
    ['refSpecies', 'refT', 'refSort'].forEach(function (id) { $('#' + id).addEventListener('change', search); });
    ['refLo', 'refHi', 'refTol'].forEach(function (id) { $('#' + id).addEventListener('input', search); });
    // толқын маңында іздегенде ең күштілері алда тұрсын
    $('#refCenter').addEventListener('input', function () { $('#refSort').value = this.value ? 'strength' : 'wl'; search(); });
    $('#refTable tbody').addEventListener('click', openRow);
    $('#refTable tbody').addEventListener('keydown', function (e) { if (e.key === 'Enter') openRow(e); });
    $('#refCsv').addEventListener('click', function () {
      var url = URL.createObjectURL(new Blob([R.toCSV(state.rows)], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
      a.href = url; a.download = 'nist_lines.csv'; document.body.append(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    window.addEventListener('resize', function () { if (!$('#viewRef').hidden) drawStrip(current()); });
    renderCard(); search();
  }

  init();
})();
