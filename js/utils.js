/* 通用工具：日期、ID、防抖、格式化，全部纯函数，各模块复用 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  /* Date -> 'YYYY-MM-DD'（本地时区，不使用 toISOString 避免 UTC 偏移） */
  function toDateStr(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  /* 'YYYY-MM-DD' -> 本地午夜 Date */
  function parseDate(str) {
    var parts = str.split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function todayStr() {
    return toDateStr(new Date());
  }

  /* 日期字符串加减天数，返回新字符串 */
  function addDays(str, delta) {
    var d = parseDate(str);
    d.setDate(d.getDate() + delta);
    return toDateStr(d);
  }

  /* 区间内天数差（含两端需调用方 +1） */
  function diffDays(startStr, endStr) {
    var MS_PER_DAY = 86400000;
    return Math.round((parseDate(endStr) - parseDate(startStr)) / MS_PER_DAY);
  }

  /* 生成闭区间内的全部日期字符串数组 */
  function enumerateDates(startStr, endStr) {
    var total = diffDays(startStr, endStr) + 1;
    var result = [];
    for (var i = 0; i < total; i++) {
      result.push(addDays(startStr, i));
    }
    return result;
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  /* 保留 1 位小数 */
  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  /* 任务/元素唯一 ID：时间戳 + 随机串 */
  function createId() {
    return 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var ctx = this;
      var args = arguments;
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(function () {
        timer = null;
        fn.apply(ctx, args);
      }, wait);
    };
  }

  /* 渲染前转义，防止输入内容破坏 HTML */
  function escapeHtml(str) {
    var ENTITIES = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return String(str).replace(/[&<>"']/g, function (ch) {
      return ENTITIES[ch];
    });
  }

  function nowIso() {
    return new Date().toISOString();
  }

  global.Diary.Utils = {
    pad2: pad2,
    toDateStr: toDateStr,
    parseDate: parseDate,
    todayStr: todayStr,
    addDays: addDays,
    diffDays: diffDays,
    enumerateDates: enumerateDates,
    clamp: clamp,
    round1: round1,
    createId: createId,
    debounce: debounce,
    escapeHtml: escapeHtml,
    nowIso: nowIso
  };
})(window);
