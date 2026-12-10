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

  /* 返回分值所在的鼓励区间下标；分值不在任何区间时返回 -1 */
  function tierIndexOf(score) {
    for (var i = 0; i < C.MOOD_CHEERS.length; i++) {
      var tier = C.MOOD_CHEERS[i];
      if (score >= tier.min && score <= tier.max) {
        return i;
      }
    }
    return -1;
  }

  /* 按分值从对应区间随机取一句通用鼓励语；无匹配区间返回空串 */
  function cheerFor(score) {
    var index = tierIndexOf(score);
    if (index === -1) {
      return '';
    }
    var messages = C.MOOD_CHEERS[index].messages;
    return messages[Math.floor(Math.random() * messages.length)];
  }

  /* 返回选中标签里第一个拥有专属鼓励语配置的标签；没有则返回 null */
  function firstMappedTag(tags) {
    var list = tags || [];
    for (var i = 0; i < list.length; i++) {
      if (Object.prototype.hasOwnProperty.call(C.TAG_CHEERS, list[i])) {
        return list[i];
      }
    }
    return null;
  }

  /* 分数 -> 标签鼓励语档位：达到高分为 high，否则 low */
  function cheerBand(score) {
    return score >= C.TAG_CHEER_HIGH_MIN ? 'high' : 'low';
  }

  /* 鼓励语状态键：标签+档位 或 通用档位，供视图判断是否需要换句 */
  function cheerKeyOf(entry) {
    if (!entry) {
      return 'empty';
    }
    var tag = firstMappedTag(entry.tags);
    return tag ? tag + '-' + cheerBand(entry.score)
      : 'generic-' + tierIndexOf(entry.score);
  }

  /* 结合标签与分数取鼓励语：优先标签专属，无标签或自定义标签回退通用分数档 */
  function cheerForEntry(entry) {
    if (!entry) {
      return '';
    }
    var tag = firstMappedTag(entry.tags);
    if (tag) {
      var pool = C.TAG_CHEERS[tag][cheerBand(entry.score)];
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return cheerFor(entry.score);
  }

  global.Diary.MoodService = {
    makeEntry: makeEntry,
    setPeriod: setPeriod,
    clearPeriod: clearPeriod,
    dailyAverage: dailyAverage,
    tierIndexOf: tierIndexOf,
    cheerFor: cheerFor,
    cheerKeyOf: cheerKeyOf,
    cheerForEntry: cheerForEntry
  };
})(window);
