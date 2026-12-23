/* xy түстілік диаграммасы: спектрлік қисық, D65, спектр түсінің орны мен басым толқын ұзындығы. */
(function () {
  'use strict';
  var SL = window.SL, C = SL.color;
  var XMAX = 0.8, YMAX = 0.9, ML = 26, MR = 8, MT = 8, MB = 20;
  var fill = null;   // кэш: түсті толтыру (тек өлшем өзгергенде қайта есептеледі)

  function colourFill(w, h) {
    if (fill && fill.width === w && fill.height === h) return fill;
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
    for (var py = 0; py < h; py++) {
      var y = Math.max((1 - (py + 0.5) / h) * YMAX, 1e-3);
      for (var px = 0; px < w; px++) {
        var x = (px + 0.5) / w * XMAX, rgb = C.toSRGB([x / y, 1, (1 - x - y) / y]), o = (py * w + px) * 4;
        d[o] = rgb[0] * 255; d[o + 1] = rgb[1] * 255; d[o + 2] = rgb[2] * 255; d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    fill = cv;
    return cv;
  }

  // f — app.js fit() нәтижесі; info — color.describe() немесе null; th — {bg, grid, axis, fg}
  function draw(f, info, th) {
    var ctx = f.ctx, W = f.w, H = f.h, pw = W - ML - MR, ph = H - MT - MB;
    function X(x) { return ML + x / XMAX * pw; }
    function Y(y) { return MT + (1 - y / YMAX) * ph; }
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, W, H);
    ctx.font = '10px "JetBrains Mono", ui-monospace, monospace'; ctx.lineWidth = 1;
    ctx.strokeStyle = th.grid; ctx.fillStyle = th.axis;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    [0, 0.2, 0.4, 0.6, 0.8].forEach(function (v) {
      ctx.beginPath(); ctx.moveTo(X(v), MT); ctx.lineTo(X(v), MT + ph); ctx.stroke();
      ctx.fillText(v.toFixed(1), X(v), MT + ph + 5);
    });
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    [0, 0.2, 0.4, 0.6, 0.8].forEach(function (v) {
      ctx.beginPath(); ctx.moveTo(ML, Y(v)); ctx.lineTo(W - MR, Y(v)); ctx.stroke();
      ctx.fillText(v.toFixed(1), ML - 4, Y(v));
    });

    function outline() {
      ctx.beginPath();
      C.LOCUS.forEach(function (p, i) { if (i) ctx.lineTo(X(p.x), Y(p.y)); else ctx.moveTo(X(p.x), Y(p.y)); });
      ctx.closePath();
    }
    ctx.save(); outline(); ctx.clip();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(colourFill(Math.round(pw), Math.round(ph)), ML, MT, pw, ph);
    ctx.restore();
    outline(); ctx.strokeStyle = th.axis; ctx.stroke();

    ctx.fillStyle = th.axis; ctx.textBaseline = 'middle';
    [460, 490, 520, 560, 600, 700].forEach(function (wl) {
      var p = C.LOCUS[wl - C.LOCUS[0].wl], left = p.x < 0.3;
      ctx.textAlign = left ? 'right' : 'left';
      var lx = X(p.x) + (left ? -5 : 5), ly = Y(p.y) + (wl === 520 ? -6 : 0);
      ctx.fillText(String(wl), lx, ly);
      ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 1.5, 0, 2 * Math.PI); ctx.fill();
    });

    var wx = X(C.WHITE.x), wy = Y(C.WHITE.y);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000000';
    ctx.beginPath(); ctx.arc(wx, wy, 3, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    if (!info) return;
    var d = info.dominant;
    if (d && !d.purple) {
      var q = C.LOCUS[Math.round(d.wl) - C.LOCUS[0].wl];
      ctx.setLineDash([4, 3]); ctx.strokeStyle = th.fg;
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(X(q.x), Y(q.y)); ctx.stroke(); ctx.setLineDash([]);
    }
    var px = X(info.x), py = Y(info.y);
    ctx.beginPath(); ctx.arc(px, py, 7, 0, 2 * Math.PI); ctx.fillStyle = info.css; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(px, py, 8.5, 0, 2 * Math.PI); ctx.lineWidth = 1; ctx.strokeStyle = '#000000'; ctx.stroke();
  }

  SL.colorView = { draw: draw };
})();
