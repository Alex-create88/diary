/* 应用入口：DOM 就绪后按顺序初始化元数据、视图与路由 */
(function (global) {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    var D = global.Diary;

    /* 首次访问写入默认 meta（标签库），已存在则直接返回 */
    D.Storage.readMeta();

    D.RecordView.init();
    if (D.CalendarView) {
      D.CalendarView.init();
    }
    D.StatsView.init();
    D.Router.init();

    /* 本地预览（127.0.0.1 / localhost）自动注销旧 SW 与缓存，确保修改刷新即生效；
       正式 https 部署下保留离线 PWA Service Worker */
    var isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      if (isLocal) {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          regs.forEach(function (reg) { reg.unregister(); });
        }).catch(function () {});
        if (global.caches && typeof global.caches.keys === 'function') {
          global.caches.keys().then(function (keys) {
            keys.forEach(function (key) { global.caches.delete(key); });
          }).catch(function () {});
        }
      } else {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      }
    }
  });
})(window);
