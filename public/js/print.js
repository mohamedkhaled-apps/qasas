/* Qasas printable documents: print button + back button + optional auto-print. */
(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-print]');
    if (t) { e.preventDefault(); window.print(); return; }
    var b = e.target.closest('[data-back]');
    if (b) {
      e.preventDefault();
      if (history.length > 1) history.back();
      else location.href = '/';
    }
  });
  if (/[?&]auto=1/.test(location.search)) {
    window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 400); });
  }
})();
