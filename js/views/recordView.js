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

  function buildMoodCard(period) {
    var entry = record.mood[period.key];
    var isFilled = !!entry;
    /* 未记录时滑块停在中间仅作展示，配合 is-idle 灰色，不写入数据 */
    var displayScore = isFilled ? entry.score :
      Math.round((C.MOOD_MIN + C.MOOD_MAX) / 2);
    var fillPercent =
      ((displayScore - C.MOOD_MIN) / (C.MOOD_MAX - C.MOOD_MIN)) * 100;
    var scoreText = isFilled ? entry.score + ' 分' : '未记录';

    return '<div class="card mood-card" data-period="' + period.key + '">' +
      '<div class="mood-head">' +
        '<span class="mood-period">' + period.label + '</span>' +
        '<span class="mood-score" data-role="score-text">' + scoreText + '</span>' +
      '</div>' +
      '<input type="range" class="mood-slider' + (isFilled ? '' : ' is-idle') +
        '" style="--fill:' + fillPercent + '%" data-action="mood-score" min="' +
        C.MOOD_MIN + '" max="' + C.MOOD_MAX + '" value="' + displayScore + '">' +
      '<div class="tag-list" data-role="tag-list">' + buildTagChips(period.key) + '</div>' +
      '<input type="text" class="reason-input input" data-action="mood-reason" maxlength="' +
        C.LIMIT_REASON + '" placeholder="是因为……" value="' +
        U.escapeHtml(entry ? entry.reason : '') + '">' +
      '<button type="button" class="btn btn-ghost clear-period" data-action="clear-period">清除该时段</button>' +
    '</div>';
  }

  function buildTaskItem(task) {
    return '<li class="task-item' + (task.done ? ' is-done' : '') + '">' +
      '<input type="checkbox" class="task-check" data-action="task-toggle" data-id="' +
        task.id + '"' + (task.done ? ' checked' : '') + '>' +
      '<span class="task-title">' + U.escapeHtml(task.title) + '</span>' +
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

  /* 完成度 -> 环形偏移量与中心文案，构建与局部刷新共用，避免重复计算 */
  function ringState(pct) {
    return {
      offset: pct === null ? RING_CIRC : RING_CIRC * (1 - pct / 100),
      text: pct === null ? '无任务' : pct + '%'
    };
  }

  function buildTaskSection() {
    var state = ringState(Task.completion(record.tasks));

    return '<div class="card">' +
      '<div class="card-title">今日任务 <span class="field-hint">完成度按重要性加权</span></div>' +
      '<div class="task-head">' +
        '<div class="completion-ring">' +
          '<svg viewBox="0 0 76 76">' +
            '<circle class="ring-track" cx="38" cy="38" r="' + RING_RADIUS + '"></circle>' +
            '<circle class="ring-value" cx="38" cy="38" r="' + RING_RADIUS +
              '" stroke-dasharray="' + RING_CIRC + '" stroke-dashoffset="' + state.offset + '"></circle>' +
          '</svg>' +
          '<div class="ring-text">' + state.text + '</div>' +
        '</div>' +
        '<div class="task-add">' +
          '<input type="text" id="task-input" data-action="task-input" maxlength="' +
            C.LIMIT_TASK_TITLE + '" placeholder="输入任务，回车添加">' +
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

  function buildHero() {
    return '<header class="hero">' +
      '<div class="hero-logo"><img src="assets/icons/icon-192.png" alt="玫瑰图标"></div>' +
      '<div class="hero-text">' +
        '<h1 class="hero-title">' + greeting() + '</h1>' +
        '<p class="hero-sub">记录此刻的心情与小确幸</p>' +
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
      '<button type="button" class="btn btn-ghost" data-action="today">今天</button>' +
    '</div>';
  }

  function buildDiarySection() {
    return '<div class="card">' +
      '<div class="diary-head">' +
        '<span class="card-title">日记</span>' +
        '<span class="save-status"><span data-role="diary-count">' +
          record.diary.content.length + '</span>/' + C.LIMIT_DIARY +
          ' · <span data-role="save-status">已保存</span></span>' +
      '</div>' +
      '<textarea id="diary-input" data-action="diary-input" maxlength="' + C.LIMIT_DIARY +
        '" placeholder="今天发生了什么？">' + U.escapeHtml(record.diary.content) + '</textarea>' +
    '</div>';
  }

  /* ---------- 渲染 ---------- */

  function renderAll() {
    root.innerHTML = buildHero() +
      '<div class="record-grid">' +
        '<div class="record-col">' +
          buildDateBar() +
          C.MOOD_PERIODS.map(buildMoodCard).join('') +
        '</div>' +
        '<div class="record-col">' +
          buildTaskSection() +
          buildDiarySection() +
        '</div>' +
      '</div>';
  }

  function refreshTagList(periodKey) {
    var card = root.querySelector('.mood-card[data-period="' + periodKey + '"]');
    card.querySelector('[data-role="tag-list"]').innerHTML = buildTagChips(periodKey);
  }

  function refreshTaskList() {
    root.querySelector('[data-role="task-list"]').innerHTML = buildTaskList();
  }

  function refreshMoodCard(periodKey) {
    var card = root.querySelector('.mood-card[data-period="' + periodKey + '"]');
    var period = C.MOOD_PERIODS.find(function (item) {
      return item.key === periodKey;
    });
    card.outerHTML = buildMoodCard(period);
  }

  function refreshRing() {
    var state = ringState(Task.completion(record.tasks));
    root.querySelector('.ring-value').style.strokeDashoffset = state.offset;
    root.querySelector('.ring-text').textContent = state.text;
  }

  function setSaveStatus(text) {
    var el = root.querySelector('[data-role="save-status"]');
    if (el) {
      el.textContent = text;
    }
  }

  /* ---------- 事件处理 ---------- */

  function periodKeyOf(target) {
    var card = target.closest('.mood-card');
    return card ? card.dataset.period : null;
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
        refreshMoodCard(periodKeyOf(actionEl));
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
        refreshRing();
        scheduleSave();
        break;
      case 'task-delete':
        Task.removeTask(record.tasks, data.id);
        refreshTaskList();
        refreshRing();
        scheduleSave();
        break;
      default:
        break;
    }
  }

  function handleTagToggle(periodKey, tag) {
    var entry = record.mood[periodKey];
    if (!entry) {
      alert('请先拖动滑块记录心情分值');
      return;
    }
    var index = entry.tags.indexOf(tag);
    if (index === -1) {
      entry.tags.push(tag);
    } else {
      entry.tags.splice(index, 1);
    }
    refreshTagList(periodKey);
    scheduleSave();
  }

  function handleAddTask() {
    var input = root.querySelector('#task-input');
    var select = root.querySelector('#task-weight-select');
    var title = input.value.trim();
    if (!title) {
      alert('请输入任务内容');
      return;
    }
    Task.addTask(record.tasks, title, Number(select.value));
    input.value = '';
    refreshTaskList();
    refreshRing();
    scheduleSave();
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
      if (entry) {
        entry.score = value;
      } else {
        record.mood[periodKey] = Mood.makeEntry(value, [], '');
      }
      var card = e.target.closest('.mood-card');
      card.querySelector('[data-role="score-text"]').textContent = value + ' 分';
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

    renderAll();
    root.addEventListener('click', handleClick);
    root.addEventListener('change', handleChange);
    root.addEventListener('input', handleInput);
    root.addEventListener('keydown', handleKeydown);
  }

  global.Diary.RecordView = {
    init: init,
    loadDate: loadDate
  };
})(window);
