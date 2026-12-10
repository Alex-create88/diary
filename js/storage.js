/* 存储层：统一封装 localStorage 读写、元数据与标签管理，业务代码不直接碰 localStorage */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;

  function recordKey(dateStr) {
    return C.KEY_RECORD_PREFIX + dateStr;
  }

  /* 私有：JSON 安全读写，异常集中处理，避免各调用点重复 try/catch */
  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      console.error('读取本地数据失败：' + key, e);
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('写入本地数据失败：' + key, e);
      if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
        alert('本地存储空间不足，请清理部分旧记录。');
      }
      return false;
    }
  }

  function createDefaultMeta() {
    return {
      version: C.SCHEMA_VERSION,
      customTags: C.DEFAULT_TAGS.slice()
    };
  }

  function readMeta() {
    var meta = readJson(C.KEY_META, null);
    if (!meta) {
      meta = createDefaultMeta();
      writeJson(C.KEY_META, meta);
    }
    return meta;
  }

  function writeMeta(meta) {
    return writeJson(C.KEY_META, meta);
  }

  function readRawRecord(dateStr) {
    return readJson(recordKey(dateStr), null);
  }

  function writeRecord(dateStr, record) {
    return writeJson(recordKey(dateStr), record);
  }

  function readRecordsInRange(startStr, endStr) {
    var dates = global.Diary.Utils.enumerateDates(startStr, endStr);
    var map = {};
    dates.forEach(function (dateStr) {
      var record = readRawRecord(dateStr);
      if (record) {
        map[dateStr] = record;
      }
    });
    return map;
  }

  /* 标签新增：去重、长度与总量校验集中在此 */
  function addTag(name) {
    var meta = readMeta();
    var trimmed = String(name).trim();
    if (!trimmed || meta.customTags.indexOf(trimmed) !== -1) {
      return meta.customTags;
    }
    if (trimmed.length > C.LIMIT_TAG_NAME) {
      alert('标签最长 ' + C.LIMIT_TAG_NAME + ' 个字');
      return meta.customTags;
    }
    if (meta.customTags.length >= C.LIMIT_TAG_TOTAL) {
      alert('标签最多 ' + C.LIMIT_TAG_TOTAL + ' 个');
      return meta.customTags;
    }
    meta.customTags.push(trimmed);
    writeMeta(meta);
    return meta.customTags;
  }

  function removeTag(name) {
    var meta = readMeta();
    meta.customTags = meta.customTags.filter(function (t) {
      return t !== name;
    });
    writeMeta(meta);
    return meta.customTags;
  }

  global.Diary.Storage = {
    readMeta: readMeta,
    writeMeta: writeMeta,
    readRawRecord: readRawRecord,
    writeRecord: writeRecord,
    readRecordsInRange: readRecordsInRange,
    addTag: addTag,
    removeTag: removeTag
  };
})(window);
