/* KeyQuest mini-game: Đại Dương Sâu (ocean)
 * Underwater typing game. Creatures swim from right to left carrying words.
 * Typing a word fires bubble torpedoes; finishing it traps the creature in a
 * big happy bubble that floats to the surface (nobody gets hurt!).
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function wrap(v, span) { return ((v % span) + span) % span; }
  function easeOutBack(x) {
    var c1 = 1.9, c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  // ---------- CC0 pixel-art sprite loader & file://-safe flash tint ----------
  var SPRITE_BASE = 'assets/ocean/';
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
    'sub', 'puffer', 'bubble_torp', 'bubble_trap',
    'fish_0', 'fish_1', 'fish_2', 'fish_3', 'fish_4',
    'jelly_0', 'jelly_1', 'jelly_2',
    'bg_water', 'bg_reef', 'floor_sand',
    'coral_props', 'ruin_props', 'seaweed'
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

  function drawSpriteFrame(g, key, frameIdx, fw, fh, dx, dy, dw, dh, flashCol) {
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
        g.drawImage(tintCanvas, 0, 0, fw, fh, dx, dy, dw, dh);
        return true;
      }
    }
    g.drawImage(rec.img, sx, 0, fw, fh, dx, dy, dw, dh);
    return true;
  }

  // Fallback tint colours (used only while sprite PNGs decode or for jelly glow)
  var FISH_FALLBACK = ['#fb923c', '#38bdf8', '#f472b6', '#4ade80', '#a78bfa'];
  var JELLY_GLOW = ['rgba(244,114,182,0.32)', 'rgba(168,85,247,0.32)', 'rgba(56,189,248,0.32)'];

  TT.registerGame({
    id: 'ocean',
    name: 'Đại Dương Sâu',
    icon: '🐠',
    desc: 'Gõ chữ để bắn bong bóng, bắt những chú cá dễ thương trước khi chúng chạm tàu ngầm',

    create: function (api) {
      var W = api.W, H = api.H;
      var level = api.level || {};
      var goal = Math.max(1, level.goal | 0);
      var sp = clamp(+level.speed || 0, 0, 1);
      var gentle = sp < 0.2;

      // ---- difficulty tuning ----
      var maxActive = gentle ? 1 : Math.min(5, 2 + Math.floor(sp * 3.5));
      var swimSpeed = gentle ? 18 + sp * 40 : 26 + sp * 64;   // px / s
      var spawnGap = gentle ? 0.6 : lerp(3.2, 1.05, sp);       // s
      var labelSize = gentle ? 28 : 22;

      var FLOOR_Y = H - 78;
      var SUB_X = 112;
      var SUB_REACH = SUB_X + 64;           // creature touching this x bumps the sub
      var LANES = gentle ? [215, 280, 345] : [140, 208, 276, 344, 408];

      // ---- state ----
      var t = 0;
      var cleared = 0;
      var finished = false;
      var endTimer = -1;
      var spawnTimer = 1.0;
      var locked = null;
      var lastTarget;                       // undefined -> forces first setTarget call

      var creatures = [];
      var torps = [];
      var fizz = [];                        // small bubbles (trails, propeller)
      var rings = [];                       // pop / impact rings
      var sparkles = [];

      var sub = { y: H * 0.5, tilt: 0, kick: 0, hurt: 0, wobble: 0, prop: 0, aimX: 1, aimY: 0, trailT: 0 };

      // ---- ambient scenery (precomputed) ----
      var SPAN = W + 240;                   // wrap span for scrolling floor decor
      var weeds = [], corals = [], ruins = [], snow = [], school = [], ambient = [], rays = [];
      var i;

      for (i = 0; i < 14; i++) {
        weeds.push({
          x: (i / 14) * SPAN + api.rand(-20, 20),
          kind: i % 3,
          scale: i % 2 === 0 ? 2 : 3,
          ph: api.rand(0, TAU),
          back: i % 2 === 0
        });
      }
      for (i = 0; i < 7; i++) {
        corals.push({
          x: (i / 7) * SPAN + api.rand(25, 85),
          kind: i % 4,
          scale: (i % 3 === 1) ? 3 : 2,
          ph: api.rand(0, TAU)
        });
      }
      for (i = 0; i < 4; i++) {
        ruins.push({
          x: (i / 4) * (W + 320) + api.rand(20, 100),
          kind: i % 2,
          scale: 2
        });
      }
      for (i = 0; i < 40; i++) {
        snow.push({ x: api.rand(0, W), y: api.rand(0, H), s: Math.random() < 0.4 ? 3 : 2, vx: api.rand(-6, -2), vy: api.rand(3, 9), ph: api.rand(0, TAU) });
      }
      for (i = 0; i < 11; i++) {
        school.push({ x: api.rand(0, W + 200), y: 155 + Math.sin(i * 1.7) * 28 + i * 4, s: Math.random() < 0.5 ? 2 : 3, ph: api.rand(0, TAU) });
      }
      for (i = 0; i < 20; i++) {
        ambient.push({ x: api.rand(0, W), y: api.rand(0, H), r: api.rand(2, 5), vy: api.rand(18, 40), ph: api.rand(0, TAU) });
      }
      for (i = 0; i < 5; i++) {
        rays.push({ x: 110 + i * 185 + api.rand(-25, 25), top: api.rand(26, 56), bot: api.rand(120, 210), ph: api.rand(0, TAU), a: api.rand(0.45, 0.85) });
      }

      // ---- cached gradients (created lazily with the render context) ----
      var cache = null;
      function ensureCache(g) {
        if (cache) return;
        var water = g.createLinearGradient(0, 0, 0, H);
        water.addColorStop(0, '#24b2d0');
        water.addColorStop(0.35, '#11689c');
        water.addColorStop(1, '#082448');
        var ray = g.createLinearGradient(0, 0, 0, FLOOR_Y + 20);
        ray.addColorStop(0, 'rgba(210,250,255,0.22)');
        ray.addColorStop(0.65, 'rgba(180,242,255,0.06)');
        ray.addColorStop(1, 'rgba(180,242,255,0)');
        var beam = g.createLinearGradient(SUB_X + 54, 0, SUB_X + 390, 0);
        beam.addColorStop(0, 'rgba(254,249,195,0.28)');
        beam.addColorStop(1, 'rgba(254,249,195,0)');
        var vignette = g.createRadialGradient(W / 2, H / 2, H * 0.38, W / 2, H / 2, W * 0.72);
        vignette.addColorStop(0, 'rgba(4,12,28,0)');
        vignette.addColorStop(1, 'rgba(4,12,28,0.48)');
        cache = { water: water, ray: ray, beam: beam, vignette: vignette };
      }

      // ================= gameplay helpers =================
      function swimmingCount() {
        var n = 0;
        for (var k = 0; k < creatures.length; k++) if (creatures[k].state === 'swim') n++;
        return n;
      }

      function mostDangerous() {
        var best = null;
        for (var k = 0; k < creatures.length; k++) {
          var c = creatures[k];
          if (c.state === 'swim' && (!best || c.x < best.x)) best = c;
        }
        return best;
      }

      function refreshTarget() {
        var ch = null;
        if (locked && locked.state === 'swim') ch = locked.token.charAt(locked.typed);
        else {
          var d = mostDangerous();
          if (d) ch = d.token.charAt(0);
        }
        if (ch !== lastTarget) { lastTarget = ch; api.setTarget(ch); }
      }

      function pickLane() {
        var best = LANES[0], bestScore = -Infinity;
        for (var k = 0; k < LANES.length; k++) {
          var lane = LANES[k], nearest = 99999;
          for (var m = 0; m < creatures.length; m++) {
            var c = creatures[m];
            if (c.state !== 'swim') continue;
            if (Math.abs(c.baseY - lane) < 50) nearest = Math.min(nearest, W + 60 - c.x);
          }
          var score = nearest + Math.random() * 60;
          if (score > bestScore) { bestScore = score; best = lane; }
        }
        return best;
      }

      function spawnCreature() {
        var roll = Math.random();
        var kind = roll < 0.5 ? 'fish' : roll < 0.75 ? 'jelly' : 'puffer';
        var y = pickLane() + api.rand(-8, 8);
        var variant = kind === 'fish' ? ((Math.random() * 5) | 0) : kind === 'jelly' ? ((Math.random() * 3) | 0) : 0;
        var c = {
          kind: kind,
          variant: variant,
          token: api.nextToken(),
          typed: 0,
          x: W + 70,
          y: y,
          baseY: y,
          r: kind === 'fish' ? api.rand(24, 29) : kind === 'jelly' ? api.rand(24, 28) : api.rand(22, 26),
          vx: swimSpeed * api.rand(0.88, 1.12),
          ph: api.rand(0, TAU),
          anim: api.rand(0, 10),
          state: 'swim',      // swim | caught | flee
          hitT: 0,
          trapT: -1,          // >= 0 once the bubble has formed
          capT: 0,
          puff: 0,
          enter: 0
        };
        creatures.push(c);
      }

      function fire(c, isFinal) {
        var nx = SUB_X + 64, ny = sub.y + Math.sin(t * 1.6) * 4 + 4;
        torps.push({ x: nx, y: ny, vx: 520, vy: 0, target: c, isFinal: isFinal, life: 2.2, trail: 0 });
        sub.kick = 1;
        for (var k = 0; k < 4; k++) addFizz(nx + 4, ny + api.rand(-5, 5), api.rand(1.8, 3.4), api.rand(40, 120), api.rand(-60, -10));
      }

      function addFizz(x, y, r, vx, vy) {
        if (fizz.length > 140) fizz.shift();
        fizz.push({ x: x, y: y, r: r, vx: vx, vy: vy, life: api.rand(0.6, 1.3), max: 1.3 });
      }

      function addRing(x, y, r, life, col) {
        rings.push({ x: x, y: y, r: r, life: life, max: life, col: col });
      }

      function completeCreature(c) {
        c.state = 'caught';
        c.capT = 0;
        cleared++;
        api.progress(cleared, goal);
        api.sfx('splash');
        if (locked === c) locked = null;
        if (cleared >= goal && endTimer < 0) endTimer = 2.0;
      }

      function trap(c) {
        if (c.trapT >= 0) return;
        c.trapT = 0;
        api.sfx('coin');
        api.fx.text(c.x, c.y - c.r - 30, '+' + (10 * c.token.length), '#facc15');
        api.fx.burst(c.x, c.y, '#7dd3fc', 14);
        addRing(c.x, c.y, c.r * 1.2, 0.45, '255,255,255');
        for (var k = 0; k < 8; k++) {
          var a = (k / 8) * TAU;
          sparkles.push({ x: c.x, y: c.y, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, life: 0.6, max: 0.6 });
        }
      }

      function bumpSub(c) {
        api.damage();
        api.sfx('hurt');
        api.fx.shake(10);
        api.fx.flash('rgba(239,68,68,0.28)');
        api.fx.burst(c.x - c.r, c.y, '#fca5a5', 12);
        sub.hurt = 0.7;
        c.state = 'flee';
        c.vx = -swimSpeed * 2.6;          // swims away (to the right) startled
        c.hitT = 0.25;
        if (locked === c) locked = null;
      }

      // ================= update =================
      function update(dt) {
        t += dt;

        // --- spawning ---
        var active = swimmingCount();
        var remaining = goal - cleared - active;
        if (active === 0) spawnTimer = Math.min(spawnTimer, 0.5);
        spawnTimer -= dt;
        if (spawnTimer <= 0 && remaining > 0 && active < maxActive) {
          spawnCreature();
          spawnTimer = spawnGap * api.rand(0.8, 1.25);
        }

        // --- submarine ---
        var focus = locked && locked.state === 'swim' ? locked : mostDangerous();
        var ty = focus ? clamp(focus.y, 150, 400) : H * 0.5;
        sub.y += (ty - sub.y) * Math.min(1, dt * 1.6);
        var desiredTilt = clamp((ty - sub.y) * 0.004, -0.16, 0.16);
        sub.tilt += (desiredTilt - sub.tilt) * Math.min(1, dt * 5);
        sub.kick = Math.max(0, sub.kick - dt * 6);
        sub.hurt = Math.max(0, sub.hurt - dt);
        sub.wobble = Math.max(0, sub.wobble - dt * 3);
        sub.prop += dt * 14;
        if (focus) {
          var dx = focus.x - (SUB_X + 30), dy = focus.y - sub.y;
          var dl = Math.sqrt(dx * dx + dy * dy) || 1;
          sub.aimX += (dx / dl - sub.aimX) * Math.min(1, dt * 8);
          sub.aimY += (dy / dl - sub.aimY) * Math.min(1, dt * 8);
        }
        sub.trailT -= dt;
        if (sub.trailT <= 0) {
          sub.trailT = 0.08;
          addFizz(SUB_X - 62, sub.y + 16 + api.rand(-7, 7), api.rand(1.4, 3), api.rand(-60, -30), api.rand(-30, -10));
        }

        // --- creatures ---
        for (var k = creatures.length - 1; k >= 0; k--) {
          var c = creatures[k];
          c.anim += dt;
          c.hitT = Math.max(0, c.hitT - dt);
          c.enter = Math.min(1, c.enter + dt * 2);
          c.puff += ((c === locked || c.hitT > 0 ? 1 : 0) - c.puff) * Math.min(1, dt * 8);

          if (c.state === 'swim') {
            var mult = 1;
            if (c.kind === 'jelly') mult = 0.45 + 1.1 * Math.max(0, Math.sin(c.anim * 2.6 + c.ph));
            c.x -= c.vx * mult * dt;
            var bob = c.kind === 'jelly' ? 14 : c.kind === 'puffer' ? 6 : 9;
            c.y = c.baseY + Math.sin(c.anim * 1.4 + c.ph) * bob;
            if (c.x - c.r * 0.8 < SUB_REACH) bumpSub(c);
          } else if (c.state === 'flee') {
            c.x -= c.vx * dt;
            c.y += Math.sin(c.anim * 6) * 0.6;
            if (c.x > W + 100) creatures.splice(k, 1);
          } else { // caught
            c.capT += dt;
            if (c.trapT < 0 && c.capT > 0.45) trap(c);  // fallback if torpedo missed
            if (c.trapT >= 0) {
              c.trapT += dt;
              var rise = Math.min(1, c.trapT * 1.5);
              c.y -= (30 + c.trapT * 70) * rise * dt;
              c.x += Math.sin(c.trapT * 3 + c.ph) * 26 * dt + 6 * dt;
              if (c.y < 34) {
                api.sfx('pop');
                api.fx.burst(c.x, c.y, '#e0f2fe', 16);
                addRing(c.x, c.y, c.r * 1.6, 0.4, '224,242,254');
                creatures.splice(k, 1);
              }
            } else {
              c.x += 10 * dt;
            }
          }
        }
        if (locked && locked.state !== 'swim') locked = null;

        // --- torpedoes ---
        for (k = torps.length - 1; k >= 0; k--) {
          var p = torps[k];
          p.life -= dt;
          var tg = p.target;
          var alive = tg && creatures.indexOf(tg) !== -1 && tg.state !== 'flee';
          if (alive) {
            var ddx = tg.x - p.x, ddy = tg.y - p.y;
            var d = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
            var spd = 760;
            p.vx += (ddx / d * spd - p.vx) * Math.min(1, dt * 12);
            p.vy += (ddy / d * spd - p.vy) * Math.min(1, dt * 12);
            if (d < tg.r + 6) {
              tg.hitT = 0.18;
              if (tg.state === 'swim') tg.x += 7;
              addRing(p.x, p.y, 6, 0.3, '255,255,255');
              for (var q = 0; q < 5; q++) addFizz(p.x, p.y, api.rand(1.5, 3), api.rand(-80, 80), api.rand(-80, 40));
              if (p.isFinal) trap(tg);
              torps.splice(k, 1);
              continue;
            }
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.trail -= dt;
          if (p.trail <= 0) { p.trail = 0.025; addFizz(p.x - 6, p.y + api.rand(-3, 3), api.rand(1.2, 2.6), api.rand(-30, 0), api.rand(-30, -5)); }
          if (p.life <= 0 || p.x > W + 40) torps.splice(k, 1);
        }

        // --- particles ---
        for (k = fizz.length - 1; k >= 0; k--) {
          var f = fizz[k];
          f.life -= dt;
          f.vx *= 1 - dt * 2.5;
          f.vy -= 40 * dt;
          f.x += f.vx * dt + Math.sin(t * 6 + k) * 8 * dt;
          f.y += f.vy * dt;
          if (f.life <= 0) fizz.splice(k, 1);
        }
        for (k = rings.length - 1; k >= 0; k--) { rings[k].life -= dt; if (rings[k].life <= 0) rings.splice(k, 1); }
        for (k = sparkles.length - 1; k >= 0; k--) {
          var s = sparkles[k];
          s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - dt * 4; s.vy *= 1 - dt * 4;
          if (s.life <= 0) sparkles.splice(k, 1);
        }
        for (k = 0; k < snow.length; k++) {
          var sn = snow[k];
          sn.x += (sn.vx + Math.sin(t + sn.ph) * 4) * dt; sn.y += sn.vy * dt;
          if (sn.y > FLOOR_Y + 10) { sn.y = -5; sn.x = api.rand(0, W); }
          if (sn.x < -5) sn.x = W + 5;
        }
        for (k = 0; k < school.length; k++) {
          var sf = school[k];
          sf.x -= 30 * dt;
          if (sf.x < -40) sf.x += W + 240;
        }
        for (k = 0; k < ambient.length; k++) {
          var b = ambient[k];
          b.y -= b.vy * dt;
          b.x += Math.sin(t * 2 + b.ph) * 10 * dt - 8 * dt;
          if (b.y < 20) { b.y = FLOOR_Y + api.rand(0, 30); b.x = api.rand(0, W); }
          if (b.x < -10) b.x = W + 10;
        }

        refreshTarget();

        if (endTimer >= 0 && !finished) {
          endTimer -= dt;
          if (endTimer <= 0) { finished = true; api.complete(); }
        }
      }

      // ================= input =================
      function onKey(ch) {
        if (finished || endTimer >= 0) return;
        if (ch === ' ') return;
        if (locked && locked.state !== 'swim') locked = null;

        if (locked) {
          if (locked.token.charAt(locked.typed) === ch) {
            locked.typed++;
            api.hit();
            var done = locked.typed >= locked.token.length;
            fire(locked, done);
            if (done) completeCreature(locked);
          } else {
            api.miss();
            sub.wobble = 1;
          }
        } else {
          var best = null;
          for (var k = 0; k < creatures.length; k++) {
            var c = creatures[k];
            if (c.state === 'swim' && c.token.charAt(0) === ch && (!best || c.x < best.x)) best = c;
          }
          if (best) {
            locked = best;
            best.typed = 1;
            api.hit();
            var fin = best.typed >= best.token.length;
            fire(best, fin);
            if (fin) completeCreature(best);
          } else {
            api.miss();
            sub.wobble = 1;
          }
        }
        refreshTarget();
      }

      // ================= pixel-art rendering =================
      function drawBackground(g) {
        g.imageSmoothingEnabled = false;
        // 1. Deep ocean pixel-art dithered water backdrop (320x180 -> 960x540)
        var bg = SPRITES.bg_water;
        if (bg && bg.ready && bg.img.naturalWidth) {
          g.drawImage(bg.img, 0, 0, 320, 180, 0, 0, W, H);
        } else {
          g.fillStyle = cache.water;
          g.fillRect(0, 0, W, H);
        }

        // 2. Soft diagonal god rays from the sunlit surface
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = cache.ray;
        for (var k = 0; k < rays.length; k++) {
          var r = rays[k];
          var sway = Math.sin(t * 0.25 + r.ph) * 36;
          var pulse = 0.65 + 0.35 * Math.sin(t * 0.6 + r.ph * 2);
          g.globalAlpha = r.a * pulse;
          g.beginPath();
          g.moveTo(Math.round(r.x + sway - r.top / 2), 0);
          g.lineTo(Math.round(r.x + sway + r.top / 2), 0);
          g.lineTo(Math.round(r.x + sway * 2.2 + r.bot / 2 - 80), FLOOR_Y + 20);
          g.lineTo(Math.round(r.x + sway * 2.2 - r.bot / 2 - 80), FLOOR_Y + 20);
          g.closePath();
          g.fill();
        }
        g.globalAlpha = 1;
        g.restore();

        // 3. Pixelated water surface shimmer band at top
        g.fillStyle = 'rgba(186,245,255,0.28)';
        for (var x = 0; x < W; x += 6) {
          var sy = Math.round(9 + Math.sin(x * 0.03 + t * 2.2) * 3 + Math.sin(x * 0.012 - t * 1.4) * 2);
          g.fillRect(x, 0, 6, sy);
        }
        g.fillStyle = 'rgba(240,253,255,0.65)';
        for (x = 0; x < W; x += 6) {
          var wy = Math.round(9 + Math.sin(x * 0.03 + t * 2.2) * 3 + Math.sin(x * 0.012 - t * 1.4) * 2);
          g.fillRect(x, wy, 6, 3);
        }

        // 4. Distant parallax pixel reef silhouettes (bg_reef.png 320x110 at 3x = 960x330)
        var reef = SPRITES.bg_reef;
        if (reef && reef.ready && reef.img.naturalWidth) {
          var roff = Math.floor(wrap(t * 8, W));
          var ry = FLOOR_Y - 246;
          g.globalAlpha = 0.72;
          g.drawImage(reef.img, 0, 0, 320, 110, -roff, ry, W, 330);
          g.drawImage(reef.img, 0, 0, 320, 110, W - roff, ry, W, 330);
          g.globalAlpha = 1;
        }

        // 5. Distant pixel fish school silhouettes
        g.fillStyle = 'rgba(12,56,98,0.68)';
        for (k = 0; k < school.length; k++) {
          var sf = school[k];
          var fx = Math.round(sf.x);
          var fy = Math.round(sf.y + Math.sin(t * 1.5 + sf.ph) * 5);
          var ps = sf.s;
          var tw = Math.sin(t * 9 + sf.ph) > 0 ? 0 : ps;
          // Crisp 6x3 pixel fish silhouette
          g.fillRect(fx, fy, ps * 4, ps * 2);
          g.fillRect(fx - ps, fy + (ps >> 1), ps, ps);
          g.fillRect(fx + ps * 4, fy - ps + tw, ps, ps * 2);
          g.fillRect(fx + ps * 5, fy - ps + tw, ps, ps);
          g.fillRect(fx + ps * 5, fy + ps + tw, ps, ps);
        }

        // 6. Midground sunken temple ruins (ruin_props.png: 2 frames of 96x76)
        var ruinOff = t * 13;
        var ruinSpan = W + 320;
        for (k = 0; k < ruins.length; k++) {
          var rn = ruins[k];
          var rx = Math.round(wrap(rn.x - ruinOff, ruinSpan) - 180);
          if (rx < -200 || rx > W + 40) continue;
          var rdw = 96 * rn.scale, rdh = 76 * rn.scale;
          g.globalAlpha = 0.72;
          drawSpriteFrame(g, 'ruin_props', rn.kind, 96, 76, rx, FLOOR_Y - rdh + 22, rdw, rdh, null);
          g.globalAlpha = 1;
        }

        // 7. Crisp pixel marine snow
        g.fillStyle = 'rgba(215,242,255,0.45)';
        for (k = 0; k < snow.length; k++) {
          var sn = snow[k];
          g.fillRect(Math.round(sn.x), Math.round(sn.y), sn.s, sn.s);
        }
      }

      function drawFloor(g) {
        var off = t * 20;
        var tileW = 480, tileH = 108; // 160x36 * 3
        var fl = SPRITES.floor_sand;
        var fy = FLOOR_Y - 14;
        g.imageSmoothingEnabled = false;
        if (fl && fl.ready && fl.img.naturalWidth) {
          var sx = Math.floor(wrap(off, tileW));
          for (var tx = -sx; tx < W + tileW; tx += tileW) {
            g.drawImage(fl.img, 0, 0, 160, 36, tx, fy, tileW, tileH);
          }
        } else {
          g.fillStyle = '#c9a46a';
          g.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
        }

        // Subtle pixel caustic shimmer bars along the sunlit sand
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = 'rgba(255,250,210,0.14)';
        for (var k = 0; k < 14; k++) {
          var bx = Math.round(wrap(k * 78 - off * 0.9 + Math.sin(t * 1.4 + k) * 14, W + 60) - 30);
          var by = Math.round(FLOOR_Y + 12 + (k % 4) * 14 + Math.sin(t * 2 + k) * 2);
          var bw = 18 + ((Math.sin(t * 2.4 + k) * 6) | 0);
          g.fillRect(bx, by, bw, 3);
        }
        g.restore();
      }

      function drawWeeds(g, back) {
        var off = t * 20;
        for (var k = 0; k < weeds.length; k++) {
          var wd = weeds[k];
          if (wd.back !== back) continue;
          var bx = Math.round(wrap(wd.x - off, SPAN) - 120);
          if (bx < -90 || bx > W + 90) continue;
          var swayFrame = Math.sin(t * 2.2 + wd.ph) >= 0 ? 0 : 1;
          var frameIdx = wd.kind * 2 + swayFrame;
          var dw = 28 * wd.scale, dh = 46 * wd.scale;
          if (back) g.globalAlpha = 0.65;
          drawSpriteFrame(g, 'seaweed', frameIdx, 28, 46, bx - (dw >> 1), FLOOR_Y - dh + (back ? 12 : 22), dw, dh, null);
          g.globalAlpha = 1;
        }
      }

      function drawCorals(g) {
        var off = t * 20;
        for (var k = 0; k < corals.length; k++) {
          var c = corals[k];
          var bx = Math.round(wrap(c.x - off, SPAN) - 120);
          if (bx < -110 || bx > W + 110) continue;
          var dw = 36 * c.scale, dh = 36 * c.scale;
          drawSpriteFrame(g, 'coral_props', c.kind, 36, 36, bx - (dw >> 1), FLOOR_Y - dh + 22, dw, dh, null);
        }
      }

      function drawPixelBubble(g, x, y, r, alpha) {
        var rx = Math.round(x), ry = Math.round(y);
        var s = Math.max(3, Math.round(r * 2));
        g.globalAlpha = alpha;
        g.fillStyle = 'rgba(224,242,254,0.85)';
        g.fillRect(rx - (s >> 1), ry - (s >> 1), s, 2);
        g.fillRect(rx - (s >> 1), ry + (s >> 1) - 1, s, 2);
        g.fillRect(rx - (s >> 1), ry - (s >> 1), 2, s);
        g.fillRect(rx + (s >> 1) - 1, ry - (s >> 1), 2, s);
        g.fillStyle = 'rgba(255,255,255,0.95)';
        g.fillRect(rx - (s >> 1) + 2, ry - (s >> 1) + 2, 2, 2);
        g.globalAlpha = 1;
      }

      function drawAmbientBubbles(g) {
        for (var k = 0; k < ambient.length; k++) {
          var b = ambient[k];
          drawPixelBubble(g, b.x, b.y, b.r, 0.52);
        }
        for (k = 0; k < fizz.length; k++) {
          var f = fizz[k];
          drawPixelBubble(g, f.x, f.y, f.r, clamp(f.life / 0.6, 0, 0.9));
        }
      }

      // ---------- submarine ----------
      function subPos() {
        var bob = Math.sin(t * 1.6) * 4;
        var x = SUB_X - sub.kick * 7 + Math.sin(t * 50) * (sub.hurt * 6 + sub.wobble * 2);
        return { x: x, y: sub.y + bob };
      }

      function drawHeadlight(g) {
        var sp2 = subPos();
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = cache.beam;
        var ay = sub.aimY * 120;
        g.beginPath();
        g.moveTo(Math.round(sp2.x + 52), Math.round(sp2.y + 4));
        g.lineTo(Math.round(sp2.x + 400), Math.round(sp2.y - 96 + ay));
        g.lineTo(Math.round(sp2.x + 400), Math.round(sp2.y + 92 + ay));
        g.closePath();
        g.fill();
        g.restore();
      }

      function drawSub(g) {
        var sp2 = subPos();
        g.save();
        g.translate(Math.round(sp2.x), Math.round(sp2.y));
        g.rotate(sub.tilt + Math.sin(t * 1.3) * 0.025 + Math.sin(t * 30) * sub.wobble * 0.03);

        var frame = Math.floor(sub.prop * 0.7) % 2;
        var hurtFlash = sub.hurt > 0 && Math.floor(t * 20) % 2 === 0;
        var scale = 4;
        var dw = 36 * scale, dh = 34 * scale;
        var dx = -(dw >> 1), dy = -(dh >> 1) - 10;

        if (!drawSpriteFrame(g, 'sub', frame, 36, 34, dx, dy, dw, dh, hurtFlash ? '#ffffff' : null)) {
          // Graceful fallback while image loads
          g.fillStyle = hurtFlash ? '#ffffff' : '#fb923c';
          g.fillRect(-52, -26, 104, 52);
        }

        // Crisp pixel bubble-muzzle puff when firing
        if (sub.kick > 0.1) {
          g.fillStyle = 'rgba(224,242,254,' + (sub.kick * 0.85) + ')';
          var ks = Math.round(8 + sub.kick * 10);
          g.fillRect(62, 2 - (ks >> 1), ks, ks);
        }
        g.restore();
      }

      // ---------- creatures ----------
      function drawCreature(g, c) {
        var happy = c.state === 'caught' && c.trapT >= 0;
        var startled = c.state === 'flee';
        var squash = c.hitT > 0 ? c.hitT / 0.18 : 0;
        var enterScale = easeOutBack(c.enter);
        var flashing = c.hitT > 0.06;

        g.save();
        g.translate(Math.round(c.x), Math.round(c.y));
        if (startled) g.scale(-1, 1);             // turn around and swim away
        var tilt = c.state === 'swim' ? Math.sin(c.anim * 1.4 + c.ph) * 0.06 : happy ? Math.sin(c.trapT * 4) * 0.18 : 0;
        g.rotate(tilt);
        g.scale(enterScale * (1 + squash * 0.18), enterScale * (1 - squash * 0.14));

        var drawn = false;
        if (c.kind === 'fish') {
          var fFrame = Math.floor(c.anim * (happy ? 8 : 5) + c.ph) % 2;
          var fw = 34, fh = 26, fsc = 3;
          drawn = drawSpriteFrame(g, 'fish_' + c.variant, fFrame, fw, fh, -(fw * fsc >> 1), -(fh * fsc >> 1), fw * fsc, fh * fsc, flashing ? '#ffffff' : null);
          if (!drawn) {
            g.fillStyle = flashing ? '#ffffff' : FISH_FALLBACK[c.variant % FISH_FALLBACK.length];
            g.fillRect(-26, -16, 52, 32);
          }
        } else if (c.kind === 'jelly') {
          // Soft radial bioluminescent glow behind pixel jellyfish (no hard circular edge)
          g.save();
          g.globalCompositeOperation = 'lighter';
          var jg = g.createRadialGradient(0, -2, 4, 0, -2, c.r * 1.6);
          jg.addColorStop(0, JELLY_GLOW[c.variant % JELLY_GLOW.length]);
          jg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = jg;
          g.beginPath();
          g.arc(0, -2, c.r * 1.6, 0, TAU);
          g.fill();
          g.restore();

          var jFrame = Math.sin(c.anim * 2.6 + c.ph) > 0.15 ? 1 : 0;
          var jw = 24, jh = 28, jsc = 3;
          drawn = drawSpriteFrame(g, 'jelly_' + c.variant, jFrame, jw, jh, -(jw * jsc >> 1), -(jh * jsc >> 1), jw * jsc, jh * jsc, flashing ? '#ffffff' : null);
          if (!drawn) {
            g.fillStyle = flashing ? '#ffffff' : '#f472b6';
            g.fillRect(-20, -24, 40, 48);
          }
        } else {
          // Pufferfish: switches to puffed spiky frame when locked or hit!
          var pFrame = (c.puff > 0.35 || happy) ? 1 : (Math.floor(c.anim * 4 + c.ph) % 2 === 1 && c.puff > 0.1 ? 1 : 0);
          var pw = 38, ph = 36, psc = 3;
          drawn = drawSpriteFrame(g, 'puffer', pFrame, pw, ph, -(pw * psc >> 1), -(ph * psc >> 1), pw * psc, ph * psc, flashing ? '#ffffff' : null);
          if (!drawn) {
            g.fillStyle = flashing ? '#ffffff' : '#fcd34d';
            g.fillRect(-24, -22, 48, 44);
          }
        }

        if (startled) {
          g.scale(-1, 1);
          g.fillStyle = '#fef08a';
          g.font = api.font(Math.round(c.r * 0.85), 900);
          g.textAlign = 'center';
          g.fillText('!', 0, -c.r * 1.25);
        }
        g.restore();

        // Pixel trapping bubble around caught creature
        if (c.state === 'caught') {
          var grow = c.trapT >= 0 ? easeOutBack(Math.min(1, c.trapT / 0.35)) : 0;
          if (grow > 0) {
            var wob = Math.sin(t * 6 + c.ph) * 0.05;
            var bsz = Math.round(102 * grow);
            g.save();
            g.translate(Math.round(c.x), Math.round(c.y));
            g.scale(1 + wob, 1 - wob);
            var rec = SPRITES.bubble_trap;
            if (rec && rec.ready && rec.img.naturalWidth) {
              g.imageSmoothingEnabled = false;
              g.drawImage(rec.img, 0, 0, 34, 34, -(bsz >> 1), -(bsz >> 1), bsz, bsz);
            } else {
              g.strokeStyle = 'rgba(255,255,255,0.8)';
              g.lineWidth = 3;
              g.beginPath(); g.arc(0, 0, bsz * 0.45, 0, TAU); g.stroke();
            }
            g.restore();
          }
        }
      }

      function drawLockRing(g, c) {
        var rr = Math.round(c.r + 18 + Math.sin(t * 8) * 3);
        var cx = Math.round(c.x), cy = Math.round(c.y);
        var arm = 12, th = 3;
        g.fillStyle = '#facc15';
        // Crisp pixel corner target brackets
        // Top-left
        g.fillRect(cx - rr, cy - rr, arm, th);
        g.fillRect(cx - rr, cy - rr, th, arm);
        // Top-right
        g.fillRect(cx + rr - arm, cy - rr, arm, th);
        g.fillRect(cx + rr - th, cy - rr, th, arm);
        // Bottom-left
        g.fillRect(cx - rr, cy + rr - th, arm, th);
        g.fillRect(cx - rr, cy + rr - arm, th, arm);
        // Bottom-right
        g.fillRect(cx + rr - arm, cy + rr - th, arm, th);
        g.fillRect(cx + rr - th, cy + rr - arm, th, arm);
      }

      function drawTorps(g) {
        for (var k = 0; k < torps.length; k++) {
          var p = torps[k];
          var frame = p.isFinal ? 1 : 0;
          var sz = 32; // 16x16 * 2
          if (!drawSpriteFrame(g, 'bubble_torp', frame, 16, 16, Math.round(p.x - 16), Math.round(p.y - 16), sz, sz, null)) {
            drawPixelBubble(g, p.x, p.y, p.isFinal ? 8 : 6, 0.9);
          }
        }
      }

      function drawEffects(g) {
        for (var k = 0; k < rings.length; k++) {
          var rg = rings[k];
          var f = 1 - rg.life / rg.max;
          var rad = Math.round(rg.r + f * 28);
          g.strokeStyle = 'rgba(' + rg.col + ',' + (1 - f) + ')';
          g.lineWidth = 3;
          g.beginPath(); g.arc(Math.round(rg.x), Math.round(rg.y), rad, 0, TAU); g.stroke();
        }
        // Crisp pixel plus-sparkles
        for (k = 0; k < sparkles.length; k++) {
          var s = sparkles[k];
          var a = s.life / s.max;
          var sz = a > 0.5 ? 3 : 2;
          var sx = Math.round(s.x), sy = Math.round(s.y);
          g.globalAlpha = a;
          g.fillStyle = '#fde047';
          g.fillRect(sx - sz * 2, sy - (sz >> 1), sz * 4, sz);
          g.fillRect(sx - (sz >> 1), sy - sz * 2, sz, sz * 4);
          g.fillStyle = '#ffffff';
          g.fillRect(sx - (sz >> 1), sy - (sz >> 1), sz, sz);
        }
        g.globalAlpha = 1;
      }

      function render(g) {
        ensureCache(g);
        drawBackground(g);
        drawWeeds(g, true);
        drawFloor(g);
        drawCorals(g);
        drawWeeds(g, false);
        drawHeadlight(g);
        drawAmbientBubbles(g);

        var k, c;
        for (k = 0; k < creatures.length; k++) creatures[k].state !== 'caught' && drawCreature(g, creatures[k]);
        if (locked && locked.state === 'swim') drawLockRing(g, locked);
        drawTorps(g);
        drawSub(g);
        for (k = 0; k < creatures.length; k++) creatures[k].state === 'caught' && drawCreature(g, creatures[k]);
        drawEffects(g);

        // labels on top of everything (locked one last)
        for (k = 0; k < creatures.length; k++) {
          c = creatures[k];
          if (c.state !== 'swim' || c === locked) continue;
          api.drawToken(g, c.token, c.x, c.y - c.r - 32, { typed: 0, size: labelSize });
        }
        if (locked && locked.state === 'swim') {
          api.drawToken(g, locked.token, locked.x, locked.y - locked.r - 32, { typed: locked.typed, size: labelSize, active: true });
        }

        g.fillStyle = cache.vignette;
        g.fillRect(0, 0, W, H);
      }

      api.progress(0, goal);
      refreshTarget();

      return {
        onKey: onKey,
        update: update,
        render: render,
        destroy: function () {
          creatures.length = 0; torps.length = 0; fizz.length = 0; rings.length = 0; sparkles.length = 0;
          locked = null;
        }
      };
    }
  });
})();
