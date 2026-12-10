/* 全局常量：键名、权重、上限、时段定义集中管理，禁止在业务代码中硬编码 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};

  global.Diary.Constants = {
    /* localStorage 键 */
    KEY_META: 'diary:meta',
    KEY_RECORD_PREFIX: 'diary:record:',

    SCHEMA_VERSION: 1,

    /* 首次使用时的预置标签，用户可删改 */
    DEFAULT_TAGS: ['开心', '平静', '焦虑', '疲惫'],

    /* 心情时段，顺序即渲染顺序 */
    MOOD_PERIODS: [
      { key: 'morning', label: '早上' },
      { key: 'noon', label: '中午' },
      { key: 'evening', label: '晚上' }
    ],

    MOOD_MIN: 1,
    MOOD_MAX: 10,

    /* 任务重要性：value 即权重；配色通过 CSS 类 weight-* 处理，JS 不存颜色值 */
    WEIGHT_LEVELS: [
      { value: 3, label: '高', cssClass: 'weight-high' },
      { value: 2, label: '中', cssClass: 'weight-mid' },
      { value: 1, label: '低', cssClass: 'weight-low' }
    ],
    DEFAULT_WEIGHT: 2,

    /* 字数与数量上限 */
    LIMIT_DIARY: 5000,
    LIMIT_REASON: 200,
    LIMIT_TASK_TITLE: 50,
    LIMIT_TAG_NAME: 8,
    LIMIT_TAG_TOTAL: 30,
    LIMIT_RANGE_DAYS: 365,

    SAVE_DEBOUNCE_MS: 500
  };
})(window);
