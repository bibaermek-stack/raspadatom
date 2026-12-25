/* Өлшеулер бөліміндегі «шаблонмен ыдырату» панелі. Есептеуі — nnls.js. */
(function () {
  'use strict';
  var SL = window.SL;
  var STRONG = 0.05, WEAK = 0.02;   // синтетикалық 1–3 түрлі қоспада 0,05 шегі: precision 0,90, recall 0,98

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }

  // o: {result, compute(), onResult(r), onOverlay(on)}
  function render(o) {
    var box = el('div', undefined, 'nnls-box'), row = el('div', undefined, 'row why-tools');
    var run = el('button', 'Шаблонмен ыдырату (NNLS)', 'btn small');
    run.type = 'button';
    run.id = 'nnlsRun';
    var note = el('span', 'ЖИ-ден тәуелсіз екінші пікір', 'hint');
    var out = el('div', undefined, 'nnls-result');
    out.setAttribute('role', 'status');
    row.append(run, note);
    box.append(row, out);

    function show(r) {
      out.replaceChildren();
      if (!r) return;
      var strong = r.found.filter(function (e) { return e.coef >= STRONG; });
      var weak = r.found.filter(function (e) { return e.coef >= WEAK && e.coef < STRONG; });
      var list = el('ul');
      list.append(el('li', 'NNLS шаблондары: T = ' + r.T + ' K, сызық ені ' + r.fwhm + ' нм, сәйкессіздік ' + Math.round(100 * r.residual) + ' %.'));
      list.append(el('li', strong.length ? 'NNLS тапқан түрлер: ' + strong.map(function (e) {
        return e.name + ' (' + Math.round(100 * e.share) + ' %)';
      }).join(', ') + '.' : 'NNLS бойынша анық сәйкестік жоқ.'));
      if (weak.length) list.append(el('li', 'Әлсіз, күмәнді сәйкестіктер: ' + weak.map(function (e) { return e.name; }).join(', ') + '.'));
      out.append(list);
      if (strong.length) {
        var table = el('table', undefined, 'lines nnls-table'), head = el('tr');
        ['Түр', 'Коэффициент', 'Сызықтардағы үлесі'].forEach(function (h) { head.append(el('th', h)); });
        var thead = el('thead'), body = el('tbody');
        thead.append(head);
        strong.forEach(function (e) {
          var tr = el('tr');
          tr.append(el('td', e.name), el('td', e.coef.toFixed(3), 'num'), el('td', (100 * e.share).toFixed(1) + ' %', 'num'));
          body.append(tr);
        });
        table.append(thead, body);
        out.append(table);
      }
      var label = el('label', undefined, 'hint check'), check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = r.overlay;
      check.addEventListener('change', function () { o.onOverlay(check.checked); });
      label.append(check, ' Графикте сәйкестендірілген қисықты көрсету (сары үзік сызық)');
      out.append(label, el('p', 'Коэффициент — түрдің ең күшті сызығының спектрдегі биіктігі (max = 1), концентрация емес. ' +
        'Бір T, оптикалық жұқа плазма деп есептеледі; молекулалық жолақтар мен кей иондар шаблонда жоқ. Өте жақын ' +
        'сызықтар ажыратылмайды (мысалы, C I 247,86 мен Fe I 248,33 нм), сондықтан ондай түр жалған шығуы мүмкін.', 'hint'));
    }

    run.addEventListener('click', function () {
      run.disabled = true;
      out.textContent = 'Есептелуде…';
      setTimeout(function () {
        var r = null;
        try { r = o.compute(); } catch (error) { r = null; }
        run.disabled = false;
        if (!r) { out.textContent = 'Ыдыратуға өлшенген нүктелер не сигнал жеткіліксіз.'; return; }
        r.overlay = true;
        o.onResult(r);
        show(r);
      }, 30);
    });
    show(o.result);
    return box;
  }

  SL.nnlsView = { render: render, STRONG: STRONG };
})();
