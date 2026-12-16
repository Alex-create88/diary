/* 主题服务：基于 HSL 色相（--theme-h）的动态主题系统。
   默认薰衣草淡紫（268），支持预设快速切换与 0–360° 无极调色，
   暗色/中性模式同样随 --theme-h 自动联动；
   色相与模式持久化到 localStorage，启动时在首次绘制前生效以避免闪烁。 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;

  var DEFAULT_HUE = C.DEFAULT_THEME_HUE || 268;
  var THEME_GROUPS = ['冷色', '暖色', '中性'];

  var PRESETS = [
    { id: 'lavender', name: '薰衣草', group: '冷色', hue: 268, mode: 'light' },
    { id: 'rose', name: '玫瑰粉', group: '冷色', hue: 342, mode: 'light' },
    { id: 'sky', name: '天空蓝', group: '冷色', hue: 212, mode: 'light' },
    { id: 'mint', name: '薄荷绿', group: '暖色', hue: 152, mode: 'light' },
    { id: 'orange', name: '奶油橙', group: '暖色', hue: 28, mode: 'light' },
    { id: 'peach', name: '蜜桃', group: '暖色', hue: 11, mode: 'light' },
    { id: 'gray', name: '高级灰', group: '中性', hue: 258, mode: 'muted' },
    { id: 'dark', name: '暗夜黑', group: '中性', hue: 268, mode: 'dark' }
  ];

  /* ---------- 颜色工具：纯函数 ---------- */

  function normalizeHue(value) {
    var n = Number(value);
    if (!isFinite(n)) {
      return DEFAULT_HUE;
    }
    return Math.max(0, Math.min(360, Math.round(n)));
  }

  /* 兼容旧版 custom:#hex 持久化：将 hex 转换为 0–360 色相 */
  function hexToHue(hex) {
    var h = String(hex).trim().replace('#', '');
    if (h.length === 3) {
      h = h.split('').map(function (ch) { return ch + ch; }).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(h)) {
      return null;
    }
    var r = parseInt(h.slice(0, 2), 16) / 255;
    var g = parseInt(h.slice(2, 4), 16) / 255;
    var b = parseInt(h.slice(4, 6), 16) / 255;
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    var d = max - min;
    if (d === 0) {
      return DEFAULT_HUE;
    }
    var hue;
    if (max === r) {
      hue = ((g - b) / d) % 6;
    } else if (max === g) {
      hue = (b - r) / d + 2;
    } else {
      hue = (r - g) / d + 4;
    }
    hue = Math.round(hue * 60);
    return hue < 0 ? hue + 360 : hue;
  }

  function hslToHex(h, s, l) {
    var sNorm = s / 100;
    var lNorm = l / 100;
    var c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = lNorm - c / 2;
    var r = 0;
    var g = 0;
    var b = 0;
    if (h < 60) {
      r = c; g = x; b = 0;
    } else if (h < 120) {
      r = x; g = c; b = 0;
    } else if (h < 180) {
      r = 0; g = c; b = x;
    } else if (h < 240) {
      r = 0; g = x; b = c;
    } else if (h < 300) {
      r = x; g = 0; b = c;
    } else {
      r = c; g = 0; b = x;
    }
    function toHex(v) {
      var n = Math.max(0, Math.min(255, Math.round((v + m) * 255)));
      return n < 16 ? '0' + n.toString(16) : n.toString(16);
    }
    return '#' + toHex(r) + toHex(g) + toHex(b);
  }

  function presetDotColor(preset) {
    if (preset.mode === 'dark') {
      return 'linear-gradient(135deg, hsl(' + preset.hue + ', 22%, 22%) 50%, hsl(' +
        preset.hue + ', 48%, 68%) 50%)';
    }
    if (preset.mode === 'muted') {
      return 'hsl(' + preset.hue + ', 12%, 58%)';
    }
    return 'hsl(' + preset.hue + ', 45%, 65%)';
  }

  /* ---------- 状态管理与持久化 ---------- */

  var currentHue = DEFAULT_HUE;
  var currentMode = 'light';
  var currentPreset = C.DEFAULT_THEME;
  var panelWrap = null;

  function findPreset(id) {
    return PRESETS.find(function (p) { return p.id === id; }) || null;
  }

  function updateMetaThemeColor(hue, mode) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      return;
    }
    if (mode === 'dark') {
      meta.content = hslToHex(hue, 18, 11);
    } else if (mode === 'muted') {
      meta.content = hslToHex(hue, 10, 97);
    } else {
      meta.content = hslToHex(hue, 30, 98);
    }
  }

  function notifyThemeChanged() {
    var detail = {
      hue: currentHue,
      mode: currentMode,
      preset: currentPreset
    };
    if (typeof global.CustomEvent === 'function') {
      global.dispatchEvent(new global.CustomEvent('diary:theme-changed', { detail: detail }));
    } else {
      global.dispatchEvent(new Event('diary:theme-changed'));
    }
  }

  function persistState() {
    try {
      localStorage.setItem(C.KEY_THEME, JSON.stringify({
        hue: currentHue,
        mode: currentMode,
        preset: currentPreset
      }));
    } catch (e) { /* 隐私模式等场景忽略持久化失败 */ }
  }

  function applyState(hue, mode, presetId, shouldPersist) {
    var root = document.documentElement;
    currentHue = normalizeHue(hue);
    currentMode = (mode === 'dark' || mode === 'muted') ? mode : 'light';
    currentPreset = presetId || null;

    root.style.setProperty('--theme-h', String(currentHue));
    if (currentMode === 'light') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', currentMode);
    }

    updateMetaThemeColor(currentHue, currentMode);

    if (shouldPersist !== false) {
      persistState();
    }

    syncPanelState();
    notifyThemeChanged();
  }

  /* 拖动无极色相滑块：实时更新色相；若处于暗色模式则保留暗色并联动色相 */
  function setHue(hue) {
    var nextMode = currentMode === 'dark' ? 'dark' : 'light';
    applyState(hue, nextMode, nextMode === 'dark' ? 'dark' : null, true);
  }

  /* 应用预设或兼容旧版 selection 字符串 */
  function applyTheme(selection) {
    if (selection && typeof selection === 'object') {
      applyState(selection.hue, selection.mode, selection.preset, true);
      return;
    }

    var str = String(selection || '');
    var preset = findPreset(str);
    if (preset) {
      applyState(preset.hue, preset.mode, preset.id, true);
      return;
    }

    if (str.indexOf('custom:') === 0) {
      var converted = hexToHue(str.slice(7));
      if (converted !== null) {
        applyState(converted, 'light', null, true);
      }
      return;
    }

    if (/^\d+(\.\d+)?$/.test(str)) {
      applyState(Number(str), 'light', null, true);
    }
  }

  /* 恢复默认：重置为薰衣草淡紫（268）、浅色模式，同步滑块、持久化并刷新图表 */
  function resetTheme() {
    applyState(DEFAULT_HUE, 'light', C.DEFAULT_THEME, true);
  }

  function parseSaved(raw) {
    if (!raw) {
      return null;
    }
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.hue !== undefined) {
        return {
          hue: normalizeHue(parsed.hue),
          mode: parsed.mode || 'light',
          preset: parsed.preset || null
        };
      }
    } catch (e) { /* 非 JSON，继续按旧版字符串解析 */ }

    var preset = findPreset(raw);
    if (preset) {
      return { hue: preset.hue, mode: preset.mode, preset: preset.id };
    }
    if (String(raw).indexOf('custom:') === 0) {
      var converted = hexToHue(String(raw).slice(7));
      if (converted !== null) {
        return { hue: converted, mode: 'light', preset: null };
      }
    }
    if (/^\d+(\.\d+)?$/.test(String(raw))) {
      return { hue: normalizeHue(raw), mode: 'light', preset: null };
    }
    return null;
  }

  /* 启动引导：在 <head> 中同步调用，首次绘制前恢复色相避免闪烁 */
  function init() {
    var saved = null;
    try {
      saved = parseSaved(localStorage.getItem(C.KEY_THEME));
    } catch (e) {}

    if (saved) {
      applyState(saved.hue, saved.mode, saved.preset, false);
    } else {
      document.documentElement.style.setProperty('--theme-h', String(DEFAULT_HUE));
      updateMetaThemeColor(DEFAULT_HUE, 'light');
    }
  }

  /* ---------- 主题面板 ---------- */

  function buildPanel() {
    var panelHtml =
      '<div class="theme-overlay" data-theme-close></div>' +
      '<div class="theme-panel" role="dialog" aria-modal="true" aria-label="主题设置">' +
        '<div class="theme-panel-head">' +
          '<span class="theme-panel-title">主题色</span>' +
          '<button class="theme-x" type="button" data-theme-close aria-label="关闭">×</button>' +
        '</div>' +
        THEME_GROUPS.map(function (group) {
          var dots = PRESETS.filter(function (p) { return p.group === group; });
          return '<div class="theme-group">' +
            '<span class="theme-group-label">' + group + '</span>' +
            '<div class="theme-dots">' + dots.map(function (p) {
              return '<button type="button" class="theme-dot" data-theme-preset="' + p.id +
                '" style="--dot:' + presetDotColor(p) + '" title="' + p.name + '">' +
                '<span class="theme-dot-name">' + p.name + '</span></button>';
            }).join('') + '</div></div>';
        }).join('') +
        '<div class="theme-group">' +
          '<div class="theme-hue-head">' +
            '<span class="theme-group-label">无极调色</span>' +
            '<span class="theme-hue-badge">' +
              '<i class="theme-hue-swatch" aria-hidden="true"></i>' +
              '<span data-role="hue-value">' + DEFAULT_HUE + '°</span>' +
            '</span>' +
          '</div>' +
          '<div class="theme-hue-box">' +
            '<input type="range" id="theme-hue-slider" class="theme-hue-slider" ' +
              'min="0" max="360" step="1" value="' + DEFAULT_HUE + '" aria-label="无极色相调节">' +
          '</div>' +
        '</div>' +
        '<button type="button" class="theme-reset" data-theme-reset>恢复默认</button>' +
      '</div>';

    var wrap = document.createElement('div');
    wrap.className = 'theme-wrap';
    wrap.innerHTML = panelHtml;
    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-theme-close]')) {
        closePanel();
        return;
      }
      var dot = e.target.closest('[data-theme-preset]');
      if (dot) {
        applyTheme(dot.dataset.themePreset);
        return;
      }
      if (e.target.closest('[data-theme-reset]')) {
        resetTheme();
      }
    });

    wrap.querySelector('#theme-hue-slider').addEventListener('input', function (e) {
      setHue(e.target.value);
    });

    panelWrap = wrap;
  }

  function openPanel() {
    if (panelWrap) {
      panelWrap.classList.add('is-open');
      syncPanelState();
    }
  }

  function closePanel() {
    if (panelWrap) {
      panelWrap.classList.remove('is-open');
    }
  }

  /* 同步面板选中态、滑块位置与色相读数 */
  function syncPanelState() {
    if (!panelWrap) {
      return;
    }
    panelWrap.querySelectorAll('.theme-dot').forEach(function (dot) {
      dot.classList.toggle('is-active', dot.dataset.themePreset === currentPreset);
    });

    var slider = panelWrap.querySelector('#theme-hue-slider');
    if (slider) {
      slider.value = String(currentHue);
    }
    var readout = panelWrap.querySelector('[data-role="hue-value"]');
    if (readout) {
      readout.textContent = currentHue + '°';
    }
  }

  /* 入口按钮在动态渲染的 hero 中，用 document 级委托处理 */
  document.addEventListener('click', function (e) {
    var trigger = e.target.closest('[data-action="open-theme"]');
    if (trigger) {
      openPanel();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closePanel();
    }
  });

  function initPanel() {
    if (!document.body) {
      return;
    }
    buildPanel();
    syncPanelState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPanel);
  } else {
    initPanel();
  }

  global.Diary.ThemeService = {
    init: init,
    setHue: setHue,
    applyTheme: applyTheme,
    resetTheme: resetTheme,
    openPanel: openPanel,
    closePanel: closePanel
  };
})(window);
