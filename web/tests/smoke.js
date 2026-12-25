/* Браузер смоук-тесті (Playwright, Chromium): беттің қатесіз жүктелуі және негізгі сценарийлер.
   node web/tests/smoke.js [index.html жолы]  -> соңғы жол JSON; қате болса шығу коды 1 */
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
// камера сынағы үшін: PNG мысал және жалған веб-камера бейнесі (Y4M)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spectra-smoke-'));
const { writePNG } = require('./png.js');
const D = require('../data/lines.js'), PH = require('../js/physics.js'), CSIM = require('../js/camsim.js');
const simImg = CSIM.render(CSIM.SOURCES.find(s => s.id === 'ne'), D.species, {}, PH.mulberry32(21)).img;
const pngPath = path.join(tmp, 'ne.png'); writePNG(pngPath, simImg.data, simImg.width, simImg.height);
const png2 = path.join(tmp, 'ne2.png'), img2 = CSIM.render(CSIM.SOURCES.find(s => s.id === 'ne'), D.species, { noiseSeed: 7 }, PH.mulberry32(21)).img;
writePNG(png2, img2.data, img2.width, img2.height);
const y4mPath = path.join(tmp, 'ne.y4m');
require('child_process').execFileSync('node', [path.join(__dirname, 'make_y4m.js'), y4mPath, 'ne'], { stdio: 'ignore' });
const fail = [];
const check = (ok, msg) => { if (!ok) fail.push(msg); };

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + y4mPath] });
  for (const [name, vp] of [['desktop', { width: 1440, height: 1000 }], ['phone', { width: 390, height: 844 }]]) {
    const page = await (await browser.newContext({ viewport: vp, permissions: ['camera'] })).newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + file);
    await page.waitForTimeout(700);

    check(await page.locator('#linesTable tbody tr').count() > 3, name + ': сызықтар кестесі бос');
    check(await page.locator('#aiBody .bar').count() > 3, name + ': ЖИ бағандары жоқ');
    // көлденең скролл болмауы керек
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(over <= 1, name + ': көлденең скролл ' + over + 'px');
    const clipped = await page.evaluate(() => {
      const s = document.getElementById('viewSeg').getBoundingClientRect();
      return [...document.querySelectorAll('#viewSeg button')].filter(b => {
        const r = b.getBoundingClientRect();
        return r.right > s.right + 1 || r.bottom > s.bottom + 1;
      }).length;
    });
    check(clipped === 0, name + ': қойындылар қиылып қалды: ' + clipped);
    // кенептер бос емес
    const painted = await page.evaluate(() => ['strip', 'graph', 'levels', 'atomCanvas'].map(id => {
      const c = document.getElementById(id), x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 40) n++;
      return [id, n];
    }));
    painted.forEach(([id, n]) => check(n > 15, name + ': ' + id + ' бос көрінеді (' + n + ')'));

    // сценарийлер: мысалдар, режимдер, 3D, жұмбақ қоспа
    const nPre = await page.locator('#presets .chip').count();
    for (let i = 0; i < nPre; i++) {
      await page.locator('#presets .chip').nth(i).click();
      await page.waitForTimeout(150);
    }
    await page.click('[data-scene=bench]'); await page.waitForTimeout(300);
    await page.click('[data-mode=emission]'); await page.click('[data-range=vis]'); await page.click('[data-scale=log]');
    await page.click('[data-scene=atom]'); await page.waitForTimeout(300);
    await page.locator('#linesTable tbody tr').nth(2).click();
    await page.click('#btnMystery'); await page.waitForTimeout(250);
    // қоспада жоқ түрді болжамға алу: «дұрыс!» кездейсоқ шығып, «Жауабын көрсету» жоғалмасын
    const wrong = await page.evaluate(() => ['Na I', 'He I', 'Ne I', 'Ar I'].find(n => !window.__SL.state.mystery.truth.some(s => s.name === n)));
    await page.click('.sp[data-n="' + wrong + '"]'); await page.click('#bCheck'); await page.waitForTimeout(150);
    await page.click('#bReveal'); await page.waitForTimeout(150);
    check(!(await page.locator('#bExit').isHidden()), name + ': Шығу түймесі жоқ');
    await page.click('#bExit'); await page.waitForTimeout(250);
    // тақырып: жүйе -> қараңғы -> ашық -> жүйе
    const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await page.click('#themeBtn'); check(await theme() === 'dark', name + ': тақырып қараңғыға ауыспады');
    await page.click('#themeBtn'); check(await theme() === 'light', name + ': тақырып ашыққа ауыспады');
    await page.click('#themeBtn'); check(await theme() === null, name + ': тақырып жүйеге оралмады');
    // сілтеме және PNG
    await page.click('#labShare');
    check(/#lab\?s=/.test(await page.inputValue('#shareUrl')), name + ': сілтеме құрылмады');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#labPng')]);
    const png = fs.readFileSync(await dl.path());
    check(png.length > 1000 && png.subarray(1, 4).toString() === 'PNG', name + ': PNG экспорты жарамсыз');
    await page.goto('file://' + file + '#lab?s=Na_I:0.8,Hg_I:1&T=12000&r=vis');
    await page.waitForTimeout(300);
    const linked = await page.evaluate(() => [window.__SL.state.sel.map(s => s.name).join(), window.__SL.state.T, window.__SL.state.range].join('|'));
    check(linked === 'Na I,Hg I|12000|vis', name + ': сілтемеден күй қалпына келмеді: ' + linked);
    // анықтамалық: элемент картасы, толқын бойынша іздеу, жолдан зертханаға өту
    await page.click('[data-view=ref]');
    await page.click('#ptable button[data-z="80"]');
    check(/Сынап/.test(await page.textContent('#elementCard')), name + ': элемент картасы ашылмады');
    await page.fill('#refCenter', '589.0');
    check(/Na I/.test(await page.locator('#refTable tbody tr').first().textContent()), name + ': 589 нм маңында Na I бірінші емес');
    const overRef = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overRef <= 1, name + ': анықтамалық: көлденең скролл ' + overRef + 'px');
    const [csv] = await Promise.all([page.waitForEvent('download'), page.click('#refCsv')]);
    check(/^species,wavelength_nm/.test(fs.readFileSync(await csv.path(), 'utf8')), name + ': CSV жарамсыз');
    await page.locator('#refTable tbody tr').first().click();
    await page.waitForTimeout(250);
    const fromRef = await page.evaluate(() => [window.__SL.state.sel.map(s => s.name).join(), !document.getElementById('viewLab').hidden].join('|'));
    check(fromRef === 'Na I|true', name + ': анықтамалықтан зертханаға өтпеді: ' + fromRef);
    await page.click('#labZoomReset');

    // бекітіп салыстыру: үзік сызық шығады, үлгі ауысса да қалады, екінші басуда алынады
    const graph = () => page.evaluate(() => document.querySelector('#graph').toDataURL());
    const unpinned = await graph();
    await page.click('#labPin');
    check(await graph() !== unpinned && await page.isVisible('#pinNote'), name + ': бекітілген сызық шықпады');
    await page.click('#presets .chip >> nth=0');
    check(/бекітілген: Na I · T = \d+ K · ені [\d.]+ нм/.test(await page.textContent('#pinNote')), name + ': бекіту жазуы дұрыс емес');
    await page.click('#labPin');
    check(await page.isHidden('#pinNote') && (await page.textContent('#labPin')) === 'Бекіту', name + ': бекіту алынбады');

    // тест: дұрыс жауап ұпай қосады, келесі сұрақ шығады; #quiz сілтемесі бірден ашылады
    await page.goto('file://' + file + '#quiz');
    await page.waitForTimeout(500);
    check(await page.locator('.quiz-opt').count() === 4, name + ': тест сұрағы шықпады');
    const correct = await page.evaluate(() => window.__SL.quiz.q.options.findIndex(o => window.SL.quiz.isCorrect(window.__SL.quiz.q, o)));
    await page.click('.quiz-opt[data-k="' + correct + '"]');
    check(/Дұрыс!/.test(await page.textContent('#quizVerdict')) && /Ұпай: 1 /.test(await page.textContent('#quizScore')), name + ': дұрыс жауап есептелмеді');
    await page.click('#quizNext');
    check(await page.locator('.quiz-opt:not([disabled])').count() === 4, name + ': келесі сұрақ шықпады');
    const overQuiz = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overQuiz <= 1, name + ': тест: көлденең скролл ' + overQuiz + 'px');
    await page.click('[data-view=lab]');
    await page.waitForTimeout(200);

    // барлық түр үшін өту тексеру: әр түрді таңдау қатесіз
    const names = await page.$$eval('#speciesGrid .sp', b => b.map(x => x.dataset.n));
    for (const n of names) { await page.click('.sp[data-n="' + n + '"]'); await page.waitForTimeout(20); }
    // ---- камера бөлімі ----
    await page.click('[data-view=cam]'); await page.waitForTimeout(500);
    check(await page.locator('#camAiBody .bar').count() > 3, name + ': камера: ЖИ бағандары жоқ');
    const camPainted = await page.evaluate(() => ['camCanvas', 'camGraph'].map(id => {
      const c = document.getElementById(id), x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 40) n++;
      return [id, n];
    }));
    camPainted.forEach(([id, n]) => check(n > 15, name + ': ' + id + ' бос (' + n + ')'));
    await page.click('#camAutoCal'); await page.waitForTimeout(300);
    check(/cfl/.test(await page.textContent('#camCalState')), name + ': CFL автокалибровкасы өтпеді: ' + await page.textContent('#camCalMsg'));
    if (name === 'desktop') {
      assert.ok(await page.locator('#camCalLines tr').count() >= 3);
      await page.getByText('Калибровка профильдері', { exact: true }).click();
      await page.fill('#camProfileName', 'CFL сынағы');
      await page.click('#camSaveProfile');
      assert.equal(await page.inputValue('#camProfiles'), 'CFL сынағы');
      await page.click('#camClearCal');
      assert.ok(await page.locator('#camCapture').isDisabled());
      await page.click('#camApplyProfile');
      assert.ok(await page.locator('#camCapture').isEnabled());
      assert.match(await page.textContent('#camProfileStatus'), /қолданылды/);
    }
    // сезімталдық: CFL бойынша калибрленген қондырғыда қыздыру шамы түсіріледі
    {
      const resp = () => page.textContent('#camRespStatus'), aiText = () => page.textContent('#camAiBody');
      await page.click('#camRespBox summary');
      await page.locator('#camSamples .chip').nth(8).click(); await page.waitForTimeout(500);
      await page.fill('#camRespT', '2800');
      await page.click('#camRespEstimate'); await page.waitForTimeout(500);
      check(/Сезімталдық қисығы: \d+–\d+ нм/.test(await resp()) && await page.isChecked('#camRespUse'), name + ': сезімталдық есептелмеді: ' + await resp());
      check(/сезімталдық түзетуі/.test(await aiText()), name + ': түзету белгісі жоқ');
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(wide <= 1, name + ': сезімталдық бөлімінен кейін көлденең скролл ' + wide + 'px');
      await page.click('#camCapture'); await page.waitForTimeout(400);
      check(/сезімталдық түзетілген/.test(await page.inputValue('#measurementName')), name + ': түзетілген спектр өлшеулерге өтпеді');
      await page.click('[data-view=cam]'); await page.waitForTimeout(300);
      // сызықты көз шам ретінде қабылданбайды, ал бұрынғы қисық қалады
      await page.locator('#camSamples .chip').first().click(); await page.waitForTimeout(500);
      await page.click('#camRespEstimate'); await page.waitForTimeout(300);
      check(/үздіксіз спектр емес/.test(await resp()), name + ': CFL қыздыру шамы ретінде қабылданды: ' + await resp());
      await page.uncheck('#camRespUse'); await page.waitForTimeout(400);
      check(!/сезімталдық түзетуі/.test(await aiText()), name + ': түзету өшірілмеді');
      await page.click('#camRespClear'); await page.waitForTimeout(200);
      check(await page.isHidden('#camRespUseLabel') && await page.isHidden('#camRespClear'), name + ': қисық өшірілмеді');
    }
    for (const i of [1, 2, 3, 8]) { await page.locator('#camSamples .chip').nth(i).click(); await page.waitForTimeout(250); }
    check(await page.locator('#camAiBody .bar').count() > 3, name + ': камера: үлгілерден кейін ЖИ жоқ');
    // қолмен ROI: суретте сызық сүйреу (автоматты табу сәтсіз болатын нақты фотолар үшін)
    const box = await page.locator('#camCanvas').boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5); await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.52, { steps: 4 }); await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.55, { steps: 4 }); await page.mouse.up();
    await page.waitForTimeout(300);
    check(/ROI қолмен берілді/.test(await page.textContent('#camStatus')) && await page.isChecked('#camLock'), name + ': қолмен ROI істемеді: ' + await page.textContent('#camStatus'));
    check(await page.locator('#camAiBody .bar').count() > 3, name + ': қолмен ROI-дан кейін ЖИ жоқ');
    await page.setInputFiles('#camFile', pngPath); await page.waitForTimeout(500);
    check(/ne\.png/.test(await page.textContent('#camStatus')), name + ': PNG жүктелмеді: ' + await page.textContent('#camStatus'));
    // орташалау мен қараңғы кадр: виртуал камера, бірнеше файл, тікелей камера
    const precision = () => page.textContent('#camPrecisionStatus'), pills = () => page.textContent('#camAiBody');
    const until = re => page.waitForFunction(src => new RegExp(src).test(document.querySelector('#camPrecisionStatus').textContent), re.source, { timeout: 30000 });
    await page.selectOption('#camAverageN', '4');
    await page.locator('#camSamples .chip').first().click(); await page.waitForTimeout(200);
    await page.click('#camAverage'); await until(/4 кадр орташаланды/); await page.waitForTimeout(400);
    check(/4 кадр орташасы/.test(await pills()), name + ': орташалау белгісі жоқ');
    await page.click('#camDark'); await until(/шегерілді/); await page.waitForTimeout(400);
    check(/қараңғы кадр шегерілді/.test(await pills()) && await page.isVisible('#camDarkClear'), name + ': қараңғы кадр қолданылмады: ' + await precision());
    await page.click('#camDarkClear'); await page.waitForTimeout(300);
    check(!/қараңғы кадр/.test(await pills()), name + ': қараңғы кадр алынып тасталмады');
    await page.setInputFiles('#camFile', [pngPath, png2]); await page.waitForTimeout(600);
    check(/2 сурет орташаланды/.test(await page.textContent('#camStatus')), name + ': бірнеше сурет орташаланбады: ' + await page.textContent('#camStatus'));
    await page.click('#camLive'); await page.waitForTimeout(2500);
    check(/Тікелей камера/.test(await page.textContent('#camStatus')), name + ': тікелей камера іске қосылмады: ' + await page.textContent('#camStatus'));
    // файлдан алынатын жалған камера баптауларды бекіте алмайды: ескерту шығуы тиіс
    check(await page.isDisabled('#camExpLock') && /мүмкіндік бермейді/.test(await page.textContent('#camControlStatus')), name + ': экспозиция ескертуі жоқ');
    await page.click('#camAverage'); await until(/4 кадр орташаланды/);
    check(await page.textContent('#camFreeze') === 'Жалғастыру', name + ': орташаланған кадр қатырылмады');
    await page.click('#camFreeze');
    // жалған камера жабылмайды: «қараңғы» кадр жарық болып шығады, ол ескертуі керек
    await page.click('#camDark'); await until(/Жарық көзін жабыңыз/); await until(/сигнал дерлік қалмады/);
    await page.click('#camLive'); await page.waitForTimeout(200);
    await page.click('[data-view=lab]'); await page.waitForTimeout(300);
    if (name === 'desktop') {
      await page.click('#labCapture');
      await page.fill('#measurementName', 'Лаборатория үлгісі');
      await page.click('#measurementSave');
      const saved = await page.inputValue('#measurementHistory');
      assert.ok(saved);
      await page.locator('#measurementFile').setInputFiles({
        name: 'outside-range.csv', mimeType: 'text/csv',
        buffer: Buffer.from('wavelength_nm,intensity\n800,0\n810,1\n820,0\n')
      });
      await page.waitForFunction(() => document.querySelector('#measurementAnalysis').textContent.includes('Құрамы белгісіз'));
      // кең диапазонды CSV: зертхана моделі, болжам NIST сызықтарымен расталады
      const byName = Object.fromEntries(D.species.map(s => [s.name, s]));
      const mix = PH.emissionClean([{ sp: byName['Fe I'], conc: 1 }, { sp: byName['Ca II'], conc: 0.8 }], 9000, 1.2, 0.5, 0);
      await page.locator('#measurementFile').setInputFiles({
        name: 'libs.csv', mimeType: 'text/csv',
        buffer: Buffer.from('wavelength_nm,intensity\n' + Array.from(mix.clean, (v, i) => PH.indexToWl(i) + ',' + v).join('\n'))
      });
      await page.waitForFunction(() => /зертхана моделімен.*Сызықтармен қолдау тапқан түрлер:.*Ca II/.test(document.querySelector('#measurementAnalysis').textContent));
      await page.selectOption('#measurementCompare', saved);
      assert.match(await page.textContent('#measurementSummary'), /Үзік сызық.*Лаборатория үлгісі/);
      // шаблонмен ыдырату: модельсіз екінші пікір және графикте қабаттасу
      await page.click('#nnlsRun');
      await page.waitForFunction(() => /NNLS тапқан түрлер:.*Ca II/.test(document.querySelector('#measurementNnls').textContent), null, { timeout: 60000 });
      assert.match(await page.textContent('#measurementNnls'), /T = \d+ K.*Fe I/);
      const overlayed = await page.evaluate(() => document.querySelector('#measurementGraph').toDataURL());
      await page.uncheck('#measurementNnls input[type=checkbox]');
      check(await page.evaluate(() => document.querySelector('#measurementGraph').toDataURL()) !== overlayed, 'NNLS қисығы графикте жоқ');
      await page.check('#measurementNnls input[type=checkbox]');
      // өңдеу: фон, тегістеу, шыңдар кестесі, CSV және үміткерден зертханаға өту
      await page.check('#measurementBaseline');
      await page.selectOption('#measurementSmooth', '9');
      assert.match(await page.locator('#measurementPeaks .peaks tbody').textContent(), /Ca II 393\.37/);
      const peakCsv = page.waitForEvent('download');
      await page.click('#measurementPeaks button:has-text("Шыңдар CSV")');
      assert.match(fs.readFileSync(await (await peakCsv).path(), 'utf8'), /^peak_nm,rel_height/);
      await page.locator('#measurementPeaks tbody tr:has-text("Ca II 393.37") button:has-text("Аппрокс.")').click();
      assert.match(await page.textContent('#measurementPeaks .fit-card'), /FWHM, нм.*R².*тек Hα/);
      await page.click('#measurementPeaks .chip:has-text("Ca II 393.37")');
      await page.waitForTimeout(250);
      assert.equal(await page.evaluate(() => window.__SL.state.sel.map(s => s.name).join()), 'Ca II');
      await page.click('[data-view=measure]');
      const download = page.waitForEvent('download');
      await page.click('#measurementExport');
      assert.match(fs.readFileSync(await (await download).path(), 'utf8'), /^wavelength_nm,intensity,peak/);
      // басып шығарылатын есеп пен тарих көшірмесі
      await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
      await page.click('#measurementReport');
      await page.waitForFunction(() => window.__printed);
      assert.match(await page.textContent('#printReport'), /Спектр өлшеу есебі.*libs.*Шыңдар.*ЖИ талдауы/s);
      assert.equal(await page.locator('#printReport img').count(), 1);
      const backup = page.waitForEvent('download');
      await page.click('#measurementBackup');
      const backupPath = path.join(tmp, 'backup.json');
      await (await backup).saveAs(backupPath);
      assert.equal(JSON.parse(fs.readFileSync(backupPath, 'utf8')).records.length, 1);
      await page.reload();
      await page.selectOption('#measurementHistory', saved);
      await page.click('#measurementOpen');
      assert.equal(await page.inputValue('#measurementName'), 'Лаборатория үлгісі');
      await page.click('#measurementRemove');
      assert.equal(await page.locator('#measurementHistory option').count(), 1);
      await page.locator('#measurementRestore').setInputFiles(backupPath);
      await page.waitForFunction(() => /^1 өлшем қалпына келтірілді\./.test(document.querySelector('#measurementStatus').textContent));
      await page.locator('#measurementRestore').setInputFiles(backupPath);
      await page.waitForFunction(() => /^0 өлшем.*1 қайталанғаны/.test(document.querySelector('#measurementStatus').textContent));
      // калибрлеу: бір жұп ығысу береді, түзетілген нұсқа жаңа өлшем болып ашылады
      await page.selectOption('#measurementHistory', { index: 1 });
      await page.click('#measurementOpen');
      await page.click('#measurementPeaks .wavecal summary');
      await page.selectOption('.wavecal .field:nth-child(2) select', { index: 1 });
      await page.click('.wavecal button:has-text("Жұпты қосу")');
      assert.match(await page.textContent('.wavecal-summary'), /тек ығысу/);
      await page.click('.wavecal button:has-text("Түзетуді қолдану")');
      assert.match(await page.inputValue('#measurementName'), /\(калибрленген\)$/);
      // түзетуді атаумен сақтап, бастапқы өлшемге бір басумен қайта қолдану
      await page.click('#measurementOpen');
      if (!await page.isVisible('.wavecal-form')) await page.click('#measurementPeaks .wavecal summary');
      await page.selectOption('.wavecal .field:nth-child(2) select', { index: 1 });
      await page.click('.wavecal button:has-text("Жұпты қосу")');
      await page.fill('.wavecal-save input', 'Сынақ спектрометрі');
      await page.click('.wavecal button:has-text("Түзетуді сақтау")');
      assert.equal(await page.inputValue('.wavecal-saved select'), 'Сынақ спектрометрі');
      await page.click('#measurementOpen');
      await page.click('.wavecal-saved button:has-text("Қолдану")');
      assert.match(await page.inputValue('#measurementName'), /\(калибрленген\)$/);
      assert.match(await page.textContent('#measurementStatus'), /«Сынақ спектрометрі» түзетуі қолданылды/);
      await page.click('.wavecal-saved button:has-text("Қолдану")');
      assert.match(await page.textContent('#measurementStatus'), /бұрын да түзетілген/);
      assert.equal((await page.inputValue('#measurementName')).split('(калибрленген)').length, 2);
      await page.click('.wavecal-saved button:has-text("Өшіру")');
      assert.equal(await page.locator('.wavecal-saved').count(), 0);
      // бірнеше CSV: тарихқа сақталып, жиынтық кестеде талданады
      const line = (name, sel) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('wavelength_nm,intensity\n' +
        Array.from(PH.emissionClean(sel, 8000, 1.2, 0.5, 0).clean, (v, i) => PH.indexToWl(i) + ',' + v).join('\n')) });
      const before = await page.locator('#measurementHistory option').count();
      await page.locator('#measurementFile').setInputFiles([
        line('sodium.csv', [{ sp: byName['Na I'], conc: 1 }]), line('hydrogen.csv', [{ sp: byName['H I'], conc: 1 }]),
        { name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') }
      ]);
      await page.waitForFunction(() => /^2 файл тарихқа сақталды\. Сақталмады: broken\.csv/.test(document.querySelector('#measurementStatus').textContent));
      assert.equal(await page.locator('#measurementHistory option').count(), before + 2);
      await page.waitForFunction(() => document.querySelectorAll('.sum-table tbody tr').length > 1 &&
        !/Талдау/.test(document.querySelector('#sumBody .row .hint').textContent), null, { timeout: 60000 });
      assert.match(await page.textContent('.sum-table tbody tr:has-text("sodium")'), /Na I/);
      assert.match(await page.textContent('.sum-table tbody tr:has-text("hydrogen")'), /656\.\d\d.*H I/);
      await page.check('.sum-table tbody tr:has-text("sodium") input');
      await page.check('.sum-table tbody tr:has-text("hydrogen") input');
      await page.click('#sumAverage');
      assert.match(await page.inputValue('#measurementName'), /^Орташа \(2\): /);
      const sumDownload = page.waitForEvent('download');
      await page.click('#sumCsv');
      assert.match(fs.readFileSync(await (await sumDownload).path(), 'utf8'), /^name,created_at,source,min_nm,max_nm,points,peaks,strongest_peak_nm,species\r\n/);
      // A − B: ашық өлшемнен салыстырылатыны алынады
      await page.click('.sum-table .sum-name:has-text("sodium")');
      await page.selectOption('#measurementCompare', { label: 'hydrogen' });
      await page.selectOption('#measurementOp', 'sub');
      await page.click('#measurementApply');
      assert.equal(await page.inputValue('#measurementName'), 'sodium − hydrogen');
      assert.match(await page.textContent('#measurementStatus'), /^Нәтиже ашылды: 2048 нүкте/);
      const overSum = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(overSum <= 1, name + ': жиынтық кесте: көлденең скролл ' + overSum + 'px');
    } else {
      await page.click('#labCapture');
      await page.check('#measurementBaseline');
      check(await page.locator('#measurementPeaks .peaks tbody tr').count() > 0, name + ': шыңдар кестесі бос');
      await page.click('#nnlsRun');
      await page.waitForSelector('#measurementNnls .nnls-result li', { timeout: 60000 });
      await page.click('#measurementSave');
      await page.click('#sumShow');
      await page.waitForFunction(() => document.querySelector('.sum-table tbody tr') && !/Талдау/.test(document.querySelector('#sumBody .row .hint').textContent), null, { timeout: 60000 });
      const overSum = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(overSum <= 1, name + ': жиынтық кесте: көлденең скролл ' + overSum + 'px');
      const overPeaks = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(overPeaks <= 1, name + ': шыңдар: көлденең скролл ' + overPeaks + 'px');
      await page.click('#measurementPeaks .wavecal summary');
      await page.selectOption('.wavecal .field:nth-child(2) select', { index: 1 });
      await page.click('.wavecal button:has-text("Жұпты қосу")');
      const overCal = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(overCal <= 1, name + ': калибрлеу: көлденең скролл ' + overCal + 'px');
    }
    await page.click('[data-view=measure]');
    await page.click('#absDemo');
    check(/c = 1[67]\.\d+ ± 0\.\d+ мг\/л/.test(await page.textContent('#absResult')), name + ': жұтылу: демо концентрациясы табылмады');
    check(/DL = 3,3σ\/S ≈ [\d.]+ мг\/л, сандық анықтау шегі QL = 10σ\/S ≈ [\d.]+ мг\/л/.test(await page.textContent('#absResult')), name + ': жұтылу: DL/QL жоқ');
    if (name === 'desktop') {
      const absCsv = page.waitForEvent('download');
      await page.click('#absCsv');
      assert.match(fs.readFileSync(await (await absCsv).path(), 'utf8'), /^role,name,concentration[\s\S]*\r\nunknown,/);
    }
    const overAbs = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overAbs <= 1, name + ': жұтылу: көлденең скролл ' + overAbs + 'px');
    // стандартты қоспа: матрица демосында 12 мг/л табылады
    await page.selectOption('#absMethod', 'add');
    await page.click('#absDemo');
    const added = await page.textContent('#absResult');
    check(/c = 1[12]\.\d+ ± 0\.\d+ мг\/л/.test(added) && added.includes('95 % сенім аралығы'), name + ': стандартты қоспа: нәтиже жоқ (' + added + ')');
    check(added.includes('DL = 3,3σ/S') && !added.includes('төмен:'), name + ': стандартты қоспа: DL/QL жоқ');
    check(await page.isHidden('#absUnknownField') && await page.isVisible('#absFactorField'), name + ': стандартты қоспа: өрістер');
    await page.fill('#absFactor', '5');
    await page.locator('#absFactor').blur();
    check(/c = (59|60|61)\.\d+ ± /.test(await page.textContent('#absResult')), name + ': стандартты қоспа: сұйылту еселігі');
    if (name === 'desktop') {
      const addCsv = page.waitForEvent('download');
      await page.click('#absCsv');
      assert.match(fs.readFileSync(await (await addCsv).path(), 'utf8'), /^role,name,concentration[^\r]*,std_error,dilution_factor\r\n[\s\S]*\r\nunknown_by_addition,/);
    }
    const overAdd = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overAdd <= 1, name + ': стандартты қоспа: көлденең скролл ' + overAdd + 'px');
    await page.selectOption('#absMethod', 'calib');
    check(/c = 1[67]\.\d+ ± /.test(await page.textContent('#absResult')), name + ': жұтылу: әдісті ауыстырғанда калибрлеу жоғалды');
    // құралдар: түрлендіргіш, сутегі сериялары, қара дене, Доплер
    await page.click('[data-view=tools]');
    await page.fill('#convEv', '2.10443');
    check(Math.abs(Number(await page.inputValue('#convAir')) - 588.995) < 0.01, name + ': түрлендіргіш: Na D ' + await page.inputValue('#convAir'));
    check(await page.locator('#hydTable tbody tr').count() === 8, name + ': сутегі кестесі');
    check((await page.textContent('#hydTable tbody tr:first-child')).includes('656.279'), name + ': Hα NIST мәні жоқ');
    await page.fill('#planckT', '2856');
    check(/0\.44\d; 0\.40\d/.test(await page.textContent('#planckStats')), name + ': қара дене түсі: ' + await page.textContent('#planckStats'));
    check((await page.textContent('#dopResult')).includes('0.0468 нм'), name + ': жылулық ен');
    await page.fill('#velV', '-300');
    check(Math.abs(Number(await page.inputValue('#velObs')) - 655.622) < 0.002, name + ': жылдамдықтан толқын ' + await page.inputValue('#velObs'));
    const overTools = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overTools <= 1, name + ': құралдар: көлденең скролл ' + overTools + 'px');
    if (name === 'desktop') await page.click('#hydTable tbody tr:first-child button');
    else await page.click('#hydTable tbody tr:first-child td:first-child');
    check(await page.isVisible('#viewLab') && (await page.evaluate(() => window.__SL.state.sel[0].name)) === 'H I', name + ': зертханада ашылмады');
    // зертханалық жұмыс: №1-ді аяғына дейін орындау, есеп, прогрестің сақталуы
    await page.click('[data-view=labs]');
    await page.fill('#labName', 'Тест Оқушы');
    await page.fill('#labVariant', '12');
    await page.press('#labVariant', 'Enter');
    await page.locator('#labVariant').blur();
    check(await page.locator('#labSteps .lab-step').count() === 8, name + ': жұмыс №1 қадамдары');
    await page.fill('#labProbe', '546');
    await page.click('#labRead');
    const ref = Number((await page.textContent('#labReadout')).match(/λ = ([\d.]+)/)[1]), delta = ref - 546.074;
    const answer = async (id, value) => {
      await page.fill(`[data-step=${id}] input`, value);
      await page.click(`[data-step=${id}] .lab-check`);
    };
    await answer('ref', ref.toFixed(2));
    await answer('delta', delta.toFixed(2).replace('.', ','));
    const R = [];
    for (const [id, n, air] of [['h3', 3, 656.279], ['h4', 4, 486.135], ['h5', 5, 434.047]]) {
      await page.fill('#labProbe', (air + delta).toFixed(2));
      await page.click('#labRead');
      const wl = Number((await page.textContent('#labReadout')).match(/λ = ([\d.]+)/)[1]) - delta;
      R.push(1 / (wl * 1e-9 * (1 / 4 - 1 / (n * n))));
      await answer(id, wl.toFixed(2));
    }
    await answer('r', (R.reduce((a, b) => a + b, 0) / 3 / 1e7).toFixed(5));
    await page.selectOption('[data-step=air] select', '0');
    await page.click('[data-step=air] .lab-check');
    await answer('limit', '0');
    check(/✗/.test(await page.textContent('[data-step=limit] .lab-msg')), name + ': қате жауап қабылданды');
    await answer('limit', '364,6');
    check((await page.textContent('#labScore')).startsWith('8 / 8'), name + ': жұмыс №1 бағасы: ' + await page.textContent('#labScore'));
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; }; });
    await page.click('#labPrint');
    await page.waitForFunction(() => window.__printed === 1);
    const printed = await page.textContent('#printReport');
    check(printed.includes('Тест Оқушы') && printed.includes('8 / 8') && await page.locator('#printReport img').count() === 1, name + ': жұмыс есебі толық емес');
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.reload();
    await page.click('[data-view=labs]');
    check((await page.textContent('#labScore')).startsWith('8 / 8') && (await page.inputValue('#labVariant')) === '12', name + ': прогресс сақталмады');
    for (const title of ['Белгісіз шам', 'Плазма', 'Бугер']) await page.click(`#labList button:has-text("${title}")`);
    const overLabs = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overLabs <= 1, name + ': жұмыстар: көлденең скролл ' + overLabs + 'px');
    // ЖИ түсіндірмесі мен шуға сезімталдық
    await page.click('[data-view=lab]');
    await page.waitForFunction(() => document.querySelector('#aiBody button.why'));
    await page.locator('#aiBody button.why').first().click();
    await page.waitForSelector('#aiWhy .why-summary', { timeout: 30000 });
    check(/Ең әсерлі шың|жеке шың шешуші емес/.test(await page.textContent('#aiWhy .why-summary')), name + ': «неге» картасы бос');
    await page.click('#aiNoise');
    await page.waitForFunction(() => window.__SL.state.aiRange, null, { timeout: 30000 });
    check(/шуға сезімталдық\./.test(await page.textContent('#aiBody')), name + ': шуға сезімталдық жазуы жоқ');
    const overAi = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overAi <= 1, name + ': ЖИ түсіндірмесі: көлденең скролл ' + overAi + 'px');
    // Фраунгофер әріптері мен нұсқаулық
    await page.click('#presets .chip:has-text("Фраунгофер")');
    await page.waitForFunction(() => /D/.test(document.querySelector('#graph').dataset.fraunhofer));
    check((await page.getAttribute('#graph', 'data-fraunhofer')) === 'KHFDC', name + ': Фраунгофер әріптері: ' + await page.getAttribute('#graph', 'data-fraunhofer'));
    await page.click('#helpBtn');
    check(await page.evaluate(() => document.querySelector('#helpDlg').open), name + ': нұсқаулық ашылмады');
    const overHelp = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overHelp <= 1, name + ': нұсқаулық: көлденең скролл ' + overHelp + 'px');
    await page.keyboard.press('Escape');
    check(!(await page.evaluate(() => document.querySelector('#helpDlg').open)), name + ': нұсқаулық жабылмады');
    check(errs.length === 0, name + ': консоль қателері: ' + errs.slice(0, 3).join(' | '));
    await page.close();
  }
  await browser.close();
  // экспозиция мен фокусты бекіту: Chromium-ның қолмен режимі бар әдепкі жалған камерасы
  const cam = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const page = await (await cam.newContext({ permissions: ['camera'] })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('file://' + file);
  await page.click('[data-view=cam]');
  await page.click('#camLive');
  await page.waitForSelector('#camControls:not([hidden])');
  await page.check('#camExpLock');
  await page.waitForFunction(() => /Бекітілді: экспозиция, фокус/.test(document.querySelector('#camControlStatus').textContent));
  await page.fill('#camExposure', '1000');
  await page.waitForFunction(() => document.querySelector('#camExposureO').textContent === '10.0 мс');
  await page.click('#camLive');
  check(!(await page.isVisible('#camControls')), 'камера тоқтағанда баптаулар жасырылмады');
  check(errs.length === 0, 'камера баптаулары: қателер: ' + errs.slice(0, 3).join(' | '));
  await cam.close();
  console.log(JSON.stringify({ ok: fail.length === 0, fail }));
  process.exit(fail.length ? 1 : 0);
})();
