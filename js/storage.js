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

  function notify(msg, type) {
    if (global.Diary.Toast && typeof global.Diary.Toast.show === 'function') {
      global.Diary.Toast.show(msg, type || 'warn');
    } else {
      alert(msg);
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('写入本地数据失败：' + key, e);
      if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
        notify('本地存储空间不足，请清理部分旧记录', 'warn');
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

  /* 数据迁移：按版本号逐步升级旧结构，返回是否发生变更。
     未来字段调整在此追加，例如 if (from < 2) { …; changed = true; } */
  function migrate(meta) {
    var changed = false;
    var from = meta.version || 0;
    if (from !== C.SCHEMA_VERSION) {
      meta.version = C.SCHEMA_VERSION;
      changed = true;
    }
    return changed;
  }

  function readMeta() {
    var meta = readJson(C.KEY_META, null);
    if (!meta) {
      meta = createDefaultMeta();
      writeJson(C.KEY_META, meta);
      return meta;
    }
    if (migrate(meta)) {
      writeMeta(meta);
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

  /* 枚举全部已保存记录的日期：遍历 localStorage，按前缀过滤，业务不直接碰存储 */
  function listRecordDates() {
    var prefix = C.KEY_RECORD_PREFIX;
    var dates = [];
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (key && key.indexOf(prefix) === 0) {
        dates.push(key.slice(prefix.length));
      }
    }
    return dates.sort();
  }

  /* 导出用：返回全部记录（含日期），按日期升序 */
  function getAllRecords() {
    return listRecordDates().map(function (dateStr) {
      return { date: dateStr, data: readRawRecord(dateStr) };
    }).filter(function (item) {
      return item.data !== null;
    });
  }

  function removeRecord(dateStr) {
    try {
      localStorage.removeItem(recordKey(dateStr));
      return true;
    } catch (e) {
      console.error('删除记录失败：' + dateStr, e);
      return false;
    }
  }

  function bulkRemoveRecords(dates) {
    return dates.filter(removeRecord).length;
  }

  /* 标签新增：去重、长度与总量校验集中在此 */
  function addTag(name) {
    var meta = readMeta();
    var trimmed = String(name).trim();
    if (!trimmed || meta.customTags.indexOf(trimmed) !== -1) {
      return meta.customTags;
    }
    if (trimmed.length > C.LIMIT_TAG_NAME) {
      notify('标签最长 ' + C.LIMIT_TAG_NAME + ' 个字', 'warn');
      return meta.customTags;
    }
    if (meta.customTags.length >= C.LIMIT_TAG_TOTAL) {
      notify('标签最多 ' + C.LIMIT_TAG_TOTAL + ' 个', 'warn');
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
    listRecordDates: listRecordDates,
    getAllRecords: getAllRecords,
    removeRecord: removeRecord,
    bulkRemoveRecords: bulkRemoveRecords,
    addTag: addTag,
    removeTag: removeTag
  };
})(window);
