/* 图表封装：统一管理 Chart 实例，重绘前销毁旧实例；
   配色动态读取 CSS 变量，稀疏虚线网格 + 柔和渐变，随无极调色与恢复默认实时刷新 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var instances = { line: null, bar: null };

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function readThemeColors() {
    var primary = cssVar('--primary') || 'hsl(268, 45%, 65%)';
    var primaryHover = cssVar('--primary-hover') || 'hsl(268, 45%, 56%)';
    return {
      primary: primary,
      primaryHover: primaryHover,
      fillStart: cssVar('--chart-fill-start') || 'hsla(268, 50%, 65%, 0.26)',
      fillEnd: cssVar('--chart-fill-end') || 'hsla(268, 50%, 65%, 0)',
      barStart: cssVar('--chart-bar-start') || 'hsla(268, 46%, 63%, 0.9)',
      barEnd: cssVar('--chart-bar-end') || 'hsla(268, 46%, 68%, 0.34)',
      barHover: cssVar('--chart-bar-hover') || primaryHover,
      grid: cssVar('--chart-grid') || 'hsla(268, 25%, 55%, 0.1)',
      text: cssVar('--text') || 'hsl(268, 18%, 22%)',
      textSub: cssVar('--text-sub') || 'hsl(268, 12%, 52%)',
      surface: cssVar('--surface') || '#ffffff',
      borderSoft: cssVar('--border-soft') || 'hsla(268, 30%, 60%, 0.16)'
    };
  }

  function createVerticalGradient(context, startKey, endKey) {
    var chart = context.chart;
    var area = chart.chartArea;
    var colors = readThemeColors();
    if (!area) {
      return colors[startKey];
    }
    var gradient = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, colors[startKey]);
    gradient.addColorStop(1, colors[endKey]);
    return gradient;
  }

  function createLineGradient(context) {
    return createVerticalGradient(context, 'fillStart', 'fillEnd');
  }

  function createBarGradient(context) {
    return createVerticalGradient(context, 'barStart', 'barEnd');
  }

  function shortLabel(dateStr) {
    var parts = dateStr.split('-');
    return Number(parts[1]) + '/' + Number(parts[2]);
  }

  /* 公共配置：极淡虚线网格、隐藏坐标轴边框，让统计页更轻盈通透 */
  function baseOptions(yMax, colors) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 400 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: colors.surface,
          titleColor: colors.text,
          bodyColor: colors.textSub,
          borderColor: colors.borderSoft,
          borderWidth: 1,
          padding: 10,
          cornerRadius: 12,
          displayColors: false
        }
      },
      scales: {
        x: {
          border: { display: false },
          grid: { display: false },
          ticks: {
            color: colors.textSub,
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 10,
            padding: 8
          }
        },
        y: {
          beginAtZero: true,
          max: yMax,
          border: {
            display: false,
            dash: [4, 4]
          },
          grid: {
            color: colors.grid,
            drawTicks: false
          },
          ticks: {
            color: colors.textSub,
            padding: 10
          }
        }
      }
    };
  }

  function applyCommonTheme(chart, colors) {
    if (chart.options.plugins && chart.options.plugins.tooltip) {
      var tip = chart.options.plugins.tooltip;
      tip.backgroundColor = colors.surface;
      tip.titleColor = colors.text;
      tip.bodyColor = colors.textSub;
      tip.borderColor = colors.borderSoft;
    }
    if (chart.options.scales) {
      if (chart.options.scales.x && chart.options.scales.x.ticks) {
        chart.options.scales.x.ticks.color = colors.textSub;
      }
      if (chart.options.scales.y) {
        if (chart.options.scales.y.ticks) {
          chart.options.scales.y.ticks.color = colors.textSub;
        }
        if (chart.options.scales.y.grid) {
          chart.options.scales.y.grid.color = colors.grid;
        }
      }
    }
  }

  function renderLine(canvas, daily) {
    if (instances.line) {
      instances.line.destroy();
    }
    var colors = readThemeColors();
    var options = baseOptions(C.MOOD_MAX, colors);
    options.scales.y.min = 0;
    options.scales.y.ticks.stepSize = 2;
    options.scales.y.ticks.callback = function (value) {
      return value === 0 ? '' : value;
    };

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
          fill: true,
          borderColor: colors.primary,
          borderWidth: 2.5,
          backgroundColor: createLineGradient,
          tension: 0.4,
          pointRadius: 3.5,
          pointHoverRadius: 5.5,
          pointBackgroundColor: colors.primary,
          pointBorderColor: colors.surface,
          pointBorderWidth: 1.5
        }]
      },
      options: options
    });
  }

  function renderBar(canvas, daily) {
    if (instances.bar) {
      instances.bar.destroy();
    }
    var colors = readThemeColors();
    var options = baseOptions(100, colors);
    options.scales.y.ticks.stepSize = 50;
    options.scales.y.ticks.callback = function (value) {
      return value + '%';
    };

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
          backgroundColor: createBarGradient,
          hoverBackgroundColor: colors.barHover,
          borderRadius: 7,
          maxBarThickness: 26
        }]
      },
      options: options
    });
  }

  /* 主题色相或暗色模式变更时，无动画同步刷新所有图表配色 */
  function refreshTheme() {
    var colors = readThemeColors();

    if (instances.line && instances.line.canvas && instances.line.canvas.isConnected) {
      var lineDs = instances.line.data.datasets[0];
      if (lineDs) {
        lineDs.borderColor = colors.primary;
        lineDs.pointBackgroundColor = colors.primary;
        lineDs.pointBorderColor = colors.surface;
        lineDs.backgroundColor = createLineGradient;
      }
      applyCommonTheme(instances.line, colors);
      instances.line.update('none');
    }

    if (instances.bar && instances.bar.canvas && instances.bar.canvas.isConnected) {
      var barDs = instances.bar.data.datasets[0];
      if (barDs) {
        barDs.backgroundColor = createBarGradient;
        barDs.hoverBackgroundColor = colors.barHover;
      }
      applyCommonTheme(instances.bar, colors);
      instances.bar.update('none');
    }
  }

  global.addEventListener('diary:theme-changed', refreshTheme);

  global.Diary.Charts = {
    renderLine: renderLine,
    renderBar: renderBar,
    refreshTheme: refreshTheme
  };
})(window);
