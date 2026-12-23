// Тақырыптағы «?» түймесі: нұсқаулық терезесі.
(function () {
  'use strict';
  var button = document.getElementById('helpBtn'), dialog = document.getElementById('helpDlg');
  if (!button || !dialog) return;
  button.addEventListener('click', function () {
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    dialog.scrollTop = 0;
  });
  // фонды (backdrop) басса да жабылады
  dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
})();
