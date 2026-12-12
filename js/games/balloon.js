/* KeyQuest mini-game: Lễ Hội Bóng Bay (balloon)
 * Sunset fair. Balloons carrying words float up; a kid with a toy dart
 * blaster fires a dart on every correct key and pops a balloon when its
 * word is complete. Balloons that escape off the top cost a heart.
 * Pixel-art sprites: AntumDeluge (CC-BY 3.0), Sunny Land (CC0), DCSS (CC0) & Kenney (CC0) — see assets/balloon/CREDITS.md
 */
(function () {
  'use strict';

  var HORIZON = 430;
  var KX = 480, KY = 528;         // kid feet position
  var ESCAPE_Y = 34;              // balloon centre above this → escaped
  var RX = 32, RY = 38;

  var PALETTE = [
    ['#ffc9c9', '#ff6b6b', '#a61e1e'],
    ['#fff3bf', '#fcc419', '#b35c00'],
    ['#d0ebff', '#4dabf7', '#1450a3'],
    ['#d3f9d8', '#51cf66', '#1f6b2e'],
    ['#f3d9fa', '#cc5de8', '#702283'],
    ['#ffe8cc', '#ff922b', '#a63c06'],
    ['#ffdeeb', '#f06595', '#9c1b4f'],
    ['#c5f6fa', '#22b8cf', '#0b6372']
  ];
  var CONFETTI = ['#ff6b6b', '#fcc419', '#51cf66', '#4dabf7', '#cc5de8', '#ff922b', '#f06595', '#ffffff'];

  function hash(n) { var x = Math.sin(n * 91.7 + 47.3) * 43758.5453; return x - Math.floor(x); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rrect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function angleLerp(a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  // ---------- Pixel-art sprite loader & file://-safe flash tint ----------
  var SPRITE_BASE = 'assets/balloon/';
  var SPRITES = {};
  function preloadSprite(key) {
    if (SPRITES[key]) return SPRITES[key];
    var rec = { img: new Image(), ready: false, failed: false };
    rec.img.onload = function () { rec.ready = true; };
    rec.img.onerror = function () { rec.failed = true; };
    rec.img.src = SPRITE_BASE + key + '.png';
    SPRITES[key] = rec;
    return rec;
  }

  var ASSET_KEYS = [
    'bg_sky', 'ground', 'tent_red', 'tent_blue', 'tent_amber',
    'ferris_base', 'ferris_gondola', 'fair_props',
    'crate', 'kid', 'blaster', 'muzzle', 'balloons', 'dart', 'pop_burst'
  ];
  for (var ai = 0; ai < ASSET_KEYS.length; ai++) preloadSprite(ASSET_KEYS[ai]);

  var tintCanvas = null, tintCtx = null;
  function getTintBuffer(w, h) {
    if (!tintCanvas && typeof document !== 'undefined') {
      tintCanvas = document.createElement('canvas');
      tintCtx = tintCanvas.getContext('2d');
    }
    if (!tintCanvas || !tintCtx) return null;
    if (tintCanvas.width !== w || tintCanvas.height !== h) {
      tintCanvas.width = w;
      tintCanvas.height = h;
    }
    return tintCtx;
  }

  // Dedicated 112x112 pixel-art buffer for crisp 3x rotating Ferris wheel spokes & rim
  var wheelCanvas = null, wheelCtx = null;
  function getWheelBuffer() {
    if (!wheelCanvas && typeof document !== 'undefined') {
      wheelCanvas = document.createElement('canvas');
      wheelCanvas.width = 112;
      wheelCanvas.height = 112;
      wheelCtx = wheelCanvas.getContext('2d');
    }
    return wheelCtx;
  }

  function plotLine(ctx, x0, y0, x1, y1, col) {
    x0 = Math.round(x0); y0 = Math.round(y0);
    x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    var dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    var err = dx + dy;
    ctx.fillStyle = col;
    while (true) {
      ctx.fillRect(x0, y0, 1, 1);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  function plotCircle(ctx, cx, cy, r, col, thick) {
    ctx.fillStyle = col;
    var steps = Math.max(48, Math.round(r * 7));
    for (var i = 0; i < steps; i++) {
      var a = (i / steps) * Math.PI * 2;
      var px = Math.round(cx + Math.cos(a) * r);
      var py = Math.round(cy + Math.sin(a) * r);
      ctx.fillRect(px, py, thick ? 2 : 1, thick ? 2 : 1);
    }
  }

  function drawFrame(g, key, frameIdx, fw, fh, dx, dy, dw, dh, flashCol) {
    var rec = SPRITES[key];
    if (!rec || !rec.ready || !rec.img.naturalWidth) return false;
    var sx = frameIdx * fw;
    if (sx + fw > rec.img.naturalWidth) sx = 0;
    g.imageSmoothingEnabled = false;
    if (flashCol) {
      var tc = getTintBuffer(fw, fh);
      if (tc) {
        tc.imageSmoothingEnabled = false;
        tc.globalCompositeOperation = 'source-over';
        tc.clearRect(0, 0, fw, fh);
        tc.drawImage(rec.img, sx, 0, fw, fh, 0, 0, fw, fh);
        tc.globalCompositeOperation = 'source-atop';
        tc.fillStyle = flashCol;
        tc.fillRect(0, 0, fw, fh);
        tc.globalCompositeOperation = 'source-over';
        g.drawImage(tintCanvas, 0, 0, fw, fh, Math.round(dx), Math.round(dy), dw, dh);
        return true;
      }
    }
    g.drawImage(rec.img, sx, 0, fw, fh, Math.round(dx), Math.round(dy), dw, dh);
    return true;
  }

  function drawWhole(g, key, dx, dy, scale) {
    var rec = SPRITES[key];
    if (!rec || !rec.ready || !rec.img.naturalWidth) return false;
    g.imageSmoothingEnabled = false;
    g.drawImage(rec.img, Math.round(dx), Math.round(dy), rec.img.naturalWidth * scale, rec.img.naturalHeight * scale);
    return true;
  }

  TT.registerGame({
    id: 'balloon',
    name: 'Lễ Hội Bóng Bay',
    icon: '🎈',
    desc: 'Gõ chữ trên bóng bay để bắn phi tiêu làm nổ bóng trước khi nó bay mất!',

    create: function (api) {
      var W = api.W, H = api.H;
      var lv = api.level || {};
      var SPD = clamp(+lv.speed || 0, 0, 1);
      var GOAL = Math.max(1, (lv.goal | 0) || 10);
      var gentle = SPD < 0.2;

      // ---------- difficulty ----------
      var maxOn = gentle ? 1 : Math.min(6, 2 + Math.round(SPD * 4));
      var spawnGap = (gentle ? 1.0 : lerp(3.2, 0.8, SPD)) * (lv.mode === 'char' && !gentle ? 0.6 : 1);
      var baseRise = 30 + SPD * 85;   // px/s  (≈18s to escape at speed 0, ≈5s at speed 1)

      // ---------- state ----------
      var toSpawn = GOAL, pending = [];
      var balloons = [], darts = [], confetti = [], strings = [], shreds = [], bursts = [];
      var cleared = 0, locked = null, lastTarget;
      var spawnTimer = gentle ? 0.8 : 0.5;
      var finished = false, finishT = 0;
      var time = 0;
      var kid = { aim: -Math.PI / 2, recoil: 0, sad: 0, cheer: 0, blink: 2, mouth: 0 };

      var stars = [];
      for (var i = 0; i < 36; i++) {
        stars.push({
          x: Math.round(hash(i) * (W / 3)) * 3,
          y: Math.round((8 + hash(i + 100) * 140) / 3) * 3,
          big: hash(i + 200) > 0.72,
          p: hash(i + 300) * 6
        });
      }

      var skyGrad = null, groundGrad = null, gradCtx = null;

      api.progress(0, GOAL);

      // ---------- targeting ----------
      function mostDangerous() {
        var best = null;
        for (var i = 0; i < balloons.length; i++) {
          var b = balloons[i];
          if (b.state === 'float' && (!best || b.y < best.y)) best = b;
        }
        return best;
      }
      function refreshTarget() {
        var ch = null;
        if (locked) ch = locked.token.charAt(locked.typed);
        else { var d = mostDangerous(); if (d) ch = d.token.charAt(0); }
        if (ch !== lastTarget) { lastTarget = ch; api.setTarget(ch); }
      }

      // ---------- spawning ----------
      function pickX() {
        var bestX = W / 2, bestD = -1;
        for (var k = 0; k < 10; k++) {
          var x = api.rand(110, W - 110);
          var d = 1e9;
          for (var i = 0; i < balloons.length; i++) {
            var b = balloons[i];
            var dy = Math.abs(b.y - H) * 0.5;
            d = Math.min(d, Math.abs(b.x0 - x) + dy);
          }
          if (d > bestD) { bestD = d; bestX = x; }
        }
        return bestX;
      }
      function spawn() {
        var token = pending.length ? pending.shift() : (toSpawn--, api.nextToken());
        var lenF = 1 + 0.05 * Math.max(0, token.length - 1);
        var x = pickX();
        var colIdx = (Math.random() * PALETTE.length) | 0;
        balloons.push({
          token: token, typed: 0,
          x0: x, x: x, y: H + 60,
          vy: (baseRise / lenF) * api.rand(0.9, 1.1),
          colIdx: colIdx,
          col: PALETTE[colIdx],
          swayA: api.rand(10, 22), swayF: api.rand(0.6, 1.1), ph: Math.random() * 6,
          state: 'float', st: 0, wob: 0, alpha: 1, tilt: 0
        });
      }
      function activeCount() {
        var n = 0;
        for (var i = 0; i < balloons.length; i++) if (balloons[i].state !== 'escape') n++;
        return n;
      }
      function lowestY() {
        var m = -1e9;
        for (var i = 0; i < balloons.length; i++) if (balloons[i].y > m) m = balloons[i].y;
        return m;
      }

      // ---------- kid / darts ----------
      function muzzle() {
        var sx = KX + 14, sy = KY - 62;
        var L = 46 - kid.recoil * 8;
        return { x: sx + Math.cos(kid.aim) * L, y: sy + Math.sin(kid.aim) * L };
      }
      function fireAt(b, final) {
        kid.aim = Math.atan2(b.y - (KY - 62), b.x - (KX + 14));
        kid.recoil = 1; kid.mouth = 1;
        var m = muzzle();
        darts.push({ x: m.x, y: m.y, a: kid.aim, target: b, final: final, t: 0 });
        if (final) api.sfx('whoosh');
      }

      function popBalloon(b) {
        b.state = 'gone';
        api.sfx('pop');
        api.fx.burst(b.x, b.y, b.col[1], 16);
        api.fx.shake(3);
        api.fx.text(b.x, b.y - 50, '+' + b.token.length * 10, '#fde047');
        if (bursts.length > 12) bursts.shift();
        bursts.push({ x: b.x, y: b.y, t: 0 });
        for (var i = 0; i < 26 && confetti.length < 320; i++) {
          var a = Math.random() * Math.PI * 2, s = api.rand(120, 380);
          confetti.push({
            x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120,
            rot: Math.random() * 6, vr: api.rand(-12, 12), w: api.rand(5, 9), h: api.rand(3, 5),
            c: CONFETTI[(Math.random() * CONFETTI.length) | 0], t: 0, life: api.rand(1.1, 1.8), ph: Math.random() * 6
          });
        }
        for (i = 0; i < 6; i++) {
          var a2 = Math.random() * Math.PI * 2;
          shreds.push({ x: b.x + Math.cos(a2) * 18, y: b.y + Math.sin(a2) * 18, vx: Math.cos(a2) * 160, vy: Math.sin(a2) * 160 - 60, rot: Math.random() * 6, vr: api.rand(-15, 15), c: b.col[1], t: 0 });
        }
        strings.push({ x: b.x, y: b.y + RY + 6, vx: api.rand(-20, 20), vy: -40, rot: 0, vr: api.rand(-1.5, 1.5), t: 0, ph: b.ph });
        kid.cheer = 0.6;
      }

      function escape(b) {
        b.state = 'escape';
        api.damage();
        api.sfx('hurt');
        api.fx.shake(9);
        api.fx.flash('rgba(239,68,68,0.25)');
        pending.push(b.token);
        if (locked === b) locked = null;
        kid.sad = 1.4;
      }

      function complete(b) {
        cleared++;
        api.progress(cleared, GOAL);
        b.state = 'doomed'; b.st = 0;
        if (locked === b) locked = null;
        fireAt(b, true);
      }

      // ---------- typing ----------
      function onKey(ch) {
        if (finished || ch === ' ') return;
        if (locked) {
          if (locked.token.charAt(locked.typed) === ch) {
            locked.typed++;
            api.hit();
            if (locked.typed >= locked.token.length) complete(locked);
            else fireAt(locked, false);
          } else {
            api.miss();
          }
        } else {
          var best = null;
          for (var i = 0; i < balloons.length; i++) {
            var b = balloons[i];
            if (b.state === 'float' && b.token.charAt(0) === ch && (!best || b.y < best.y)) best = b;
          }
          if (best) {
            locked = best; best.typed = 1;
            api.hit();
            if (best.typed >= best.token.length) complete(best);
            else fireAt(best, false);
          } else {
            api.miss();
          }
        }
        refreshTarget();
      }

      // ---------- update ----------
      function update(dt) {
        time += dt;

        if (!finished && (toSpawn > 0 || pending.length) && activeCount() < maxOn) {
          spawnTimer -= dt;
          if (spawnTimer <= 0 && lowestY() < H - 40) {
            spawn();
            spawnTimer = spawnGap * api.rand(0.8, 1.25);
          }
        }

        var i, b;
        for (i = balloons.length - 1; i >= 0; i--) {
          b = balloons[i];
          b.wob = Math.max(0, b.wob - dt * 3);
          var sway = Math.sin(time * b.swayF + b.ph);
          b.x = b.x0 + sway * b.swayA;
          b.tilt = Math.cos(time * b.swayF + b.ph) * 0.08;
          if (b.state === 'float') {
            b.y -= b.vy * dt;
            if (b.y < ESCAPE_Y) escape(b);
          } else if (b.state === 'doomed') {
            b.y -= b.vy * dt * 0.3;
            b.st += dt;
            if (b.st > 0.7) popBalloon(b); // safety net if the dart somehow missed
          } else if (b.state === 'escape') {
            b.vy += 600 * dt;
            b.y -= b.vy * dt;
            b.alpha = Math.max(0, b.alpha - dt * 2);
            if (b.y < -150 || b.alpha <= 0) b.state = 'gone';
          }
          if (b.state === 'gone') balloons.splice(i, 1);
        }

        // darts
        for (i = darts.length - 1; i >= 0; i--) {
          var d = darts[i];
          d.t += dt;
          var tg = d.target;
          var step = 1500 * dt;
          if (tg && (tg.state === 'float' || tg.state === 'doomed')) {
            var dx = tg.x - d.x, dy = tg.y - d.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            d.a = Math.atan2(dy, dx);
            if (dist <= step + 14) {
              if (d.final) popBalloon(tg);
              else {
                tg.wob = 1;
                api.fx.burst(d.x + dx * 0.6, d.y + dy * 0.6, '#ffffff', 5);
              }
              darts.splice(i, 1);
              continue;
            }
          }
          d.x += Math.cos(d.a) * step;
          d.y += Math.sin(d.a) * step;
          if (d.y < -40 || d.x < -40 || d.x > W + 40 || d.t > 2) darts.splice(i, 1);
        }

        // kid
        var tgt = locked || mostDangerous();
        var want = tgt ? Math.atan2(tgt.y - (KY - 62), tgt.x - (KX + 14)) : -Math.PI / 2 + Math.sin(time * 0.8) * 0.2;
        want = clamp(want, -Math.PI + 0.25, -0.25);
        kid.aim = angleLerp(kid.aim, want, 1 - Math.pow(0.0005, dt));
        kid.recoil = Math.max(0, kid.recoil - dt * 6);
        kid.mouth = Math.max(0, kid.mouth - dt * 4);
        kid.sad = Math.max(0, kid.sad - dt);
        kid.cheer = Math.max(0, kid.cheer - dt);
        kid.blink -= dt;
        if (kid.blink < -0.12) kid.blink = api.rand(2, 4.5);

        // particles & pop bursts
        for (i = bursts.length - 1; i >= 0; i--) {
          bursts[i].t += dt;
          if (bursts[i].t > 0.36) bursts.splice(i, 1);
        }
        for (i = confetti.length - 1; i >= 0; i--) {
          var c = confetti[i];
          c.t += dt;
          c.vx *= Math.pow(0.25, dt); c.vy = c.vy * Math.pow(0.4, dt) + 420 * dt;
          c.x += (c.vx + Math.sin(c.t * 8 + c.ph) * 30) * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
          if (c.t > c.life || c.y > H + 20) confetti.splice(i, 1);
        }
        for (i = shreds.length - 1; i >= 0; i--) {
          var s = shreds[i];
          s.t += dt; s.vy += 700 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
          if (s.t > 0.9) shreds.splice(i, 1);
        }
        for (i = strings.length - 1; i >= 0; i--) {
          var st = strings[i];
          st.t += dt; st.vy += 380 * dt; st.x += st.vx * dt; st.y += st.vy * dt; st.rot += st.vr * dt;
          if (st.y > H + 120) strings.splice(i, 1);
        }

        // win
        if (!finished && cleared >= GOAL) {
          var busy = false;
          for (i = 0; i < balloons.length; i++) if (balloons[i].state === 'doomed') busy = true;
          if (!busy) {
            finished = true; finishT = 0;
            api.sfx('powerup');
            api.fx.text(W / 2, 200, 'Tuyệt vời!', '#fde047');
            for (i = 0; i < 80; i++) {
              confetti.push({
                x: api.rand(0, W), y: api.rand(-60, 0), vx: api.rand(-40, 40), vy: api.rand(40, 160),
                rot: Math.random() * 6, vr: api.rand(-10, 10), w: api.rand(6, 10), h: api.rand(3, 5),
                c: CONFETTI[(Math.random() * CONFETTI.length) | 0], t: 0, life: 3, ph: Math.random() * 6
              });
            }
          }
        }
        if (finished) {
          kid.cheer = 0.5;
          finishT += dt;
          if (finishT >= 1.4 && finishT - dt < 1.4) api.complete();
        }

        refreshTarget();
      }

      // ---------- drawing: pixel-art sunset fair scene ----------
      function ensureGrads(g) {
        if (gradCtx === g && skyGrad) return;
        gradCtx = g;
        skyGrad = g.createLinearGradient(0, 0, 0, HORIZON);
        skyGrad.addColorStop(0, '#18123c');
        skyGrad.addColorStop(0.45, '#7e226e');
        skyGrad.addColorStop(0.85, '#f0784c');
        skyGrad.addColorStop(1, '#ffd980');
        groundGrad = g.createLinearGradient(0, HORIZON, 0, H);
        groundGrad.addColorStop(0, '#5b2a5e');
        groundGrad.addColorStop(1, '#1e0f2e');
      }

      function drawSky(g) {
        if (!drawWhole(g, 'bg_sky', 0, 0, 3)) {
          g.fillStyle = skyGrad;
          g.fillRect(0, 0, W, HORIZON + 8);
        }
        // Twinkling 3x3 pixel stars in the twilight sky
        for (var i = 0; i < stars.length; i++) {
          var s = stars[i];
          var tw = Math.sin(time * 2.1 + s.p);
          if (tw < -0.35) continue;
          var a = (0.45 + 0.55 * tw) * (1 - s.y / 190);
          g.fillStyle = 'rgba(255,248,220,' + a.toFixed(3) + ')';
          g.fillRect(s.x, s.y, 3, 3);
          if (s.big && tw > 0.45) {
            g.fillStyle = 'rgba(255,235,170,' + (a * 0.55).toFixed(3) + ')';
            g.fillRect(s.x - 3, s.y, 3, 3);
            g.fillRect(s.x + 3, s.y, 3, 3);
            g.fillRect(s.x, s.y - 3, 3, 3);
            g.fillRect(s.x, s.y + 3, 3, 3);
          }
        }
      }

      function drawFerris(g) {
        var cx = 770, cy = 248;
        var R = 48; // pixel-art wheel radius (48 * 3 = 144 screen px)
        var rot = time * 0.12;

        // 1. Render rotating spokes, double rim, and twinkling lights onto crisp 112x112 pixel buffer
        var wc = getWheelBuffer();
        if (wc) {
          wc.clearRect(0, 0, 112, 112);
          var wcx = 56, wcy = 56;
          for (var i = 0; i < 12; i++) {
            var a = rot + i * Math.PI / 6;
            plotLine(wc, wcx, wcy, wcx + Math.cos(a) * R, wcy + Math.sin(a) * R, '#2a1044');
          }
          plotCircle(wc, wcx, wcy, R * 0.62, '#3a185a', false);
          plotCircle(wc, wcx, wcy, R, '#240c3c', true);
          plotCircle(wc, wcx, wcy, R - 1, '#582476', false);
          // Twinkling warm golden rim bulbs
          for (i = 0; i < 24; i++) {
            var a2 = rot + i * Math.PI / 12;
            var on = (Math.floor(time * 4) + i) % 3 !== 0;
            var bx = Math.round(wcx + Math.cos(a2) * R);
            var by = Math.round(wcy + Math.sin(a2) * R);
            wc.fillStyle = on ? '#ffec99' : '#6b3a80';
            wc.fillRect(bx, by, 1, 1);
          }
          g.imageSmoothingEnabled = false;
          g.drawImage(wheelCanvas, cx - 168, cy - 168, 336, 336);
        }

        // 2. Ferris wheel A-frame tower base (56x70 at 3x = 168x210, hub sits at y=8*3=24)
        drawWhole(g, 'ferris_base', cx - 84, cy - 24, 3);

        // 3. Hanging pixel-art gondolas (12x12 at 3x = 36x36)
        var screenR = R * 3;
        for (var k = 0; k < 8; k++) {
          var a3 = rot + k * Math.PI / 4;
          var gx = Math.round(cx + Math.cos(a3) * screenR);
          var gy = Math.round(cy + Math.sin(a3) * screenR);
          var sw = Math.sin(time * 1.5 + k) * 0.08;
          g.save();
          g.translate(gx, gy);
          g.rotate(sw);
          drawWhole(g, 'ferris_gondola', -18, -3, 3);
          g.restore();
        }
      }

      function drawTentsAndProps(g) {
        var flagFrame = Math.floor(time * 3) % 2;
        // Back props & tents along the fairground horizon
        // Amber center-left tent (46x40 at 3x = 138x120)
        drawFrame(g, 'tent_amber', flagFrame, 46, 40, 385 - 69, HORIZON - 114, 138, 120, null);
        // Red left main tent (66x56 at 3x = 198x168)
        drawFrame(g, 'tent_red', flagFrame, 66, 56, 136 - 99, HORIZON - 162, 198, 168, null);
        // Blue right tent (56x48 at 3x = 168x144)
        drawFrame(g, 'tent_blue', flagFrame, 56, 48, 608 - 84, HORIZON - 138, 168, 144, null);

        // Fairground props: twilight bushes, archery target, lamp posts (20x28 at 3x = 60x84)
        drawFrame(g, 'fair_props', 2, 20, 28, 12,  HORIZON - 78, 60, 84, null);
        drawFrame(g, 'fair_props', 1, 20, 28, 250, HORIZON - 78, 60, 84, null);
        drawFrame(g, 'fair_props', 0, 20, 28, 468, HORIZON - 78, 60, 84, null);
        drawFrame(g, 'fair_props', 2, 20, 28, 706, HORIZON - 78, 60, 84, null);
        drawFrame(g, 'fair_props', 0, 20, 28, 886, HORIZON - 78, 60, 84, null);

        // Warm pixel lantern glow halos on the two lamp posts
        var lamps = [498, 916];
        for (var i = 0; i < lamps.length; i++) {
          var pulse = 0.2 + 0.06 * Math.sin(time * 3.5 + i * 2);
          g.fillStyle = 'rgba(255,224,120,' + pulse.toFixed(3) + ')';
          g.fillRect(lamps[i] - 12, HORIZON - 78, 24, 24);
          g.fillStyle = 'rgba(255,244,180,0.45)';
          g.fillRect(lamps[i] - 6, HORIZON - 72, 12, 12);
        }
      }

      function drawLights(g) {
        // Pixel-stepped string lights draped between tents
        var pts = [[36, 354], [216, 336], [386, 348], [566, 330], [706, 342], [942, 336]];
        var k = 0;
        for (var i = 0; i < pts.length - 1; i++) {
          var a = pts[i], b = pts[i + 1];
          var mx = (a[0] + b[0]) / 2, my = Math.max(a[1], b[1]) + 28;
          // Stepped pixel cord
          g.fillStyle = '#240c38';
          for (var s = 0; s <= 24; s++) {
            var tt = s / 24, uu = 1 - tt;
            var wx = Math.round((uu * uu * a[0] + 2 * uu * tt * mx + tt * tt * b[0]) / 3) * 3;
            var wy = Math.round((uu * uu * a[1] + 2 * uu * tt * my + tt * tt * b[1]) / 3) * 3;
            g.fillRect(wx, wy, 3, 3);
          }
          // Glowing pixel bulbs
          for (var t = 0.12; t < 0.95; t += 0.18) {
            var u = 1 - t;
            var x = Math.round((u * u * a[0] + 2 * u * t * mx + t * t * b[0]) / 3) * 3;
            var y = Math.round((u * u * a[1] + 2 * u * t * my + t * t * b[1]) / 3) * 3 + 3;
            var on = Math.sin(time * 3 + k * 1.7) > -0.3;
            var c = CONFETTI[k % 7];
            if (on) {
              g.globalAlpha = 0.32; g.fillStyle = c;
              g.fillRect(x - 3, y - 3, 12, 12);
              g.globalAlpha = 1;
            }
            g.fillStyle = on ? c : '#462c58';
            g.fillRect(x, y, 6, 6);
            if (on) {
              g.fillStyle = '#ffffff';
              g.fillRect(x, y, 3, 3);
            }
            k++;
          }
        }
      }

      function drawBunting(g, y0, sag, seed) {
        // Pixel-stepped carnival pennant bunting across the top
        var x0 = -12, x1 = W + 12;
        g.fillStyle = 'rgba(255,244,220,0.85)';
        for (var sx = 0; sx <= 96; sx++) {
          var st = sx / 96, su = 1 - st;
          var cx = Math.round((su * su * x0 + 2 * su * st * (W / 2) + st * st * x1) / 3) * 3;
          var cy = Math.round((su * su * y0 + 2 * su * st * (y0 + sag * 2) + st * st * y0) / 3) * 3;
          g.fillRect(cx, cy, 3, 3);
        }
        var n = 22;
        for (var i = 0; i < n; i++) {
          var t = (i + 0.5) / n, u = 1 - t;
          var x = Math.round((u * u * x0 + 2 * u * t * (W / 2) + t * t * x1) / 3) * 3;
          var y = Math.round((u * u * y0 + 2 * u * t * (y0 + sag * 2) + t * t * y0) / 3) * 3 + 3;
          var sw = Math.round(Math.sin(time * 2.4 + i * 0.7 + seed) * 2) * 3;
          var col = CONFETTI[(i + seed) % 7];
          // Crisp 3px-stepped pixel triangle pennant (5 rows tall = 15px)
          for (var row = 0; row < 6; row++) {
            var hw = (5 - row) * 3;
            var rx = x + Math.round((sw * row) / 6);
            g.fillStyle = '#1d0b2b';
            g.fillRect(rx - hw - 3, y + row * 3, hw * 2 + 9, 3);
            g.fillStyle = col;
            g.fillRect(rx - hw, y + row * 3, hw * 2 + 3, 3);
          }
        }
      }

      function drawGround(g) {
        var rec = SPRITES.ground;
        if (rec && rec.ready && rec.img.naturalWidth) {
          g.imageSmoothingEnabled = false;
          var tw = rec.img.naturalWidth * 3;  // 192
          var th = rec.img.naturalHeight * 3; // 114
          for (var x = 0; x < W; x += tw) {
            g.drawImage(rec.img, x, HORIZON - 12, tw, th);
          }
          // Fill any bottom pixel strip neatly
          g.fillStyle = '#1c0d2c';
          g.fillRect(0, HORIZON - 12 + th, W, H);
          return;
        }
        g.fillStyle = groundGrad;
        g.fillRect(0, HORIZON, W, H - HORIZON);
      }

      // ---------- drawing: pixel-art balloons ----------
      function drawString(g, x, y, len, bend) {
        // Stepped 3px pixel string swaying cleanly below the balloon knot
        g.fillStyle = 'rgba(255,244,235,0.8)';
        var steps = 16;
        for (var i = 0; i <= steps; i++) {
          var t = i / steps, u = 1 - t;
          var px = u * u * u * x + 3 * u * u * t * (x + bend) + 3 * u * t * t * (x - bend) + t * t * t * (x + bend * 0.5);
          var py = y + t * len;
          g.fillRect(Math.round(px / 2) * 2, Math.round(py / 2) * 2, 2, 4);
        }
      }

      function drawBalloon(g, b) {
        if (b.state === 'gone') return;
        g.save();
        g.globalAlpha = b.alpha;
        // string
        var bend = Math.cos(time * b.swayF + b.ph) * 10;
        drawString(g, b.x, b.y + RY - 2, 68, bend);
        g.translate(Math.round(b.x), Math.round(b.y));
        g.rotate(b.tilt);
        var w = b.wob;
        var sx = 1 + Math.sin(time * 40) * 0.09 * w, sy = 1 - Math.sin(time * 40) * 0.09 * w;
        if (b.state === 'doomed') { sx *= 1.08; sy *= 1.08; }
        g.scale(sx, sy);

        var flashCol = (b.wob > 0.65 || (b.state === 'doomed' && Math.floor(time * 24) % 2 === 0)) ? '#ffffff' : null;
        // Draw crisp 16x20 AntumDeluge pixel balloon at 4x = 64x80!
        if (!drawFrame(g, 'balloons', b.colIdx, 16, 20, -32, -40, 64, 80, flashCol)) {
          g.fillStyle = flashCol || b.col[1];
          rrect(g, -RX, -RY, RX * 2, RY * 2, RX); g.fill();
        }
        g.restore();
      }

      function drawLabel(g, b) {
        if (b.state === 'escape' || b.state === 'gone') return;
        var danger = b.state === 'float' && b.y < 160;
        var opts = {
          typed: b.state === 'doomed' ? b.token.length : b.typed,
          size: gentle ? 28 : 24,
          active: locked === b
        };
        if (danger && locked !== b) opts.bg = 'rgba(153,27,27,' + (0.85 + Math.sin(time * 10) * 0.1).toFixed(3) + ')';
        if (b.state === 'doomed') opts.bg = 'rgba(22,101,52,0.92)';
        api.drawToken(g, b.token, b.x, b.y + 2, opts);
      }

      // ---------- drawing: pixel-art kid & dart blaster ----------
      function drawKid(g) {
        var bob = Math.round(Math.sin(time * 3) * 1.5 + (kid.cheer > 0 ? -Math.abs(Math.sin(time * 14)) * 8 : 0));

        // Pixel drop shadow under crate
        g.fillStyle = 'rgba(12,4,22,0.45)';
        g.fillRect(KX - 52, KY + 10, 104, 8);

        // Sunny Land wooden crate (32x12 at 3x = 96x36)
        if (!drawWhole(g, 'crate', KX - 48, KY - 20, 3)) {
          g.fillStyle = '#8b5a2b';
          g.fillRect(KX - 44, KY - 12, 88, 24);
        }

        // Kid character (32x32 at 3x = 96x96)
        // Frames: 0=idle, 1=blink, 2=cheer, 3=sad
        var frame = 0;
        if (kid.sad > 0) frame = 3;
        else if (kid.cheer > 0) frame = 2;
        else if (kid.blink < 0) frame = 1;

        var kx0 = KX - 48;
        var ky0 = KY - 110 + bob;
        if (!drawFrame(g, 'kid', frame, 32, 32, kx0, ky0, 96, 96, null)) {
          g.fillStyle = '#20c997';
          rrect(g, KX - 20, KY - 80 + bob, 40, 64, 8); g.fill();
        }

        // Rotating pixel-art toy dart blaster arm (24x14 at 3x = 72x42)
        g.save();
        g.translate(KX + 14, KY - 62 + bob);
        g.rotate(kid.aim);
        g.translate(-Math.round(kid.recoil * 9), 0);
        if (!drawWhole(g, 'blaster', -6, -21, 3)) {
          g.fillStyle = '#f59f00';
          g.fillRect(0, -6, 38, 12);
        }
        g.restore();

        // Crisp Kenney pixel-shmup star muzzle flash!
        if (kid.recoil > 0.45) {
          var m = muzzle();
          drawWhole(g, 'muzzle', m.x - 24, m.y - 24 + bob, 3);
        }
      }

      function drawDarts(g) {
        for (var i = 0; i < darts.length; i++) {
          var d = darts[i];
          g.save();
          g.translate(Math.round(d.x), Math.round(d.y));
          g.rotate(d.a);
          // Stepped pixel motion trail behind dart
          g.fillStyle = d.final ? 'rgba(253,224,71,0.85)' : 'rgba(255,255,255,0.65)';
          g.fillRect(-30, -2, 12, 4);
          g.fillStyle = d.final ? 'rgba(253,224,71,0.4)' : 'rgba(255,255,255,0.3)';
          g.fillRect(-44, -2, 10, 4);
          // Pixel-art dart sprite (16x9 at 3x = 48x27)
          if (!drawFrame(g, 'dart', d.final ? 1 : 0, 16, 9, -24, -14, 48, 27, null)) {
            g.fillStyle = '#e9ecef';
            g.fillRect(-14, -2, 26, 4);
          }
          g.restore();
        }
      }

      function drawParticles(g) {
        var i;
        // Sunny Land star-puff pop bursts!
        for (i = 0; i < bursts.length; i++) {
          var bu = bursts[i];
          var bf = Math.min(5, Math.floor((bu.t / 0.36) * 6));
          drawFrame(g, 'pop_burst', bf, 40, 41, bu.x - 40, bu.y - 41, 80, 82, null);
        }
        for (i = 0; i < strings.length; i++) {
          var s = strings[i];
          g.save();
          g.globalAlpha = 0.85;
          g.translate(s.x, s.y); g.rotate(s.rot);
          drawString(g, 0, 0, 68, Math.sin(s.t * 8 + s.ph) * 12);
          g.restore();
        }
        for (i = 0; i < shreds.length; i++) {
          var sh = shreds[i];
          g.save();
          g.globalAlpha = clamp(1 - sh.t / 0.9, 0, 1);
          g.translate(Math.round(sh.x), Math.round(sh.y)); g.rotate(sh.rot);
          g.fillStyle = '#1d0b2b';
          g.fillRect(-5, -4, 10, 8);
          g.fillStyle = sh.c;
          g.fillRect(-4, -3, 8, 6);
          g.restore();
        }
        for (i = 0; i < confetti.length; i++) {
          var c = confetti[i];
          g.save();
          g.globalAlpha = clamp((c.life - c.t) * 2, 0, 1);
          g.translate(Math.round(c.x), Math.round(c.y)); g.rotate(c.rot);
          g.scale(1, Math.abs(Math.cos(c.t * 9 + c.ph)) + 0.2);
          var cw = Math.max(4, Math.round(c.w / 3) * 3);
          var ch = Math.max(3, Math.round(c.h / 3) * 3);
          g.fillStyle = c.c;
          g.fillRect(-cw / 2, -ch / 2, cw, ch);
          g.restore();
        }
      }

      // ---------- render ----------
      function render(g) {
        ensureGrads(g);
        drawSky(g);
        drawFerris(g);
        drawTentsAndProps(g);
        drawLights(g);
        drawGround(g);
        drawBunting(g, 14, 22, 0);
        drawBunting(g, 4, 34, 3);

        // danger glow at the top when a balloon is about to escape
        var d = mostDangerous();
        if (d && d.y < 170) {
          var k = clamp((170 - d.y) / 130, 0, 1);
          var dg = g.createLinearGradient(0, 0, 0, 90);
          dg.addColorStop(0, 'rgba(239,68,68,' + (0.45 * k * (0.75 + 0.25 * Math.sin(time * 10))).toFixed(3) + ')');
          dg.addColorStop(1, 'rgba(239,68,68,0)');
          g.fillStyle = dg;
          g.fillRect(0, 0, W, 90);
        }

        var i;
        for (i = 0; i < balloons.length; i++) drawBalloon(g, balloons[i]);
        drawDarts(g);
        drawKid(g);
        drawParticles(g);
        for (i = 0; i < balloons.length; i++) drawLabel(g, balloons[i]);

        if (gentle && time < 6 && cleared === 0) {
          g.globalAlpha = clamp(6 - time, 0, 1);
          g.font = api.font(24, 800);
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillStyle = 'rgba(15,23,42,0.72)';
          rrect(g, W / 2 - 230, 150, 460, 46, 23); g.fill();
          g.fillStyle = '#fff';
          g.fillText('Gõ chữ trên bóng bay để bắn nổ nó!', W / 2, 174);
          g.globalAlpha = 1;
        }
      }

      refreshTarget();

      return {
        onKey: onKey,
        update: update,
        render: render,
        destroy: function () { balloons.length = 0; darts.length = 0; confetti.length = 0; strings.length = 0; shreds.length = 0; bursts.length = 0; }
      };
    }
  });
})();
