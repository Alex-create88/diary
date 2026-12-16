/* 统计页视图：静态骨架一次构建，数据区按区间局部刷新；事件统一委托 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var U = global.Diary.Utils;
  var Stats = global.Diary.StatsService;
  var Charts = global.Diary.Charts;
  var Router = global.Diary.Router;
  var RecordView = global.Diary.RecordView;

  var root = null;
  var startStr = '';
  var endStr = '';
  var result = null;

  /* ---------- 静态骨架 ---------- */

  function buildSkeleton() {
    root.innerHTML =
      '<div class="card range-bar">' +
        '<div class="range-quick">' +
          '<button type="button" class="range-btn is-active" data-action="quick" data-days="7">近 7 天</button>' +
          '<button type="button" class="range-btn" data-action="quick" data-days="30">近 30 天</button>' +
        '</div>' +
        '<div class="range-custom">' +
          '<input type="date" id="range-start" max="' + U.todayStr() + '">' +
          '<span class="field-hint">至</span>' +
          '<input type="date" id="range-end" max="' + U.todayStr() + '">' +
          '<button type="button" class="btn" data-action="apply">应用</button>' +
        '</div>' +
        '<p class="range-error" data-role="range-error"></p>' +
      '</div>' +
      '<div class="overview-grid" data-role="overview"></div>' +
      '<div class="card chart-card">' +
        '<div class="card-title">心情趋势</div>' +
        '<div class="chart-box"><canvas data-role="line-canvas"></canvas></div>' +
      '</div>' +
      '<div class="card chart-card">' +
        '<div class="card-title">任务完成度</div>' +
        '<div class="chart-box"><canvas data-role="bar-canvas"></canvas></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-title">打卡热力图</div>' +
        '<div class="heatmap" data-role="heatmap"></div>' +
        '<p class="field-hint" style="margin-top:10px">点击方格跳转对应日期；颜色越深记录越完整</p>' +
      '</div>';
  }

  /* ---------- 数据区渲染 ---------- */

  function formatOrDash(value, unit) {
    if (value === null) {
      return '—';
    }
    return unit ? value + '<span class="ov-unit">' + unit + '</span>' : String(value);
  }

  function renderOverview() {
    var items = [
      { value: formatOrDash(result.avgMood, '/10'), label: '平均心情' },
      { value: formatOrDash(result.avgCompletion, '%'), label: '平均完成度' },
      { value: formatOrDash(result.recordDays), label: '记录天数' },
      { value: formatOrDash(result.streak), label: '连续天数' }
    ];
    root.querySelector('[data-role="overview"]').innerHTML = items.map(function (item) {
      return '<div class="card overview-card"><div class="ov-value">' + item.value +
        '</div><div class="ov-label">' + item.label + '</div></div>';
    }).join('');
  }

  function renderHeatmap() {
    root.querySelector('[data-role="heatmap"]').innerHTML = result.daily.map(function (item) {
      return '<button type="button" class="heat-cell heat-' + item.level +
        '" data-action="jump" data-date="' + item.date + '" title="' + item.date +
        '"></button>';
    }).join('');
  }

  function renderResults() {
    renderOverview();
    Charts.renderLine(
      root.querySelector('[data-role="line-canvas"]'),
      result.daily
    );
    Charts.renderBar(
      root.querySelector('[data-role="bar-canvas"]'),
      result.daily
    );
    renderHeatmap();
  }

  /* ---------- 区间操作 ---------- */

  function showError(message) {
    root.querySelector('[data-role="range-error"]').textContent = message || '';
  }

  function markQuick(activeEl) {
    root.querySelectorAll('.range-btn').forEach(function (btn) {
      btn.classList.toggle('is-active', btn === activeEl);
    });
  }

  function setRange(start, end) {
    startStr = start;
    endStr = end;
    result = Stats.buildRange(start, end);
    renderResults();
  }

  function handleQuick(btn) {
    var days = Number(btn.dataset.days);
    var end = U.todayStr();
    var start = U.addDays(end, -(days - 1));
    root.querySelector('#range-start').value = start;
    root.querySelector('#range-end').value = end;
    showError('');
    markQuick(btn);
    setRange(start, end);
  }

  function handleApply() {
    var start = root.querySelector('#range-start').value;
    var end = root.querySelector('#range-end').value;
    if (!start || !end) {
      showError('请选择完整的起止日期');
      return;
    }
    var validation = Stats.validateRange(start, end);
    if (!validation.ok) {
      showError(validation.message);
      return;
    }
    showError('');
    markQuick(null);
    setRange(start, end);
  }

  /* ---------- 事件与入口 ---------- */

  function handleClick(e) {
    var actionEl = e.target.closest('[data-action]');
    if (!actionEl) {
      return;
    }
    switch (actionEl.dataset.action) {
      case 'quick':
        handleQuick(actionEl);
        break;
      case 'apply':
        handleApply();
        break;
      case 'jump':
        if (global.Diary.Router) {
          global.Diary.Router.switchTab('record');
        }
        RecordView.loadDate(actionEl.dataset.date);
        break;
      default:
        break;
    }
  }

  /* 按当前区间重新查询，供路由切换进入时调用，保证每次看到的都是最新数据 */
  function refresh() {
    setRange(startStr, endStr);
  }

  function init() {
    root = document.getElementById('stats-view');
    buildSkeleton();
    root.addEventListener('click', handleClick);
    /* 默认区间：最近 7 天 */
    handleQuick(root.querySelector('.range-btn[data-days="7"]'));
  }

  global.Diary.StatsView = {
    init: init,
    refresh: refresh
  };
})(window);
