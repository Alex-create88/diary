/* 3D 粒子星云呼吸引导雕塑（片刻宁静）：
   纯本地 60fps 2x Retina 3D 透视投影引擎：
   - 680 颗双层斐波那契 3D 球面星尘粒子 + 球谐有机呼吸波浪形变
   - 3 道交叉倾斜 3D 陀螺能量光轨（前后景深度分离）
   - 体积感磨砂玻璃核 + 相位切换扩散光环波纹
   - 支持指针滑动实时 3D 倾斜与视角互动，全自动联动 --theme-h 与明暗主题 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;

  var wrap = null;
  var canvas = null;
  var ctx = null;
  var activeModeId = 'calm';

  /* 呼吸状态机（基于高精度时间戳，无卡顿逐帧缓动） */
  var running = false;
  var phaseIdx = 0;
  var phaseStartMs = 0;
  var lastDisplayedSec = -1;
  var cycles = 0;

  /* 3D 引擎运行状态 */
  var rafId = null;
  var lastFrameMs = 0;
  var elapsedSec = 0;
  var currentScale = 0.72;
  var targetScale = 0.72;
  var currentLuminance = 0.55;
  var rotY = 0;
  var rotX = 0.22;
  var targetRotX = 0.22;
  var pointerYawOffset = 0;
  var targetYawOffset = 0;
  var ripples = [];

  var particles = [];
  var PARTICLE_COUNT = 680;
  var STAGE_SIZE = 280;

  function getMode() {
    var modes = C.BREATH_MODES || [];
    return modes.find(function (m) { return m.id === activeModeId; }) || modes[0];
  }

  function currentTheme() {
    var root = document.documentElement;
    var val = getComputedStyle(root).getPropertyValue('--theme-h').trim();
    var h = Number(val);
    return {
      h: isFinite(h) ? h : 268,
      dark: root.getAttribute('data-theme') === 'dark'
    };
  }

  /* 生成双层斐波那契 3D 球面粒子 + 轨道微粒 */
  function initParticles() {
    particles = [];
    var goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < PARTICLE_COUNT; i++) {
      var isOuter = i >= 420;
      var idx = isOuter ? (i - 420) : i;
      var total = isOuter ? (PARTICLE_COUNT - 420) : 420;
      var y = 1 - (idx / (total - 1)) * 2;
      var radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      var theta = goldenAngle * idx;
      var phi = Math.acos(Math.max(-1, Math.min(1, y)));

      var baseR = isOuter
        ? (1.1 + Math.random() * 0.28)
        : (0.76 + Math.random() * 0.16);

      particles.push({
        ux: Math.cos(theta) * radiusAtY,
        uy: y,
        uz: Math.sin(theta) * radiusAtY,
        theta: theta,
        phi: phi,
        baseR: baseR,
        outer: isOuter,
        size: isOuter ? (0.9 + Math.random() * 1.45) : (1.1 + Math.random() * 1.8),
        hueShift: (Math.random() - 0.5) * 62,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleSpeed: 1.2 + Math.random() * 2.2
      });
    }
  }

  function spawnRipple() {
    ripples.push({ life: 0, maxLife: 1.5 });
  }

  function rotatePoint(x, y, z, rx, ry) {
    var cosY = Math.cos(ry);
    var sinY = Math.sin(ry);
    var x1 = x * cosY - z * sinY;
    var z1 = x * sinY + z * cosY;

    var cosX = Math.cos(rx);
    var sinX = Math.sin(rx);
    var y2 = y * cosX - z1 * sinX;
    var z2 = y * sinX + z1 * cosX;

    return { x: x1, y: y2, z: z2 };
  }

  /* 绘制倾斜 3D 能量轨道环（split: 'back' | 'front'） */
  function drawOrbitalRing(cx, cy, radius, tiltX, tiltZ, spin, theme, fov, split, alphaBoost) {
    var segments = 72;
    var cosT = Math.cos(tiltX);
    var sinT = Math.sin(tiltX);
    var cosZ = Math.cos(tiltZ);
    var sinZ = Math.sin(tiltZ);
    var h = (theme.h + (tiltZ > 0 ? 28 : -26) + 360) % 360;

    ctx.save();
    ctx.beginPath();
    var drawing = false;
    for (var i = 0; i <= segments; i++) {
      var a = (i / segments) * Math.PI * 2 + spin;
      var rx0 = Math.cos(a) * radius;
      var ry0 = 0;
      var rz0 = Math.sin(a) * radius;

      /* 局部 X/Z 倾角 */
      var y1 = ry0 * cosT - rz0 * sinT;
      var z1 = ry0 * sinT + rz0 * cosT;
      var x2 = rx0 * cosZ - y1 * sinZ;
      var y2 = rx0 * sinZ + y1 * cosZ;

      var pt = rotatePoint(x2, y2, z1, rotX, rotY + pointerYawOffset);
      var isFront = pt.z < 0;
      var match = split === 'front' ? isFront : !isFront;

      var persp = fov / (fov + pt.z);
      var sx = cx + pt.x * persp;
      var sy = cy + pt.y * persp;

      if (match) {
        if (!drawing) {
          ctx.moveTo(sx, sy);
          drawing = true;
        } else {
          ctx.lineTo(sx, sy);
        }
      } else {
        drawing = false;
      }
    }

    var alpha = (split === 'front' ? 0.42 : 0.16) * alphaBoost;
    ctx.strokeStyle = 'hsla(' + h + ', ' + (theme.dark ? 74 : 56) + '%, ' +
      (theme.dark ? 78 : 66) + '%, ' + alpha + ')';
    ctx.lineWidth = split === 'front' ? 1.5 : 1;
    ctx.stroke();
    ctx.restore();
  }

  function updatePhaseClock(nowMs) {
    if (!running || !wrap) {
      return;
    }
    var mode = getMode();
    var phase = mode.phases[phaseIdx];
    var phaseElapsed = (nowMs - phaseStartMs) / 1000;

    if (phaseElapsed >= phase.sec) {
      phaseIdx++;
      if (phaseIdx >= mode.phases.length) {
        phaseIdx = 0;
        cycles++;
      }
      phaseStartMs = nowMs;
      phase = mode.phases[phaseIdx];
      phaseElapsed = 0;
      spawnRipple();
      syncPhaseLabels(phase);
    }

    var progress = Math.max(0, Math.min(1, phaseElapsed / phase.sec));
    var smooth = 0.5 - 0.5 * Math.cos(progress * Math.PI);

    if (phase.key === 'inhale') {
      targetScale = 0.64 + smooth * 0.48; /* 0.64 -> 1.12 */
      currentLuminance = 0.5 + smooth * 0.5;
    } else if (phase.key === 'hold') {
      targetScale = 1.12 + Math.sin(elapsedSec * 2.4) * 0.018;
      currentLuminance = 0.96 + Math.sin(elapsedSec * 3.2) * 0.04;
    } else {
      targetScale = 1.12 - smooth * 0.48; /* 1.12 -> 0.64 */
      currentLuminance = 1.0 - smooth * 0.52;
    }

    var secLeft = Math.max(1, Math.ceil(phase.sec - phaseElapsed));
    if (secLeft !== lastDisplayedSec) {
      lastDisplayedSec = secLeft;
      var countEl = wrap.querySelector('[data-role="breath-count"]');
      if (countEl) {
        countEl.textContent = String(secLeft);
      }
    }
  }

  function renderFrame(nowMs) {
    if (!wrap || !wrap.classList.contains('is-open')) {
      rafId = null;
      return;
    }
    rafId = global.requestAnimationFrame(renderFrame);

    var dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;
    elapsedSec += dt;

    if (running) {
      updatePhaseClock(nowMs);
    } else {
      /* 待机状态：极轻柔的悬浮呼吸微脉动 */
      targetScale = 0.78 + Math.sin(elapsedSec * 1.15) * 0.055;
      currentLuminance = 0.62 + Math.sin(elapsedSec * 1.15) * 0.1;
    }

    currentScale += (targetScale - currentScale) * Math.min(1, dt * 6.5);
    rotX += (targetRotX - rotX) * Math.min(1, dt * 5);
    pointerYawOffset += (targetYawOffset - pointerYawOffset) * Math.min(1, dt * 5);
    rotY += dt * (running ? 0.34 : 0.22);

    var theme = currentTheme();
    var w = STAGE_SIZE;
    var h = STAGE_SIZE;
    var cx = w / 2;
    var cy = h / 2;
    var baseRadius = 74 * currentScale;
    var fov = 340;

    ctx.clearRect(0, 0, w, h);

    /* 1. 外层体积氛围光晕 */
    var auraR = baseRadius * 1.85;
    var auraGrad = ctx.createRadialGradient(cx, cy, baseRadius * 0.15, cx, cy, auraR);
    auraGrad.addColorStop(0, 'hsla(' + theme.h + ', ' + (theme.dark ? 70 : 58) + '%, ' +
      (theme.dark ? 66 : 70) + '%, ' + (0.28 * currentLuminance) + ')');
    auraGrad.addColorStop(0.55, 'hsla(' + ((theme.h + 26) % 360) + ', 58%, 68%, ' +
      (0.11 * currentLuminance) + ')');
    auraGrad.addColorStop(1, 'hsla(' + theme.h + ', 50%, 68%, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
    ctx.fill();

    /* 2. 相位切换扩散波纹 */
    for (var rIdx = ripples.length - 1; rIdx >= 0; rIdx--) {
      var rp = ripples[rIdx];
      rp.life += dt;
      if (rp.life >= rp.maxLife) {
        ripples.splice(rIdx, 1);
        continue;
      }
      var rt = rp.life / rp.maxLife;
      var easeR = 1 - Math.pow(1 - rt, 3);
      var rr = baseRadius * (0.85 + easeR * 0.95);
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.strokeStyle = 'hsla(' + theme.h + ', 65%, ' + (theme.dark ? 78 : 64) + '%, ' +
        ((1 - rt) * 0.42) + ')';
      ctx.lineWidth = 1.6 * (1 - rt * 0.6);
      ctx.stroke();
    }

    /* 3. 投影全部 3D 粒子并按深度分区 */
    var backList = [];
    var frontList = [];
    var waveAmp = running ? 0.085 : 0.05;

    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var wave = 1 + waveAmp *
        Math.sin(p.phi * 3.0 + elapsedSec * 1.55) *
        Math.cos(p.theta * 3.0 - elapsedSec * 1.15);
      var rad = baseRadius * p.baseR * wave;

      var rot = rotatePoint(p.ux * rad, p.uy * rad, p.uz * rad, rotX, rotY + pointerYawOffset);
      var persp = fov / (fov + rot.z);
      var item = {
        sx: cx + rot.x * persp,
        sy: cy + rot.y * persp,
        z: rot.z,
        persp: persp,
        p: p
      };
      if (rot.z >= 0) {
        backList.push(item);
      } else {
        frontList.push(item);
      }
    }

    backList.sort(function (a, b) { return b.z - a.z; });
    frontList.sort(function (a, b) { return b.z - a.z; });

    /* 4. 后半层粒子 + 背面 3D 轨道 */
    drawParticleBatch(backList, theme, 0.58);
    drawOrbitalRing(cx, cy, baseRadius * 1.24, 1.08, 0.48, elapsedSec * 0.42, theme, fov, 'back', currentLuminance);
    drawOrbitalRing(cx, cy, baseRadius * 1.34, 1.22, -0.62, -elapsedSec * 0.34, theme, fov, 'back', currentLuminance);
    drawOrbitalRing(cx, cy, baseRadius * 1.16, 0.58, 0.18, elapsedSec * 0.28, theme, fov, 'back', currentLuminance);

    /* 5. 中央体积磨砂水晶内核 */
    var coreR = baseRadius * 0.68;
    var coreGrad = ctx.createRadialGradient(
      cx - coreR * 0.28, cy - coreR * 0.3, coreR * 0.08,
      cx, cy, coreR
    );
    if (theme.dark) {
      coreGrad.addColorStop(0, 'hsla(' + theme.h + ', 75%, 88%, 0.72)');
      coreGrad.addColorStop(0.45, 'hsla(' + theme.h + ', 64%, 64%, 0.48)');
      coreGrad.addColorStop(0.85, 'hsla(' + ((theme.h + 24) % 360) + ', 56%, 46%, 0.24)');
      coreGrad.addColorStop(1, 'hsla(' + theme.h + ', 60%, 72%, 0.06)');
    } else {
      coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      coreGrad.addColorStop(0.42, 'hsla(' + theme.h + ', 62%, 76%, 0.62)');
      coreGrad.addColorStop(0.82, 'hsla(' + ((theme.h + 22) % 360) + ', 52%, 62%, 0.36)');
      coreGrad.addColorStop(1, 'hsla(' + theme.h + ', 55%, 68%, 0.08)');
    }
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();

    /* 内核镜面边缘柔光圈 */
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.strokeStyle = theme.dark
      ? 'hsla(' + theme.h + ', 70%, 88%, 0.32)'
      : 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    /* 6. 前面 3D 轨道 + 前半层高亮星尘粒子 */
    drawOrbitalRing(cx, cy, baseRadius * 1.24, 1.08, 0.48, elapsedSec * 0.42, theme, fov, 'front', currentLuminance);
    drawOrbitalRing(cx, cy, baseRadius * 1.34, 1.22, -0.62, -elapsedSec * 0.34, theme, fov, 'front', currentLuminance);
    drawOrbitalRing(cx, cy, baseRadius * 1.16, 0.58, 0.18, elapsedSec * 0.28, theme, fov, 'front', currentLuminance);
    drawParticleBatch(frontList, theme, 1.0);
  }

  function drawParticleBatch(list, theme, depthBoost) {
    ctx.save();
    if (theme.dark) {
      ctx.globalCompositeOperation = 'lighter';
    }
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var p = item.p;
      var twinkle = 0.58 + 0.42 * Math.sin(elapsedSec * p.twinkleSpeed + p.twinklePhase);
      var r = p.size * item.persp * (p.outer ? 0.92 : 1.05);
      var h = (theme.h + p.hueShift + 360) % 360;
      var sat = theme.dark ? 78 : 58;
      var lum = theme.dark ? (p.outer ? 76 : 86) : (p.outer ? 62 : 56);
      var alpha = Math.min(1, twinkle * depthBoost * (p.outer ? 0.62 : 0.88) * currentLuminance);

      if (r > 1.35) {
        var glow = ctx.createRadialGradient(item.sx, item.sy, 0, item.sx, item.sy, r * 2.6);
        glow.addColorStop(0, 'hsla(' + h + ',' + sat + '%,' + (theme.dark ? 92 : 76) + '%,' + alpha + ')');
        glow.addColorStop(0.5, 'hsla(' + h + ',' + sat + '%,' + lum + '%,' + (alpha * 0.36) + ')');
        glow.addColorStop(1, 'hsla(' + h + ',' + sat + '%,' + lum + '%,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(item.sx, item.sy, r * 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'hsla(' + h + ',' + sat + '%,' + lum + '%,' + alpha + ')';
        ctx.beginPath();
        ctx.arc(item.sx, item.sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function syncPhaseLabels(phase) {
    if (!wrap) {
      return;
    }
    var labelEl = wrap.querySelector('[data-role="breath-label"]');
    var hintEl = wrap.querySelector('[data-role="breath-hint"]');
    var metaEl = wrap.querySelector('[data-role="breath-meta"]');
    var countEl = wrap.querySelector('[data-role="breath-count"]');

    if (!phase) {
      countEl.textContent = '静';
      labelEl.textContent = '准备开始';
      hintEl.textContent = getMode().desc;
      metaEl.textContent = cycles ? '已完成 ' + cycles + ' 轮呼吸循环 · 拖动球体可旋转视角' : '选一种节律，轻触或滑动光球感受立体律动';
      return;
    }
    labelEl.textContent = phase.label;
    hintEl.textContent = phase.hint;
    metaEl.textContent = '第 ' + (cycles + 1) + ' 轮循环 · 轻滑球体可调节 3D 视角';
  }

  function syncButton() {
    if (!wrap) {
      return;
    }
    var btn = wrap.querySelector('[data-breath-toggle]');
    if (btn) {
      btn.textContent = running ? '暂停休息' : '开始呼吸';
    }
  }

  function start() {
    running = true;
    phaseIdx = 0;
    phaseStartMs = performance.now();
    lastDisplayedSec = -1;
    syncButton();
    syncPhaseLabels(getMode().phases[0]);
    spawnRipple();
    ensureLoop();
  }

  function stop() {
    running = false;
    lastDisplayedSec = -1;
    syncButton();
    syncPhaseLabels(null);
  }

  function ensureLoop() {
    if (!rafId && wrap && wrap.classList.contains('is-open')) {
      lastFrameMs = 0;
      rafId = global.requestAnimationFrame(renderFrame);
    }
  }

  function setupCanvas() {
    canvas = wrap.querySelector('[data-role="breath-canvas"]');
    if (!canvas) {
      return;
    }
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = STAGE_SIZE * dpr;
    canvas.height = STAGE_SIZE * dpr;
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    /* 交互式 3D 指针倾角 */
    canvas.addEventListener('pointermove', function (e) {
      var rect = canvas.getBoundingClientRect();
      var nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      var ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetRotX = 0.22 + ny * 0.65;
      targetYawOffset = nx * 0.85;
    });
    canvas.addEventListener('pointerleave', function () {
      targetRotX = 0.22;
      targetYawOffset = 0;
    });
  }

  function buildModal() {
    initParticles();
    var modes = C.BREATH_MODES || [];
    var html =
      '<div class="studio-overlay" data-breath-close></div>' +
      '<div class="studio-modal breath-modal" role="dialog" aria-modal="true" aria-label="呼吸引导">' +
        '<div class="studio-modal-head">' +
          '<span class="studio-modal-title">片刻宁静</span>' +
          '<button type="button" class="studio-x" data-breath-close aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="breath-modes">' +
          modes.map(function (m) {
            return '<button type="button" class="breath-mode-btn' + (m.id === activeModeId ? ' is-active' : '') +
              '" data-breath-mode="' + m.id + '">' + m.name + '</button>';
          }).join('') +
        '</div>' +
        '<div class="breath-stage-3d" data-role="breath-stage">' +
          '<canvas class="breath-canvas" data-role="breath-canvas" width="280" height="280" aria-label="3D 粒子呼吸雕塑"></canvas>' +
          '<span class="breath-count-overlay" data-role="breath-count">静</span>' +
        '</div>' +
        '<div class="breath-phase-label" data-role="breath-label">准备开始</div>' +
        '<p class="breath-phase-hint" data-role="breath-hint"></p>' +
        '<p class="breath-meta" data-role="breath-meta"></p>' +
        '<div class="breath-controls">' +
          '<button type="button" class="btn" data-breath-toggle>开始呼吸</button>' +
        '</div>' +
      '</div>';

    wrap = document.createElement('div');
    wrap.className = 'studio-wrap breath-wrap';
    wrap.innerHTML = html;
    document.body.appendChild(wrap);
    setupCanvas();

    wrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-breath-close]')) {
        close();
        return;
      }
      var modeBtn = e.target.closest('[data-breath-mode]');
      if (modeBtn) {
        activeModeId = modeBtn.dataset.breathMode;
        wrap.querySelectorAll('[data-breath-mode]').forEach(function (b) {
          b.classList.toggle('is-active', b.dataset.breathMode === activeModeId);
        });
        cycles = 0;
        if (running) {
          start();
        } else {
          syncPhaseLabels(null);
        }
        return;
      }
      if (e.target.closest('[data-breath-toggle]')) {
        if (running) {
          stop();
        } else {
          start();
        }
      }
    });
  }

  function open() {
    if (!wrap) {
      buildModal();
    }
    cycles = 0;
    stop();
    wrap.classList.add('is-open');
    ensureLoop();
  }

  function close() {
    stop();
    if (wrap) {
      wrap.classList.remove('is-open');
    }
    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-action="open-breath"]')) {
      open();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      close();
    }
  });

  global.Diary.BreathService = {
    open: open,
    close: close
  };
})(window);
