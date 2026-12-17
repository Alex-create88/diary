/* 视觉质感与 3D 空间交互引擎（Diary.FX）：
   1) 全屏 3D 景深微光尘埃画布（#ambient-canvas），随 --theme-h 与深浅模式实时联动；
   2) 左上角玫瑰徽章内嵌实时 3D 旋转星尘光环画布（.crest-3d）；
   3) VisionOS 级卡片指针追光镜面（--mx / --my）+ 智能 3D 透视微倾角（--rx / --ry），
      自动识别聚焦输入状态（写作/编辑时零晃动）；
   4) 「今日日签」海报 3D 全息悬浮倾角；
   5) 克制的微光星尘绽放（#fx-canvas）。 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};

  var reducedMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var ambientCanvas = null;
  var ambientCtx = null;
  var fxCanvas = null;
  var fxCtx = null;

  var viewW = 0;
  var viewH = 0;
  var dpr = 1;
  var hue = 268;
  var isDark = false;
  var rafId = null;
  var lastTime = 0;
  var elapsed = 0;

  var mouseX = 0.5;
  var mouseY = 0.5;
  var smoothMx = 0.5;
  var smoothMy = 0.5;

  var motes = [];
  var sparks = [];
  var MOTE_COUNT = 58;

  /* 左上角玫瑰徽章 3D 粒子轨道状态 */
  var crestParticles = [];
  var crestHover = false;
  var CREST_SIZE = 58;

  function syncTheme() {
    var root = document.documentElement;
    var val = getComputedStyle(root).getPropertyValue('--theme-h').trim();
    var n = Number(val);
    hue = isFinite(n) ? n : 268;
    isDark = root.getAttribute('data-theme') === 'dark';
  }

  function createMote(randomY) {
    var z = 0.25 + Math.random() * 0.85;
    return {
      x: Math.random(),
      y: randomY ? Math.random() : 1.06,
      z: z,
      r: (1.2 + Math.random() * 2.6) * z,
      vy: (0.004 + Math.random() * 0.008) * z,
      vx: (Math.random() - 0.5) * 0.003 * z,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.4 + Math.random() * 0.9,
      hueOffset: (Math.random() - 0.5) * 58,
      alpha: 0.24 + Math.random() * 0.46
    };
  }

  function initCrestParticles() {
    crestParticles = [];
    for (var i = 0; i < 36; i++) {
      crestParticles.push({
        angle: (Math.PI * 2 / 36) * i,
        tilt: (i % 2 === 0 ? 0.88 : -0.82) + (Math.random() - 0.5) * 0.24,
        roll: i % 2 === 0 ? 0.46 : -0.52,
        rad: 21 + (Math.random() - 0.5) * 4,
        speed: (i % 2 === 0 ? 0.72 : -0.64) + (Math.random() - 0.5) * 0.16,
        size: 0.75 + Math.random() * 1.05,
        hueShift: (Math.random() - 0.5) * 52,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function ensureCrestCanvas() {
    var logo = document.querySelector('.hero-logo');
    if (!logo || reducedMotion) {
      return null;
    }
    var c = logo.querySelector('canvas.crest-3d');
    if (!c) {
      c = document.createElement('canvas');
      c.className = 'crest-3d';
      c.setAttribute('aria-hidden', 'true');
      var rDpr = Math.min(global.devicePixelRatio || 1, 2);
      c.width = CREST_SIZE * rDpr;
      c.height = CREST_SIZE * rDpr;
      var cctx = c.getContext('2d');
      cctx.setTransform(rDpr, 0, 0, rDpr, 0, 0);
      logo.appendChild(c);

      logo.addEventListener('pointerenter', function () { crestHover = true; });
      logo.addEventListener('pointerleave', function () { crestHover = false; });
    }
    return c;
  }

  function drawCrest(dt) {
    var c = ensureCrestCanvas();
    if (!c) {
      return;
    }
    var cctx = c.getContext('2d');
    var cx = CREST_SIZE / 2;
    var cy = CREST_SIZE / 2;
    var speedMult = crestHover ? 2.1 : 1.0;

    cctx.clearRect(0, 0, CREST_SIZE, CREST_SIZE);
    cctx.save();
    if (isDark) {
      cctx.globalCompositeOperation = 'lighter';
    }

    /* 两道纤细 3D 倾斜宝石轨道椭圆 */
    var ringConfigs = [
      { rot: 0.55 + elapsed * 0.18 * speedMult, ry: 0.42, hShift: 0 },
      { rot: -0.68 - elapsed * 0.14 * speedMult, ry: 0.36, hShift: 32 }
    ];
    ringConfigs.forEach(function (rc) {
      cctx.save();
      cctx.translate(cx, cy);
      cctx.rotate(rc.rot);
      cctx.beginPath();
      cctx.ellipse(0, 0, 23, 23 * rc.ry, 0, 0, Math.PI * 2);
      cctx.strokeStyle = 'hsla(' + ((hue + rc.hShift + 360) % 360) + ', ' +
        (isDark ? 72 : 56) + '%, ' + (isDark ? 78 : 62) + '%, ' + (isDark ? 0.34 : 0.28) + ')';
      cctx.lineWidth = 0.9;
      cctx.stroke();
      cctx.restore();
    });

    /* 36 颗 3D 投影微星尘沿轨道环绕 */
    for (var i = 0; i < crestParticles.length; i++) {
      var p = crestParticles[i];
      p.angle += p.speed * speedMult * dt;
      var x0 = Math.cos(p.angle) * p.rad;
      var z0 = Math.sin(p.angle) * p.rad;
      var y1 = -z0 * Math.sin(p.tilt);
      var z1 = z0 * Math.cos(p.tilt);
      var x2 = x0 * Math.cos(p.roll) - y1 * Math.sin(p.roll);
      var y2 = x0 * Math.sin(p.roll) + y1 * Math.cos(p.roll);

      var persp = 110 / (110 + z1);
      var sx = cx + x2 * persp;
      var sy = cy + y2 * persp;
      var alpha = (z1 < 0 ? 0.85 : 0.35) * (0.62 + 0.38 * Math.sin(elapsed * 2.4 + p.phase));
      var r = p.size * persp;
      var ph = (hue + p.hueShift + 360) % 360;

      cctx.fillStyle = 'hsla(' + ph + ', ' + (isDark ? 80 : 62) + '%, ' +
        (isDark ? 82 : 60) + '%, ' + alpha + ')';
      cctx.beginPath();
      cctx.arc(sx, sy, r, 0, Math.PI * 2);
      cctx.fill();
    }

    cctx.restore();
  }

  function resizeCanvases() {
    viewW = global.innerWidth || 1280;
    viewH = global.innerHeight || 900;
    dpr = Math.min(global.devicePixelRatio || 1, 2);

    if (ambientCanvas) {
      ambientCanvas.width = Math.round(viewW * dpr);
      ambientCanvas.height = Math.round(viewH * dpr);
      ambientCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (fxCanvas) {
      fxCanvas.width = Math.round(viewW * dpr);
      fxCanvas.height = Math.round(viewH * dpr);
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawAmbient(dt) {
    if (!ambientCtx) {
      return;
    }
    ambientCtx.clearRect(0, 0, viewW, viewH);

    smoothMx += (mouseX - smoothMx) * Math.min(1, dt * 2.4);
    smoothMy += (mouseY - smoothMy) * Math.min(1, dt * 2.4);

    var parallaxX = (smoothMx - 0.5) * 28;
    var parallaxY = (smoothMy - 0.5) * 20;

    ambientCtx.save();
    if (isDark) {
      ambientCtx.globalCompositeOperation = 'lighter';
    }

    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      m.y -= m.vy * dt;
      m.x += (m.vx + Math.sin(m.phase) * 0.0018 * m.z) * dt;
      m.phase += m.phaseSpeed * dt;

      if (m.y < -0.06) {
        motes[i] = createMote(false);
        continue;
      }
      if (m.x < -0.05) { m.x = 1.05; }
      if (m.x > 1.05) { m.x = -0.05; }

      var px = m.x * viewW - parallaxX * m.z;
      var py = m.y * viewH - parallaxY * m.z;
      var twinkle = 0.62 + 0.38 * Math.sin(m.phase * 1.6);
      var h = (hue + m.hueOffset + 360) % 360;
      var lum = isDark ? 78 : 64;
      var sat = isDark ? 70 : 54;
      var alpha = m.alpha * twinkle * (isDark ? 0.6 : 0.38);

      var glowR = m.r * (isDark ? 4.5 : 3.8);
      var grad = ambientCtx.createRadialGradient(px, py, 0, px, py, glowR);
      grad.addColorStop(0, 'hsla(' + h + ',' + sat + '%,' + (isDark ? 90 : 72) + '%,' + alpha + ')');
      grad.addColorStop(0.45, 'hsla(' + h + ',' + sat + '%,' + lum + '%,' + (alpha * 0.36) + ')');
      grad.addColorStop(1, 'hsla(' + h + ',' + sat + '%,' + lum + '%,0)');

      ambientCtx.fillStyle = grad;
      ambientCtx.beginPath();
      ambientCtx.arc(px, py, glowR, 0, Math.PI * 2);
      ambientCtx.fill();

      if (m.z > 0.65) {
        ambientCtx.fillStyle = 'rgba(255,255,255,' + (alpha * 0.92) + ')';
        ambientCtx.beginPath();
        ambientCtx.arc(px, py, m.r * 0.42, 0, Math.PI * 2);
        ambientCtx.fill();
      }
    }
    ambientCtx.restore();
  }

  function drawSparks(dt) {
    if (!fxCtx) {
      return;
    }
    if (!sparks.length) {
      fxCtx.clearRect(0, 0, viewW, viewH);
      return;
    }
    fxCtx.clearRect(0, 0, viewW, viewH);
    fxCtx.save();
    if (isDark) {
      fxCtx.globalCompositeOperation = 'lighter';
    }

    for (var i = sparks.length - 1; i >= 0; i--) {
      var s = sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        sparks.splice(i, 1);
        continue;
      }
      var t = s.life / s.maxLife;
      var easeOut = 1 - Math.pow(1 - t, 3);
      s.x += s.vx * dt * (1 - t * 0.65);
      s.y += s.vy * dt * (1 - t * 0.65) + 18 * dt * t;

      var alpha = (1 - easeOut) * (isDark ? 0.95 : 0.84);
      var r = s.r * (1 - t * 0.45);
      var h = (hue + s.hueOffset + 360) % 360;

      var grad = fxCtx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 3.2);
      grad.addColorStop(0, 'hsla(' + h + ', 74%, ' + (isDark ? 86 : 66) + '%, ' + alpha + ')');
      grad.addColorStop(0.5, 'hsla(' + h + ', 64%, 68%, ' + (alpha * 0.4) + ')');
      grad.addColorStop(1, 'hsla(' + h + ', 64%, 68%, 0)');

      fxCtx.fillStyle = grad;
      fxCtx.beginPath();
      fxCtx.arc(s.x, s.y, r * 3.2, 0, Math.PI * 2);
      fxCtx.fill();

      fxCtx.fillStyle = 'rgba(255,255,255,' + alpha + ')';
      fxCtx.beginPath();
      fxCtx.arc(s.x, s.y, r * 0.55, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.restore();
  }

  function loop(now) {
    rafId = global.requestAnimationFrame(loop);
    if (document.hidden) {
      lastTime = now;
      return;
    }
    var dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    elapsed += dt;
    drawAmbient(dt);
    drawCrest(dt);
    drawSparks(dt);
  }

  function burst(x, y, count) {
    if (reducedMotion || !fxCanvas) {
      return;
    }
    var n = count || 14;
    for (var i = 0; i < n; i++) {
      var angle = (Math.PI * 2 / n) * i + (Math.random() - 0.5) * 0.35;
      var speed = 42 + Math.random() * 88;
      sparks.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        r: 1.8 + Math.random() * 2.2,
        hueOffset: (Math.random() - 0.5) * 56,
        life: 0,
        maxLife: 0.46 + Math.random() * 0.28
      });
    }
  }

  /* ---------- 智能 3D 透视微倾角 + VisionOS 镜面追光 ---------- */

  var activeCard = null;
  var activePoster = null;
  var pointerRaf = null;
  var pendingPointer = null;

  function maxTiltOf(card) {
    /* 正在卡片内输入或编辑文本时锁定零倾角，保证文字绝对稳固 */
    var activeEl = document.activeElement;
    if (activeEl && card.contains(activeEl) &&
        (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT')) {
      return 0;
    }
    if (card.classList.contains('overview-card')) {
      return 5.2;
    }
    if (card.classList.contains('memory-echo') || card.classList.contains('tl-card')) {
      return 2.8;
    }
    if (card.classList.contains('date-bar') || card.classList.contains('insight-card')) {
      return 2.4;
    }
    if (card.classList.contains('diary-card') || card.classList.contains('chart-card')) {
      return 0.7;
    }
    return 1.3;
  }

  function clearCard(card) {
    if (!card) {
      return;
    }
    card.classList.remove('is-lit', 'is-tilted');
    card.style.removeProperty('--rx');
    card.style.removeProperty('--ry');
  }

  function clearPoster(poster) {
    if (!poster) {
      return;
    }
    poster.classList.remove('is-tilted');
    poster.style.removeProperty('--prx');
    poster.style.removeProperty('--pry');
    poster.style.removeProperty('--pmx');
    poster.style.removeProperty('--pmy');
  }

  function updateSpatialPointer() {
    pointerRaf = null;
    if (!pendingPointer) {
      return;
    }
    var e = pendingPointer;
    pendingPointer = null;

    if (viewW > 0 && viewH > 0) {
      mouseX = e.clientX / viewW;
      mouseY = e.clientY / viewH;
    }

    /* 1. 日签海报 3D 全息交互倾斜 */
    var posterWrap = e.target && e.target.closest ? e.target.closest('.poster-card-3d') : null;
    if (activePoster && activePoster !== posterWrap) {
      clearPoster(activePoster);
    }
    activePoster = posterWrap;
    if (posterWrap && !reducedMotion) {
      var pr = posterWrap.getBoundingClientRect();
      var pnx = ((e.clientX - pr.left) / pr.width - 0.5) * 2;
      var pny = ((e.clientY - pr.top) / pr.height - 0.5) * 2;
      posterWrap.style.setProperty('--prx', (-pny * 8.5).toFixed(2) + 'deg');
      posterWrap.style.setProperty('--pry', (pnx * 9.5).toFixed(2) + 'deg');
      posterWrap.style.setProperty('--pmx', ((e.clientX - pr.left) / pr.width * 100).toFixed(1) + '%');
      posterWrap.style.setProperty('--pmy', ((e.clientY - pr.top) / pr.height * 100).toFixed(1) + '%');
      posterWrap.classList.add('is-tilted');
    }

    /* 2. 全站玻璃卡片 VisionOS 追光 + 智能 3D 微倾角 */
    var target = e.target && e.target.closest ? e.target.closest('.card') : null;
    if (activeCard && activeCard !== target) {
      clearCard(activeCard);
    }
    activeCard = target;
    if (target) {
      var rect = target.getBoundingClientRect();
      var lx = e.clientX - rect.left;
      var ly = e.clientY - rect.top;
      target.style.setProperty('--mx', lx.toFixed(1) + 'px');
      target.style.setProperty('--my', ly.toFixed(1) + 'px');
      target.classList.add('is-lit');

      if (!reducedMotion) {
        var maxDeg = maxTiltOf(target);
        if (maxDeg > 0 && rect.width > 0 && rect.height > 0) {
          var nx = (lx / rect.width - 0.5) * 2;
          var ny = (ly / rect.height - 0.5) * 2;
          target.style.setProperty('--rx', (-ny * maxDeg).toFixed(2) + 'deg');
          target.style.setProperty('--ry', (nx * maxDeg).toFixed(2) + 'deg');
          target.classList.add('is-tilted');
        } else {
          target.classList.remove('is-tilted');
          target.style.removeProperty('--rx');
          target.style.removeProperty('--ry');
        }
      }
    }
  }

  function init() {
    if (!document.body || ambientCanvas) {
      return;
    }
    syncTheme();
    initCrestParticles();

    if (!reducedMotion) {
      ambientCanvas = document.createElement('canvas');
      ambientCanvas.id = 'ambient-canvas';
      ambientCanvas.className = 'ambient-canvas';
      ambientCanvas.setAttribute('aria-hidden', 'true');
      document.body.insertBefore(ambientCanvas, document.body.firstChild);
      ambientCtx = ambientCanvas.getContext('2d');

      fxCanvas = document.createElement('canvas');
      fxCanvas.id = 'fx-canvas';
      fxCanvas.className = 'fx-canvas';
      fxCanvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(fxCanvas);
      fxCtx = fxCanvas.getContext('2d');

      for (var i = 0; i < MOTE_COUNT; i++) {
        motes.push(createMote(true));
      }

      resizeCanvases();
      global.addEventListener('resize', resizeCanvases);
      rafId = global.requestAnimationFrame(loop);
    }

    document.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') {
        return;
      }
      pendingPointer = e;
      if (!pointerRaf) {
        pointerRaf = global.requestAnimationFrame(updateSpatialPointer);
      }
    }, { passive: true });

    document.addEventListener('pointerleave', function () {
      clearCard(activeCard);
      activeCard = null;
      clearPoster(activePoster);
      activePoster = null;
    });

    /* 输入框获焦时立即释放所在卡片的 3D 倾角，确保打字稳固 */
    document.addEventListener('focusin', function (e) {
      if (activeCard && activeCard.contains(e.target)) {
        activeCard.classList.remove('is-tilted');
        activeCard.style.removeProperty('--rx');
        activeCard.style.removeProperty('--ry');
      }
    });

    global.addEventListener('diary:theme-changed', syncTheme);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.Diary.FX = {
    burst: burst
  };
})(window);
