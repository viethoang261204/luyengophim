/* KeyQuest mini-game: Võ Đường Ninja (fruit slicing dojo — pixel-art edition) */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------- CC0 pixel-art sprite loader & file://-safe flash tint ----------
  var SPRITE_BASE = 'assets/ninja/';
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
    'bg_dojo', 'ninja_sheet', 'fruits', 'fruit_halves',
    'lanterns', 'bamboo_seg', 'fx_ninja'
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

  function drawSprite(g, key, sx, sy, sw, sh, dx, dy, dw, dh, flashCol) {
    var rec = SPRITES[key];
    if (!rec || !rec.ready || !rec.img.naturalWidth) return false;
    g.imageSmoothingEnabled = false;
    if (flashCol) {
      var tc = getTintBuffer(sw, sh);
      if (tc) {
        tc.imageSmoothingEnabled = false;
        tc.globalCompositeOperation = 'source-over';
        tc.clearRect(0, 0, sw, sh);
        tc.drawImage(rec.img, sx, sy, sw, sh, 0, 0, sw, sh);
        tc.globalCompositeOperation = 'source-atop';
        tc.fillStyle = flashCol;
        tc.fillRect(0, 0, sw, sh);
        tc.globalCompositeOperation = 'source-over';
        g.drawImage(tintCanvas, 0, 0, sw, sh, dx, dy, dw, dh);
        return true;
      }
    }
    g.drawImage(rec.img, sx, sy, sw, sh, dx, dy, dw, dh);
    return true;
  }

  var FRUITS = {
    watermelon: { idx: 0, skin: '#15803d', flesh2: '#fca5a5', juice: '#f43f5e', r: 1.15 },
    orange:     { idx: 1, skin: '#f97316', flesh2: '#fed7aa', juice: '#fb923c', r: 0.92 },
    apple:      { idx: 2, skin: '#dc2626', flesh2: '#fffbeb', juice: '#fde68a', r: 0.9 },
    peach:      { idx: 3, skin: '#fb7185', flesh2: '#fde68a', juice: '#fdba74', r: 0.95 }
  };
  var FRUIT_TYPES = ['watermelon', 'orange', 'apple', 'peach'];

  TT.registerGame({
    id: 'ninja',
    name: 'Võ Đường Ninja',
    icon: '🥷',
    desc: 'Gõ chữ trên trái cây để ninja chém đôi chúng',

    create: function (api) {
      var W = api.W, H = api.H;
      var FLOOR = H - 64;
      var speed = clamp(api.level.speed || 0, 0, 1);
      var goal = Math.max(1, api.level.goal | 0);

      // ---- difficulty ------------------------------------------------------
      var maxActive = speed < 0.2 ? 1 : 1 + Math.round(speed * 3);
      var airtime = lerp(9.5, 3.4, speed);        // seconds for a full arc
      var spawnGap = lerp(3.2, 1.0, speed);

      // ---- state -----------------------------------------------------------
      var t = 0;
      var cleared = 0;
      var finished = false;
      var finishTimer = -1;
      var spawnTimer = 0.7;
      var fruits = [];
      var halves = [];
      var slashes = [];
      var parts = [];
      var splats = [];
      var locked = null;
      var lastTarget = undefined;

      var ninja = { x: 118, y: FLOOR, pose: 0, blink: 0, nextBlink: 2, face: 1 };

      // ---- scenery (precomputed) -------------------------------------------
      var petals = [];
      for (var i = 0; i < 42; i++) {
        petals.push({
          x: Math.random() * W, y: Math.random() * H,
          vx: api.rand(12, 34), vy: api.rand(14, 30),
          rot: Math.random() * TAU, vr: api.rand(-2, 2),
          big: Math.random() < 0.4, ph: Math.random() * TAU
        });
      }
      var bamboo = [
        { x: 14, sc: 2, ph: 0 },
        { x: 46, sc: 1.5, ph: 1.4 },
        { x: W - 20, sc: 2, ph: 0.7 },
        { x: W - 54, sc: 1.5, ph: 2.2 }
      ];
      var lanterns = [
        { x: W * 0.30, len: 26, ph: 0 },
        { x: W * 0.52, len: 42, ph: 1.3 },
        { x: W * 0.74, len: 22, ph: 2.6 }
      ];

      // ---- helpers ---------------------------------------------------------
      function addPart(x, y, vx, vy, life, size, color, grav) {
        if (parts.length > 420) parts.shift();
        parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, grav: grav });
      }

      // time (seconds) until a fruit drops below the screen
      function danger(f) {
        if (f.sliced) return 1e9;
        var dy = H + f.r - f.y;
        var disc = f.vy * f.vy + 2 * f.g * dy;
        return (-f.vy + Math.sqrt(Math.max(0, disc))) / f.g;
      }

      function mostDangerous() {
        var best = null, bd = 1e9;
        for (var i = 0; i < fruits.length; i++) {
          var d = danger(fruits[i]);
          if (d < bd) { bd = d; best = fruits[i]; }
        }
        return best;
      }

      function refreshTarget() {
        var ch = null;
        if (locked) ch = locked.token.charAt(locked.typed);
        else {
          var f = mostDangerous();
          if (f) ch = f.token.charAt(0);
        }
        if (ch !== lastTarget) { lastTarget = ch; api.setTarget(ch); }
      }

      function spawnFruit() {
        var token = api.nextToken();
        var type = api.pick(FRUIT_TYPES);
        var r = 30 * FRUITS[type].r;
        var x0 = 0;
        for (var tries = 0; tries < 8; tries++) {
          x0 = api.rand(280, W - 140);
          var ok = true;
          for (var j = 0; j < fruits.length; j++) if (Math.abs(fruits[j].x - x0) < 130) { ok = false; break; }
          if (ok) break;
        }
        var y0 = H + r + 8;
        var apex = api.rand(110, 190);
        var h = y0 - apex;
        var T = airtime * api.rand(0.92, 1.08) * (1 + 0.03 * Math.max(0, token.length - 3));
        var half = T / 2;
        var grav = (2 * h) / (half * half);
        var vy = -Math.sqrt(2 * grav * h);
        var x1 = clamp(x0 + api.rand(-160, 160), 260, W - 110);
        fruits.push({
          type: type, token: token, typed: 0, x: x0, y: y0, r: r,
          vx: (x1 - x0) / T, vy: vy, g: grav,
          rot: Math.random() * TAU, vr: api.rand(-1.2, 1.2),
          flash: 0, wob: 0, sliced: false
        });
        api.sfx('whoosh');
      }

      function removeFruit(f) {
        var i = fruits.indexOf(f);
        if (i >= 0) fruits.splice(i, 1);
        if (locked === f) locked = null;
      }

      function nick(f) {
        f.flash = 0.12;
        f.wob = 1;
        ninja.pose = Math.max(ninja.pose, 0.2);
        var c = FRUITS[f.type].juice;
        for (var i = 0; i < 6; i++) {
          var a = Math.random() * TAU, s = api.rand(40, 130);
          addPart(f.x, f.y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.25, 0.5), api.pick([4, 6]), c, 300);
        }
      }

      function slice(f) {
        var spec = FRUITS[f.type];
        var ang = api.rand(-0.9, 0.9) + (Math.random() < 0.5 ? 0 : Math.PI);
        var cutRot = ang;
        var nx = -Math.sin(ang), ny = Math.cos(ang);
        for (var k = -1; k <= 1; k += 2) {
          halves.push({
            type: f.type, side: k < 0 ? 0 : 1, r: f.r, x: f.x, y: f.y,
            rot: cutRot + (k < 0 ? 0 : Math.PI),
            vr: k * api.rand(1.5, 3.5),
            vx: f.vx * 0.4 + nx * k * api.rand(70, 120),
            vy: Math.min(f.vy, 0) * 0.3 + ny * k * 60 - 120,
            g: Math.max(f.g, 500), life: 2.5
          });
        }
        if (halves.length > 16) halves.splice(0, halves.length - 16);
        var L = f.r * 2.6;
        slashes.push({
          cx: f.x, cy: f.y,
          x1: f.x - Math.cos(ang) * L, y1: f.y - Math.sin(ang) * L,
          x2: f.x + Math.cos(ang) * L, y2: f.y + Math.sin(ang) * L,
          life: 0.32, max: 0.32
        });
        for (var i = 0; i < 22; i++) {
          var a = Math.random() * TAU, s = api.rand(80, 300);
          addPart(f.x, f.y, Math.cos(a) * s, Math.sin(a) * s - 60, api.rand(0.4, 0.9), api.pick([4, 6]), i % 4 === 0 ? spec.flesh2 : spec.juice, 600);
        }
        splats.push({ x: f.x, y: f.y, r: f.r * 1.2, col: spec.juice, life: 1.4, max: 1.4, seed: Math.random() * 10 });
        if (splats.length > 8) splats.shift();
        api.fx.burst(f.x, f.y, spec.juice, 14);
        api.fx.text(f.x, f.y - f.r - 30, '+' + f.token.length * 10, '#fde047');
        api.fx.shake(4);
        api.sfx('whoosh');
        api.sfx('splash');
        ninja.pose = 0.42;
        ninja.face = f.x >= ninja.x ? 1 : -1;
        removeFruit(f);
        cleared++;
        api.progress(cleared, goal);
        if (cleared >= goal && !finished) { finished = true; finishTimer = 1.1; }
      }

      // ---- input -----------------------------------------------------------
      function onKey(ch) {
        if (finished || ch === ' ') return;
        if (locked) {
          if (ch === locked.token.charAt(locked.typed)) {
            locked.typed++;
            api.hit();
            if (locked.typed >= locked.token.length) slice(locked);
            else nick(locked);
          } else {
            api.miss();
          }
        } else {
          var best = null, bd = 1e9;
          for (var i = 0; i < fruits.length; i++) {
            var f = fruits[i];
            if (f.token.charAt(0) === ch) {
              var d = danger(f);
              if (d < bd) { bd = d; best = f; }
            }
          }
          if (best) {
            locked = best;
            best.typed = 1;
            api.hit();
            if (best.typed >= best.token.length) slice(best);
            else nick(best);
          } else {
            api.miss();
          }
        }
        refreshTarget();
      }

      // ---- update ----------------------------------------------------------
      function update(dt) {
        t += dt;
        if (finishTimer > 0) {
          finishTimer -= dt;
          if (finishTimer <= 0) { finishTimer = -1; api.complete(); }
        }

        if (!finished) {
          spawnTimer -= dt;
          var cap = Math.min(maxActive, goal - cleared);
          if (fruits.length < cap && spawnTimer <= 0) {
            spawnFruit();
            spawnTimer = spawnGap * api.rand(0.8, 1.25);
          }
          if (fruits.length === 0 && spawnTimer > 1.0) spawnTimer = 1.0;
        }

        for (var i = fruits.length - 1; i >= 0; i--) {
          var f = fruits[i];
          f.vy += f.g * dt;
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          f.rot += f.vr * dt;
          if (f.flash > 0) f.flash -= dt;
          f.wob = Math.max(0, f.wob - dt * 5);
          if (f.vy > 0 && f.y > H + f.r + 6) {
            removeFruit(f);
            api.sfx('hurt');
            api.fx.text(clamp(f.x, 40, W - 40), H - 40, '✗', '#f87171');
            api.fx.shake(8);
            api.fx.flash('rgba(239,68,68,0.3)');
            api.damage();
          }
        }

        for (var h = halves.length - 1; h >= 0; h--) {
          var hf = halves[h];
          hf.vy += hf.g * dt;
          hf.x += hf.vx * dt;
          hf.y += hf.vy * dt;
          hf.rot += hf.vr * dt;
          hf.life -= dt;
          if (hf.life <= 0 || hf.y > H + 80) halves.splice(h, 1);
        }
        for (var s = slashes.length - 1; s >= 0; s--) {
          slashes[s].life -= dt;
          if (slashes[s].life <= 0) slashes.splice(s, 1);
        }
        for (var sp = splats.length - 1; sp >= 0; sp--) {
          splats[sp].life -= dt;
          if (splats[sp].life <= 0) splats.splice(sp, 1);
        }
        for (var p = parts.length - 1; p >= 0; p--) {
          var q = parts[p];
          q.life -= dt;
          if (q.life <= 0) { parts.splice(p, 1); continue; }
          q.vy += q.grav * dt;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
        }
        for (var k = 0; k < petals.length; k++) {
          var pe = petals[k];
          pe.x += (pe.vx + Math.sin(t * 1.3 + pe.ph) * 18) * dt;
          pe.y += pe.vy * dt;
          pe.rot += pe.vr * dt;
          if (pe.y > H + 10) { pe.y = -10; pe.x = Math.random() * W; }
          if (pe.x > W + 10) pe.x = -10;
        }

        ninja.pose = Math.max(0, ninja.pose - dt);
        ninja.nextBlink -= dt;
        if (ninja.nextBlink <= 0) { ninja.blink = 0.14; ninja.nextBlink = api.rand(2, 4.5); }
        if (ninja.blink > 0) ninja.blink -= dt;

        refreshTarget();
      }

      // ---- render: background ----------------------------------------------
      function drawBackground(g) {
        if (!drawSprite(g, 'bg_dojo', 0, 0, 320, 180, 0, 0, W, H, null)) {
          g.fillStyle = '#3b1d5a';
          g.fillRect(0, 0, W, H);
          g.fillStyle = '#6b3f22';
          g.fillRect(0, FLOOR, W, H - FLOOR);
        }

        // Drifting twilight pixel clouds drifting gently across the moon
        g.save();
        g.globalAlpha = 0.52;
        for (var c = 0; c < 3; c++) {
          var cx = Math.round(((t * (7 + c * 3.5) + c * 360) % (W + 260)) - 140);
          var cy = 96 + c * 42;
          drawSprite(g, 'fx_ninja', 64, 0, 32, 32, cx, cy, 128, 64, null);
        }
        g.restore();
      }

      function drawLanterns(g) {
        // Pixel-stepped top rope across the dojo eaves
        g.fillStyle = '#24141c';
        for (var rx = 0; rx < W; rx += 6) {
          var norm = (rx - W / 2) / (W / 2 + 10);
          var ry = Math.round(6 + 34 * (1 - norm * norm));
          g.fillRect(rx, ry, 6, 3);
        }

        var lFrame = Math.floor(t * 3.5) % 2;
        for (var i = 0; i < lanterns.length; i++) {
          var L = lanterns[i];
          var normX = (L.x - W / 2) / (W / 2 + 10);
          var ax = Math.round(L.x);
          var ay = Math.round(6 + 34 * (1 - normX * normX));
          var sw = Math.sin(t * 1.3 + L.ph) * 0.1;
          var fIdx = (lFrame + i) % 2;

          g.save();
          g.translate(ax, ay);
          g.rotate(sw);
          // Hanging cord
          g.fillStyle = '#24141c';
          g.fillRect(-1, 0, 3, L.len);
          g.translate(0, L.len);

          // Soft warm pixel-lantern ambient halo
          g.save();
          g.globalCompositeOperation = 'lighter';
          var glow = g.createRadialGradient(0, 32, 6, 0, 32, 72);
          glow.addColorStop(0, fIdx ? 'rgba(255,196,102,0.34)' : 'rgba(255,168,86,0.24)');
          glow.addColorStop(1, 'rgba(255,120,60,0)');
          g.fillStyle = glow;
          g.fillRect(-72, -40, 144, 144);
          g.restore();

          // Pixel lantern sprite (28x40 drawn at 2x = 56x80)
          if (!drawSprite(g, 'lanterns', fIdx * 28, 0, 28, 40, -28, -4, 56, 80, null)) {
            g.fillStyle = '#dc2626';
            g.fillRect(-14, 0, 28, 36);
          }
          g.restore();
        }
      }

      function drawBamboo(g) {
        if (!SPRITES.bamboo_seg || !SPRITES.bamboo_seg.ready) return;
        for (var i = 0; i < bamboo.length; i++) {
          var b = bamboo[i];
          var segSz = Math.round(32 * b.sc);
          var sway = Math.sin(t * 0.9 + b.ph) * 5;
          var count = Math.ceil(H / segSz) + 1;
          for (var s = 0; s < count; s++) {
            var frac = s / count;
            var dx = Math.round(b.x + sway * frac * frac - segSz / 2);
            var dy = H - (s + 1) * segSz;
            drawSprite(g, 'bamboo_seg', 0, 0, 32, 32, dx, dy, segSz, segSz, null);
          }
        }
      }

      function drawPetals(g) {
        for (var i = 0; i < petals.length; i++) {
          var p = petals[i];
          var px = Math.round(p.x / 2) * 2;
          var py = Math.round(p.y / 2) * 2;
          var flip = Math.sin(t * 3 + p.ph) > 0;
          g.globalAlpha = 0.88;
          g.fillStyle = '#fbcfe8';
          if (p.big) {
            g.fillRect(px, py, flip ? 6 : 4, flip ? 4 : 6);
            g.fillStyle = '#f472b6';
            g.fillRect(px + (flip ? 4 : 2), py + (flip ? 2 : 4), 2, 2);
          } else {
            g.fillRect(px, py, 4, flip ? 2 : 4);
          }
        }
        g.globalAlpha = 1;
      }

      // ---- render: fruits & halves -----------------------------------------
      function drawFruit(g, f) {
        var spec = FRUITS[f.type];
        var squash = 1 + Math.sin(f.wob * 18) * f.wob * 0.12;
        var drawSz = f.type === 'watermelon' ? 76 : 66;

        g.save();
        g.translate(Math.round(f.x), Math.round(f.y));

        // Golden pixel lock-on reticle framing the locked fruit
        if (f === locked) {
          var pulse = Math.round(Math.sin(t * 10) * 3);
          var rSz = drawSz + 16 + pulse * 2;
          drawSprite(g, 'fx_ninja', 0, 0, 32, 32, -Math.round(rSz / 2), -Math.round(rSz / 2), rSz, rSz, null);
        }

        g.save();
        g.scale(squash, 2 - squash);
        g.rotate(f.rot);
        var flash = f.flash > 0 ? '#ffffff' : null;
        if (!drawSprite(g, 'fruits', spec.idx * 32, 0, 32, 32, -Math.round(drawSz / 2), -Math.round(drawSz / 2), drawSz, drawSz, flash)) {
          g.fillStyle = flash || spec.skin;
          g.beginPath(); g.arc(0, 0, f.r, 0, TAU); g.fill();
        }
        g.restore();
        g.restore();

        var ly = Math.max(22, Math.round(f.y - drawSz * 0.5 - 20));
        api.drawToken(g, f.token, Math.round(f.x), ly, { typed: f.typed, size: 24, active: f === locked });
      }

      function drawHalf(g, h) {
        var spec = FRUITS[h.type];
        var a = Math.min(1, h.life / 0.5);
        var dw = h.type === 'watermelon' ? 74 : 64;
        var dh = Math.round(dw * (20 / 32));
        var frameIdx = spec.idx * 2 + (h.side || 0);

        g.save();
        g.globalAlpha = a;
        g.translate(Math.round(h.x), Math.round(h.y));
        g.rotate(h.rot);
        if (!drawSprite(g, 'fruit_halves', frameIdx * 32, 0, 32, 20, -Math.round(dw / 2), -Math.round(dh * 0.72), dw, dh, null)) {
          g.fillStyle = spec.skin;
          g.fillRect(-dw / 2, -dh / 2, dw, dh);
        }
        g.restore();
        g.globalAlpha = 1;
      }

      function drawSlashes(g) {
        for (var i = 0; i < slashes.length; i++) {
          var s = slashes[i];
          var a = s.life / s.max;
          var p = 1 - a;
          var k = Math.min(1, p * 4);
          var ex = s.x1 + (s.x2 - s.x1) * k, ey = s.y1 + (s.y2 - s.y1) * k;

          g.save();
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = 'rgba(125,211,252,' + (a * 0.7).toFixed(3) + ')';
          g.lineWidth = Math.max(4, Math.round((12 * a + 2) / 2) * 2);
          g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(ex, ey); g.stroke();
          g.globalCompositeOperation = 'source-over';
          g.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
          g.lineWidth = Math.max(2, Math.round(4 * a + 1));
          g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(ex, ey); g.stroke();

          // Pixel triple-slash flash stamp at cut center
          g.globalAlpha = a * 0.9;
          var stSz = Math.round(64 * (0.9 + p * 0.35));
          drawSprite(g, 'fx_ninja', 32, 0, 32, 32, Math.round(s.cx - stSz / 2), Math.round(s.cy - stSz / 2), stSz, stSz, null);
          g.restore();
        }
      }

      function drawSplats(g) {
        for (var i = 0; i < splats.length; i++) {
          var s = splats[i];
          var a = s.life / s.max;
          g.globalAlpha = a * 0.48;
          g.fillStyle = s.col;
          // Chunky pixel-art juice splat drops
          for (var k = 0; k < 9; k++) {
            var ang = (k / 9) * TAU + s.seed;
            var dist = (k === 0 ? 0 : s.r * (0.35 + 0.55 * Math.abs(Math.sin(k * 3.1 + s.seed))));
            var sz = k === 0 ? 18 : (k % 2 === 0 ? 10 : 6);
            var sx = Math.round((s.x + Math.cos(ang) * dist - sz / 2) / 2) * 2;
            var sy = Math.round((s.y + Math.sin(ang) * dist - sz / 2) / 2) * 2;
            g.fillRect(sx, sy, sz, sz);
          }
        }
        g.globalAlpha = 1;
      }

      function drawParts(g) {
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          g.globalAlpha = Math.min(1, p.life / p.max * 1.5);
          g.fillStyle = p.color;
          var s = Math.max(3, Math.round(p.size / 2) * 2);
          g.fillRect(Math.round((p.x - s / 2) / 2) * 2, Math.round((p.y - s / 2) / 2) * 2, s, s);
        }
        g.globalAlpha = 1;
      }

      // ---- render: pixel-art shinobi ninja ---------------------------------
      function drawNinja(g) {
        var n = ninja;
        var slashing = n.pose > 0;
        var bob = slashing ? 0 : Math.round(Math.sin(t * 3.5) * 2);
        var frameIdx = slashing ? 2 : ((n.blink > 0 || Math.sin(t * 2.8) > 0.3) ? 1 : 0);

        // Ground shadow on wooden dojo floor
        g.fillStyle = 'rgba(0,0,0,0.38)';
        g.beginPath(); g.ellipse(n.x, n.y + 3, 40, 8, 0, 0, TAU); g.fill();

        // Draw 48x40 sprite at crisp 3x integer scale (144x120), feet grounded on FLOOR
        var fw = 48, fh = 40, sc = 3;
        var dw = fw * sc, dh = fh * sc;
        g.save();
        g.translate(Math.round(n.x), Math.round(n.y + bob));
        g.scale(n.face, 1);
        // Body center sits around x=22 in 48px frame (x*3 = 66), feet at y=39 (y*3 = 117)
        if (!drawSprite(g, 'ninja_sheet', frameIdx * fw, 0, fw, fh, -66, -dh + 6, dw, dh, null)) {
          g.fillStyle = '#1e1b3a';
          g.fillRect(-20, -96, 40, 96);
        }
        g.restore();
      }

      function render(g) {
        g.imageSmoothingEnabled = false;
        drawBackground(g);
        drawLanterns(g);
        drawSplats(g);
        drawNinja(g);
        for (var h = 0; h < halves.length; h++) drawHalf(g, halves[h]);
        for (var i = 0; i < fruits.length; i++) if (fruits[i] !== locked) drawFruit(g, fruits[i]);
        if (locked) drawFruit(g, locked);
        drawParts(g);
        drawSlashes(g);
        drawBamboo(g);
        drawPetals(g);
      }

      api.progress(0, goal);
      api.setTarget(null);

      return {
        onKey: onKey,
        update: update,
        render: render,
        destroy: function () { fruits.length = 0; halves.length = 0; parts.length = 0; slashes.length = 0; splats.length = 0; }
      };
    }
  });
})();
