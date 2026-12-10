/* 应用入口：DOM 就绪后按顺序初始化元数据、视图与路由 */
(function (global) {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    var D = global.Diary;

    /* 首次访问写入默认 meta（标签库），已存在则直接返回 */
    D.Storage.readMeta();

    D.RecordView.init();
    D.StatsView.init();
    D.Router.init();

    /* file:// 无法注册 SW，仅在 http(s) 下启用离线缓存 */
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  });
})(window);
