/* Өлшемдерді CSV арқылы тасымалдау, сақтау және салыстыру. */
(function () {
  'use strict';

  const { SL, SL_MEASUREMENTS: measurements, SL_DATA, SL_MODEL, SL_MODEL_CAM } = window;
  const elements = {};
  for (const name of ['Name', 'File', 'Save', 'Export', 'Report', 'Backup', 'Restore', 'History', 'Compare', 'Open', 'Remove',
    'Status', 'Graph', 'Summary', 'Analysis', 'Nnls', 'Peaks', 'Baseline', 'BaselineNm', 'Smooth', 'PeakMin', 'PeakTol', 'Op', 'Norm', 'Apply']) {
    elements[name] = document.getElementById('measurement' + name);
  }

  const number = new Intl.NumberFormat('kk-KZ', { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat('kk-KZ', { dateStyle: 'short', timeStyle: 'short' });
  const reasons = {
    'outside-model-range': 'Спектр 380–780 нм аралығымен қиылыспайды.',
    'sparse-sampling': 'Өлшенген нүктелердің арасы тым алшақ.',
    'no-signal': 'Талдауға жеткілікті сигнал табылмады.',
    'limited-coverage': 'Өлшенген аралық модель терезесінің аз бөлігін қамтиды.',
    'no-narrow-lines': 'Атомдық сызықтарға ұқсас тар шыңдар жеткіліксіз.',
    'no-model-candidates': 'Модельдің іріктеу шегінен бірде-бір түр өтпеді.',
    'unverified-candidates': 'Кей болжамдарды спектр сызықтары жеткілікті қолдамайды.',
    'unexplained-peaks': 'Түсіндірілмеген шыңдар бар.',
    'unreliable-calibration': 'Толқын ұзындықтарының калибрленуі жеткіліксіз.'
  };
  let active = null;
  let records = [];
  let cameraModel;
  let labModel;
  let analysis;
  let plot;
  let importRequest = 0;
  const processed = new WeakMap();
  const SHOWN_PEAKS = 30;
  const INSTRUMENT_KEY = 'spectra-instrument-fwhm';
  let fitCard = null;
  let fitSummary = null;
  const calibrations = new WeakMap();
  const decompositions = new WeakMap();
  const sources = { csv: 'CSV файлы', camera: 'камера', lab: 'зертхана моделі', ops: 'амалдар нәтижесі' };
  const sumShow = document.getElementById('sumShow');
  const sumBody = document.getElementById('sumBody');
  const CORRECTED = ' (калибрленген)';

  function options() {
    const width = Number(elements.BaselineNm.value);
    return {
      smooth: Number(elements.Smooth.value),
      baseline: elements.Baseline.checked ? Math.min(100, Math.max(1, width || 10)) : 0,
      minRel: Number(elements.PeakMin.value)
    };
  }

  // тегістеу, фон және шыңдар: параметрлер өзгермесе, қайта есептелмейді
  function process(snapshot) {
    const opts = options();
    const key = JSON.stringify(opts);
    let hit = processed.get(snapshot);
    if (!hit || hit.key !== key) {
      hit = { key, result: SL.processing.analyse(snapshot.wavelengths, snapshot.intensity, opts) };
      processed.set(snapshot, hit);
    }
    return hit.result;
  }

  function status(message, error = false) {
    elements.Status.textContent = message;
    elements.Status.classList.toggle('bad', error);
  }

  function attempt(operation) {
    try {
      operation();
    } catch (error) {
      status(error instanceof Error ? error.message : 'Әрекетті орындау мүмкін болмады.', true);
    }
  }

  function findRecord(id) {
    return records.find(record => record.id === id);
  }

  function fillChoices(select, label, description) {
    const previous = select.value;
    select.replaceChildren(new Option(label, ''));
    for (const record of records) select.add(new Option(description(record), record.id));
    if (findRecord(previous)) select.value = previous;
  }

  function refreshHistory() {
    records = measurements.list();
    fillChoices(elements.History, 'Өлшем таңдаңыз', record =>
      record.name + ' · ' + date.format(new Date(record.createdAt)));
    fillChoices(elements.Compare, 'Салыстырмау', record => record.name);
    if (!sumBody.hidden) renderSummary();
    document.dispatchEvent(new CustomEvent('spectra-measurements'));
  }

  function updateButtons() {
    elements.Save.disabled = elements.Export.disabled = elements.Report.disabled = elements.Name.disabled = !active;
    elements.Open.disabled = elements.Remove.disabled = !findRecord(elements.History.value);
    elements.Compare.disabled = !active || records.length === 0;
    elements.Apply.disabled = !active || !findRecord(elements.Compare.value);
  }

  function spectrumSummary(snapshot) {
    const wavelengths = snapshot.wavelengths;
    return snapshot.name + ' · ' + number.format(wavelengths[0]) + '–' +
      number.format(wavelengths[wavelengths.length - 1]) + ' нм · ' + number.format(wavelengths.length) + ' нүкте';
  }

  function setActive(snapshot) {
    active = snapshot;
    importRequest++;
    elements.Name.value = snapshot.name;
    if (snapshot.id && snapshot.id === elements.Compare.value) elements.Compare.value = '';
    analysis = null;
    render();
  }

  function draw() {
    if (plot) plot.draw();
    const reference = active && findRecord(elements.Compare.value);
    const summary = active
      ? 'Өлшем: ' + spectrumSummary(active) + (reference ? ' · Үзік сызық: ' + spectrumSummary(reference) : '')
      : 'Зертханадан не камерадан өлшем қосыңыз немесе CSV файлын ашыңыз.';
    elements.Summary.textContent = summary;
    const canvas = elements.Graph;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const ctx = canvas.getContext('2d');
    const style = getComputedStyle(document.documentElement);
    const color = key => style.getPropertyValue(key).trim();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = color('--graph-bg');
    ctx.fillRect(0, 0, width, height);
    if (!active) return;

    const curves = reference ? [active, reference] : [active];
    const low = Math.min(...curves.map(curve => curve.wavelengths[0]));
    const high = Math.max(...curves.map(curve => curve.wavelengths[curve.wavelengths.length - 1]));
    const signed = curves.some(curve => curve.intensity.some(value => value < 0));
    const left = 42;
    const top = 13;
    const right = width - 14;
    const bottom = height - 40;
    if (right <= left || bottom <= top) return;
    const x = wavelength => left + (wavelength - low) / (high - low) * (right - left);
    const y = value => bottom - (value + (signed ? 1 : 0)) / (signed ? 2 : 1) * (bottom - top);
    const opts = options();
    const changed = opts.smooth > 0 || opts.baseline > 0;

    ctx.font = '11px system-ui, sans-serif';
    ctx.strokeStyle = color('--graph-grid');
    ctx.fillStyle = color('--graph-axis');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    // «дөңгелек» бөліктер: 1, 2, 5 × 10ⁿ нм
    const span = (high - low) / Math.max(2, Math.floor((right - left) / 64));
    const magnitude = Math.pow(10, Math.floor(Math.log10(span)));
    const step = magnitude * [1, 2, 5, 10].find(m => m * magnitude >= span);
    for (let i = Math.ceil(low / step); i * step <= high + 1e-9; i++) {
      const wavelength = i * step;
      const px = x(wavelength);
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, bottom);
      ctx.stroke();
      ctx.fillText(number.format(wavelength), px, bottom + 5);
    }
    ctx.textAlign = 'right';
    ctx.fillText('λ, нм', right, bottom + 22);
    ctx.textBaseline = 'middle';
    for (const value of signed ? [-1, -0.5, 0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]) {
      const py = y(value);
      ctx.beginPath();
      ctx.moveTo(left, py);
      ctx.lineTo(right, py);
      ctx.stroke();
      ctx.fillText(number.format(value), left - 5, py);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 2, top - 2, right - left + 4, bottom - top + 4);
    ctx.clip();
    // бір ғана ось: бәрі шикі спектрдің ең үлкен мәніне бөлінеді (өңделген = шикі − фон)
    function trace(wavelengths, values, scale) {
      ctx.beginPath();
      for (let i = 0; i < wavelengths.length; i++) {
        const px = x(wavelengths[i]);
        const py = y(values[i] / scale);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    curves.forEach((curve, index) => {
      const scale = curve.intensity.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1;
      const result = process(curve);
      if (changed && !index) {
        ctx.save();
        ctx.globalAlpha = 0.4;
        ctx.strokeStyle = color('--graph-axis');
        ctx.lineWidth = 1;
        ctx.setLineDash([]);
        trace(curve.wavelengths, curve.intensity, scale);
        if (result.baseline) {
          ctx.globalAlpha = 0.9;
          ctx.setLineDash([2, 3]);
          trace(curve.wavelengths, result.baseline, scale);
        }
        ctx.restore();
      }
      ctx.strokeStyle = ctx.fillStyle = color(index ? '--focus' : '--graph-curve');
      ctx.lineWidth = 1.6;
      ctx.setLineDash(index ? [6, 4] : []);
      trace(curve.wavelengths, result.signal, scale);
    });
    const fitted = decompositions.get(active);
    if (fitted && fitted.overlay) {
      // фон алынған болса, тек сызықтар бөлігі; өлшенбеген торлар үзіледі
      const values = opts.baseline ? fitted.lines : fitted.model;
      const scale = active.intensity.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1;
      ctx.strokeStyle = color('--accent');
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      let drawing = false;
      for (let i = 0; i < values.length; i++) {
        const wl = SL.physics.indexToWl(i);
        if (!Number.isFinite(values[i]) || wl < low || wl > high) { drawing = false; continue; }
        const px = x(wl), py = y(values[i] * fitted.scale / scale);
        if (drawing) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
        drawing = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // белсенді спектрдің шыңдары: нөмірлері төмендегі кестемен бірдей
    const scale = active.intensity.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1;
    ctx.setLineDash([]);
    ctx.fillStyle = color('--accent');
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const labels = [];
    SL.processing.strongest(process(active).peaks, SHOWN_PEAKS).forEach((peak, k) => {
      const px = x(peak.wl);
      const py = y(Math.min(1, peak.value / scale));
      ctx.beginPath();
      ctx.moveTo(px, py - 2);
      ctx.lineTo(px - 3, py - 7);
      ctx.lineTo(px + 3, py - 7);
      ctx.fill();
      const text = String(k + 1);
      const w = ctx.measureText(text).width + 3;
      // жақын шыңдардың нөмірлері бірінің үстіне бірі жазылмасын
      for (const lift of [0, 11, 22]) {
        const ly = Math.max(top + 9, py - 8 - lift);
        if (!labels.some(l => Math.abs(l.x - px) < (l.w + w) / 2 && Math.abs(l.y - ly) < 10)) {
          labels.push({ x: px, y: ly, w });
          ctx.fillText(text, px, ly);
          break;
        }
      }
    });
  }

  // 200–900 нм-нің көп бөлігі өлшенген болса — зертхана моделі, әйтпесе камера моделі (380–780 нм).
  function analyse(snapshot) {
    const species = SL_DATA.species;
    if (SL_MODEL && SL.labAnalysis) {
      labModel = labModel || new SL.ai.Model(SL_MODEL);
      const lab = SL.labAnalysis.assess(snapshot, labModel, species);
      if (lab) return { lab: true, ...lab };
    }
    if (!SL_MODEL_CAM) return null;
    cameraModel = cameraModel || new SL.ai.Model(SL_MODEL_CAM);
    const byName = Object.fromEntries(species.map(entry => [entry.name, entry]));
    return SL.spectrumConfidence.assessMeasurement(snapshot, cameraModel, byName, species, SL.camera).summary;
  }

  // расталған түрлердің сызықтарынан температура (тек зертхана жолында)
  function diagnose(result) {
    if (!SL.boltzmann || !result.supported.length) return null;
    const byName = Object.fromEntries(SL_DATA.species.map(entry => [entry.name, entry]));
    const pick = entries => entries.map(entry => byName[entry.name]);
    return SL.boltzmann.analyse(result.grid, result.peaks, pick(result.supported), pick(result.uncertain), result.tempK);
  }

  function displayAnalysis() {
    elements.Analysis.replaceChildren();
    plot = null;
    if (!active || active.source !== 'csv') return;
    if (!analysis) analysis = analyse(active);
    if (!analysis) return;
    elements.Analysis.textContent = analysis.lab
      ? 'Талдау 200–900 нм зертхана моделімен жүргізілді (LTE синтетикалық спектрлерде оқытылған). ' +
        'Бұл сертификатталған химиялық талдау емес.'
      : 'Талдау 380–780 нм аймағындағы камера моделіне негізделеді. ' +
        'Модель камера спектрін имитациялайтын синтетикалық деректерде оқытылған.';

    const result = document.createElement('ul');
    function add(text) {
      const item = document.createElement('li');
      item.textContent = text;
      result.append(item);
    }
    const displayNames = entries => entries.map(entry =>
      entry.name + (analysis.lab ? ' (' + entry.found + '/' + entry.expected + ' сызық)' : '')).join(', ');
    if (analysis.lab) {
      const ranges = analysis.ranges.map(([low, high]) => number.format(Math.round(low)) + '–' + number.format(Math.round(high)));
      add('Өлшенген аралық: ' + ranges.join(', ') + ' нм (200–900 нм-нің ' + Math.round(analysis.coverage * 100) + ' %-ы).');
    }
    if (analysis.supported.length) add('Сызықтармен қолдау тапқан түрлер: ' + displayNames(analysis.supported) + '.');
    else add('Құрамы белгісіз. Анықтауға жеткілікті дәлел жиналмады.');
    if (analysis.uncertain.length) add('Күмәнді түрлер: ' + displayNames(analysis.uncertain) + '.');
    if (analysis.lab && analysis.tempK !== null && (analysis.supported.length || analysis.uncertain.length)) {
      add('Модель бағалаған плазма температурасы ≈ ' + number.format(Math.round(analysis.tempK / 100) * 100) + ' K.');
    }
    for (const reason of analysis.reasons) {
      if (reasons[reason]) add(reasons[reason]);
    }
    elements.Analysis.append(result);
    if (analysis.lab) explainTools(analysis);
    if (analysis.lab) {
      if (analysis.boltzmann === undefined) analysis.boltzmann = diagnose(analysis);
      if (analysis.boltzmann) {
        plot = SL.boltzmannView.render(analysis.boltzmann);
        elements.Analysis.append(plot.node);
        plot.draw();
      }
    }
  }

  // «неге бұл түр?» және шуға сезімталдық (тек зертхана моделі)
  function explainTools(result) {
    const entries = result.supported.concat(result.uncertain);
    if (!entries.length) return;
    const byName = Object.fromEntries(SL_DATA.species.map(entry => [entry.name, entry]));
    const box = document.createElement('div');
    const tools = document.createElement('div');
    const why = document.createElement('div');
    const noise = document.createElement('p');
    tools.className = 'row why-tools';
    noise.className = 'hint';
    const label = document.createElement('span');
    label.className = 'hint';
    label.textContent = 'Модель неге осылай шешті?';
    tools.append(label);
    const T = Math.min(15000, Math.max(4000, result.tempK));
    function button(text, onClick) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small';
      b.textContent = text;
      b.addEventListener('click', onClick);
      tools.append(b);
      return b;
    }
    for (const entry of entries) {
      button(entry.name, () => SL.explainView.why(why, {
        model: labModel, x: result.grid.x, name: entry.name, label: entry.name,
        lines: SL.explain.speciesLines(byName[entry.name], T)
      })).setAttribute('aria-label', 'Неге ' + entry.name + '?');
    }
    const sigma = Math.max(result.grid.noise, 0.01);
    const noiseButton = button('Шуға сезімталдық', () => {
      noiseButton.disabled = true;
      SL.explainView.run(
        SL.explain.sensitivitySteps(labModel, s => SL.explain.addGaussian(result.grid.x, sigma, SL.physics.mulberry32(100 + s)), 12),
        p => { noise.textContent = 'Шу нұсқалары: ' + p.done + '/' + p.total; },
        range => {
          noiseButton.disabled = false;
          noise.textContent = range.n + ' рет қосымша шу (σ = ' + sigma.toFixed(3) + ') қосылғандағы ықтималдық: ' +
            entries.map(entry => {
              const k = labModel.species.indexOf(entry.name);
              const low = Math.round(range.min[k] * 100), high = Math.round(range.max[k] * 100);
              return entry.name + ' ' + (low === high ? low : low + '–' + high) + ' %';
            }).join(', ') + '. Бұл калибрленген белгісіздік емес, тек шуға сезімталдық.';
        },
        () => box.isConnected);
    });
    box.append(tools, noise, why);
    elements.Analysis.append(box);
  }

  function saveText(text, filename, type = 'text/csv;charset=utf-8') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function fileName(name) {
    return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'spectrum';
  }

  function instrumentWidth() {
    try { return Number(localStorage.getItem(INSTRUMENT_KEY)) || 0; } catch (error) { return 0; }
  }

  function showFit(rows, k) {
    const snapshot = active;
    const peaks = process(snapshot).peaks;
    let fit;
    try {
      fit = SL.peakfit.fitPeak(snapshot.wavelengths, snapshot.intensity, rows[k].peak, peaks);
    } catch (error) {
      status(error.message, true);
      return;
    }
    const instrument = instrumentWidth();
    const view = SL.peaksView.renderFit({
      index: k,
      fit,
      instrument,
      stark: SL.peakfit.isHalpha(fit.x0) ? SL.peakfit.stark(fit, instrument) : null,
      onInstrument(value) {
        try { localStorage.setItem(INSTRUMENT_KEY, String(value)); } catch (error) { /* сақталмаса, тек осы бетте */ }
        showFit(rows, k);
      }
    });
    if (fitCard) fitCard.node.remove();
    fitCard = view;
    const stark = SL.peakfit.isHalpha(fit.x0) ? SL.peakfit.stark(fit, instrument) : null;
    fitSummary = 'Шың №' + (k + 1) + ' (pseudo-Voigt): орталық ' + fit.x0.toFixed(3) + ' нм, FWHM ' + fit.w.toFixed(3) + ' нм, η = ' +
      fit.eta.toFixed(2) + ', ауданы ' + fit.area.toPrecision(4) + ', R² = ' + fit.r2.toFixed(4) +
      (stark && stark.ne ? '. Hα Штарк ені бойынша n_e ≈ ' + SL.peaksView.sci(stark.ne) + ' см⁻³' +
        (instrument > 0 ? ' (аспап ені ' + instrument + ' нм).' : ' (аспап ені берілмеген, сондықтан асыра бағаланған).') : '.');
    elements.Peaks.append(view.node);
    view.draw();
    view.node.scrollIntoView({ block: 'nearest' });
  }

  function renderPeaks() {
    elements.Peaks.replaceChildren();
    fitCard = null;
    fitSummary = null;
    if (!active) return;
    const result = process(active);
    const tol = Number(elements.PeakTol.value);
    const rows = SL.processing.strongest(result.peaks, SHOWN_PEAKS).map(peak => ({
      peak, candidates: SL.processing.candidates(peak.wl, SL_DATA.species, tol, 8000)
    }));
    const snapshot = active;
    elements.Peaks.append(SL.peaksView.render({
      rows,
      total: result.peaks.length,
      onPeaksCSV: () => saveText(SL.processing.peaksCSV(rows), fileName(snapshot.name) + '_peaks.csv'),
      onSpectrumCSV: () => saveText(SL.processing.spectrumCSV(snapshot.wavelengths, snapshot.intensity, result.signal, result.baseline),
        fileName(snapshot.name) + '_processed.csv'),
      onOpen: candidate => SL.lab.open([{ name: candidate.sp.name, conc: 1 }], { name: candidate.sp.name, i: candidate.i }),
      onFit: k => showFit(rows, k)
    }));
    const saved = savedCorrections();
    if (rows.length || saved.length) elements.Peaks.append(SL.wavecalView.render({
      rows,
      state: calibrationState(snapshot),
      range: [snapshot.wavelengths[0], snapshot.wavelengths[snapshot.wavelengths.length - 1]],
      candidates: wl => SL.processing.candidates(wl, SL_DATA.species, 5, 8000, 8),
      onApply: cal => attempt(() => applyCalibration(snapshot, cal)),
      saved,
      onSave(name, pairs) {
        SL.wavecal.save(localStorage, name, pairs);
        calibrationState(snapshot).profile = name.trim();
        renderPeaks();
        status('«' + name.trim() + '» түзетуі сақталды: осы спектрометрдің келесі файлдарына бір басумен қолданылады.');
      },
      onApplySaved: name => applySaved(snapshot, name),
      onDelete(name) {
        SL.wavecal.remove(localStorage, name);
        renderPeaks();
        status('«' + name + '» түзетуі өшірілді.');
      }
    }));
  }

  // қойма қолжетімсіз не бұзылған болса, тізім бос: сақтау кезінде қате көрсетіледі
  function savedCorrections() {
    try { return SL.wavecal.list(localStorage); } catch (error) { return []; }
  }

  // сақталған түзету осы спектрдің аралығына қайта тексеріліп қолданылады
  function applySaved(snapshot, name) {
    const profile = SL.wavecal.list(localStorage).find(p => p.name === name);
    if (!profile) throw new Error('Сақталған түзету табылмады.');
    const range = [snapshot.wavelengths[0], snapshot.wavelengths[snapshot.wavelengths.length - 1]];
    const cal = SL.wavecal.fit(profile.pairs, range);
    const again = snapshot.name.includes(CORRECTED);
    applyCalibration(snapshot, cal);
    const shift = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
    status('«' + name + '» түзетуі қолданылды (' + shift(cal.shifts[0]) + ' … ' + shift(cal.shifts[1]) + ' нм).' +
      (cal.extrapolated ? ' Спектрдің бір шеті жұптардан алыс: ол жақта дәлдік төмен.' : '') +
      (again ? ' Ескерту: бұл өлшем бұрын да түзетілген.' : '') + ' Сақтау үшін «Тарихқа сақтау» түймесін басыңыз.', again);
  }

  function calibrationState(snapshot) {
    let state = calibrations.get(snapshot);
    if (!state) calibrations.set(snapshot, state = { pairs: [], open: false });
    return state;
  }

  // түзетілген толқын ұзындықтары бар жаңа (сақталмаған) өлшем; бастапқысы тарихта өзгермейді
  function applyCalibration(snapshot, cal) {
    const moved = SL.wavecal.apply(snapshot.wavelengths, cal);
    const peaks = (snapshot.peaks || []).map(peak => ({ wavelength: cal.a + cal.b * peak.wavelength, intensity: peak.intensity }));
    const name = (elements.Name.value.trim() || snapshot.name).split(CORRECTED).join('') + CORRECTED;
    setActive(measurements.create({ ...snapshot, name: name.slice(0, 120), wavelengths: moved, peaks }));
    status('Түзетілген нұсқа ашылды. Сақтау үшін «Тарихқа сақтау» түймесін басыңыз.');
  }

  // басып шығарылатын есеп: график ашық тақырыпта салынып, суретке айналады
  function reportData() {
    const result = process(active);
    const tol = Number(elements.PeakTol.value);
    const peaks = SL.processing.strongest(result.peaks, SHOWN_PEAKS).map((peak, k) => [
      k + 1, peak.wl.toFixed(3), peak.value.toPrecision(3), peak.fwhm ? peak.fwhm.toFixed(2) : '—',
      SL.processing.candidates(peak.wl, SL_DATA.species, tol, 8000)
        .map(c => c.sp.name + ' ' + c.sp.wl[c.i].toFixed(2) + ' (' + (c.delta >= 0 ? '+' : '−') + Math.abs(c.delta).toFixed(2) + ')').join('; ') || '—'
    ]);
    const settings = [];
    const opts = options();
    if (opts.smooth) settings.push('Савицкий–Голей тегістеу (' + opts.smooth + ' нүкте)');
    if (opts.baseline) settings.push('SNIP фонын алу (' + opts.baseline + ' нм)');
    const root = document.documentElement;
    const theme = root.getAttribute('data-theme');
    root.setAttribute('data-theme', 'light');
    draw();
    const image = elements.Graph.width ? elements.Graph.toDataURL('image/png') : null;
    if (theme === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
    draw();
    const analysisLines = Array.from(elements.Analysis.querySelectorAll('ul > li'), li => li.textContent);
    if (plot) analysisLines.push(...Array.from(plot.node.querySelectorAll('p'), p => p.textContent).slice(0, 2));
    analysisLines.push(...Array.from(elements.Nnls.querySelectorAll('.nnls-result li'), li => li.textContent));
    const wavelengths = active.wavelengths;
    return {
      name: elements.Name.value || active.name,
      createdAt: active.createdAt,
      source: sources[active.source] || active.source,
      range: number.format(wavelengths[0]) + '–' + number.format(wavelengths[wavelengths.length - 1]) + ' нм, ' + number.format(wavelengths.length) + ' нүкте',
      settings, image, peaks, fit: fitSummary, analysis: analysisLines
    };
  }

  function renderNnls() {
    elements.Nnls.replaceChildren();
    if (!active || !SL.nnls || !SL.labAnalysis) return;
    const snapshot = active;
    elements.Nnls.append(SL.nnlsView.render({
      result: decompositions.get(snapshot),
      compute() {
        const grid = SL.labAnalysis.toLabGrid(snapshot.wavelengths, snapshot.intensity);
        if (!(grid.max > 0)) return null;
        const result = SL.nnls.decompose(grid.x, grid.measured, SL_DATA.species);
        if (result) result.scale = grid.max;
        return result;
      },
      onResult(result) {
        decompositions.set(snapshot, result);
        if (active === snapshot) draw();
      },
      onOverlay(on) {
        const result = decompositions.get(snapshot);
        if (result) result.overlay = on;
        if (active === snapshot) draw();
      }
    }));
  }

  function render() {
    updateButtons();
    plot = null;
    draw();
    renderPeaks();
    displayAnalysis();
    renderNnls();
  }

  // амал нәтижесі: сақталмаған жаңа өлшем. Қатынас модельмен талданбайды (ол спектр емес)
  function openResult(op, inputs, result) {
    const source = op !== 'div' && inputs.every(r => r.source === 'csv') ? 'csv' : 'ops';
    elements.Compare.value = '';
    setActive(measurements.create({ name: SL.ops.title(op, inputs.map(r => r.name)), wavelengths: result.wavelengths,
      intensity: result.intensity, source }));
    status('Нәтиже ашылды: ' + result.wavelengths.length + ' нүкте' + (result.skipped ? ' (' + result.skipped +
      ' нүкте ортақ аралықтан тыс не бөлгіш тым аз болғандықтан өткізілді)' : '') + '.' +
      (source === 'csv' && result.intensity.some(v => v < 0) ? ' Теріс мәндер талдауда нөл деп алынады.' : '') +
      ' Сақтау үшін «Тарихқа сақтау» түймесін басыңыз.');
  }

  function renderSummary() {
    SL.summaryView.render(sumBody, {
      records,
      describe(record) {
        const peaks = process(record).peaks;
        const top = SL.processing.strongest(peaks, 1)[0];
        const strongest = top ? top.wl : null;
        return { peaks: peaks.length, strongest };
      },
      species(record) {
        if (record.source === 'ops') return null;
        const result = analyse(record);
        return result ? result.supported.map(e => e.name).join(', ') : null;
      },
      onOpen(id) {
        const snapshot = findRecord(id);
        if (!snapshot) return;
        setActive(snapshot);
        status('Сақталған өлшем ашылды.');
        elements.Graph.scrollIntoView({ block: 'center' });
      },
      onAverage(ids) {
        attempt(() => {
          const inputs = ids.map(findRecord).filter(Boolean);
          openResult('avg', inputs, SL.ops.combine('avg', inputs, { normalize: elements.Norm.checked }));
          elements.Graph.scrollIntoView({ block: 'center' });
        });
      },
      onCSV: text => saveText(text, 'spectrum-summary.csv')
    });
  }

  function showSummary(open) {
    sumBody.hidden = !open;
    sumShow.textContent = open ? 'Кестені жасыру' : 'Кестені көрсету';
    sumShow.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) renderSummary();
  }

  // бірнеше файл: бәрі тарихқа сақталып, жиынтық кестеде көрсетіледі
  async function importMany(files) {
    const failed = [];
    let saved = 0;
    importRequest++;
    for (const file of files) {
      try {
        if (file.size > measurements.MAX_CSV_BYTES) throw new Error('CSV файлы тым үлкен.');
        measurements.save(measurements.fromCSV(await file.text(), file.name.replace(/\.(csv|tsv)$/i, '')));
        saved++;
      } catch (error) {
        failed.push(file.name + ' (' + error.message + ')');
      }
    }
    attempt(() => {
      refreshHistory();
      updateButtons();
      showSummary(true);
      status(saved + ' файл тарихқа сақталды.' + (failed.length ? ' Сақталмады: ' + failed.join('; ') : ''), failed.length > 0);
    });
  }

  function nameSnapshot() {
    return measurements.create({ ...active, name: elements.Name.value });
  }

  elements.Save.addEventListener('click', () => attempt(() => {
    const saved = measurements.save(nameSnapshot());
    refreshHistory();
    elements.History.value = saved.id;
    setActive(saved);
    status('Өлшем осы браузерде сақталды.');
  }));
  elements.Export.addEventListener('click', () => attempt(() => {
    const snapshot = nameSnapshot();
    saveText(measurements.toCSV(snapshot), fileName(snapshot.name) + '.csv');
    status('CSV файлы жүктелуде.');
  }));
  elements.Report.addEventListener('click', () => attempt(() => SL.report.print(reportData())));
  elements.Backup.addEventListener('click', () => attempt(() => {
    const all = measurements.list();
    if (!all.length) { status('Тарих бос: сақталатын ештеңе жоқ.', true); return; }
    saveText(SL.backup.toJSON(all), 'spectrum-measurements.json', 'application/json');
    status(all.length + ' өлшем JSON файлына жазылды.');
  }));
  elements.Restore.addEventListener('change', async () => {
    const file = elements.Restore.files[0];
    elements.Restore.value = '';
    if (!file) return;
    let text;
    try {
      if (file.size > SL.backup.MAX_BYTES) throw new Error('Көшірме файлы тым үлкен.');
      text = await file.text();
    } catch (error) {
      status(error.message, true);
      return;
    }
    attempt(() => {
      const { add, skipped } = SL.backup.newOnly(SL.backup.parse(text, measurements.create), measurements.list());
      let saved = 0;
      try {
        for (const record of add) { measurements.save(record); saved++; }
      } finally {
        refreshHistory();
        updateButtons();
      }
      status(saved + ' өлшем қалпына келтірілді' + (skipped ? ', ' + skipped + ' қайталанғаны өткізілді.' : '.'));
    });
  });
  elements.Open.addEventListener('click', () => attempt(() => {
    const snapshot = findRecord(elements.History.value);
    if (snapshot) {
      setActive(snapshot);
      status('Сақталған өлшем ашылды.');
    }
  }));
  elements.Remove.addEventListener('click', () => attempt(() => {
    measurements.remove(elements.History.value);
    refreshHistory();
    render();
    status('Өлшем тарихтан өшірілді.');
  }));
  elements.History.addEventListener('change', updateButtons);
  elements.Compare.addEventListener('change', () => { updateButtons(); draw(); });
  for (const name of ['Baseline', 'BaselineNm', 'Smooth', 'PeakMin', 'PeakTol']) {
    elements[name].addEventListener('change', () => { draw(); renderPeaks(); if (!sumBody.hidden) renderSummary(); });
  }
  elements.Apply.addEventListener('click', () => attempt(() => {
    const other = findRecord(elements.Compare.value);
    if (!active || !other) return;
    const inputs = [{ ...active, name: elements.Name.value.trim() || active.name }, other];
    const op = elements.Op.value;
    openResult(op, inputs, SL.ops.combine(op, inputs, { normalize: elements.Norm.checked }));
  }));
  sumShow.addEventListener('click', () => attempt(() => showSummary(sumBody.hidden)));
  elements.File.addEventListener('change', async () => {
    const files = Array.from(elements.File.files);
    elements.File.value = '';
    if (files.length > 1) { await importMany(files); return; }
    const file = files[0];
    if (!file) return;
    const request = ++importRequest;
    let text;
    try {
      if (file.size > measurements.MAX_CSV_BYTES) throw new Error('CSV файлы тым үлкен.');
      text = await file.text();
    } catch (error) {
      if (request === importRequest) status(error.message, true);
      return;
    }
    if (request !== importRequest) return;
    attempt(() => {
      setActive(measurements.fromCSV(text, file.name.replace(/\.(csv|tsv)$/i, '')));
      status('CSV файлы ашылды.');
    });
  });
  window.addEventListener('resize', () => { draw(); if (fitCard) fitCard.draw(); });
  window.addEventListener('storage', () => attempt(() => {
    refreshHistory();
    updateButtons();
    draw();
  }));
  new MutationObserver(() => { draw(); if (fitCard) fitCard.draw(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  SL.measurementPanel = {
    capture(input) {
      const snapshot = measurements.create(input);
      setActive(snapshot);
      document.querySelector('[data-view="measure"]').click();
      status('Ағымдағы спектр өлшеулерге қосылды.');
      return snapshot;
    }
  };
  attempt(refreshHistory);
  render();
})();
