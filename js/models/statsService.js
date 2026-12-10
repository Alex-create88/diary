/* 统计服务：区间校验、有效记录判定、连续天数与区间汇总，纯数据操作 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;
  var Storage = global.Diary.Storage;
  var Mood = global.Diary.MoodService;
  var Task = global.Diary.TaskService;

  function validateRange(startStr, endStr) {
    var today = U.todayStr();
    if (U.parseDate(endStr) > U.parseDate(today)) {
      return { ok: false, message: '结束日期不能晚于今天' };
    }
    if (U.parseDate(startStr) > U.parseDate(endStr)) {
      return { ok: false, message: '起始日期不能晚于结束日期' };
    }
    if (U.diffDays(startStr, endStr) + 1 > C.LIMIT_RANGE_DAYS) {
      return { ok: false, message: '区间最长 ' + C.LIMIT_RANGE_DAYS + ' 天' };
    }
    return { ok: true };
  }

  function isEffective(record) {
    return Mood.dailyAverage(record.mood) !== null ||
      record.tasks.length > 0 ||
      record.diary.content.trim() !== '';
  }

  /* 记录完整度：心情/任务/正文各占 1 级，用于热力图着色 */
  function completenessLevel(record) {
    var level = 0;
    if (Mood.dailyAverage(record.mood) !== null) {
      level++;
    }
    if (record.tasks.length) {
      level++;
    }
    if (record.diary.content.trim()) {
      level++;
    }
    return level;
  }

  function calcStreak(recordsMap) {
    var d = U.todayStr();
    if (!recordsMap[d] || !isEffective(recordsMap[d])) {
      d = U.addDays(d, -1);
    }
    var streak = 0;
    while (recordsMap[d] && isEffective(recordsMap[d])) {
      streak++;
      d = U.addDays(d, -1);
    }
    return streak;
  }

  function average(items, key) {
    if (!items.length) {
      return null;
    }
    var sum = items.reduce(function (acc, item) {
      return acc + item[key];
    }, 0);
    return U.round1(sum / items.length);
  }

  function buildRange(startStr, endStr) {
    var recordsMap = Storage.readRecordsInRange(startStr, endStr);
    var daily = U.enumerateDates(startStr, endStr).map(function (d) {
      var rec = recordsMap[d];
      return {
        date: d,
        moodAvg: rec ? Mood.dailyAverage(rec.mood) : null,
        completion: rec ? Task.completion(rec.tasks) : null,
        level: rec ? completenessLevel(rec) : 0,
        effective: rec ? isEffective(rec) : false
      };
    });

    return {
      avgMood: average(
        daily.filter(function (x) { return x.moodAvg !== null; }),
        'moodAvg'
      ),
      avgCompletion: average(
        daily.filter(function (x) { return x.completion !== null; }),
        'completion'
      ),
      recordDays: daily.filter(function (x) {
        return x.effective;
      }).length,
      streak: calcStreak(recordsMap),
      daily: daily
    };
  }

  global.Diary.StatsService = {
    validateRange: validateRange,
    buildRange: buildRange
  };
})(window);
