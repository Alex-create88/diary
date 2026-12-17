/* 搜索服务：跨日记正文、心情原因、任务标题做关键词检索，
   结果关键词高亮、点击跳转对应日期；面板 DOM 与事件自管理。 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;
  var Storage = global.Diary.Storage;

  var panelWrap = null;
  var searchTimer = null;
  var SNIPPET_PAD = 12;

  /* 转义正则特殊字符，避免关键词被当成正则 */
  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /* 安全高亮：按原始文本切分，非匹配段转义、匹配段包 mark */
  function highlightHtml(text, keyword) {
    var lower = text.toLowerCase();
    var key = keyword.toLowerCase();
    var out = [];
    var cursor = 0;
    var idx;
    while ((idx = lower.indexOf(key, cursor)) !== -1) {
      out.push(U.escapeHtml(text.slice(cursor, idx)));
      out.push('<mark>' + U.escapeHtml(text.slice(idx, idx + keyword.length)) + '</mark>');
      cursor = idx + keyword.length;
    }
    out.push(U.escapeHtml(text.slice(cursor)));
    return out.join('');
  }

  /* 截取关键词上下文片段再高亮 */
  function snippetHtml(text, keyword) {
    var lower = text.toLowerCase();
    var pos = lower.indexOf(keyword.toLowerCase());
    if (pos === -1) {
      return highlightHtml(text, keyword);
    }
    var start = Math.max(0, pos - SNIPPET_PAD);
    var end = Math.min(text.length, pos + keyword.length + SNIPPET_PAD);
    var prefix = start > 0 ? '…' : '';
    var suffix = end < text.length ? '…' : '';
    return prefix + highlightHtml(text.slice(start, end), keyword) + suffix;
  }

  /* 收集单条记录内所有命中：{ type, text } */
  function findHits(data, keyword) {
    var hits = [];

    if (data.diary && data.diary.content &&
        data.diary.content.toLowerCase().indexOf(keyword.toLowerCase()) !== -1) {
      hits.push({ type: '日记', text: data.diary.content });
    }

    C.MOOD_PERIODS.forEach(function (period) {
      var entry = data.mood && data.mood[period.key];
      if (entry && entry.reason &&
          entry.reason.toLowerCase().indexOf(keyword.toLowerCase()) !== -1) {
        hits.push({ type: period.label, text: entry.reason });
      }
    });

    if (Array.isArray(data.tasks)) {
      data.tasks.forEach(function (task) {
        if (task.title &&
            task.title.toLowerCase().indexOf(keyword.toLowerCase()) !== -1) {
          hits.push({ type: '任务', text: task.title });
        }
      });
    }

    return hits;
  }

  /* 检索全部记录，返回按日期分组的结果 */
  function search(keyword) {
    var key = String(keyword).trim();
    if (!key) {
      return [];
    }
    return Storage.getAllRecords().map(function (item) {
      return { date: item.date, hits: findHits(item.data, key) };
    }).filter(function (item) {
      return item.hits.length > 0;
    });
  }

  function resultHtml(item, keyword) {
    var hits = item.hits.map(function (hit) {
      return '<div class="search-hit">' +
        '<span class="search-hit-type">' + hit.type + '</span>' +
        '<span class="search-hit-text">' + snippetHtml(hit.text, keyword) + '</span>' +
      '</div>';
    }).join('');

    return '<button type="button" class="search-item" data-action="jump-date" data-date="' +
      item.date + '">' +
      '<span class="search-item-date">' + item.date + '</span>' + hits +
    '</button>';
  }

  function renderResults(keyword) {
    var listEl = panelWrap.querySelector('[data-role="search-list"]');
    var emptyEl = panelWrap.querySelector('[data-role="search-empty"]');
    var results = search(keyword);

    if (!String(keyword).trim()) {
      listEl.innerHTML = '';
      emptyEl.textContent = '输入关键词开始搜索';
      return;
    }
    if (!results.length) {
      listEl.innerHTML = '';
      emptyEl.textContent = '没有找到包含「' + keyword + '」的记录';
      return;
    }
    emptyEl.textContent = '';
    listEl.innerHTML = results.map(function (item) {
      return resultHtml(item, keyword);
    }).join('');
  }

  function buildPanel() {
    var html =
      '<div class="search-overlay" data-search-close></div>' +
      '<div class="search-panel" role="dialog" aria-modal="true" aria-label="搜索">' +
        '<div class="search-panel-head">' +
          '<span class="search-panel-title">搜索</span>' +
          '<button class="search-x" type="button" data-search-close aria-label="关闭">×</button>' +
        '</div>' +
        '<input type="search" class="search-input" data-role="search-input" ' +
          'placeholder="搜索日记、原因、任务" autocomplete="off">' +
        '<p class="search-empty" data-role="search-empty">输入关键词开始搜索</p>' +
        '<div class="search-list" data-role="search-list"></div>' +
      '</div>';

    panelWrap = document.createElement('div');
    panelWrap.className = 'search-wrap';
    panelWrap.innerHTML = html;
    document.body.appendChild(panelWrap);

    var inputEl = panelWrap.querySelector('[data-role="search-input"]');
    inputEl.addEventListener('input', function () {
      if (searchTimer) {
        clearTimeout(searchTimer);
      }
      var keyword = inputEl.value;
      searchTimer = setTimeout(function () {
        renderResults(keyword);
      }, 180);
    });

    panelWrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-search-close]')) {
        closePanel();
        return;
      }
      var item = e.target.closest('[data-action="jump-date"]');
      if (item) {
        global.Diary.Router.switchTab('record');
        global.Diary.RecordView.loadDate(item.dataset.date);
        closePanel();
      }
    });
  }

  function openPanel() {
    if (panelWrap) {
      panelWrap.classList.add('is-open');
      var inputEl = panelWrap.querySelector('[data-role="search-input"]');
      inputEl.value = '';
      panelWrap.querySelector('[data-role="search-list"]').innerHTML = '';
      panelWrap.querySelector('[data-role="search-empty"]').textContent = '输入关键词开始搜索';
      setTimeout(function () { inputEl.focus(); }, 60);
    }
  }

  function closePanel() {
    if (panelWrap) {
      panelWrap.classList.remove('is-open');
    }
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-action="open-search"]')) {
      openPanel();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closePanel();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (panelWrap && panelWrap.classList.contains('is-open')) {
        closePanel();
      } else {
        openPanel();
      }
    }
  });

  function initPanel() {
    if (!document.body) {
      return;
    }
    buildPanel();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPanel);
  } else {
    initPanel();
  }

  global.Diary.SearchService = {
    openPanel: openPanel,
    closePanel: closePanel
  };
})(window);
