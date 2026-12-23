// Өлшеулер бөліміндегі калибрлеу панелі: шыңды белгілі сызықпен жұптау, түзетуді көру және қолдану.
(function () {
  'use strict';
  var SL = window.SL;

  function el(tag, text, cls) {
    var node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function signed(v) { return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2); }

  function field(label, control) {
    var box = el('label', label, 'field');
    box.append(control);
    return box;
  }

  // o: {rows: [{peak}], state: {pairs, open}, range: [λmin, λmax], candidates(λ), onApply(cal)}
  function render(o) {
    var state = o.state, box = el('details', undefined, 'wavecal');
    box.open = state.open;
    box.addEventListener('toggle', function () { state.open = box.open; });
    box.append(el('summary', 'Толқын ұзындығын калибрлеу'));
    box.append(el('p', 'Белгілі сызыққа сәйкес келетін шыңды таңдаңыз. Бір жұп тек ығысуды, алшақ (≥ ' + SL.wavecal.MIN_SPREAD +
      ' нм) екі не одан көп жұп ығысу мен масштабты түзетеді. Мүмкін болса, қосарланған емес, жеке тұрған сызықты таңдаңыз.', 'hint'));

    var peakSel = el('select'), refSel = el('select'), input = el('input', undefined, 'num-in');
    o.rows.forEach(function (row, k) { peakSel.add(new Option('№' + (k + 1) + ' — ' + row.peak.wl.toFixed(3) + ' нм', String(k))); });
    input.type = 'number'; input.step = '0.001'; input.min = '1';
    function fillReference() {
      var peak = o.rows[Number(peakSel.value)].peak;
      refSel.replaceChildren(new Option('Сызықты таңдаңыз (±5 нм)', ''));
      o.candidates(peak.wl).forEach(function (c) {
        refSel.add(new Option(c.sp.name + ' ' + c.sp.wl[c.i].toFixed(3) + ' (Δ ' + (c.delta >= 0 ? '+' : '−') + Math.abs(c.delta).toFixed(2) + ')', String(c.sp.wl[c.i])));
      });
      input.value = '';
    }
    peakSel.addEventListener('change', fillReference);
    refSel.addEventListener('change', function () { input.value = refSel.value; });
    fillReference();

    var add = el('button', 'Жұпты қосу', 'btn small');
    add.type = 'button';
    var form = el('div', undefined, 'row wavecal-form');
    form.append(field('Шың', peakSel), field('Анықтама сызық', refSel), field('не λ, нм', input), add);

    var table = el('table', undefined, 'lines'), body = el('tbody'), head = el('tr');
    ['Өлшенген, нм', 'Анықтама, нм', 'Қалдық, нм', ''].forEach(function (h) { head.append(el('th', h)); });
    var thead = el('thead'); thead.append(head); table.append(thead, body);
    var summary = el('p', undefined, 'hint wavecal-summary'), apply = el('button', 'Түзетуді қолдану', 'btn small primary');
    apply.type = 'button';
    summary.setAttribute('role', 'status');
    var cal = null;

    function update(message) {
      var error = message || '';
      cal = null;
      if (state.pairs.length) {
        try { cal = SL.wavecal.fit(state.pairs, o.range); } catch (e) { error = e.message; }
      }
      body.replaceChildren();
      state.pairs.forEach(function (pair, i) {
        var line = el('tr'), cell = el('td'), remove = el('button', '✕', 'btn small ghost');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Жұпты өшіру: ' + pair.measured.toFixed(3) + ' нм');
        remove.addEventListener('click', function () { state.pairs.splice(i, 1); update(); });
        cell.append(remove);
        line.append(el('td', pair.measured.toFixed(3), 'num'), el('td', pair.reference.toFixed(3), 'num'),
          el('td', cal ? (cal.residuals[i] >= 0 ? '+' : '−') + Math.abs(cal.residuals[i]).toFixed(3) : '—', 'num'), cell);
        body.append(line);
      });
      table.hidden = !state.pairs.length;
      summary.classList.toggle('bad', !!error);
      summary.textContent = error || (cal ? (cal.linear
        ? 'λ′ = ' + cal.a.toFixed(3) + ' + ' + cal.b.toFixed(5) + '·λ (түзету ' + signed(cal.shifts[0]) + ' … ' + signed(cal.shifts[1]) + ' нм)'
        : 'λ′ = λ ' + (cal.a >= 0 ? '+ ' : '− ') + Math.abs(cal.a).toFixed(3) + ' нм (тек ығысу)') +
        (state.pairs.length > 1 ? ', қалдықтың RMS-і ' + cal.rms.toFixed(3) + ' нм.' : '.') +
        (cal.extrapolated ? ' Спектрдің бір шеті жұптардан алыс: ол жақта түзету дәлдігі төмен.' : '') : '');
      apply.disabled = !cal;
    }
    add.addEventListener('click', function () {
      var measured = o.rows[Number(peakSel.value)].peak.wl, reference = Number(input.value);
      if (!input.value || !(reference > 0)) { update('Анықтама сызықты таңдаңыз не λ енгізіңіз.'); return; }
      var same = state.pairs.findIndex(function (p) { return Math.abs(p.measured - measured) < 1e-6; });
      if (same >= 0) state.pairs.splice(same, 1);
      state.pairs.push({ measured: measured, reference: reference });
      update();
    });
    apply.addEventListener('click', function () { if (cal) o.onApply(cal); });

    var wrap = el('div', undefined, 'table-wrap');
    wrap.append(table);
    box.append(form, wrap, summary, apply);
    update();
    return box;
  }

  SL.wavecalView = { render: render };
})();
