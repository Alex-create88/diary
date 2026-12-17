/* 日历与回忆长廊视图：可视化情绪月历、当日实时预览、往日拾光与刊物感时间线 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;
  var Storage = global.Diary.Storage;
  var Repo = global.Diary.RecordRepository;
  var Mood = global.Diary.MoodService;
  var Task = global.Diary.TaskService;

  var WEEK_LABELS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  var root = null;
  var subMode = 'month'; /* 'month' | 'timeline' */
  var viewYear = new Date().getFullYear();
  var viewMonth = new Date().getMonth(); /* 0..11 */
  var selectedDate = '';
  var tlFilter = 'all'; /* 'all' | 'diary' | 'photo' | 'tag:xxx' */

  /* ---------- 辅助函数 ---------- */

  function pad2(n) {
    return U.pad2(n);
  }

  function moodTier(avg) {
    if (avg === null) {
      return '';
    }
    if (avg <= 3.5) {
      return 'tier-low';
    }
    if (avg <= 6.5) {
      return 'tier-mid';
    }
    if (avg < 8.5) {
      return 'tier-high';
    }
    return 'tier-great';
  }

  function collectTags(record) {
    var set = [];
    C.MOOD_PERIODS.forEach(function (p) {
      var entry = record.mood && record.mood[p.key];
      if (entry && Array.isArray(entry.tags)) {
        entry.tags.forEach(function (t) {
          if (set.indexOf(t) === -1) {
            set.push(t);
          }
        });
      }
    });
    return set;
  }

  function hasAnyContent(record) {
    if (!record) {
      return false;
    }
    var photos = record.diary && Array.isArray(record.diary.photos) ? record.diary.photos : [];
    return Mood.dailyAverage(record.mood) !== null ||
      (record.tasks && record.tasks.length > 0) ||
      (record.diary && record.diary.content && record.diary.content.trim() !== '') ||
      photos.length > 0;
  }

  /* 往日拾光：优先匹配去年今日 / 上月今日 / 7 天前，否则挑一条内容丰富的往日记录 */
  function findMemoryEcho(allRecords) {
    var today = U.todayStr();
    var past = allRecords.filter(function (item) {
      return item.date < today && hasAnyContent(item.data);
    });
    if (!past.length) {
      return null;
    }

    var d = U.parseDate(today);
    var candidates = [
      { date: (d.getFullYear() - 1) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()), label: '去年今日' },
      { date: U.addDays(today, -30), label: '30 天前' },
      { date: U.addDays(today, -7), label: '7 天前' }
    ];

    for (var i = 0; i < candidates.length; i++) {
      var match = past.find(function (item) { return item.date === candidates[i].date; });
      if (match) {
        return { item: match, badge: candidates[i].label };
      }
    }

    /* 选一条有正文或高分心情的往日记录，按当天日期稳定轮换，避免每次刷新乱跳 */
    var rich = past.filter(function (item) {
      return item.data.diary && item.data.diary.content && item.data.diary.content.trim().length > 0;
    });
    var pool = rich.length ? rich : past;
    var seed = d.getFullYear() * 366 + d.getMonth() * 31 + d.getDate();
    var picked = pool[seed % pool.length];
    var daysAgo = U.diffDays(picked.date, today);
    return {
      item: picked,
      badge: '往日拾光 · ' + daysAgo + ' 天前'
    };
  }

  function hydratePhotos(container) {
    if (!container || !global.Diary.MediaService) {
      return;
    }
    container.querySelectorAll('[data-photo-id]').forEach(function (img) {
      var id = img.dataset.photoId;
      global.Diary.MediaService.getImage(id).then(function (url) {
        if (url && img.isConnected) {
          img.src = url;
        }
      });
    });
  }

  /* ---------- 模板片段 ---------- */

  function buildMemoryEcho(allRecords) {
    var echo = findMemoryEcho(allRecords);
    if (!echo) {
      return '';
    }
    var rec = Repo.normalize(echo.item.data, echo.item.date);
    var avg = Mood.dailyAverage(rec.mood);
    var tags = collectTags(rec);
    var text = rec.diary.content.trim();
    if (!text) {
      var reasons = C.MOOD_PERIODS.map(function (p) {
        return rec.mood[p.key] && rec.mood[p.key].reason ? rec.mood[p.key].reason.trim() : '';
      }).filter(Boolean);
      text = reasons.length ? reasons.join(' · ') : '那天你认真记录下了自己的心情与生活节奏。';
    }

    return '<div class="card memory-echo">' +
      '<div class="memory-echo-head">' +
        '<span class="memory-echo-badge">' + U.escapeHtml(echo.badge) + '</span>' +
        '<span class="memory-echo-date">' + echo.item.date + '</span>' +
      '</div>' +
      '<p class="memory-echo-body">' + U.escapeHtml(text) + '</p>' +
      '<div class="memory-echo-foot">' +
        '<div class="memory-echo-meta">' +
          (avg !== null ? '<span class="cal-pill">心情 ' + avg + ' 分</span>' : '') +
          tags.slice(0, 3).map(function (t) {
            return '<span class="cal-pill is-soft">' + U.escapeHtml(t) + '</span>';
          }).join('') +
        '</div>' +
        '<button type="button" class="memory-echo-go" data-cal-action="open-date" data-date="' +
          echo.item.date + '">重温这一天 →</button>' +
      '</div>' +
    '</div>';
  }

  function buildMonthView() {
    var today = U.todayStr();
    var firstDay = new Date(viewYear, viewMonth, 1);
    var daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    var startWeekday = firstDay.getDay();

    var monthStart = viewYear + '-' + pad2(viewMonth + 1) + '-01';
    var monthEnd = viewYear + '-' + pad2(viewMonth + 1) + '-' + pad2(daysInMonth);
    var recordsMap = Storage.readRecordsInRange(monthStart, monthEnd);

    var recordedCount = 0;
    var moodSum = 0;
    var moodCount = 0;
    var cells = [];

    for (var b = 0; b < startWeekday; b++) {
      cells.push('<span class="cal-cell is-empty" aria-hidden="true"></span>');
    }

    for (var day = 1; day <= daysInMonth; day++) {
      var dateStr = viewYear + '-' + pad2(viewMonth + 1) + '-' + pad2(day);
      var raw = recordsMap[dateStr];
      var rec = raw ? Repo.normalize(raw, dateStr) : null;
      var avg = rec ? Mood.dailyAverage(rec.mood) : null;
      var hasDiary = !!(rec && rec.diary.content.trim());
      var hasPhoto = !!(rec && rec.diary.photos.length);
      var isFuture = dateStr > today;

      if (rec && hasAnyContent(rec)) {
        recordedCount++;
      }
      if (avg !== null) {
        moodSum += avg;
        moodCount++;
      }

      var cls = 'cal-cell' +
        (dateStr === today ? ' is-today' : '') +
        (dateStr === selectedDate ? ' is-selected' : '') +
        (isFuture ? ' is-future' : '');

      var dots = '';
      if (avg !== null) {
        dots += '<i class="cal-mood-dot ' + moodTier(avg) + '"></i>';
      }
      if (hasDiary || hasPhoto) {
        dots += '<i class="cal-note-dot"></i>';
      }

      cells.push(
        '<button type="button" class="' + cls + '" ' +
          (isFuture ? 'disabled ' : 'data-cal-action="select-date" data-date="' + dateStr + '" ') +
          'aria-label="' + dateStr + '">' +
          '<span>' + day + '</span>' +
          '<span class="cal-dots">' + dots + '</span>' +
        '</button>'
      );
    }

    var now = new Date();
    var isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();
    var monthMeta = '本月记录 ' + recordedCount + ' 天' +
      (moodCount ? ' · 均分 ' + U.round1(moodSum / moodCount) : '');

    return '<div class="cal-layout">' +
      '<div class="card">' +
        '<div class="cal-month-head">' +
          '<div class="cal-month-nav">' +
            '<button type="button" class="date-nav" data-cal-action="prev-month" aria-label="上个月">‹</button>' +
            '<span class="cal-month-title">' + viewYear + '年 ' + (viewMonth + 1) + '月</span>' +
            '<button type="button" class="date-nav" data-cal-action="next-month" aria-label="下个月"' +
              (isCurrentMonth ? ' disabled' : '') + '>›</button>' +
          '</div>' +
          '<div class="cal-month-meta">' +
            '<span>' + monthMeta + '</span>' +
            (!isCurrentMonth ? '<button type="button" class="cal-month-today" data-cal-action="this-month">本月</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="cal-weekdays">' +
          C.WEEK_SHORT.map(function (w) { return '<span>' + w + '</span>'; }).join('') +
        '</div>' +
        '<div class="cal-grid">' + cells.join('') + '</div>' +
        '<div class="cal-legend">' +
          '<span class="cal-legend-item"><i class="cal-mood-dot tier-low"></i>低落</span>' +
          '<span class="cal-legend-item"><i class="cal-mood-dot tier-mid"></i>平淡</span>' +
          '<span class="cal-legend-item"><i class="cal-mood-dot tier-great"></i>明朗</span>' +
          '<span class="cal-legend-item"><i class="cal-note-dot"></i>含文字/照片</span>' +
        '</div>' +
      '</div>' +
      '<div class="card" data-role="cal-preview">' + buildPreviewHtml(selectedDate) + '</div>' +
    '</div>';
  }

  function buildPreviewHtml(dateStr) {
    var d = U.parseDate(dateStr);
    var rec = Repo.getRecord(dateStr);
    var hasContent = hasAnyContent(rec);
    var pct = Task.completion(rec.tasks);
    var doneCount = rec.tasks.filter(function (t) { return t.done; }).length;
    var tags = collectTags(rec);

    var head =
      '<div class="cal-preview-head">' +
        '<div>' +
          '<div class="cal-preview-date">' + d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日</div>' +
          '<div class="cal-preview-week">' + WEEK_LABELS[d.getDay()] + '</div>' +
        '</div>' +
        '<button type="button" class="btn" data-cal-action="open-date" data-date="' + dateStr + '">打开编辑</button>' +
      '</div>';

    if (!hasContent) {
      return head +
        '<div class="cal-preview-empty">' +
          '这一天还是空白页<br>点击右上角「打开编辑」，补记此刻的心情或回忆' +
        '</div>';
    }

    var sections = [];

    /* 心情概览 */
    var moodBadges = C.MOOD_PERIODS.map(function (p) {
      var entry = rec.mood[p.key];
      return entry ? '<span class="cal-pill">' + p.label + ' ' + entry.score + '分</span>' : '';
    }).filter(Boolean);
    if (moodBadges.length || tags.length) {
      sections.push(
        '<div class="cal-preview-section">' +
          '<div class="cal-preview-label">心情轨迹</div>' +
          '<div class="cal-mood-pills">' +
            moodBadges.join('') +
            tags.map(function (t) {
              return '<span class="cal-pill is-soft">' + U.escapeHtml(t) + '</span>';
            }).join('') +
          '</div>' +
        '</div>'
      );
    }

    /* 任务概览 */
    if (rec.tasks.length) {
      sections.push(
        '<div class="cal-preview-section">' +
          '<div class="cal-preview-label">当日任务</div>' +
          '<div class="cal-mood-pills">' +
            '<span class="cal-pill is-soft">已完成 ' + doneCount + '/' + rec.tasks.length +
              (pct !== null ? ' · 加权 ' + pct + '%' : '') + '</span>' +
          '</div>' +
        '</div>'
      );
    }

    /* 照片记忆 */
    if (rec.diary.photos.length) {
      sections.push(
        '<div class="cal-preview-section">' +
          '<div class="cal-preview-label">影像瞬间</div>' +
          '<div class="cal-preview-photos">' +
            rec.diary.photos.map(function (id) {
              return '<div class="cal-preview-photo"><img data-photo-id="' + U.escapeHtml(id) + '" alt="日记照片"></div>';
            }).join('') +
          '</div>' +
        '</div>'
      );
    }

    /* 日记正文 */
    if (rec.diary.content.trim()) {
      sections.push(
        '<div class="cal-preview-section">' +
          '<div class="cal-preview-label">日记摘录</div>' +
          '<div class="cal-preview-diary">' + U.escapeHtml(rec.diary.content.trim()) + '</div>' +
        '</div>'
      );
    }

    return head + sections.join('');
  }

  function buildTimelineView(allRecords) {
    var effective = allRecords.map(function (item) {
      return { date: item.date, data: Repo.normalize(item.data, item.date) };
    }).filter(function (item) {
      return hasAnyContent(item.data);
    }).reverse();

    /* 收集出现过的标签供筛选 */
    var tagCounts = {};
    effective.forEach(function (item) {
      collectTags(item.data).forEach(function (t) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      });
    });
    var topTags = Object.keys(tagCounts).sort(function (a, b) {
      return tagCounts[b] - tagCounts[a];
    }).slice(0, 6);

    var filtered = effective.filter(function (item) {
      if (tlFilter === 'diary') {
        return item.data.diary.content.trim() !== '';
      }
      if (tlFilter === 'photo') {
        return item.data.diary.photos.length > 0;
      }
      if (tlFilter.indexOf('tag:') === 0) {
        var target = tlFilter.slice(4);
        return collectTags(item.data).indexOf(target) !== -1;
      }
      return true;
    });

    var filterBar =
      '<div class="tl-filters">' +
        '<button type="button" class="tl-chip' + (tlFilter === 'all' ? ' is-active' : '') +
          '" data-cal-action="tl-filter" data-filter="all">全部 (' + effective.length + ')</button>' +
        '<button type="button" class="tl-chip' + (tlFilter === 'diary' ? ' is-active' : '') +
          '" data-cal-action="tl-filter" data-filter="diary">含日记</button>' +
        '<button type="button" class="tl-chip' + (tlFilter === 'photo' ? ' is-active' : '') +
          '" data-cal-action="tl-filter" data-filter="photo">含照片</button>' +
        topTags.map(function (tag) {
          var key = 'tag:' + tag;
          return '<button type="button" class="tl-chip' + (tlFilter === key ? ' is-active' : '') +
            '" data-cal-action="tl-filter" data-filter="' + U.escapeHtml(key) + '">' +
            U.escapeHtml(tag) + '</button>';
        }).join('') +
      '</div>';

    if (!filtered.length) {
      return filterBar +
        '<div class="card tl-empty">当前筛选条件下还没有回忆记录<br>去「记录」页写下今天的故事吧</div>';
    }

    var cards = filtered.map(function (item) {
      var rec = item.data;
      var d = U.parseDate(item.date);
      var avg = Mood.dailyAverage(rec.mood);
      var pct = Task.completion(rec.tasks);
      var tags = collectTags(rec);
      var text = rec.diary.content.trim();
      if (!text) {
        var reasons = C.MOOD_PERIODS.map(function (p) {
          return rec.mood[p.key] && rec.mood[p.key].reason ? p.label + '：' + rec.mood[p.key].reason.trim() : '';
        }).filter(Boolean);
        text = reasons.length ? reasons.join('  ') : '记录了心情与今日任务。';
      }

      var photosHtml = rec.diary.photos.length
        ? '<div class="tl-photos">' + rec.diary.photos.map(function (id) {
            return '<div class="tl-thumb"><img data-photo-id="' + U.escapeHtml(id) + '" alt="回忆照片"></div>';
          }).join('') + '</div>'
        : '';

      return '<article class="card tl-card" data-cal-action="open-date" data-date="' + item.date + '" role="button" tabindex="0">' +
        '<div class="tl-date-col">' +
          '<span class="tl-day">' + pad2(d.getDate()) + '</span>' +
          '<span class="tl-ym">' + d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '</span>' +
          '<span class="tl-week">周' + C.WEEK_SHORT[d.getDay()] + '</span>' +
        '</div>' +
        '<div class="tl-body">' +
          '<div class="tl-meta">' +
            (avg !== null ? '<span class="cal-pill">心情 ' + avg + ' 分</span>' : '') +
            (pct !== null ? '<span class="cal-pill is-soft">任务 ' + pct + '%</span>' : '') +
            tags.slice(0, 4).map(function (t) {
              return '<span class="cal-pill is-soft">' + U.escapeHtml(t) + '</span>';
            }).join('') +
          '</div>' +
          '<p class="tl-excerpt">' + U.escapeHtml(text) + '</p>' +
          photosHtml +
        '</div>' +
      '</article>';
    }).join('');

    return filterBar + '<div class="tl-list">' + cards + '</div>';
  }

  /* ---------- 渲染与交互 ---------- */

  function render() {
    if (!root) {
      return;
    }
    var allRecords = Storage.getAllRecords();
    var html =
      '<div class="cal-toolbar">' +
        '<h2 class="cal-heading">时光日历</h2>' +
        '<div class="cal-sub-tabs">' +
          '<button type="button" class="cal-sub-btn' + (subMode === 'month' ? ' is-active' : '') +
            '" data-cal-action="sub-mode" data-mode="month">月历视图</button>' +
          '<button type="button" class="cal-sub-btn' + (subMode === 'timeline' ? ' is-active' : '') +
            '" data-cal-action="sub-mode" data-mode="timeline">回忆长廊</button>' +
        '</div>' +
      '</div>' +
      buildMemoryEcho(allRecords) +
      (subMode === 'month' ? buildMonthView() : buildTimelineView(allRecords));

    root.innerHTML = html;
    hydratePhotos(root);
  }

  function handleClick(e) {
    var el = e.target.closest('[data-cal-action]');
    if (!el) {
      return;
    }
    var action = el.dataset.calAction;
    if (action === 'sub-mode') {
      subMode = el.dataset.mode === 'timeline' ? 'timeline' : 'month';
      render();
    } else if (action === 'prev-month') {
      viewMonth--;
      if (viewMonth < 0) {
        viewMonth = 11;
        viewYear--;
      }
      render();
    } else if (action === 'next-month') {
      var now = new Date();
      if (viewYear < now.getFullYear() || (viewYear === now.getFullYear() && viewMonth < now.getMonth())) {
        viewMonth++;
        if (viewMonth > 11) {
          viewMonth = 0;
          viewYear++;
        }
        render();
      }
    } else if (action === 'this-month') {
      var d = new Date();
      viewYear = d.getFullYear();
      viewMonth = d.getMonth();
      selectedDate = U.todayStr();
      render();
    } else if (action === 'select-date') {
      selectedDate = el.dataset.date;
      root.querySelectorAll('.cal-cell.is-selected').forEach(function (c) {
        c.classList.remove('is-selected');
      });
      el.classList.add('is-selected');
      var preview = root.querySelector('[data-role="cal-preview"]');
      if (preview) {
        preview.innerHTML = buildPreviewHtml(selectedDate);
        hydratePhotos(preview);
      }
    } else if (action === 'open-date') {
      var dateStr = el.dataset.date;
      if (global.Diary.Router) {
        global.Diary.Router.switchTab('record');
      }
      if (global.Diary.RecordView) {
        global.Diary.RecordView.loadDate(dateStr);
      }
    } else if (action === 'tl-filter') {
      tlFilter = el.dataset.filter || 'all';
      render();
    }
  }

  function handleKeydown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      var card = e.target.closest('.tl-card[data-cal-action="open-date"]');
      if (card) {
        e.preventDefault();
        card.click();
      }
    }
  }

  function refresh() {
    if (!selectedDate) {
      selectedDate = U.todayStr();
    }
    render();
  }

  function init() {
    root = document.getElementById('calendar-view');
    if (!root) {
      return;
    }
    selectedDate = U.todayStr();
    var now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    root.addEventListener('click', handleClick);
    root.addEventListener('keydown', handleKeydown);
    render();
  }

  global.Diary.CalendarView = {
    init: init,
    refresh: refresh
  };
})(window);
