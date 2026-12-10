/* 心情服务：时段写入/清除与日均值计算，纯数据操作，不涉及 DOM */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;

  function makeEntry(score, tags, reason) {
    return {
      score: score,
      tags: tags || [],
      reason: reason || ''
    };
  }

  function setPeriod(mood, periodKey, entry) {
    mood[periodKey] = entry;
  }

  function clearPeriod(mood, periodKey) {
    mood[periodKey] = null;
  }

  /* 日心情均值：已记录时段分值的算术平均；全部留空返回 null */
  function dailyAverage(mood) {
    var scores = C.MOOD_PERIODS
      .map(function (period) {
        return mood[period.key] ? mood[period.key].score : null;
      })
      .filter(function (score) {
        return score !== null;
      });

    if (!scores.length) {
      return null;
    }
    var sum = scores.reduce(function (acc, score) {
      return acc + score;
    }, 0);
    return U.round1(sum / scores.length);
  }

  global.Diary.MoodService = {
    makeEntry: makeEntry,
    setPeriod: setPeriod,
    clearPeriod: clearPeriod,
    dailyAverage: dailyAverage
  };
})(window);
