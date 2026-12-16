/* 全局常量：键名、权重、上限、时段定义集中管理，禁止在业务代码中硬编码 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};

  global.Diary.Constants = {
    /* localStorage 键 */
    KEY_META: 'diary:meta',
    KEY_RECORD_PREFIX: 'diary:record:',
    KEY_THEME: 'diary:theme',

    /* 默认主题：对应主题预设 id 与默认色相（薰衣草淡紫 268） */
    DEFAULT_THEME: 'lavender',
    DEFAULT_THEME_HUE: 268,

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

    /* 未记录心情时的引导文案，集中管理避免在视图里硬编码 */
    CHEER_HINT: '拖动滑块，记录此刻',

    /* 日记书写区的情感化占位提示 */
    DIARY_PLACEHOLDER: '写点什么吧，哪怕只是一句',

    /* 心情鼓励语：按分值区间(min~max)分组，记录对应心情时随机展示一句；
       文案集中于此，便于后续增删改，业务代码不写死任何句子 */
    MOOD_CHEERS: [
      {
        min: 1, max: 3, /* 低落：以陪伴、安慰、允许脆弱为主 */
        messages: [
          '辛苦啦，给自己一个拥抱',
          '难过没关系，我陪着你',
          '今天的你已经很努力了',
          '允许自己慢下来休息',
          '坏情绪会慢慢过去的',
          '你不必时刻都坚强',
          '累了就歇一歇，天不会塌',
          '我懂你的不容易',
          '想哭就哭，我替你守着',
          '抱抱你，一切都会好的',
          '黑夜再长也会有光'
        ]
      },
      {
        min: 4, max: 6, /* 平淡：温和打气，稳住节奏 */
        messages: [
          '平平淡淡也很珍贵',
          '稳住，你已经做得很好',
          '慢慢来，一切都来得及',
          '保持节奏，继续向前',
          '今天也要好好照顾自己',
          '不慌不忙，自有力量',
          '普通的一天也值得记录',
          '深呼吸，你走得很稳',
          '安安静静也是种力量',
          '不急，好事正在路上',
          '把今天好好过就很棒'
        ]
      },
      {
        min: 7, max: 8, /* 不错：肯定与欣赏 */
        messages: [
          '看来今天心情不错呀',
          '你笑起来一定很好看',
          '好心情是最好的滤镜',
          '继续保持这份美好吧',
          '你值得所有的开心',
          '这份状态真为你高兴',
          '今天的你看起来在发光',
          '快乐是你应得的礼物',
          '你认真生活的样子真美',
          '愿这份好心情久一点',
          '嘴角上扬的你超可爱'
        ]
      },
      {
        min: 9, max: 10, /* 很棒：热情赞美 */
        messages: [
          '太棒了，真为你骄傲',
          '你闪闪发光的样子真迷人',
          '今天的你超厉害',
          '愿快乐一直围绕着你',
          '你就是自己的小太阳',
          '能量满满的你最耀眼',
          '哇，你今天简直太棒啦',
          '全世界的花都为你开',
          '你值得最热烈的掌声',
          '你努力的样子光芒万丈',
          '请继续闪闪发光吧'
        ]
      }
    ],

    /* 标签鼓励语的高分起点：达到该分走 high 档，否则走 low 档 */
    TAG_CHEER_HIGH_MIN: 6,

    /* 标签专属鼓励语：键为内置标签，每个标签按分数高低(low/high)分组；
       选中对应标签时优先使用，自定义标签无配置则回退 MOOD_CHEERS 通用档 */
    TAG_CHEERS: {
      '开心': {
        low: [
          '哪怕一点小开心也值得珍惜',
          '能找到开心的理由，你很棒',
          '微光也是光，继续收集吧'
        ],
        high: [
          '开心的你，连空气都变甜了',
          '请把这份快乐好好收藏',
          '你值得这么多开心'
        ]
      },
      '平静': {
        low: [
          '平静地扛着，本身就很勇敢',
          '允许自己慢慢来，不着急',
          '安安静静，也在好好生活'
        ],
        high: [
          '内心安稳的你，温柔又有力量',
          '这份从容，是岁月给的礼物',
          '不慌不忙，你已经很厉害了'
        ]
      },
      '焦虑': {
        low: [
          '焦虑会过去，先深呼吸一下',
          '别怕，我陪你一起面对',
          '把担心放下，你已经尽力了'
        ],
        high: [
          '有点紧张也没关系，你可以的',
          '相信自己，你准备得很好',
          '焦虑是因为在乎，你已经很棒'
        ]
      },
      '疲惫': {
        low: [
          '累了就好好休息，别硬撑',
          '辛苦啦，给自己放个小假',
          '身体最重要，先睡个好觉'
        ],
        high: [
          '充实的累，说明你没白过',
          '忙完这阵，记得犒劳自己',
          '努力的你，值得好好被疼爱'
        ]
      }
    },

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

    SAVE_DEBOUNCE_MS: 500,

    /* 数据备份：备份文件标识与格式版本，导入时据此校验与迁移 */
    BACKUP_APP: 'mood-diary',
    BACKUP_FORMAT_VERSION: 1,
    BACKUP_FILE_PREFIX: 'diary-backup',

    /* 清理旧记录：默认保留天数，面板可调整 */
    CLEANUP_DEFAULT_KEEP: 90,
    CLEANUP_MIN_KEEP: 7
  };
})(window);
