/* 任务服务：任务增删改与加权完成度计算，纯数据操作，不涉及 DOM */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;

  function addTask(tasks, title, weight) {
    var task = {
      id: U.createId(),
      title: String(title).trim(),
      weight: weight,
      done: false,
      createdAt: U.nowIso(),
      sortOrder: tasks.length
    };
    tasks.push(task);
    return task;
  }

  function findTask(tasks, id) {
    return tasks.find(function (task) {
      return task.id === id;
    });
  }

  function removeTask(tasks, id) {
    var index = tasks.findIndex(function (task) {
      return task.id === id;
    });
    if (index !== -1) {
      tasks.splice(index, 1);
    }
  }

  function toggleTask(tasks, id) {
    var task = findTask(tasks, id);
    if (task) {
      task.done = !task.done;
    }
  }

  function setWeight(tasks, id, weight) {
    var task = findTask(tasks, id);
    if (task) {
      task.weight = weight;
    }
  }

  function setTitle(tasks, id, title) {
    var task = findTask(tasks, id);
    if (task) {
      task.title = String(title).trim();
    }
  }

  function totalWeight(tasks) {
    return tasks.reduce(function (sum, task) {
      return sum + task.weight;
    }, 0);
  }

  /* 加权完成度：已完成权重和 / 全部权重和 × 100；无任务返回 null */
  function completion(tasks) {
    if (!tasks.length) {
      return null;
    }
    var doneWeight = tasks
      .filter(function (task) {
        return task.done;
      })
      .reduce(function (sum, task) {
        return sum + task.weight;
      }, 0);
    return U.round1((doneWeight / totalWeight(tasks)) * 100);
  }

  /* 权重 -> CSS 类名，颜色只存在于样式表 */
  function weightClass(weight) {
    var level = C.WEIGHT_LEVELS.find(function (item) {
      return item.value === weight;
    });
    return level ? level.cssClass : '';
  }

  global.Diary.TaskService = {
    addTask: addTask,
    removeTask: removeTask,
    toggleTask: toggleTask,
    setWeight: setWeight,
    setTitle: setTitle,
    completion: completion,
    weightClass: weightClass
  };
})(window);
