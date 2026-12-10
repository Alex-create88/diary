/* 主题服务：预设主题 + 自定义主色。
   颜色工具基于一个主色自动派生深/浅/光晕/渐变等全套令牌，
   选择持久化到 localStorage，启动时尽早应用以避免闪烁；
   面板 DOM 与事件自管理，业务视图只需在顶部放一个入口按钮。 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;

  /* ---------- 颜色工具：纯函数 ---------- */

  function hexToRgb(hex) {
    var h = String(hex).trim().replace('#', '');
    if (h.length === 3) {
      h = h.split('').map(function (ch) { return ch + ch; }).join('');
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16)
    };
  }

  function byteToHex(n) {
    var v = Math.max(0, Math.min(255, Math.round(n)));
    var s = v.toString(16);
    return v < 16 ? '0' + s : s;
  }

  function rgbToHex(r, g, b) {
    return '#' + byteToHex(r) + byteToHex(g) + byteToHex(b);
  }

  /* 两色混合：weight 为偏向 hexB 的比例（0=全 A，1=全 B） */
  function mix(hexA, hexB, weight) {
    var a = hexToRgb(hexA);
    var b = hexToRgb(hexB);
    return rgbToHex(
      a.r + (b.r - a.r) * weight,
      a.g + (b.g - a.g) * weight,
      a.b + (b.b - a.b) * weight
    );
  }

  /* 给不透明 hex 加透明度，返回 rgba 字符串 */
  function withAlpha(hex, alpha) {
    var c = hexToRgb(hex);
    return 'rgba(' + c.r + ', ' + c.g + ', ' + c.b + ', ' + alpha + ')';
  }

  function isValidHex(value) {
    return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
  }

  /* ---------- 主题预设 ---------- */

  var THEME_GROUPS = ['冷色', '暖色', '中性'];

  var PRESETS = [
    { id: 'lavender', name: '薰衣草', group: '冷色', brand: '#9b8ad6' },
    { id: 'rose', name: '玫瑰粉', group: '冷色', brand: '#dd8aa3' },
    { id: 'sky', name: '天空蓝', group: '冷色', brand: '#7fa6d4' },
    { id: 'mint', name: '薄荷绿', group: '暖色', brand: '#79c2a0' },
    { id: 'orange', name: '奶油橙', group: '暖色', brand: '#dd9a5e' },
    { id: 'peach', name: '蜜桃', group: '暖色', brand: '#e4917f' },
    { id: 'gray', name: '高级灰', group: '中性', brand: '#94909e' },
    { id: 'dark', name: '暗夜黑', group: '中性', brand: '#8f7fd6', dark: true }
  ];

  /* ---------- 令牌派生：一个主色 -> 全套品牌变量 ---------- */

  function deriveTokens(brand) {
    var deep = mix(brand, '#000000', 0.14);
    var soft = mix(brand, '#ffffff', 0.82);
    var softer = mix(brand, '#ffffff', 0.92);
    var thumbShadow =
      'drop-shadow(0 0 3px rgba(255, 255, 255, 0.95)) ' +
      'drop-shadow(0 3px 6px ' + withAlpha(brand, 0.22) + ')';

    var t = {};
    t['--brand'] = brand;
    t['--brand-deep'] = deep;
    t['--brand-soft'] = soft;
    t['--brand-softer'] = softer;
    t['--brand-glow'] = withAlpha(brand, 0.35);
    t['--diary-focus'] =
      'inset 0 0 0 1px ' + withAlpha(brand, 0.35) + ', ' +
      'inset 0 2px 10px ' + withAlpha(brand, 0.12);
    t['--btn-shadow'] = '0 6px 16px ' + withAlpha(brand, 0.32);
    t['--slider-fill'] =
      'linear-gradient(to top, ' + withAlpha(brand, 0.45) + ', ' +
      withAlpha(brand, 0.26) + ')';
    t['--focus-ring'] = '0 0 0 3px ' + withAlpha(brand, 0.2);
    t['--thumb-shadow'] = thumbShadow;
    t['--thumb-shadow-active'] =
      thumbShadow + ' drop-shadow(0 0 10px ' + withAlpha(brand, 0.5) + ')';
    t['--heat-1'] = mix(brand, '#ffffff', 0.85);
    t['--heat-2'] = mix(brand, '#ffffff', 0.55);
    t['--heat-3'] = brand;
    t['--bg-base'] =
      'radial-gradient(120% 90% at 15% 0%, ' + mix(brand, '#ffffff', 0.9) +
      ' 0%, ' + mix(brand, '#ffffff', 0.96) + ' 42%, #fbf9fe 100%)';
    t['--glow-1'] =
      'radial-gradient(480px circle at 8% 12%, ' + withAlpha(brand, 0.18) +
      ', transparent 60%)';
    return t;
  }

  /* ---------- 深色模式：覆盖基础/玻璃/文字令牌 ---------- */

  function darkOverrides(brand) {
    var t = {};
    t['--bg'] = '#1a1820';
    t['--surface'] = '#23202b';
    t['--text'] = '#e9e6f0';
    t['--text-sub'] = '#a5a0b4';
    t['--text-faint'] = 'rgba(233, 230, 240, 0.55)';
    t['--border'] = '#353140';
    t['--glass-bg'] = 'rgba(40, 36, 52, 0.66)';
    t['--glass-bg-strong'] = 'rgba(48, 44, 62, 0.84)';
    t['--glass-border'] = 'rgba(255, 255, 255, 0.12)';
    t['--input-bg'] = '#2c2838';
    t['--chart-fill'] = 'rgba(233, 230, 240, 0.12)';
    t['--heat-0'] = '#2c2838';
    /* 深色下书写/鼓励卡用深底，保证浅字可读 */
    t['--brand-soft'] = '#2e2a3c';
    t['--brand-softer'] = '#272433';
    t['--bg-base'] =
      'radial-gradient(120% 90% at 15% 0%, #241f33 0%, #1b1926 45%, #16141d 100%)';
    t['--glow-1'] =
      'radial-gradient(480px circle at 8% 12%, ' + withAlpha(brand, 0.22) +
      ', transparent 60%)';
    t['--glow-2'] =
      'radial-gradient(520px circle at 95% 8%, rgba(224, 150, 180, 0.14), transparent 58%)';
    t['--glow-3'] =
      'radial-gradient(560px circle at 50% 100%, rgba(140, 160, 210, 0.14), transparent 60%)';
    return t;
  }

  /* ---------- 应用与持久化 ---------- */

  var currentSelection = null;
  var panelWrap = null;

  function findPreset(selection) {
    var id = String(selection).replace(/^custom:/, '');
    return PRESETS.find(function (p) { return p.id === id; }) || null;
  }

  function setThemeColor(content) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = content;
    }
  }

  function applyTokens(tokens) {
    var root = document.documentElement;
    Object.keys(tokens).forEach(function (key) {
      root.style.setProperty(key, tokens[key]);
    });
  }

  /* selection：预设 id，或 'custom:#hex' */
  function applyTheme(selection) {
    var preset = findPreset(selection);
    var brand;
    var tokens;

    if (preset) {
      brand = preset.brand;
      tokens = deriveTokens(brand);
      if (preset.dark) {
        var over = darkOverrides(brand);
        Object.keys(over).forEach(function (k) { tokens[k] = over[k]; });
      }
      currentSelection = preset.id;
    } else {
      var hex = String(selection).replace(/^custom:/, '');
      if (!isValidHex(hex)) {
        return;
      }
      brand = hex;
      tokens = deriveTokens(hex);
      currentSelection = 'custom:' + hex.toLowerCase();
    }

    applyTokens(tokens);
    setThemeColor(preset && preset.dark ? '#1a1820' : '#f4f2f9');

    try {
      localStorage.setItem(C.KEY_THEME, currentSelection);
    } catch (e) { /* 隐私模式等场景忽略持久化失败 */ }

    syncPanelState();
  }

  /* 恢复默认：清除内联变量，回到 variables.css 的薰衣草 */
  function resetTheme() {
    var root = document.documentElement;
    var baseKeys = Object.keys(deriveTokens('#9b8ad6'));
    var darkKeys = Object.keys(darkOverrides('#9b8ad6'));
    baseKeys.concat(darkKeys).forEach(function (k) {
      root.style.removeProperty(k);
    });
    currentSelection = null;
    setThemeColor('#f4f2f9');
    try {
      localStorage.removeItem(C.KEY_THEME);
    } catch (e) {}
    syncPanelState();
  }

  /* 启动引导：可在 <head> 中调用，首次绘制前生效 */
  function init() {
    var saved = null;
    try {
      saved = localStorage.getItem(C.KEY_THEME);
    } catch (e) {}
    if (saved) {
      applyTheme(saved);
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
                '" style="--dot:' + p.brand + '" title="' + p.name + '">' +
                '<span class="theme-dot-name">' + p.name + '</span></button>';
            }).join('') + '</div></div>';
        }).join('') +
        '<div class="theme-group">' +
          '<span class="theme-group-label">自定义</span>' +
          '<label class="theme-color-field">' +
            '<input type="color" id="theme-color-picker" value="#9b8ad6">' +
            '<span>选个主色，自动搭配深浅与光晕</span>' +
          '</label>' +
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

    wrap.querySelector('#theme-color-picker').addEventListener('input', function (e) {
      applyTheme('custom:' + e.target.value);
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

  /* 同步面板选中态与取色器值 */
  function syncPanelState() {
    if (!panelWrap) {
      return;
    }
    var activeId = currentSelection && currentSelection.indexOf('custom:') !== 0
      ? currentSelection : null;
    panelWrap.querySelectorAll('.theme-dot').forEach(function (dot) {
      dot.classList.toggle('is-active', dot.dataset.themePreset === activeId);
    });

    var brand;
    if (currentSelection === null) {
      brand = C.DEFAULT_THEME;
      var def = findPreset(C.DEFAULT_THEME);
      brand = def ? def.brand : '#9b8ad6';
    } else if (currentSelection.indexOf('custom:') === 0) {
      brand = currentSelection.replace('custom:', '');
    } else {
      var p = findPreset(currentSelection);
      brand = p ? p.brand : '#9b8ad6';
    }
    panelWrap.querySelector('#theme-color-picker').value = brand;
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
    applyTheme: applyTheme,
    resetTheme: resetTheme,
    openPanel: openPanel,
    closePanel: closePanel
  };
})(window);
