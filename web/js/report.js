/* Өлшем бойынша басып шығарылатын есеп (зертханалық жұмысқа): график, шыңдар кестесі, аппроксимация, ЖИ талдауы.
   Экранда жасырын; тек басып шығарғанда көрінеді (браузерден PDF етіп сақтауға болады). */
(function () {
  'use strict';
  var SL = window.SL;

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function table(head, rows) {
    var t = el('table'), h = el('thead'), tr = el('tr'), body = el('tbody');
    head.forEach(function (c) { tr.append(el('th', c)); });
    h.append(tr);
    rows.forEach(function (cells) {
      var row = el('tr');
      cells.forEach(function (c) { row.append(el('td', String(c))); });
      body.append(row);
    });
    t.append(h, body);
    return t;
  }

  // o: {name, createdAt, source, range, settings: [..], image, peaks: [[..]], fit: text|null, analysis: [..]}
  function build(o) {
    var box = document.getElementById('printReport');
    box.replaceChildren();
    box.append(el('h1', 'Спектр өлшеу есебі'), el('p', o.name, 'report-name'));
    var meta = [['Өлшеу уақыты', new Date(o.createdAt).toLocaleString('kk-KZ')], ['Дерек көзі', o.source], ['Аралық', o.range]];
    if (o.settings.length) meta.push(['Өңдеу', o.settings.join(', ')]);
    box.append(table(['Сипаттама', 'Мәні'], meta));
    if (o.image) {
      var img = el('img');
      img.alt = 'Спектр графигі';
      img.src = o.image;
      box.append(el('h2', 'Спектр'), img);
    }
    if (o.peaks.length) box.append(el('h2', 'Шыңдар (NIST үміткерлері, Δ = өлшенген − NIST)'),
      table(['№', 'λ, нм', 'Биіктігі', 'Ені, нм', 'Үміткерлер'], o.peaks));
    if (o.fit) box.append(el('h2', 'Шыңды аппроксимациялау'), el('p', o.fit));
    if (o.analysis.length) {
      box.append(el('h2', 'ЖИ талдауы'));
      var list = el('ul');
      o.analysis.forEach(function (line) { list.append(el('li', line)); });
      box.append(list);
    }
    box.append(el('p', 'Спектр зертханасы. Сызықтар: NIST ASD. ЖИ моделі синтетикалық спектрлерде оқытылған; бұл сертификатталған химиялық талдау емес.', 'report-foot'));
    box.append(el('p', 'Орындаған: ______________________    Тексерген: ______________________', 'report-sign'));
    return box;
  }

  // сурет жүктелгенше күтіп, басып шығару терезесін ашады
  function print(o) {
    var box = build(o), img = box.querySelector('img');
    var go = function () {
      document.body.classList.add('printing-report');
      window.print();
    };
    if (img && !img.complete) { img.addEventListener('load', go, { once: true }); img.addEventListener('error', go, { once: true }); }
    else setTimeout(go, 0);
  }

  window.addEventListener('afterprint', function () { document.body.classList.remove('printing-report'); });

  SL.report = { build: build, print: print };
})();
