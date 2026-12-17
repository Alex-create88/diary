/* 轻提示服务：悬浮毛玻璃微胶囊提示，替代生硬的浏览器 alert 弹窗 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};

  var hostEl = null;
  var hideTimer = null;

  function ensureHost() {
    if (hostEl) {
      return hostEl;
    }
    if (!document.body) {
      return null;
    }
    hostEl = document.createElement('div');
    hostEl.className = 'diary-toast';
    hostEl.setAttribute('role', 'status');
    hostEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(hostEl);
    return hostEl;
  }

  /* type: 'info' | 'success' | 'warn' */
  function show(message, type, durationMs) {
    var el = ensureHost();
    if (!el) {
      return;
    }
    if (hideTimer) {
      clearTimeout(hideTimer);
    }
    el.textContent = String(message || '');
    el.dataset.type = type || 'info';
    el.classList.remove('is-show');
    void el.offsetWidth;
    el.classList.add('is-show');

    hideTimer = setTimeout(function () {
      el.classList.remove('is-show');
      hideTimer = null;
    }, durationMs || 2200);
  }

  global.Diary.Toast = {
    show: show
  };
})(window);
