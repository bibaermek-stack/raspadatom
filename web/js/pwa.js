// Офлайн режим мен «қолданба ретінде орнату»: тек http(s) арқылы ашылғанда.
// Файлдан (file://) ашылған бір файлдық нұсқа онсыз да желісіз жұмыс істейді.
(function () {
  'use strict';
  if (!/^https?:$/.test(location.protocol) || !('serviceWorker' in navigator)) return;
  [['manifest', 'manifest.webmanifest'], ['icon', 'icon-192.png']].forEach(function (pair) {
    var link = document.createElement('link');
    link.rel = pair[0];
    link.href = pair[1];
    document.head.appendChild(link);
  });
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js')
      .then(function () { return navigator.serviceWorker.ready; })
      .then(function (registration) {
        var urls = [location.href.split('#')[0], new URL('./', location.href).href].concat(
          performance.getEntriesByType('resource').map(function (e) { return e.name; })
            .filter(function (url) { return url.indexOf(location.origin + '/') === 0; }));
        registration.active.postMessage({ cache: urls });
      })
      .catch(function () { /* sw.js жоқ ортада (мысалы, алдын ала қарау) бет әдеттегідей істейді */ });
  });
})();
