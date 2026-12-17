/* 主题工作室 2.0：基于 HSL 色相（--theme-h）的动态主题系统。
   默认薰衣草淡紫（268），支持明暗/跟随系统三态外观、衬线/无衬线字体切换、
   精选预设色点与 0–360° 无极调色，持久化到 localStorage 且首次绘制前生效。 */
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

  var APPEARANCES = [
    { id: 'light', label: '浅色' },
    { id: 'dark', label: '暗夜' },
    { id: 'auto', label: '跟随系统' }
  ];

  var FONTS = [
    { id: 'serif', label: '雅致衬线' },
    { id: 'sans', label: '现代无衬线' }
  ];

  /* ---------- 颜色工具：纯函数 ---------- */

  function normalizeHue(value) {
    var n = Number(value);
    if (!isFinite(n)) {
      return DEFAULT_HUE;
    }
    return Math.max(0, Math.min(360, Math.round(n)));
  }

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
    var r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; b = 0; }
    else if (h < 120) { r = x; g = c; b = 0; }
    else if (h < 180) { r = 0; g = c; b = x; }
    else if (h < 240) { r = 0; g = x; b = c; }
    else if (h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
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

  function systemPrefersDark() {
    return !!(global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  /* ---------- 状态管理与持久化 ---------- */

  var currentHue = DEFAULT_HUE;
  var currentMode = 'light'; /* 'light' | 'dark' | 'muted' | 'auto' */
  var currentFont = 'serif'; /* 'serif' | 'sans' */
  var currentPreset = C.DEFAULT_THEME;
  var panelWrap = null;

  function findPreset(id) {
    return PRESETS.find(function (p) { return p.id === id; }) || null;
  }

  function resolveEffectiveTheme(mode) {
    if (mode === 'auto') {
      return systemPrefersDark() ? 'dark' : 'light';
    }
    return (mode === 'dark' || mode === 'muted') ? mode : 'light';
  }

  function updateMetaThemeColor(hue, effectiveMode) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      return;
    }
    if (effectiveMode === 'dark') {
      meta.content = hslToHex(hue, 20, 10);
    } else if (effectiveMode === 'muted') {
      meta.content = hslToHex(hue, 10, 97);
    } else {
      meta.content = hslToHex(hue, 30, 98);
    }
  }

  function notifyThemeChanged() {
    var detail = {
      hue: currentHue,
      mode: currentMode,
      effectiveMode: resolveEffectiveTheme(currentMode),
      font: currentFont,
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
        font: currentFont,
        preset: currentPreset
      }));
    } catch (e) {}
  }

  function applyState(hue, mode, presetId, shouldPersist, fontStyle) {
    var root = document.documentElement;
    currentHue = normalizeHue(hue);
    currentMode = (mode === 'dark' || mode === 'muted' || mode === 'auto') ? mode : 'light';
    currentFont = fontStyle === 'sans' ? 'sans' : (fontStyle === 'serif' ? 'serif' : currentFont);
    currentPreset = presetId || null;

    var effective = resolveEffectiveTheme(currentMode);

    root.style.setProperty('--theme-h', String(currentHue));
    if (effective === 'light') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', effective);
    }

    if (currentFont === 'sans') {
      root.setAttribute('data-font', 'sans');
    } else {
      root.removeAttribute('data-font');
    }

    updateMetaThemeColor(currentHue, effective);

    if (shouldPersist !== false) {
      persistState();
    }

    syncPanelState();
    notifyThemeChanged();
  }

  function setHue(hue) {
    var nextMode = currentMode === 'muted' ? 'light' : currentMode;
    applyState(hue, nextMode, nextMode === 'dark' ? 'dark' : null, true, currentFont);
  }

  function setAppearance(appearance) {
    var nextPreset = appearance === 'dark' ? 'dark' : (currentHue === DEFAULT_HUE && appearance === 'light' ? 'lavender' : null);
    applyState(currentHue, appearance, nextPreset, true, currentFont);
  }

  function setFont(fontStyle) {
    applyState(currentHue, currentMode, currentPreset, true, fontStyle);
  }

  function applyTheme(selection) {
    if (selection && typeof selection === 'object') {
      applyState(selection.hue, selection.mode, selection.preset, true, selection.font);
      return;
    }

    var str = String(selection || '');
    var preset = findPreset(str);
    if (preset) {
      applyState(preset.hue, preset.mode, preset.id, true, currentFont);
      return;
    }

    if (str.indexOf('custom:') === 0) {
      var converted = hexToHue(str.slice(7));
      if (converted !== null) {
        applyState(converted, 'light', null, true, currentFont);
      }
      return;
    }

    if (/^\d+(\.\d+)?$/.test(str)) {
      applyState(Number(str), 'light', null, true, currentFont);
    }
  }

  function resetTheme(showToast) {
    applyState(DEFAULT_HUE, 'light', C.DEFAULT_THEME, true, 'serif');
    if (showToast && global.Diary.Toast) {
      global.Diary.Toast.show('已恢复默认薰衣草淡紫主题', 'success');
    }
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
          font: parsed.font || 'serif',
          preset: parsed.preset || null
        };
      }
    } catch (e) {}

    var preset = findPreset(raw);
    if (preset) {
      return { hue: preset.hue, mode: preset.mode, font: 'serif', preset: preset.id };
    }
    if (String(raw).indexOf('custom:') === 0) {
      var converted = hexToHue(String(raw).slice(7));
      if (converted !== null) {
        return { hue: converted, mode: 'light', font: 'serif', preset: null };
      }
    }
    if (/^\d+(\.\d+)?$/.test(String(raw))) {
      return { hue: normalizeHue(raw), mode: 'light', font: 'serif', preset: null };
    }
    return null;
  }

  function init() {
    var saved = null;
    try {
      saved = parseSaved(localStorage.getItem(C.KEY_THEME));
    } catch (e) {}

    if (saved) {
      applyState(saved.hue, saved.mode, saved.preset, false, saved.font);
    } else {
      document.documentElement.style.setProperty('--theme-h', String(DEFAULT_HUE));
      updateMetaThemeColor(DEFAULT_HUE, 'light');
    }

    if (global.matchMedia) {
      var mq = global.matchMedia('(prefers-color-scheme: dark)');
      var onChange = function () {
        if (currentMode === 'auto') {
          applyState(currentHue, 'auto', currentPreset, false, currentFont);
        }
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
      }
    }
  }

  /* ---------- 主题面板 ---------- */

  function buildPanel() {
    var panelHtml =
      '<div class="theme-overlay" data-theme-close></div>' +
      '<div class="theme-panel" role="dialog" aria-modal="true" aria-label="主题工作室">' +
        '<div class="theme-panel-head">' +
          '<span class="theme-panel-title">主题工作室</span>' +
          '<button class="theme-x" type="button" data-theme-close aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="theme-group">' +
          '<span class="theme-group-label">外观模式</span>' +
          '<div class="theme-seg">' +
            APPEARANCES.map(function (a) {
              return '<button type="button" class="theme-seg-btn" data-theme-appearance="' + a.id + '">' +
                a.label + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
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
          '<span class="theme-group-label">排版风格</span>' +
          '<div class="theme-seg is-two">' +
            FONTS.map(function (f) {
              return '<button type="button" class="theme-seg-btn" data-theme-font="' + f.id + '">' +
                f.label + '</button>';
            }).join('') +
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
      var appBtn = e.target.closest('[data-theme-appearance]');
      if (appBtn) {
        setAppearance(appBtn.dataset.themeAppearance);
        return;
      }
      var fontBtn = e.target.closest('[data-theme-font]');
      if (fontBtn) {
        setFont(fontBtn.dataset.themeFont);
        return;
      }
      var dot = e.target.closest('[data-theme-preset]');
      if (dot) {
        applyTheme(dot.dataset.themePreset);
        return;
      }
      if (e.target.closest('[data-theme-reset]')) {
        resetTheme(true);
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

  function syncPanelState() {
    if (!panelWrap) {
      return;
    }
    var appActive = currentMode === 'muted' ? 'light' : currentMode;
    panelWrap.querySelectorAll('[data-theme-appearance]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.themeAppearance === appActive);
    });
    panelWrap.querySelectorAll('[data-theme-font]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.themeFont === currentFont);
    });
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

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-action="open-theme"]')) {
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
    setAppearance: setAppearance,
    setFont: setFont,
    applyTheme: applyTheme,
    resetTheme: resetTheme,
    openPanel: openPanel,
    closePanel: closePanel
  };
})(window);
