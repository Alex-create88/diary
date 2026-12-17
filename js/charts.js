/* 图表封装：统一管理 Chart 实例，重绘前销毁旧实例；
   配色动态读取 CSS 变量，稀疏虚线网格 + 丝绸柔光折线 + 柔和渐变柱体，
   随无极调色与恢复默认无动画实时刷新 */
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
      fillStart: cssVar('--chart-fill-start') || 'hsla(268, 52%, 64%, 0.28)',
      fillMid: cssVar('--chart-fill-mid') || 'hsla(268, 50%, 66%, 0.1)',
      fillEnd: cssVar('--chart-fill-end') || 'hsla(268, 50%, 68%, 0)',
      lineGlow: cssVar('--chart-line-glow') || 'hsla(268, 52%, 60%, 0.34)',
      barStart: cssVar('--chart-bar-start') || 'hsla(268, 48%, 62%, 0.92)',
      barEnd: cssVar('--chart-bar-end') || 'hsla(268, 46%, 70%, 0.3)',
      barHover: cssVar('--chart-bar-hover') || primaryHover,
      grid: cssVar('--chart-grid') || 'hsla(268, 25%, 55%, 0.1)',
      text: cssVar('--text') || 'hsl(268, 18%, 22%)',
      textSub: cssVar('--text-sub') || 'hsl(268, 12%, 52%)',
      surface: cssVar('--surface') || '#ffffff',
      borderSoft: cssVar('--border-soft') || 'hsla(268, 30%, 60%, 0.18)'
    };
  }

  function createLineGradient(context) {
    var chart = context.chart;
    var area = chart.chartArea;
    var colors = readThemeColors();
    if (!area) {
      return colors.fillStart;
    }
    var gradient = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, colors.fillStart);
    gradient.addColorStop(0.55, colors.fillMid);
    gradient.addColorStop(1, colors.fillEnd);
    return gradient;
  }

  function createBarGradient(context) {
    var chart = context.chart;
    var area = chart.chartArea;
    var colors = readThemeColors();
    if (!area) {
      return colors.barStart;
    }
    var gradient = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, colors.barStart);
    gradient.addColorStop(1, colors.barEnd);
    return gradient;
  }

  /* 轻量柔光插件：仅在折线路径绘制时叠加主色漫反射柔影，呈现丝带质感 */
  var lineGlowPlugin = {
    id: 'diaryLineGlow',
    beforeDatasetDraw: function (chart) {
      if (chart.config.type !== 'line') {
        return;
      }
      var ctx = chart.ctx;
      ctx.save();
      ctx.shadowColor = readThemeColors().lineGlow;
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 4;
    },
    afterDatasetDraw: function (chart) {
      if (chart.config.type !== 'line') {
        return;
      }
      chart.ctx.restore();
    }
  };

  /* 3D 水晶柱体插件：为柱状图叠加柔和阴影、圆柱左侧折射高光与圆顶弧光 */
  var bar3DPlugin = {
    id: 'diaryBar3D',
    beforeDatasetDraw: function (chart) {
      if (chart.config.type !== 'bar') {
        return;
      }
      var ctx = chart.ctx;
      ctx.save();
      ctx.shadowColor = readThemeColors().lineGlow;
      ctx.shadowBlur = 12;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 6;
    },
    afterDatasetDraw: function (chart) {
      if (chart.config.type !== 'bar') {
        return;
      }
      var ctx = chart.ctx;
      ctx.restore();

      var meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data) {
        return;
      }
      ctx.save();
      meta.data.forEach(function (bar) {
        var props = bar.getProps(['x', 'y', 'base', 'width'], true);
        var h = props.base - props.y;
        if (!isFinite(h) || h < 6) {
          return;
        }
        var left = props.x - props.width / 2;
        var w = props.width;
        var r = Math.min(8, w / 2, h / 2);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(left, props.base);
        ctx.lineTo(left, props.y + r);
        ctx.quadraticCurveTo(left, props.y, left + r, props.y);
        ctx.lineTo(left + w - r, props.y);
        ctx.quadraticCurveTo(left + w, props.y, left + w, props.y + r);
        ctx.lineTo(left + w, props.base);
        ctx.closePath();
        ctx.clip();

        /* 水平圆柱玻璃折射高光（左亮右暗） */
        var cyl = ctx.createLinearGradient(left, 0, left + w, 0);
        cyl.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
        cyl.addColorStop(0.28, 'rgba(255, 255, 255, 0.44)');
        cyl.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
        cyl.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
        ctx.fillStyle = cyl;
        ctx.fillRect(left, props.y, w, h);

        /* 顶沿晶莹反光边 */
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(left + r * 0.6, props.y + 1);
        ctx.lineTo(left + w - r * 0.6, props.y + 1);
        ctx.stroke();

        ctx.restore();
      });
      ctx.restore();
    }
  };

  function shortLabel(dateStr) {
    var parts = dateStr.split('-');
    return Number(parts[1]) + '/' + Number(parts[2]);
  }

  /* 公共配置：极淡虚线网格、隐藏坐标轴边框与精致悬浮提示卡 */
  function baseOptions(yMax, colors, unitFormatter) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      animation: { duration: 420 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: colors.surface,
          titleColor: colors.text,
          bodyColor: colors.textSub,
          borderColor: colors.borderSoft,
          borderWidth: 1,
          padding: 11,
          cornerRadius: 12,
          displayColors: false,
          callbacks: {
            label: function (ctx) {
              if (ctx.parsed.y === null || ctx.parsed.y === undefined) {
                return '暂无记录';
              }
              return unitFormatter(ctx.parsed.y);
            }
          }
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
    var options = baseOptions(C.MOOD_MAX, colors, function (val) {
      return '平均心情 ' + val + ' 分';
    });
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
          borderWidth: 2.6,
          backgroundColor: createLineGradient,
          tension: 0.4,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: colors.surface,
          pointBorderColor: colors.primary,
          pointBorderWidth: 2.2,
          pointHoverBackgroundColor: colors.primary,
          pointHoverBorderColor: colors.surface,
          pointHoverBorderWidth: 2
        }]
      },
      options: options,
      plugins: [lineGlowPlugin]
    });
  }

  function renderBar(canvas, daily) {
    if (instances.bar) {
      instances.bar.destroy();
    }
    var colors = readThemeColors();
    var options = baseOptions(100, colors, function (val) {
      return '任务完成度 ' + val + '%';
    });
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
          borderRadius: { topLeft: 8, topRight: 8 },
          maxBarThickness: 26
        }]
      },
      options: options,
      plugins: [bar3DPlugin]
    });
  }

  /* 主题色相或暗色模式变更时，无动画同步刷新所有图表配色 */
  function refreshTheme() {
    var colors = readThemeColors();

    if (instances.line && instances.line.canvas && instances.line.canvas.isConnected) {
      var lineDs = instances.line.data.datasets[0];
      if (lineDs) {
        lineDs.borderColor = colors.primary;
        lineDs.pointBackgroundColor = colors.surface;
        lineDs.pointBorderColor = colors.primary;
        lineDs.pointHoverBackgroundColor = colors.primary;
        lineDs.pointHoverBorderColor = colors.surface;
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
