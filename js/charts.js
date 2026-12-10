/* 图表封装：统一管理 Chart 实例，重绘前销毁旧实例；配色从 CSS 变量读取，不硬编码色值 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var instances = { line: null, bar: null };

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function shortLabel(dateStr) {
    var parts = dateStr.split('-');
    return Number(parts[1]) + '/' + Number(parts[2]);
  }

  /* 公共配置只定义一次，两类图表复用 */
  function baseOptions(yMax) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 400 },
      plugins: { legend: { display: false } },
      scales: {
        x: {
          grid: { display: false },
          ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10 }
        },
        y: {
          beginAtZero: true,
          max: yMax,
          grid: { color: cssVar('--border') }
        }
      }
    };
  }

  function renderLine(canvas, daily) {
    if (instances.line) {
      instances.line.destroy();
    }
    var options = baseOptions(C.MOOD_MAX);
    options.scales.y.min = C.MOOD_MIN;
    options.scales.y.beginAtZero = false;

    instances.line = new Chart(canvas, {
      type: 'line',
      data: {
        labels: daily.map(function (x) {
          return shortLabel(x.date);
        }),
        datasets: [{
          data: daily.map(function (x) {
            return x.moodAvg;
          }),
          spanGaps: false,
          borderColor: cssVar('--black'),
          backgroundColor: 'rgba(17,17,20,0.08)',
          tension: 0.3,
          pointRadius: 3,
          pointBackgroundColor: cssVar('--black')
        }]
      },
      options: options
    });
  }

  function renderBar(canvas, daily) {
    if (instances.bar) {
      instances.bar.destroy();
    }
    instances.bar = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: daily.map(function (x) {
          return shortLabel(x.date);
        }),
        datasets: [{
          data: daily.map(function (x) {
            return x.completion;
          }),
          backgroundColor: cssVar('--heat-3'),
          borderRadius: 4,
          maxBarThickness: 28
        }]
      },
      options: baseOptions(100)
    });
  }

  global.Diary.Charts = {
    renderLine: renderLine,
    renderBar: renderBar
  };
})(window);
