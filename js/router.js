/* 路由：Tab 切换，事件委托 + 统一切换函数，避免给每个按钮重复绑定 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};

  function switchTab(name) {
    var buttons = document.querySelectorAll('.tab-btn');
    var pages = document.querySelectorAll('.page');

    buttons.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.tab === name);
    });

    pages.forEach(function (page) {
      page.classList.toggle('is-active', page.id === 'page-' + name);
    });

    /* 进入统计页时重新查询，避免展示页面初始化时的旧数据 */
    if (name === 'stats' && global.Diary.StatsView) {
      global.Diary.StatsView.refresh();
    }
  }

  function init() {
    document.querySelector('.tab-nav').addEventListener('click', function (e) {
      var btn = e.target.closest('.tab-btn');
      if (btn) {
        switchTab(btn.dataset.tab);
      }
    });
  }

  global.Diary.Router = {
    init: init,
    switchTab: switchTab
  };
})(window);
