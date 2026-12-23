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

  // Сақталған түзетулер: бір басумен қолдану (спектрометр өзгермесе, келесі файлдарға жарайды)
  function savedRow(o) {
    var row = el('div', undefined, 'row wavecal-saved'), select = el('select'), message = el('p', '', 'hint bad wavecal-message');
    message.setAttribute('role', 'status');
    o.saved.forEach(function (p) { select.add(new Option(p.name, p.name)); });
    if (o.state.profile) select.value = o.state.profile;
    var apply = el('button', 'Қолдану', 'btn small primary'), remove = el('button', 'Өшіру', 'btn small ghost');
    apply.type = remove.type = 'button';
    apply.addEventListener('click', function () {
      o.state.profile = select.value;
      try { o.onApplySaved(select.value); } catch (e) { message.textContent = e.message; }
    });
    remove.addEventListener('click', function () {
      try { o.onDelete(select.value); o.state.profile = null; } catch (e) { message.textContent = e.message; }
    });
    row.append(field('Сақталған түзету', select), apply, remove, message);
    return row;
  }

  // o: {rows: [{peak}], state: {pairs, open, profile}, range: [λmin, λmax], candidates(λ), onApply(cal),
  //     saved: [{name}], onSave(name, pairs), onApplySaved(name), onDelete(name)}
  function render(o) {
    var state = o.state, wrapper = el('div', undefined, 'wavecal'), box = el('details');
    if (o.saved.length) wrapper.append(savedRow(o));
    if (!o.rows.length) return wrapper;                 // шың жоқ: тек сақталған түзетуді қолдануға болады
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
      apply.disabled = save.disabled = !cal;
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

    var nameInput = el('input'), save = el('button', 'Түзетуді сақтау', 'btn small'), saveRow = el('div', undefined, 'row wavecal-save');
    nameInput.type = 'text'; nameInput.maxLength = 60; nameInput.placeholder = 'мыс. CD спектрометрі';
    save.type = 'button';
    save.addEventListener('click', function () {
      try { o.onSave(nameInput.value, state.pairs); } catch (e) { update(e.message); }
    });
    saveRow.append(field('Атауы', nameInput), save);

    var wrap = el('div', undefined, 'table-wrap');
    wrap.append(table);
    box.append(form, wrap, summary, apply, saveRow);
    update();
    wrapper.append(box);
    return wrapper;
  }

  SL.wavecalView = { render: render };
})();
