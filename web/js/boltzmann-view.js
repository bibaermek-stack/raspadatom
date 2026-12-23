/* Больцман графигінің көрінісі (өлшеулер бетінде): қорытынды, график, нүктелер кестесі. */
(function () {
  'use strict';

  const SL = window.SL;
  const number = new Intl.NumberFormat('kk-KZ', { maximumFractionDigits: 2 });
  const MAX_PANELS = 4; // әр түрге жеке график: E_k аралықтары түрліше (Fe I 3–6 эВ, Ne I 18–20 эВ)
  const REASONS = {
    'few-lines': 'оқшау сызық жеткіліксіз',
    'narrow-range': 'сызықтардың E_k аралығы тар',
    'two-levels': 'тек екі энергия деңгейі',
    'bad-slope': 'түзудің еңісі физикалық емес',
    'poor-fit': 'нүктелер түзуге жатпайды',
    'uncertain': 'қатесі тым үлкен'
  };
  const kelvin = value => number.format(Math.round(value / 100) * 100);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function table(series) {
    const details = element('details', 'boltzmann-table');
    details.append(element('summary', null, 'Нүктелер кестесі'));
    const node = element('table');
    const head = node.createTHead().insertRow();
    for (const name of ['Түр', 'λ, нм', 'E_k, эВ', 'ln(Iλ/gA)', 'Түзуден ауытқу']) head.append(element('th', null, name));
    const body = node.createTBody();
    for (const s of series) {
      for (const p of s.points) {
        const row = body.insertRow();
        for (const value of [s.name, number.format(p.wl), number.format(p.ek), number.format(p.y), number.format(p.y - p.fit)]) {
          row.insertCell().textContent = value;
        }
      }
    }
    details.append(node);
    return details;
  }

  // result: SL.boltzmann.analyse() нәтижесі -> { node, draw() }
  function render(result) {
    const node = element('section', 'boltzmann');
    node.append(element('h3', null, 'Плазма диагностикасы: Больцман графигі'));
    const good = result.species.filter(s => !s.reason).sort((a, b) => a.sigmaT / a.T - b.sigmaT / b.T);
    const series = good.slice(0, MAX_PANELS);
    const skipped = result.species.filter(s => s.reason);

    node.append(element('p', null, series.length
      ? 'Сызықтардан есептелген температура: T ≈ ' + kelvin(result.T) + ' ± ' + kelvin(Math.max(result.sigmaT, 100)) + ' K' +
        (good.length > 1 ? ' (' + good.map(s => s.name).join(', ') + ' графиктерінің салмақталған орташасы).' : '.')
      : 'Бұл спектрден температураны графикпен есептеу мүмкін болмады.'));
    if (skipped.length) {
      // себебі бірдей түрлер бірге жазылады
      const groups = Object.entries(REASONS).map(([reason, label]) => {
        const names = skipped.filter(s => s.reason === reason).map(s => s.name);
        return names.length ? names.join(', ') + ' (' + label + ')' : null;
      }).filter(Boolean);
      node.append(element('p', 'hint', 'Есептелмеген: ' + groups.join('; ') + '.'));
    }
    if (!series.length) return { node, draw() {} };

    const grid = element('div', 'boltzmann-grid');
    const panels = series.map(s => panel(s));
    panels.forEach(p => grid.append(p.figure));
    node.append(grid, table(series),
      element('p', 'hint', 'LTE жуықтауы. Спектрометрдің спектрлік сезімталдығы түзетілмесе, T ығысуы мүмкін; ' +
        'өзіндік жұтылу ескерілмейді.'));
    return { node, draw() { panels.forEach(p => p.draw()); } };
  }

  // бір түрдің графигі: нүктелер, түзу және нүктенің үстіне апарғанда шығатын кеңес
  function panel(s) {
    const figure = element('figure', 'boltzmann-panel');
    const caption = element('figcaption', null, s.name + ': T ≈ ' + kelvin(s.T) + ' ± ' + kelvin(Math.max(s.sigmaT, 100)) +
      ' K · ' + s.points.length + ' нүкте · R² ' + number.format(s.r2));
    const wrap = element('div', 'boltzmann-wrap');
    const canvas = element('canvas', 'boltzmann-plot');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', s.name + ' Больцман графигі: ln(Iλ/gA) жоғарғы деңгей энергиясына тәуелді. Мәндері төмендегі кестеде.');
    const tip = element('div', 'boltzmann-tip');
    tip.hidden = true;
    wrap.append(canvas, tip);
    figure.append(caption, wrap);

    let marks = [];
    function draw() {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext('2d');
      const style = getComputedStyle(document.documentElement);
      const color = key => style.getPropertyValue(key).trim();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = color('--graph-bg');
      ctx.fillRect(0, 0, width, height);

      const eks = s.points.map(p => p.ek), ys = s.points.flatMap(p => [p.y, p.fit]);
      const pad = (lo, hi) => [lo - 0.06 * (hi - lo || 1), hi + 0.06 * (hi - lo || 1)];
      const [x0, x1] = pad(Math.min(...eks), Math.max(...eks));
      const [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
      const left = 44, right = width - 10, top = 10, bottom = height - 36;
      const x = v => left + (v - x0) / (x1 - x0) * (right - left);
      const y = v => bottom - (v - y0) / (y1 - y0) * (bottom - top);
      const step = (span, count) => {
        const raw = span / count, mag = Math.pow(10, Math.floor(Math.log10(raw)));
        return mag * ([1, 2, 5, 10].find(k => k * mag >= raw) || 10);
      };

      ctx.font = '11px system-ui, sans-serif';
      ctx.strokeStyle = color('--graph-grid');
      ctx.fillStyle = color('--graph-axis');
      ctx.lineWidth = 1;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const dx = step(x1 - x0, Math.max(2, Math.floor((right - left) / 60)));
      for (let v = Math.ceil(x0 / dx) * dx; v <= x1; v += dx) {
        ctx.beginPath(); ctx.moveTo(x(v), top); ctx.lineTo(x(v), bottom); ctx.stroke();
        ctx.fillText(number.format(v), x(v), bottom + 4);
      }
      ctx.fillText('E_k, эВ', (left + right) / 2, bottom + 20);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const dy = step(y1 - y0, 4);
      for (let v = Math.ceil(y0 / dy) * dy; v <= y1; v += dy) {
        ctx.beginPath(); ctx.moveTo(left, y(v)); ctx.lineTo(right, y(v)); ctx.stroke();
        ctx.fillText(number.format(v), left - 5, y(v));
      }
      ctx.save();
      ctx.translate(10, (top + bottom) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillText('ln(Iλ/gA)', 0, 0);
      ctx.restore();

      const hue = color('--series-1'), lo = s.points[0].ek, hi = s.points[s.points.length - 1].ek;
      ctx.strokeStyle = hue;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x(lo), y(s.intercept + s.slope * lo));
      ctx.lineTo(x(hi), y(s.intercept + s.slope * hi));
      ctx.stroke();
      marks = s.points.map(p => {
        ctx.beginPath();
        ctx.arc(x(p.ek), y(p.y), 4, 0, 2 * Math.PI);
        ctx.fillStyle = hue;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = color('--graph-bg');
        ctx.stroke();
        return { px: x(p.ek), py: y(p.y), p };
      });
    }

    canvas.addEventListener('pointermove', event => {
      const box = canvas.getBoundingClientRect(), mx = event.clientX - box.left, my = event.clientY - box.top;
      let best = null, d = 14;
      for (const m of marks) {
        const e = Math.hypot(m.px - mx, m.py - my);
        if (e < d) { d = e; best = m; }
      }
      tip.hidden = !best;
      if (!best) return;
      tip.textContent = number.format(best.p.wl) + ' нм\nE_k ' + number.format(best.p.ek) +
        ' эВ · ln ' + number.format(best.p.y) + (best.p.count > 1 ? '\n' + best.p.count + ' сызық бірге' : '');
      tip.style.left = Math.max(Math.min(best.px + 10, box.width - 150), 0) + 'px';
      tip.style.top = Math.max(best.py - 48, 0) + 'px';
    });
    canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
    return { figure, draw };
  }

  SL.boltzmannView = { render };
})();
