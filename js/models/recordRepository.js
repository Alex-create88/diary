/* 记录仓库：每日记录的空模板工厂与 CRUD 包装，自动兼容补全扩展字段（如照片列表） */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var Storage = global.Diary.Storage;

  function createEmptyRecord(dateStr) {
    return {
      date: dateStr,
      diary: { content: '', updatedAt: null, photos: [] },
      mood: { morning: null, noon: null, evening: null },
      tasks: []
    };
  }

  function normalize(record, dateStr) {
    if (!record || typeof record !== 'object') {
      return createEmptyRecord(dateStr);
    }
    record.date = record.date || dateStr;
    if (!record.diary || typeof record.diary !== 'object') {
      record.diary = { content: '', updatedAt: null, photos: [] };
    }
    if (typeof record.diary.content !== 'string') {
      record.diary.content = '';
    }
    if (!Array.isArray(record.diary.photos)) {
      record.diary.photos = [];
    }
    if (!record.mood || typeof record.mood !== 'object') {
      record.mood = { morning: null, noon: null, evening: null };
    }
    if (!Array.isArray(record.tasks)) {
      record.tasks = [];
    }
    return record;
  }

  /* 取当日记录；从未保存时返回空模板但不落盘，首次变更时才写入 */
  function getRecord(dateStr) {
    return normalize(Storage.readRawRecord(dateStr), dateStr);
  }

  function persist(dateStr, record) {
    return Storage.writeRecord(dateStr, record);
  }

  global.Diary.RecordRepository = {
    createEmptyRecord: createEmptyRecord,
    normalize: normalize,
    getRecord: getRecord,
    persist: persist
  };
})(window);
