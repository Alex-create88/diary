/* 路由：Tab 切换，事件委托 + 统一切换函数，同步胶囊滑动指示与视图刷新 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};

  function syncNavIndicator(name) {
    var nav = document.querySelector('.tab-nav');
    if (nav) {
      nav.dataset.activeTab = name;
    }
  }

  function switchTab(name) {
    var buttons = document.querySelectorAll('.tab-btn');
    var pages = document.querySelectorAll('.page');

    buttons.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.tab === name);
    });

    pages.forEach(function (page) {
      page.classList.toggle('is-active', page.id === 'page-' + name);
    });

    syncNavIndicator(name);

    /* 进入日历/统计页时刷新最新数据，切回记录页时重算自适应文本框高度 */
    if (name === 'stats' && global.Diary.StatsView) {
      global.Diary.StatsView.refresh();
    } else if (name === 'calendar' && global.Diary.CalendarView) {
      global.Diary.CalendarView.refresh();
    } else if (name === 'record' && global.Diary.RecordView && global.Diary.RecordView.resizeTextareas) {
      global.Diary.RecordView.resizeTextareas();
    }
  }

  function init() {
    var nav = document.querySelector('.tab-nav');
    var active = nav && nav.querySelector('.tab-btn.is-active');
    syncNavIndicator(active ? active.dataset.tab : 'record');

    nav.addEventListener('click', function (e) {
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
