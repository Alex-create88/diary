/* 统计服务：区间校验、有效记录判定、连续天数、时段节律、标签情绪均分与个人洞察 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;
  var Storage = global.Diary.Storage;
  var Mood = global.Diary.MoodService;
  var Task = global.Diary.TaskService;

  var WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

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
    var photos = record.diary && Array.isArray(record.diary.photos) ? record.diary.photos : [];
    return Mood.dailyAverage(record.mood) !== null ||
      record.tasks.length > 0 ||
      record.diary.content.trim() !== '' ||
      photos.length > 0;
  }

  /* 记录完整度：心情/任务/正文(或照片)各占 1 级，用于热力图着色 */
  function completenessLevel(record) {
    var level = 0;
    var photos = record.diary && Array.isArray(record.diary.photos) ? record.diary.photos : [];
    if (Mood.dailyAverage(record.mood) !== null) {
      level++;
    }
    if (record.tasks.length) {
      level++;
    }
    if (record.diary.content.trim() || photos.length) {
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

  function buildInsights(dates, recordsMap, daily) {
    var periodStats = {};
    C.MOOD_PERIODS.forEach(function (p) {
      periodStats[p.key] = { key: p.key, label: p.label, sum: 0, count: 0 };
    });

    var tagMap = {};
    var weekdayMap = {};
    var totalWords = 0;
    var photoCount = 0;

    dates.forEach(function (d) {
      var rec = recordsMap[d];
      if (!rec) {
        return;
      }
      if (rec.diary && typeof rec.diary.content === 'string') {
        totalWords += rec.diary.content.trim().length;
      }
      if (rec.diary && Array.isArray(rec.diary.photos)) {
        photoCount += rec.diary.photos.length;
      }

      C.MOOD_PERIODS.forEach(function (p) {
        var entry = rec.mood && rec.mood[p.key];
        if (!entry || typeof entry.score !== 'number') {
          return;
        }
        periodStats[p.key].sum += entry.score;
        periodStats[p.key].count++;
        if (Array.isArray(entry.tags)) {
          entry.tags.forEach(function (tag) {
            if (!tagMap[tag]) {
              tagMap[tag] = { tag: tag, count: 0, scoreSum: 0 };
            }
            tagMap[tag].count++;
            tagMap[tag].scoreSum += entry.score;
          });
        }
      });

      var dayAvg = Mood.dailyAverage(rec.mood);
      if (dayAvg !== null) {
        var wd = U.parseDate(d).getDay();
        if (!weekdayMap[wd]) {
          weekdayMap[wd] = { day: wd, sum: 0, count: 0 };
        }
        weekdayMap[wd].sum += dayAvg;
        weekdayMap[wd].count++;
      }
    });

    var periodAvgs = C.MOOD_PERIODS.map(function (p) {
      var st = periodStats[p.key];
      return {
        key: p.key,
        label: p.label,
        avg: st.count ? U.round1(st.sum / st.count) : null,
        count: st.count
      };
    });

    var topTags = Object.keys(tagMap).map(function (k) {
      var item = tagMap[k];
      return {
        tag: item.tag,
        count: item.count,
        avgMood: U.round1(item.scoreSum / item.count)
      };
    }).sort(function (a, b) {
      return b.count - a.count || b.avgMood - a.avgMood;
    }).slice(0, 6);

    /* 最明朗的星期几 */
    var bestWeekday = null;
    Object.keys(weekdayMap).forEach(function (wd) {
      var item = weekdayMap[wd];
      var avg = U.round1(item.sum / item.count);
      if (!bestWeekday || avg > bestWeekday.avg) {
        bestWeekday = { label: WEEK_NAMES[item.day], avg: avg };
      }
    });

    /* 心情 × 任务完成度关联洞察 */
    var highDone = daily.filter(function (x) { return x.moodAvg !== null && x.completion !== null && x.completion >= 70; });
    var lowDone = daily.filter(function (x) { return x.moodAvg !== null && x.completion !== null && x.completion < 70; });
    var highMood = average(highDone, 'moodAvg');
    var lowMood = average(lowDone, 'moodAvg');
    var correlationText = '';
    if (highMood !== null && lowMood !== null) {
      var diff = U.round1(highMood - lowMood);
      if (diff >= 0.4) {
        correlationText = '当任务完成度达到 70% 以上时，你的平均心情高出 ' + diff + ' 分（' + highMood + ' vs ' + lowMood + '）';
      } else if (diff <= -0.4) {
        correlationText = '高负荷完成任务的日子心情略低（' + highMood + ' vs ' + lowMood + '），记得给自己留一点松弛留白';
      } else {
        correlationText = '你的情绪状态非常稳定，不受任务完成度大幅波动影响（均在 ' + highMood + ' 分附近）';
      }
    }

    return {
      periodAvgs: periodAvgs,
      topTags: topTags,
      totalWords: totalWords,
      photoCount: photoCount,
      bestWeekday: bestWeekday,
      correlationText: correlationText
    };
  }

  function buildRange(startStr, endStr) {
    var dates = U.enumerateDates(startStr, endStr);
    var recordsMap = Storage.readRecordsInRange(startStr, endStr);
    var daily = dates.map(function (d) {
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
      daily: daily,
      insights: buildInsights(dates, recordsMap, daily)
    };
  }

  global.Diary.StatsService = {
    validateRange: validateRange,
    buildRange: buildRange
  };
})(window);
