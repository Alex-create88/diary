/* 记录仓库：每日记录的空模板工厂与 CRUD 包装，视图只依赖本模块取数 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var Storage = global.Diary.Storage;

  function createEmptyRecord(dateStr) {
    return {
      date: dateStr,
      diary: { content: '', updatedAt: null },
      mood: { morning: null, noon: null, evening: null },
      tasks: []
    };
  }

  /* 取当日记录；从未保存时返回空模板但不落盘，首次变更时才写入 */
  function getRecord(dateStr) {
    return Storage.readRawRecord(dateStr) || createEmptyRecord(dateStr);
  }

  function persist(dateStr, record) {
    return Storage.writeRecord(dateStr, record);
  }

  global.Diary.RecordRepository = {
    createEmptyRecord: createEmptyRecord,
    getRecord: getRecord,
    persist: persist
  };
})(window);
