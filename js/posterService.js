/* 今日日签海报服务：纯本地 2x Retina Canvas 绘制高清可下载手账卡片，
   自动联动当前 --theme-h 色相，提供三种刊物排版风格，兼容 http 与 file:// 离线使用 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;
  var Mood = global.Diary.MoodService;

  var WEEK_LABELS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  var wrap = null;
  var currentRecord = null;
  var currentStyle = 'mist';
  var cachedPhotoImg = null;
  var cachedPhotoId = null;

  function currentHue() {
    var val = getComputedStyle(document.documentElement).getPropertyValue('--theme-h').trim();
    var n = Number(val);
    return isFinite(n) ? n : (C.DEFAULT_THEME_HUE || 268);
  }

  function paletteOf(styleId, h) {
    if (styleId === 'obsidian') {
      return {
        bg1: 'hsl(' + h + ', 24%, 13%)',
        bg2: 'hsl(' + h + ', 20%, 8%)',
        glow: 'hsla(' + h + ', 55%, 56%, 0.28)',
        card: 'hsla(' + h + ', 20%, 17%, 0.86)',
        border: 'hsla(' + h + ', 36%, 76%, 0.2)',
        primary: 'hsl(' + h + ', 52%, 72%)',
        primarySoft: 'hsla(' + h + ', 50%, 68%, 0.18)',
        text: 'hsl(' + h + ', 18%, 93%)',
        sub: 'hsl(' + h + ', 14%, 68%)',
        faint: 'hsla(' + h + ', 18%, 90%, 0.44)',
        photoFrame: 'hsla(' + h + ', 18%, 24%, 0.9)'
      };
    }
    if (styleId === 'editorial') {
      return {
        bg1: '#faf8f5',
        bg2: '#f4f0ea',
        glow: 'hsla(' + h + ', 42%, 72%, 0.14)',
        card: '#ffffff',
        border: 'hsla(' + h + ', 22%, 45%, 0.18)',
        primary: 'hsl(' + h + ', 44%, 54%)',
        primarySoft: 'hsla(' + h + ', 45%, 62%, 0.12)',
        text: '#232028',
        sub: '#6f6a7a',
        faint: 'rgba(35, 32, 40, 0.42)',
        photoFrame: '#ffffff'
      };
    }
    /* mist：默认柔雾信笺 */
    return {
      bg1: 'hsl(' + h + ', 42%, 95%)',
      bg2: 'hsl(' + h + ', 26%, 98%)',
      glow: 'hsla(' + h + ', 52%, 68%, 0.25)',
      card: 'rgba(255, 255, 255, 0.88)',
      border: 'hsla(' + h + ', 32%, 62%, 0.22)',
      primary: 'hsl(' + h + ', 45%, 60%)',
      primarySoft: 'hsla(' + h + ', 50%, 65%, 0.14)',
      text: 'hsl(' + h + ', 18%, 22%)',
      sub: 'hsl(' + h + ', 12%, 48%)',
      faint: 'hsla(' + h + ', 18%, 22%, 0.42)',
      photoFrame: '#ffffff'
    };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* 程序绘制极简几何花朵印记（不依赖外部图片，绝不污染 canvas） */
  function drawEmblem(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.78;
    for (var i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((Math.PI * 2 / 6) * i);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.42, r * 0.28, r * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  /* 精确 CJK + 拉丁自动折行 */
  function wrapLines(ctx, text, maxWidth, maxLines) {
    var paragraphs = String(text || '').replace(/\r\n/g, '\n').split('\n');
    var lines = [];
    for (var p = 0; p < paragraphs.length; p++) {
      var para = paragraphs[p];
      if (!para) {
        if (lines.length && lines[lines.length - 1] !== '') {
          lines.push('');
        }
        continue;
      }
      var line = '';
      for (var i = 0; i < para.length; i++) {
        var ch = para[i];
        var next = line + ch;
        if (ctx.measureText(next).width > maxWidth && line) {
          lines.push(line);
          line = ch;
          if (lines.length >= maxLines) {
            lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + '…';
            return lines;
          }
        } else {
          line = next;
        }
      }
      if (line) {
        lines.push(line);
        if (lines.length >= maxLines) {
          if (p < paragraphs.length - 1) {
            lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + '…';
          }
          return lines;
        }
      }
    }
    return lines;
  }

  function loadFirstPhoto(record) {
    var photos = record && record.diary && Array.isArray(record.diary.photos) ? record.diary.photos : [];
    var firstId = photos[0] || null;
    if (!firstId || !global.Diary.MediaService) {
      cachedPhotoId = null;
      cachedPhotoImg = null;
      return Promise.resolve(null);
    }
    if (firstId === cachedPhotoId && cachedPhotoImg) {
      return Promise.resolve(cachedPhotoImg);
    }
    return global.Diary.MediaService.getImage(firstId).then(function (dataUrl) {
      if (!dataUrl) {
        cachedPhotoId = null;
        cachedPhotoImg = null;
        return null;
      }
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          cachedPhotoId = firstId;
          cachedPhotoImg = img;
          resolve(img);
        };
        img.onerror = function () { resolve(null); };
        img.src = dataUrl;
      });
    });
  }

  function renderPoster() {
    if (!wrap || !currentRecord) {
      return;
    }
    var canvas = wrap.querySelector('[data-role="poster-canvas"]');
    if (!canvas) {
      return;
    }

    var rec = currentRecord;
    var h = currentHue();
    var p = paletteOf(currentStyle, h);
    var d = U.parseDate(rec.date);
    var hasPhoto = !!cachedPhotoImg;

    var W = 750;
    var scale = 2;

    var diaryText = (rec.diary && rec.diary.content ? rec.diary.content.trim() : '');
    if (!diaryText) {
      var reasons = C.MOOD_PERIODS.map(function (per) {
        return rec.mood[per.key] && rec.mood[per.key].reason ? rec.mood[per.key].reason.trim() : '';
      }).filter(Boolean);
      diaryText = reasons.length ? reasons.join('\n') : '把此刻的温柔与情绪，认真收藏在时光里。';
    }

    /* 先用临时测量确定海报优雅高度 */
    var ctx = canvas.getContext('2d');
    ctx.font = '400 26px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    var bodyMaxW = W - 168;
    var lines = wrapLines(ctx, diaryText, bodyMaxW, hasPhoto ? 10 : 14);
    var lineH = 44;
    var textBlockH = Math.max(120, lines.length * lineH);
    var photoBlockH = hasPhoto ? 340 : 0;
    var H = Math.max(920, 420 + photoBlockH + textBlockH + 110);

    canvas.width = W * scale;
    canvas.height = H * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    /* 1. 氛围底色与光晕 */
    var bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, p.bg1);
    bgGrad.addColorStop(1, p.bg2);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    var glow1 = ctx.createRadialGradient(W * 0.16, H * 0.1, 10, W * 0.16, H * 0.1, 360);
    glow1.addColorStop(0, p.glow);
    glow1.addColorStop(1, 'transparent');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, W, H);

    var glow2 = ctx.createRadialGradient(W * 0.88, H * 0.88, 10, W * 0.88, H * 0.88, 340);
    glow2.addColorStop(0, p.glow);
    glow2.addColorStop(1, 'transparent');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    /* 2. 主信笺卡片 */
    var pad = 42;
    var cardX = pad;
    var cardY = pad;
    var cardW = W - pad * 2;
    var cardH = H - pad * 2;

    ctx.save();
    ctx.shadowColor = currentStyle === 'obsidian' ? 'rgba(0,0,0,0.45)' : 'hsla(' + h + ', 35%, 40%, 0.12)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.fillStyle = p.card;
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    /* 极简刊物模式加一道雅致内细线 */
    if (currentStyle === 'editorial') {
      roundRectPath(ctx, cardX + 14, cardY + 14, cardW - 28, cardH - 28, 20);
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    var cursorY = cardY + 62;
    var innerX = cardX + 42;
    var innerW = cardW - 84;

    /* 3. 顶部日期与花朵印记 */
    ctx.fillStyle = p.text;
    ctx.font = '600 66px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
    ctx.textBaseline = 'top';
    ctx.fillText(U.pad2(d.getDate()), innerX, cursorY);

    ctx.fillStyle = p.sub;
    ctx.font = '500 20px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(d.getFullYear() + ' · ' + U.pad2(d.getMonth() + 1) + '月', innerX + 94, cursorY + 12);
    ctx.fillStyle = p.primary;
    ctx.font = '500 18px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(WEEK_LABELS[d.getDay()], innerX + 94, cursorY + 42);

    drawEmblem(ctx, cardX + cardW - 64, cursorY + 34, 24, p.primary);

    cursorY += 102;

    /* 分隔细线 */
    ctx.beginPath();
    ctx.moveTo(innerX, cursorY);
    ctx.lineTo(innerX + innerW, cursorY);
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    cursorY += 28;

    /* 4. 心情轨迹与标签胶囊 */
    var pills = [];
    var avg = Mood.dailyAverage(rec.mood);
    if (avg !== null) {
      pills.push({ text: '今日心情 ' + avg + ' 分', primary: true });
    }
    var seenTags = [];
    C.MOOD_PERIODS.forEach(function (per) {
      var entry = rec.mood[per.key];
      if (entry && Array.isArray(entry.tags)) {
        entry.tags.forEach(function (t) {
          if (seenTags.indexOf(t) === -1 && seenTags.length < 4) {
            seenTags.push(t);
            pills.push({ text: '# ' + t, primary: false });
          }
        });
      }
    });

    if (pills.length) {
      var pillX = innerX;
      ctx.font = '500 18px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
      pills.forEach(function (pill) {
        var tw = ctx.measureText(pill.text).width;
        var pw = tw + 28;
        if (pillX + pw > innerX + innerW) {
          return;
        }
        roundRectPath(ctx, pillX, cursorY, pw, 36, 18);
        ctx.fillStyle = pill.primary ? p.primarySoft : 'transparent';
        ctx.fill();
        ctx.strokeStyle = pill.primary ? 'transparent' : p.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = pill.primary ? p.primary : p.sub;
        ctx.textBaseline = 'middle';
        ctx.fillText(pill.text, pillX + 14, cursorY + 18);
        pillX += pw + 10;
      });
      cursorY += 62;
    }

    /* 5. 若有照片，绘制一张留白拍立得感画面 */
    if (hasPhoto && cachedPhotoImg) {
      var photoW = innerW;
      var photoH = 300;
      ctx.save();
      roundRectPath(ctx, innerX, cursorY, photoW, photoH, 18);
      ctx.clip();
      var img = cachedPhotoImg;
      var scaleCover = Math.max(photoW / img.width, photoH / img.height);
      var dw = img.width * scaleCover;
      var dh = img.height * scaleCover;
      ctx.drawImage(img, innerX + (photoW - dw) / 2, cursorY + (photoH - dh) / 2, dw, dh);
      ctx.restore();

      roundRectPath(ctx, innerX, cursorY, photoW, photoH, 18);
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      cursorY += photoH + 34;
    }

    /* 6. 正文排印 */
    ctx.fillStyle = p.text;
    ctx.font = '400 25px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'top';
    lines.forEach(function (line, idx) {
      ctx.fillText(line, innerX, cursorY + idx * lineH);
    });

    /* 7. 底部优雅落款 */
    var footY = cardY + cardH - 54;
    ctx.beginPath();
    ctx.moveTo(innerX, footY - 18);
    ctx.lineTo(innerX + innerW, footY - 18);
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = p.faint;
    ctx.font = '400 17px "Songti SC", "STSong", Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('拾光日记 · 留住此刻微光', innerX, footY + 6);

    var dateFoot = rec.date.replace(/-/g, '.');
    var dfW = ctx.measureText(dateFoot).width;
    ctx.font = '400 16px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(dateFoot, innerX + innerW - dfW, footY + 6);
  }

  function downloadPoster() {
    var canvas = wrap && wrap.querySelector('[data-role="poster-canvas"]');
    if (!canvas || !currentRecord) {
      return;
    }
    try {
      var url = canvas.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url;
      a.download = 'diary-card-' + currentRecord.date + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (global.Diary.FX) {
        global.Diary.FX.burst(global.innerWidth / 2, global.innerHeight * 0.65, 18);
      }
      if (global.Diary.Toast) {
        global.Diary.Toast.show('已保存高清日签海报', 'success');
      }
    } catch (e) {
      console.error('导出海报失败', e);
      if (global.Diary.Toast) {
        global.Diary.Toast.show('海报导出失败，请重试', 'warn');
      }
    }
  }

  function buildModal() {
    var html =
      '<div class="studio-overlay" data-poster-close></div>' +
      '<div class="studio-modal poster-modal" role="dialog" aria-modal="true" aria-label="今日日签">' +
        '<div class="studio-modal-head">' +
          '<span class="studio-modal-title">今日日签</span>' +
          '<button type="button" class="studio-x" data-poster-close aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="poster-styles">' +
          C.POSTER_STYLES.map(function (s) {
            return '<button type="button" class="poster-style-btn' + (s.id === currentStyle ? ' is-active' : '') +
              '" data-poster-style="' + s.id + '">' + s.name + '</button>';
          }).join('') +
        '</div>' +
        '<div class="poster-stage">' +
          '<div class="poster-card-3d">' +
            '<canvas class="poster-canvas" data-role="poster-canvas"></canvas>' +
            '<div class="poster-sheen" aria-hidden="true"></div>' +
          '</div>' +
        '</div>' +
        '<div class="poster-actions">' +
          '<button type="button" class="btn" data-poster-download>保存高清日签 PNG</button>' +
        '</div>' +
      '</div>';

    wrap = document.createElement('div');
    wrap.className = 'studio-wrap poster-wrap';
    wrap.innerHTML = html;
    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-poster-close]')) {
        close();
        return;
      }
      var styleBtn = e.target.closest('[data-poster-style]');
      if (styleBtn) {
        currentStyle = styleBtn.dataset.posterStyle;
        wrap.querySelectorAll('[data-poster-style]').forEach(function (b) {
          b.classList.toggle('is-active', b.dataset.posterStyle === currentStyle);
        });
        renderPoster();
        return;
      }
      if (e.target.closest('[data-poster-download]')) {
        downloadPoster();
      }
    });
  }

  function open(record) {
    if (!wrap) {
      buildModal();
    }
    currentRecord = record;
    /* 若当前是暗色主题且首次打开，默认贴合暗夜微光 */
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    currentStyle = isDark ? 'obsidian' : 'mist';
    wrap.querySelectorAll('[data-poster-style]').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.posterStyle === currentStyle);
    });
    wrap.classList.add('is-open');
    loadFirstPhoto(record).then(renderPoster);
  }

  function close() {
    if (wrap) {
      wrap.classList.remove('is-open');
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      close();
    }
  });

  global.addEventListener('diary:theme-changed', function () {
    if (wrap && wrap.classList.contains('is-open')) {
      renderPoster();
    }
  });

  global.Diary.PosterService = {
    open: open,
    close: close
  };
})(window);
