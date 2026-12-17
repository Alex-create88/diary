/* 记录页视图：模板分块 + 事件委托 + 局部刷新；只依赖服务层，不直接访问 localStorage */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;
  var Storage = global.Diary.Storage;
  var Repo = global.Diary.RecordRepository;
  var Mood = global.Diary.MoodService;
  var Task = global.Diary.TaskService;

  /* 视图专用常量：环形进度几何参数 */
  var RING_RADIUS = 30;
  var RING_CIRC = 2 * Math.PI * RING_RADIUS;
  var WEEK_LABELS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  var root = null;
  var meta = null;
  var dateStr = '';
  var record = null;
  var scheduleSave = null;
  var promptIndex = -1;
  var photoInput = null;
  var lightboxWrap = null;
  var zenWrap = null;

  function notify(msg, type) {
    if (global.Diary.Toast && typeof global.Diary.Toast.show === 'function') {
      global.Diary.Toast.show(msg, type || 'info');
    } else {
      alert(msg);
    }
  }

  /* ---------- 模板片段 ---------- */

  function weightOptions(selected) {
    return C.WEIGHT_LEVELS.map(function (level) {
      return '<option value="' + level.value + '"' +
        (level.value === selected ? ' selected' : '') + '>' +
        level.label + '</option>';
    }).join('');
  }

  function buildTagChips(periodKey) {
    var entry = record.mood[periodKey];
    var selected = entry ? entry.tags : [];
    var chips = meta.customTags.map(function (tag) {
      var cls = 'tag-chip' + (selected.indexOf(tag) !== -1 ? ' is-selected' : '');
      return '<button type="button" class="' + cls + '" data-action="tag-toggle" data-tag="' +
        U.escapeHtml(tag) + '">' + U.escapeHtml(tag) + '</button>';
    });
    chips.push('<input type="text" class="tag-new" data-action="tag-new" maxlength="' +
      C.LIMIT_TAG_NAME + '" placeholder="新建标签">');
    return chips.join('');
  }

  /* 单个时段一列：标题/分数 + 垂直玫瑰滑块 + 标签 + 鼓励语 + 清除，三列同构 */
  function buildMoodCol(period) {
    var entry = record.mood[period.key];
    var isFilled = !!entry;
    /* 未记录时滑块停在中间仅作展示，配合 is-idle 灰色，不写入数据 */
    var displayScore = isFilled ? entry.score :
      Math.round((C.MOOD_MIN + C.MOOD_MAX) / 2);
    var fillPercent =
      ((displayScore - C.MOOD_MIN) / (C.MOOD_MAX - C.MOOD_MIN)) * 100;
    var scoreText = isFilled ? entry.score + ' 分' : '未记录';

    return '<div class="mood-col" data-period="' + period.key + '">' +
      '<div class="mood-head">' +
        '<span class="mood-period">' + period.label + '</span>' +
        '<span class="mood-score' + (isFilled ? ' is-filled' : '') + '" data-role="score-text">' + scoreText + '</span>' +
      '</div>' +
      '<div class="mood-vial">' +
        '<input type="range" class="mood-slider' + (isFilled ? '' : ' is-idle') +
          '" orient="vertical" style="--fill:' + fillPercent + '%" data-action="mood-score" min="' +
          C.MOOD_MIN + '" max="' + C.MOOD_MAX + '" value="' + displayScore + '">' +
      '</div>' +
      '<div class="tag-list" data-role="tag-list">' + buildTagChips(period.key) + '</div>' +
      buildCheer(entry) +
      '<button type="button" class="clear-period" data-action="clear-period">清除</button>' +
    '</div>';
  }

  /* 鼓励语片段：未记录显示淡色引导；已记录结合标签与分数取句；
     data-key 存状态键，供拖动或切换标签时判断是否需要换句 */
  function buildCheer(entry) {
    if (!entry) {
      return '<p class="mood-cheer is-empty" data-role="cheer" data-key="empty">' +
        '<span class="cheer-text">' + C.CHEER_HINT + '</span></p>';
    }
    return '<p class="mood-cheer" data-role="cheer" data-key="' +
      Mood.cheerKeyOf(entry) + '"><span class="cheer-text">' +
      U.escapeHtml(Mood.cheerForEntry(entry)) + '</span></p>';
  }

  /* 整合卡片：三个垂直滑块平行并排于同一整体 */
  function buildMoodBoard() {
    return '<div class="card mood-board">' +
      '<div class="mood-grid">' +
        C.MOOD_PERIODS.map(buildMoodCol).join('') +
      '</div>' +
    '</div>';
  }

  /* 原因区单行：时段小标签 + 自适应多行文本框，写多字也能完整显示 */
  function buildReasonRow(period) {
    var entry = record.mood[period.key];
    return '<div class="reason-row" data-period="' + period.key + '">' +
      '<span class="reason-label">' + period.label + '</span>' +
      '<textarea rows="1" class="reason-input auto-grow" data-action="mood-reason" maxlength="' +
        C.LIMIT_REASON + '" placeholder="是因为……">' +
        U.escapeHtml(entry ? entry.reason : '') + '</textarea>' +
    '</div>';
  }

  /* 原因独立卡片，位于心情卡片下方 */
  function buildReasonBoard() {
    return '<div class="card reason-board">' +
      C.MOOD_PERIODS.map(buildReasonRow).join('') +
    '</div>';
  }

  function buildTaskItem(task) {
    return '<li class="task-item' + (task.done ? ' is-done' : '') + '">' +
      '<input type="checkbox" class="task-check" data-action="task-toggle" data-id="' +
        task.id + '"' + (task.done ? ' checked' : '') + '>' +
      '<span class="task-title" data-action="task-edit" data-id="' + task.id +
        '" role="button" tabindex="0" title="点击修改">' + U.escapeHtml(task.title) + '</span>' +
      '<select class="task-weight-select ' + Task.weightClass(task.weight) +
        '" data-action="task-weight" data-id="' + task.id + '">' +
        weightOptions(task.weight) + '</select>' +
      '<button type="button" class="task-delete" data-action="task-delete" data-id="' +
        task.id + '">删除</button>' +
    '</li>';
  }

  function buildTaskList() {
    if (!record.tasks.length) {
      return '<li class="task-empty">今日还没有任务，添加一个开始吧</li>';
    }
    return record.tasks.map(buildTaskItem).join('');
  }

  /* 完成度 -> 环形偏移量、流光端点头角度与中心文案 */
  function ringState(pct) {
    return {
      isEmpty: pct === null,
      pct: pct === null ? 0 : pct,
      angle: pct === null ? 0 : pct * 3.6,
      offset: pct === null ? RING_CIRC : RING_CIRC * (1 - pct / 100),
      text: pct === null ? '无任务' : pct + '%'
    };
  }

  function buildTaskSection() {
    var state = ringState(Task.completion(record.tasks));

    return '<div class="card">' +
      '<div class="card-title">今日任务 <span class="field-hint">完成度按重要性加权</span></div>' +
      '<div class="task-head">' +
        '<div class="completion-ring' + (state.isEmpty ? ' is-empty' : '') + '">' +
          '<svg viewBox="0 0 76 76">' +
            '<defs>' +
              '<linearGradient id="ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">' +
                '<stop offset="0%" stop-color="var(--ring-start)"></stop>' +
                '<stop offset="100%" stop-color="var(--ring-end)"></stop>' +
              '</linearGradient>' +
            '</defs>' +
            '<circle class="ring-ticks" cx="38" cy="38" r="22.5"></circle>' +
            '<circle class="ring-halo" cx="38" cy="38" r="19"></circle>' +
            '<circle class="ring-track" cx="38" cy="38" r="' + RING_RADIUS + '"></circle>' +
            '<circle class="ring-value" cx="38" cy="38" r="' + RING_RADIUS +
              '" stroke-dasharray="' + RING_CIRC + '" stroke-dashoffset="' + state.offset + '"></circle>' +
            '<g class="ring-tip-group" style="transform:rotate(' + state.angle + 'deg);opacity:' +
              (state.pct > 0 ? 1 : 0) + '">' +
              '<circle class="ring-tip" cx="' + (38 + RING_RADIUS) + '" cy="38" r="3.4"></circle>' +
            '</g>' +
          '</svg>' +
          '<div class="ring-text">' + state.text + '</div>' +
        '</div>' +
        '<div class="task-add">' +
          '<textarea rows="1" id="task-input" class="auto-grow" data-action="task-input" maxlength="' +
            C.LIMIT_TASK_TITLE + '" placeholder="输入任务，回车添加"></textarea>' +
          '<select id="task-weight-select">' + weightOptions(C.DEFAULT_WEIGHT) + '</select>' +
          '<button type="button" class="btn" data-action="add-task">添加</button>' +
        '</div>' +
      '</div>' +
      '<ul class="task-list" data-role="task-list">' + buildTaskList() + '</ul>' +
    '</div>';
  }

  /* ---------- 品牌问候头部 ---------- */

  function greeting() {
    var hour = new Date().getHours();
    if (hour < 5) {
      return '夜深了';
    }
    if (hour < 12) {
      return '早上好';
    }
    if (hour < 14) {
      return '中午好';
    }
    if (hour < 19) {
      return '下午好';
    }
    return '晚上好';
  }

  var MONTH_ENG = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function buildHero() {
    var now = new Date();
    var eyebrow = MONTH_ENG[now.getMonth()] + ' ' + U.pad2(now.getDate()) + ' · 拾光手账';
    return '<header class="hero">' +
      '<div class="hero-logo"><img src="assets/rose-dark.png" alt="玫瑰图标"></div>' +
      '<div class="hero-text">' +
        '<span class="hero-eyebrow">' + eyebrow + '</span>' +
        '<h1 class="hero-title">' + greeting() + '</h1>' +
        '<p class="hero-sub">记录此刻的心情与小确幸</p>' +
      '</div>' +
      '<div class="hero-actions">' +
        '<button type="button" class="hero-icon-btn" data-action="open-breath" aria-label="呼吸引导" title="呼吸放松">' +
          '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M12 4c-2.2 3.2-2.2 6.8 0 10 2.2-3.2 2.2-6.8 0-10z"></path>' +
            '<path d="M12 14c-3.8-1.4-6.8-.2-8 2.8 3.2 1 6.2.4 8-2.8z"></path>' +
            '<path d="M12 14c3.8-1.4 6.8-.2 8 2.8-3.2 1-6.2.4-8-2.8z"></path>' +
            '<path d="M5 19.5h14"></path>' +
          '</svg>' +
        '</button>' +
        '<button type="button" class="hero-icon-btn" data-action="open-search" aria-label="搜索" title="搜索 (Ctrl+K)">' +
          '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
            '<circle cx="11" cy="11" r="7"></circle>' +
            '<path d="M20.5 20.5L17 17"></path>' +
          '</svg>' +
        '</button>' +
        '<button type="button" class="hero-icon-btn" data-action="open-data" aria-label="数据管理" title="数据管理">' +
          '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>' +
          '</svg>' +
        '</button>' +
        '<button type="button" class="hero-icon-btn" data-action="open-theme" aria-label="更换主题" title="主题色">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.1 0-.9.8-1.7 1.7-1.7h1.7c2.4 0 4-1.6 4-4C21 6.4 17 3 12 3z"></path>' +
            '<circle cx="7.5" cy="10.5" r="1.1" fill="currentColor" stroke="none"></circle>' +
            '<circle cx="12" cy="7.5" r="1.1" fill="currentColor" stroke="none"></circle>' +
            '<circle cx="16.5" cy="10.5" r="1.1" fill="currentColor" stroke="none"></circle>' +
          '</svg>' +
        '</button>' +
      '</div>' +
    '</header>';
  }

  function buildDateBar() {
    var d = U.parseDate(dateStr);
    var isToday = dateStr === U.todayStr();

    return '<div class="card date-bar">' +
      '<button type="button" class="date-nav" data-action="prev-day" aria-label="前一天">‹</button>' +
      '<div class="date-info">' +
        '<span class="date-label">' + d.getFullYear() + '年' + (d.getMonth() + 1) + '月' +
          d.getDate() + '日</span>' +
        '<span class="date-sublabel">' + WEEK_LABELS[d.getDay()] + '</span>' +
        '<input type="date" id="date-picker" value="' + dateStr + '" max="' + U.todayStr() +
          '" data-action="date-picker">' +
      '</div>' +
      '<button type="button" class="date-nav" data-action="next-day" aria-label="后一天"' +
        (isToday ? ' disabled' : '') + '>›</button>' +
      '<button type="button" class="today-btn" data-action="today">今天</button>' +
    '</div>';
  }

  function buildPromptRibbon() {
    if (promptIndex < 0 || !C.REFLECTION_PROMPTS || !C.REFLECTION_PROMPTS.length) {
      return '';
    }
    var text = C.REFLECTION_PROMPTS[promptIndex % C.REFLECTION_PROMPTS.length];
    return '<div class="prompt-ribbon" data-role="prompt-ribbon">' +
      '<p class="prompt-ribbon-text">「 ' + U.escapeHtml(text) + ' 」</p>' +
      '<div class="prompt-ribbon-actions">' +
        '<button type="button" class="prompt-act is-primary" data-action="prompt-insert">写入日记</button>' +
        '<button type="button" class="prompt-act" data-action="prompt-next">换一句</button>' +
        '<button type="button" class="prompt-act" data-action="prompt-close">收起</button>' +
      '</div>' +
    '</div>';
  }

  function buildPhotoStrip() {
    var photos = record.diary.photos || [];
    if (!photos.length) {
      return '';
    }
    return '<div class="photo-strip" data-role="photo-strip">' +
      photos.map(function (id) {
        return '<div class="photo-item" data-action="photo-preview" data-photo-id="' + U.escapeHtml(id) + '">' +
          '<img data-photo-src="' + U.escapeHtml(id) + '" alt="日记照片">' +
          '<button type="button" class="photo-del" data-action="photo-delete" data-photo-id="' +
            U.escapeHtml(id) + '" aria-label="删除照片">×</button>' +
        '</div>';
      }).join('') +
    '</div>';
  }

  function buildDiarySection() {
    var photoCount = (record.diary.photos || []).length;
    return '<div class="card diary-card" data-role="diary-card">' +
      '<div class="diary-head">' +
        '<span class="card-title">日记</span>' +
        '<span class="save-status"><i class="save-dot" aria-hidden="true"></i><span><span data-role="diary-count">' +
          record.diary.content.length + '</span>/' + C.LIMIT_DIARY +
          ' · <span data-role="save-status">已保存</span></span></span>' +
      '</div>' +
      '<div class="diary-tools">' +
        '<button type="button" class="studio-pill' + (promptIndex >= 0 ? ' is-active' : '') + '" data-action="prompt-toggle">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"></path>' +
          '</svg>' +
          '<span>灵感</span>' +
        '</button>' +
        '<button type="button" class="studio-pill" data-action="photo-add">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
            '<rect x="3" y="5" width="18" height="14" rx="2.5"></rect>' +
            '<circle cx="8.5" cy="10" r="1.5"></circle>' +
            '<path d="M21 15l-4.5-4.5L7 19"></path>' +
          '</svg>' +
          '<span>照片' + (photoCount ? ' ' + photoCount + '/' + C.LIMIT_PHOTOS : '') + '</span>' +
        '</button>' +
        '<button type="button" class="studio-pill" data-action="open-poster">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
            '<rect x="4" y="3" width="16" height="18" rx="2.5"></rect>' +
            '<path d="M8 8h8M8 12h8M8 16h5"></path>' +
          '</svg>' +
          '<span>日签</span>' +
        '</button>' +
        '<button type="button" class="studio-pill" data-action="open-zen">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path>' +
          '</svg>' +
          '<span>专注</span>' +
        '</button>' +
      '</div>' +
      '<div data-role="prompt-slot">' + buildPromptRibbon() + '</div>' +
      '<textarea id="diary-input" class="auto-grow" data-action="diary-input" maxlength="' + C.LIMIT_DIARY +
        '" placeholder="' + C.DIARY_PLACEHOLDER + '">' +
        U.escapeHtml(record.diary.content) + '</textarea>' +
      '<div data-role="photo-slot">' + buildPhotoStrip() + '</div>' +
    '</div>';
  }

  /* ---------- 自适应文本框高度 ---------- */

  function autoResize(el) {
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    var cs = getComputedStyle(el);
    var borderY = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    if (el.scrollHeight > 0) {
      el.style.height = Math.ceil(el.scrollHeight + (isNaN(borderY) ? 0 : borderY)) + 'px';
    }
  }

  function resizeAllTextareas() {
    if (!root) {
      return;
    }
    root.querySelectorAll('textarea.auto-grow').forEach(autoResize);
  }

  function hydrateRecordPhotos() {
    if (!root || !global.Diary.MediaService) {
      return;
    }
    root.querySelectorAll('[data-photo-src]').forEach(function (img) {
      var id = img.dataset.photoSrc;
      global.Diary.MediaService.getImage(id).then(function (url) {
        if (url && img.isConnected) {
          img.src = url;
        }
      });
    });
  }

  function refreshPhotoSlot() {
    if (!root) {
      return;
    }
    var slot = root.querySelector('[data-role="photo-slot"]');
    if (slot) {
      slot.innerHTML = buildPhotoStrip();
      hydrateRecordPhotos();
    }
    var btn = root.querySelector('[data-action="photo-add"] span');
    if (btn) {
      var n = (record.diary.photos || []).length;
      btn.textContent = '照片' + (n ? ' ' + n + '/' + C.LIMIT_PHOTOS : '');
    }
  }

  function refreshPromptSlot() {
    if (!root) {
      return;
    }
    var slot = root.querySelector('[data-role="prompt-slot"]');
    if (slot) {
      slot.innerHTML = buildPromptRibbon();
    }
    var btn = root.querySelector('[data-action="prompt-toggle"]');
    if (btn) {
      btn.classList.toggle('is-active', promptIndex >= 0);
    }
  }

  /* ---------- 照片灯箱 & 禅意全屏写作 ---------- */

  function openLightbox(photoId) {
    if (!global.Diary.MediaService) {
      return;
    }
    global.Diary.MediaService.getImage(photoId).then(function (url) {
      if (!url) {
        return;
      }
      if (!lightboxWrap) {
        lightboxWrap = document.createElement('div');
        lightboxWrap.className = 'studio-wrap lightbox-wrap';
        lightboxWrap.innerHTML =
          '<div class="studio-overlay" data-lb-close></div>' +
          '<div class="lightbox-stage">' +
            '<img class="lightbox-img" data-role="lb-img" alt="预览照片">' +
            '<button type="button" class="lightbox-close" data-lb-close aria-label="关闭">×</button>' +
          '</div>';
        document.body.appendChild(lightboxWrap);
        lightboxWrap.addEventListener('click', function (e) {
          if (e.target.closest('[data-lb-close]')) {
            closeLightbox();
          }
        });
      }
      lightboxWrap.querySelector('[data-role="lb-img"]').src = url;
      lightboxWrap.classList.add('is-open');
    });
  }

  function closeLightbox() {
    if (lightboxWrap) {
      lightboxWrap.classList.remove('is-open');
    }
  }

  function ensureZen() {
    if (zenWrap) {
      return zenWrap;
    }
    zenWrap = document.createElement('div');
    zenWrap.className = 'zen-wrap';
    zenWrap.innerHTML =
      '<div class="zen-top">' +
        '<span class="zen-date" data-role="zen-date"></span>' +
        '<div class="zen-top-right">' +
          '<span class="save-status"><i class="save-dot" aria-hidden="true"></i><span><span data-role="zen-count">0</span>/' +
            C.LIMIT_DIARY + ' · <span data-role="zen-save">已保存</span></span></span>' +
          '<button type="button" class="zen-exit" data-zen-close>退出专注 (Esc)</button>' +
        '</div>' +
      '</div>' +
      '<div class="zen-body">' +
        '<textarea class="zen-textarea auto-grow" data-role="zen-input" maxlength="' + C.LIMIT_DIARY +
          '" placeholder="' + C.DIARY_PLACEHOLDER + '"></textarea>' +
      '</div>';
    document.body.appendChild(zenWrap);

    zenWrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-zen-close]')) {
        closeZen();
      }
    });

    var zenInput = zenWrap.querySelector('[data-role="zen-input"]');
    zenInput.addEventListener('input', function () {
      autoResize(zenInput);
      record.diary.content = zenInput.value;
      record.diary.updatedAt = U.nowIso();
      zenWrap.querySelector('[data-role="zen-count"]').textContent = zenInput.value.length;
      var mainInput = root && root.querySelector('#diary-input');
      if (mainInput) {
        mainInput.value = zenInput.value;
        root.querySelector('[data-role="diary-count"]').textContent = zenInput.value.length;
        autoResize(mainInput);
      }
      scheduleSave();
    });

    return zenWrap;
  }

  function openZen() {
    var wrap = ensureZen();
    var d = U.parseDate(dateStr);
    wrap.querySelector('[data-role="zen-date"]').textContent =
      d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + WEEK_LABELS[d.getDay()];
    var input = wrap.querySelector('[data-role="zen-input"]');
    input.value = record.diary.content;
    wrap.querySelector('[data-role="zen-count"]').textContent = record.diary.content.length;
    wrap.classList.add('is-open');
    setTimeout(function () {
      autoResize(input);
      input.focus();
    }, 40);
  }

  function closeZen() {
    if (zenWrap && zenWrap.classList.contains('is-open')) {
      zenWrap.classList.remove('is-open');
      resizeAllTextareas();
    }
  }

  function handlePhotoFiles(fileList) {
    if (!fileList || !fileList.length || !global.Diary.MediaService) {
      return;
    }
    var photos = record.diary.photos || (record.diary.photos = []);
    var remain = C.LIMIT_PHOTOS - photos.length;
    if (remain <= 0) {
      notify('每天最多收藏 ' + C.LIMIT_PHOTOS + ' 张照片', 'warn');
      return;
    }
    var files = Array.prototype.slice.call(fileList, 0, remain);
    Promise.all(files.map(function (file) {
      return global.Diary.MediaService.saveImage(file).catch(function () { return null; });
    })).then(function (saved) {
      var added = 0;
      saved.forEach(function (item) {
        if (item && item.id) {
          photos.push(item.id);
          added++;
        }
      });
      if (added > 0) {
        record.diary.updatedAt = U.nowIso();
        refreshPhotoSlot();
        scheduleSave();
        notify('已收藏 ' + added + ' 张照片瞬间', 'success');
      } else {
        notify('请选择有效的图片文件', 'warn');
      }
    });
  }

  /* ---------- 渲染 ---------- */

  function renderAll() {
    root.innerHTML = buildHero() +
      /* 今日任务全宽置顶，打开即见；随后才是心情与日记 */
      buildTaskSection() +
      '<div class="record-grid">' +
        '<div class="record-col">' +
          buildDateBar() +
          buildMoodBoard() +
          buildReasonBoard() +
        '</div>' +
        '<div class="record-col">' +
          buildDiarySection() +
        '</div>' +
      '</div>';
    resizeAllTextareas();
    hydrateRecordPhotos();
  }

  function refreshTagList(periodKey) {
    var col = root.querySelector('.mood-col[data-period="' + periodKey + '"]');
    col.querySelector('[data-role="tag-list"]').innerHTML = buildTagChips(periodKey);
  }

  function refreshTaskList() {
    root.querySelector('[data-role="task-list"]').innerHTML = buildTaskList();
  }

  function refreshMoodCol(periodKey) {
    var period = C.MOOD_PERIODS.find(function (item) {
      return item.key === periodKey;
    });
    root.querySelector('.mood-col[data-period="' + periodKey + '"]').outerHTML =
      buildMoodCol(period);
  }

  function refreshRing() {
    var state = ringState(Task.completion(record.tasks));
    root.querySelector('.completion-ring').classList.toggle('is-empty', state.isEmpty);
    root.querySelector('.ring-value').style.strokeDashoffset = state.offset;
    root.querySelector('.ring-text').textContent = state.text;
    var tip = root.querySelector('.ring-tip-group');
    if (tip) {
      tip.style.transform = 'rotate(' + state.angle + 'deg)';
      tip.style.opacity = state.pct > 0 ? '1' : '0';
    }
  }

  function setSaveStatus(text) {
    var el = root && root.querySelector('[data-role="save-status"]');
    if (el) {
      el.textContent = text;
    }
    var zenSave = zenWrap && zenWrap.querySelector('[data-role="zen-save"]');
    if (zenSave) {
      zenSave.textContent = text;
    }
  }

  /* ---------- 事件处理 ---------- */

  function periodKeyOf(target) {
    var box = target.closest('[data-period]');
    return box ? box.dataset.period : null;
  }

  /* 同步鼓励语：状态键(标签+档位)变化时才换句，
     键不变则保持当前句子，避免 input 高频触发导致文字随机乱跳 */
  function updateCheer(col, entry) {
    var cheerEl = col.querySelector('[data-role="cheer"]');
    var newKey = Mood.cheerKeyOf(entry);
    if (!cheerEl.classList.contains('is-empty') && cheerEl.dataset.key === newKey) {
      return;
    }
    cheerEl.classList.remove('is-empty');
    cheerEl.dataset.key = newKey;
    var textEl = cheerEl.querySelector('.cheer-text');
    textEl.textContent = Mood.cheerForEntry(entry);
    /* 强制回流后重启动画，让新句子轻微淡入 */
    textEl.style.animation = 'none';
    void textEl.offsetWidth;
    textEl.style.animation = '';
  }

  function handleClick(e) {
    var actionEl = e.target.closest('[data-action]');
    if (!actionEl) {
      return;
    }
    var action = actionEl.dataset.action;
    var data = actionEl.dataset;

    switch (action) {
      case 'prev-day':
        loadDate(U.addDays(dateStr, -1));
        break;
      case 'next-day':
        if (dateStr !== U.todayStr()) {
          loadDate(U.addDays(dateStr, 1));
        }
        break;
      case 'today':
        loadDate(U.todayStr());
        break;
      case 'clear-period':
        Mood.clearPeriod(record.mood, periodKeyOf(actionEl));
        refreshMoodCol(periodKeyOf(actionEl));
        scheduleSave();
        break;
      case 'tag-toggle':
        handleTagToggle(periodKeyOf(actionEl), data.tag);
        break;
      case 'add-task':
        handleAddTask();
        break;
      case 'task-toggle':
        Task.toggleTask(record.tasks, data.id);
        actionEl.closest('.task-item').classList.toggle('is-done', actionEl.checked);
        if (actionEl.checked && global.Diary.FX) {
          var rect = actionEl.getBoundingClientRect();
          global.Diary.FX.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 14);
        }
        refreshRing();
        scheduleSave();
        break;
      case 'task-delete':
        Task.removeTask(record.tasks, data.id);
        refreshTaskList();
        refreshRing();
        scheduleSave();
        break;
      case 'task-edit':
        startTaskEdit(actionEl.closest('.task-item'), data.id);
        break;
      case 'prompt-toggle':
        if (promptIndex >= 0) {
          promptIndex = -1;
        } else {
          promptIndex = Math.floor(Math.random() * C.REFLECTION_PROMPTS.length);
        }
        refreshPromptSlot();
        break;
      case 'prompt-next':
        promptIndex = (promptIndex + 1) % C.REFLECTION_PROMPTS.length;
        refreshPromptSlot();
        break;
      case 'prompt-close':
        promptIndex = -1;
        refreshPromptSlot();
        break;
      case 'prompt-insert': {
        var promptText = C.REFLECTION_PROMPTS[promptIndex % C.REFLECTION_PROMPTS.length];
        var diaryEl = root.querySelector('#diary-input');
        var prefix = record.diary.content.trim() ? record.diary.content + '\n\n' : '';
        var nextText = (prefix + '「' + promptText + '」\n').slice(0, C.LIMIT_DIARY);
        record.diary.content = nextText;
        record.diary.updatedAt = U.nowIso();
        diaryEl.value = nextText;
        root.querySelector('[data-role="diary-count"]').textContent = nextText.length;
        autoResize(diaryEl);
        diaryEl.focus();
        scheduleSave();
        notify('已将灵感写入日记', 'success');
        break;
      }
      case 'photo-add':
        if ((record.diary.photos || []).length >= C.LIMIT_PHOTOS) {
          notify('每天最多收藏 ' + C.LIMIT_PHOTOS + ' 张照片', 'warn');
        } else if (photoInput) {
          photoInput.value = '';
          photoInput.click();
        }
        break;
      case 'photo-delete': {
        e.stopPropagation();
        var delId = data.photoId;
        record.diary.photos = (record.diary.photos || []).filter(function (id) { return id !== delId; });
        if (global.Diary.MediaService) {
          global.Diary.MediaService.deleteImage(delId);
        }
        refreshPhotoSlot();
        scheduleSave();
        notify('已移除照片');
        break;
      }
      case 'photo-preview':
        if (!e.target.closest('[data-action="photo-delete"]')) {
          openLightbox(data.photoId);
        }
        break;
      case 'open-poster':
        if (global.Diary.PosterService) {
          global.Diary.PosterService.open(record);
        }
        break;
      case 'open-zen':
        openZen();
        break;
      default:
        break;
    }
  }

  function handleTagToggle(periodKey, tag) {
    var entry = record.mood[periodKey];
    if (!entry) {
      notify('请先拖动滑块记录心情分值', 'warn');
      return;
    }
    var index = entry.tags.indexOf(tag);
    if (index === -1) {
      entry.tags.push(tag);
    } else {
      entry.tags.splice(index, 1);
    }
    refreshTagList(periodKey);
    /* 标签变化可能改变鼓励语，按最新 entry 同步 */
    var toggleCol = root.querySelector('.mood-col[data-period="' + periodKey + '"]');
    updateCheer(toggleCol, entry);
    scheduleSave();
  }

  function handleAddTask() {
    var input = root.querySelector('#task-input');
    var select = root.querySelector('#task-weight-select');
    var title = input.value.trim();
    if (!title) {
      notify('请输入任务内容', 'warn');
      return;
    }
    Task.addTask(record.tasks, title, Number(select.value));
    input.value = '';
    autoResize(input);
    refreshTaskList();
    refreshRing();
    scheduleSave();
  }

  /* 点击任务标题进入行内编辑：多行自适应撑高，回车或失焦保存，Esc 取消 */
  function startTaskEdit(li, id) {
    var span = li.querySelector('.task-title');
    if (!span || li.querySelector('.task-title-input')) {
      return;
    }
    var original = span.textContent;
    var input = document.createElement('textarea');
    input.rows = 1;
    input.className = 'task-title-input auto-grow';
    input.maxLength = C.LIMIT_TASK_TITLE;
    input.value = original;
    li.replaceChild(input, span);
    autoResize(input);
    input.focus();
    input.select();

    var finished = false;
    function finish(save) {
      if (finished) {
        return;
      }
      finished = true;
      var next = input.value.trim();
      if (save && next && next !== original) {
        Task.setTitle(record.tasks, id, next);
        scheduleSave();
      }
      refreshTaskList();
    }
    input.addEventListener('input', function () { autoResize(input); });
    input.addEventListener('blur', function () { finish(true); });
    input.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
  }

  function handleChange(e) {
    var actionEl = e.target.closest('[data-action]');
    if (!actionEl) {
      return;
    }
    var action = actionEl.dataset.action;

    if (action === 'date-picker' && e.target.value) {
      loadDate(e.target.value);
    } else if (action === 'task-weight') {
      var newWeight = Number(e.target.value);
      Task.setWeight(record.tasks, actionEl.dataset.id, newWeight);
      C.WEIGHT_LEVELS.forEach(function (level) {
        e.target.classList.remove(level.cssClass);
      });
      e.target.classList.add(Task.weightClass(newWeight));
      refreshRing();
      scheduleSave();
    }
  }

  function handleInput(e) {
    if (e.target.classList && e.target.classList.contains('auto-grow')) {
      autoResize(e.target);
    }
    var actionEl = e.target.closest('[data-action]');
    if (!actionEl) {
      return;
    }
    var action = actionEl.dataset.action;

    if (action === 'mood-score') {
      var periodKey = periodKeyOf(actionEl);
      var value = Number(e.target.value);
      e.target.classList.remove('is-idle');
      var percent =
        ((value - C.MOOD_MIN) / (C.MOOD_MAX - C.MOOD_MIN)) * 100;
      e.target.style.setProperty('--fill', percent + '%');
      var entry = record.mood[periodKey];
      var prevScore = entry ? entry.score : 0;
      if (entry) {
        entry.score = value;
      } else {
        record.mood[periodKey] = Mood.makeEntry(value, [], '');
      }
      if (value >= 9 && prevScore < 9 && global.Diary.FX) {
        var sRect = e.target.getBoundingClientRect();
        global.Diary.FX.burst(sRect.left + sRect.width / 2, sRect.top + 22, 12);
      }
      var col = e.target.closest('.mood-col');
      var scoreEl = col.querySelector('[data-role="score-text"]');
      scoreEl.textContent = value + ' 分';
      scoreEl.classList.add('is-filled');
      updateCheer(col, record.mood[periodKey]);
      scheduleSave();
    } else if (action === 'mood-reason') {
      var key = periodKeyOf(actionEl);
      if (record.mood[key]) {
        record.mood[key].reason = e.target.value;
        scheduleSave();
      }
    } else if (action === 'diary-input') {
      record.diary.content = e.target.value;
      record.diary.updatedAt = U.nowIso();
      root.querySelector('[data-role="diary-count"]').textContent = e.target.value.length;
      scheduleSave();
    }
  }

  function handleKeydown(e) {
    var actionEl = e.target.closest('[data-action]');
    if (!actionEl || e.key !== 'Enter') {
      return;
    }
    var action = actionEl.dataset.action;
    if (action === 'task-input' || action === 'tag-new') {
      e.preventDefault();
      if (action === 'task-input') {
        handleAddTask();
      } else {
        var periodKey = periodKeyOf(actionEl);
        var name = actionEl.value.trim();
        if (name) {
          meta = { customTags: Storage.addTag(name) };
          var entry = record.mood[periodKey];
          if (entry && entry.tags.indexOf(name) === -1) {
            entry.tags.push(name);
          }
          actionEl.value = '';
          refreshTagList(periodKey);
          scheduleSave();
        }
      }
    }
  }

  /* ---------- 对外接口 ---------- */

  function loadDate(d) {
    dateStr = d;
    record = Repo.getRecord(d);
    renderAll();
  }

  function init() {
    root = document.getElementById('record-view');
    meta = Storage.readMeta();
    dateStr = U.todayStr();
    record = Repo.getRecord(dateStr);
    scheduleSave = U.debounce(function () {
      setSaveStatus('保存中…');
      Repo.persist(dateStr, record);
      setSaveStatus('已保存');
    }, C.SAVE_DEBOUNCE_MS);

    photoInput = document.createElement('input');
    photoInput.type = 'file';
    photoInput.accept = 'image/*';
    photoInput.multiple = true;
    photoInput.style.display = 'none';
    document.body.appendChild(photoInput);
    photoInput.addEventListener('change', function () {
      handlePhotoFiles(photoInput.files);
    });

    renderAll();
    root.addEventListener('click', handleClick);
    root.addEventListener('change', handleChange);
    root.addEventListener('input', handleInput);
    root.addEventListener('keydown', handleKeydown);

    /* 支持将照片直接拖入日记卡片 */
    root.addEventListener('dragover', function (e) {
      var card = e.target.closest('[data-role="diary-card"]');
      if (card) {
        e.preventDefault();
        card.classList.add('is-dragover');
      }
    });
    root.addEventListener('dragleave', function (e) {
      var card = e.target.closest('[data-role="diary-card"]');
      if (card && !card.contains(e.relatedTarget)) {
        card.classList.remove('is-dragover');
      }
    });
    root.addEventListener('drop', function (e) {
      var card = e.target.closest('[data-role="diary-card"]');
      if (card) {
        e.preventDefault();
        card.classList.remove('is-dragover');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          handlePhotoFiles(e.dataTransfer.files);
        }
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeLightbox();
        closeZen();
      }
    });

    /* 导入/清理后由数据服务派发，重新渲染当前日期 */
    global.addEventListener('diary:data-changed', function () {
      loadDate(dateStr);
    });

    /* 容器宽度变化时当帧重算所有多行文本框高度，防止换行后内容被截断 */
    if (typeof global.ResizeObserver === 'function') {
      var lastWidth = root.offsetWidth;
      new global.ResizeObserver(function () {
        var width = root.offsetWidth;
        if (width && width !== lastWidth) {
          lastWidth = width;
          resizeAllTextareas();
        }
      }).observe(root);
    } else {
      global.addEventListener('resize', U.debounce(resizeAllTextareas, 120));
    }
  }

  global.Diary.RecordView = {
    init: init,
    loadDate: loadDate,
    resizeTextareas: resizeAllTextareas
  };
})(window);
