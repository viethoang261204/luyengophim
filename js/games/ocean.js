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

  // Colour palettes for creatures
  var FISH_PALETTES = [
    { body: '#fb923c', light: '#fed7aa', fin: '#ea580c', stripe: '#fff7ed' },
    { body: '#38bdf8', light: '#bae6fd', fin: '#0284c7', stripe: '#facc15' },
    { body: '#a78bfa', light: '#ddd6fe', fin: '#7c3aed', stripe: '#f0abfc' },
    { body: '#4ade80', light: '#bbf7d0', fin: '#16a34a', stripe: '#fef08a' },
    { body: '#f472b6', light: '#fbcfe8', fin: '#db2777', stripe: '#ffffff' }
  ];
  var JELLY_PALETTES = [
    { body: 'rgba(244,114,182,', glow: 'rgba(244,114,182,0.35)', tent: 'rgba(251,207,232,0.75)' },
    { body: 'rgba(167,139,250,', glow: 'rgba(167,139,250,0.35)', tent: 'rgba(221,214,254,0.75)' },
    { body: 'rgba(103,232,249,', glow: 'rgba(103,232,249,0.35)', tent: 'rgba(207,250,254,0.75)' }
  ];
  var CORAL_COLORS = ['#fb7185', '#fb923c', '#c084fc', '#f472b6', '#fbbf24'];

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
      var lastTarget;                       // undefined → forces first setTarget call

      var creatures = [];
      var torps = [];
      var fizz = [];                        // small bubbles (trails, propeller)
      var rings = [];                       // pop / impact rings
      var sparkles = [];

      var sub = { y: H * 0.5, tilt: 0, kick: 0, hurt: 0, wobble: 0, prop: 0, aimX: 1, aimY: 0, trailT: 0 };

      // ---- ambient scenery (precomputed) ----
      var SPAN = W + 240;                   // wrap span for scrolling floor decor
      var weeds = [], corals = [], pebbles = [], snow = [], school = [], ambient = [], rays = [];
      var i, j;

      for (i = 0; i < 16; i++) {
        weeds.push({
          x: (i / 16) * SPAN + api.rand(-20, 20),
          h: api.rand(70, 150),
          segs: 9,
          w: api.rand(7, 11),
          ph: api.rand(0, TAU),
          col: api.pick(['#15803d', '#16a34a', '#166534', '#4d7c0f', '#0f766e']),
          back: i % 2 === 0
        });
      }

      function buildCoral(depth, x, y, ang, len, w, out) {
        var x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
        out.push({ x1: x, y1: y, x2: x2, y2: y2, w: w, d: depth });
        if (depth >= 3) return;
        var n = depth === 0 ? 3 : 2;
        for (var k = 0; k < n; k++) {
          var spread = (k - (n - 1) / 2) * api.rand(0.45, 0.7);
          buildCoral(depth + 1, x2, y2, ang + spread, len * api.rand(0.62, 0.78), w * 0.7, out);
        }
      }
      for (i = 0; i < 7; i++) {
        var segsOut = [];
        buildCoral(0, 0, 0, -Math.PI / 2 + api.rand(-0.2, 0.2), api.rand(22, 34), api.rand(7, 10), segsOut);
        corals.push({
          x: (i / 7) * SPAN + api.rand(30, 90),
          segs: segsOut,
          col: CORAL_COLORS[i % CORAL_COLORS.length],
          ph: api.rand(0, TAU),
          kind: i % 3 === 2 ? 'brain' : 'branch'
        });
      }
      for (i = 0; i < 26; i++) {
        pebbles.push({
          x: api.rand(0, SPAN), y: api.rand(FLOOR_Y + 22, H - 6),
          r: api.rand(2, 6), col: api.pick(['#a8a29e', '#d6d3d1', '#78716c', '#fcd9b6']),
          star: Math.random() < 0.12
        });
      }
      for (i = 0; i < 46; i++) {
        snow.push({ x: api.rand(0, W), y: api.rand(0, H), s: api.rand(0.6, 2), vx: api.rand(-6, -2), vy: api.rand(3, 9), ph: api.rand(0, TAU) });
      }
      for (i = 0; i < 11; i++) {
        school.push({ x: api.rand(0, W + 200), y: 170 + Math.sin(i * 1.7) * 28 + i * 3, s: api.rand(0.8, 1.2), ph: api.rand(0, TAU) });
      }
      for (i = 0; i < 22; i++) {
        ambient.push({ x: api.rand(0, W), y: api.rand(0, H), r: api.rand(1.5, 5), vy: api.rand(18, 40), ph: api.rand(0, TAU) });
      }
      for (i = 0; i < 6; i++) {
        rays.push({ x: 120 + i * 160 + api.rand(-30, 30), top: api.rand(24, 60), bot: api.rand(130, 240), ph: api.rand(0, TAU), a: api.rand(0.55, 1) });
      }

      // ---- cached gradients (created lazily with the render context) ----
      var cache = null;
      function ensureCache(g) {
        if (cache) return;
        var water = g.createLinearGradient(0, 0, 0, H);
        water.addColorStop(0, '#22b8d8');
        water.addColorStop(0.3, '#0f86b6');
        water.addColorStop(0.7, '#0b4f86');
        water.addColorStop(1, '#0a2d58');
        var ray = g.createLinearGradient(0, 0, 0, FLOOR_Y + 20);
        ray.addColorStop(0, 'rgba(220,250,255,0.24)');
        ray.addColorStop(0.6, 'rgba(200,245,255,0.07)');
        ray.addColorStop(1, 'rgba(200,245,255,0)');
        var sand = g.createLinearGradient(0, FLOOR_Y - 12, 0, H);
        sand.addColorStop(0, '#e2c992');
        sand.addColorStop(0.4, '#c9a46a');
        sand.addColorStop(1, '#7a5a3a');
        var beam = g.createLinearGradient(SUB_X + 55, 0, SUB_X + 420, 0);
        beam.addColorStop(0, 'rgba(255,250,200,0.30)');
        beam.addColorStop(1, 'rgba(255,250,200,0)');
        var vignette = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72);
        vignette.addColorStop(0, 'rgba(0,10,30,0)');
        vignette.addColorStop(1, 'rgba(0,10,30,0.55)');
        var surface = g.createLinearGradient(0, 0, 0, 30);
        surface.addColorStop(0, 'rgba(190,245,255,0.85)');
        surface.addColorStop(1, 'rgba(190,245,255,0)');
        cache = { water: water, ray: ray, sand: sand, beam: beam, vignette: vignette, surface: surface };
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
        var c = {
          kind: kind,
          token: api.nextToken(),
          typed: 0,
          x: W + 70,
          y: y,
          baseY: y,
          r: kind === 'fish' ? api.rand(24, 29) : kind === 'jelly' ? api.rand(22, 26) : api.rand(20, 24),
          vx: swimSpeed * api.rand(0.88, 1.12),
          ph: api.rand(0, TAU),
          anim: api.rand(0, 10),
          state: 'swim',      // swim | caught | flee
          hitT: 0,
          trapT: -1,          // >= 0 once the bubble has formed
          capT: 0,
          puff: 0,
          enter: 0,
          pal: kind === 'fish' ? api.pick(FISH_PALETTES) : kind === 'jelly' ? api.pick(JELLY_PALETTES) : null
        };
        creatures.push(c);
      }

      function fire(c, isFinal) {
        var nx = SUB_X + 66, ny = sub.y + Math.sin(t * 1.6) * 4;
        torps.push({ x: nx, y: ny, vx: 520, vy: 0, target: c, isFinal: isFinal, life: 2.2, trail: 0 });
        sub.kick = 1;
        for (var k = 0; k < 4; k++) addFizz(nx + 4, ny + api.rand(-5, 5), api.rand(1.5, 3.2), api.rand(40, 120), api.rand(-60, -10));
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
          sub.trailT = 0.07;
          addFizz(SUB_X - 82, sub.y + api.rand(-8, 8), api.rand(1.2, 3), api.rand(-60, -30), api.rand(-30, -10));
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
          if (p.trail <= 0) { p.trail = 0.025; addFizz(p.x - 6, p.y + api.rand(-3, 3), api.rand(1, 2.4), api.rand(-30, 0), api.rand(-30, -5)); }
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
          sf.x -= 34 * dt;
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

      // ================= rendering =================
      function ridge(g, off, base, a1, a2, color) {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, H);
        for (var x = 0; x <= W + 20; x += 20) {
          var y = base + Math.sin((x + off) * 0.008) * a1 + Math.sin((x + off) * 0.021 + 1.3) * a2;
          g.lineTo(x, y);
        }
        g.lineTo(W, H);
        g.closePath();
        g.fill();
      }

      function drawBackground(g) {
        g.fillStyle = cache.water;
        g.fillRect(0, 0, W, H);

        // soft dappled light near the surface
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (var k = 0; k < 7; k++) {
          var lx = wrap(k * 150 + Math.sin(t * 0.4 + k) * 40 - t * 8, W + 100) - 50;
          var ly = 40 + Math.sin(t * 0.7 + k * 2) * 12;
          g.fillStyle = 'rgba(200,250,255,0.05)';
          g.beginPath();
          g.ellipse(lx, ly, 70, 22, 0, 0, TAU);
          g.fill();
        }
        // god rays
        g.fillStyle = cache.ray;
        for (k = 0; k < rays.length; k++) {
          var r = rays[k];
          var sway = Math.sin(t * 0.25 + r.ph) * 40;
          var pulse = 0.6 + 0.4 * Math.sin(t * 0.6 + r.ph * 2);
          g.globalAlpha = r.a * pulse;
          g.beginPath();
          g.moveTo(r.x + sway - r.top / 2, 0);
          g.lineTo(r.x + sway + r.top / 2, 0);
          g.lineTo(r.x + sway * 2.4 + r.bot / 2 - 90, FLOOR_Y + 20);
          g.lineTo(r.x + sway * 2.4 - r.bot / 2 - 90, FLOOR_Y + 20);
          g.closePath();
          g.fill();
        }
        g.globalAlpha = 1;
        g.restore();

        // surface shimmer
        g.fillStyle = cache.surface;
        g.fillRect(0, 0, W, 30);
        g.strokeStyle = 'rgba(255,255,255,0.55)';
        g.lineWidth = 2;
        g.beginPath();
        for (var x = 0; x <= W; x += 16) {
          var sy = 10 + Math.sin(x * 0.03 + t * 2.2) * 3 + Math.sin(x * 0.011 - t * 1.3) * 2;
          if (x === 0) g.moveTo(x, sy); else g.lineTo(x, sy);
        }
        g.stroke();

        // distant rock ridges (parallax)
        ridge(g, t * 6, FLOOR_Y - 90, 26, 12, 'rgba(10,52,98,0.55)');

        // distant school of fish silhouettes
        g.fillStyle = 'rgba(12,58,104,0.75)';
        for (k = 0; k < school.length; k++) {
          var sf = school[k];
          var fy = sf.y + Math.sin(t * 1.5 + sf.ph) * 5;
          var s = 7 * sf.s;
          var tw = Math.sin(t * 9 + sf.ph) * 2;
          g.beginPath();
          g.ellipse(sf.x, fy, s, s * 0.45, 0, 0, TAU);
          g.moveTo(sf.x + s * 0.8, fy);
          g.lineTo(sf.x + s * 1.6, fy - s * 0.5 + tw);
          g.lineTo(sf.x + s * 1.6, fy + s * 0.5 + tw);
          g.fill();
        }

        ridge(g, t * 12 + 300, FLOOR_Y - 40, 18, 10, 'rgba(12,68,110,0.7)');

        // marine snow
        g.fillStyle = 'rgba(220,240,255,0.45)';
        for (k = 0; k < snow.length; k++) {
          var sn = snow[k];
          g.fillRect(sn.x, sn.y, sn.s, sn.s);
        }
      }

      function drawFloor(g) {
        var off = t * 20;
        // sand
        g.fillStyle = cache.sand;
        g.beginPath();
        g.moveTo(0, H);
        for (var x = 0; x <= W + 20; x += 20) {
          g.lineTo(x, FLOOR_Y + Math.sin((x + off) * 0.015) * 7 + Math.sin((x + off) * 0.043) * 3);
        }
        g.lineTo(W, H);
        g.closePath();
        g.fill();

        // caustics on the sand
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = 'rgba(255,250,215,0.16)';
        g.lineWidth = 2;
        for (var row = 0; row < 6; row++) {
          var y0 = FLOOR_Y + 14 + row * 11;
          g.beginPath();
          for (x = 0; x <= W; x += 22) {
            var cy = y0 + Math.sin(x * 0.045 + t * 1.7 + row * 1.9) * 4 + Math.sin(x * 0.018 - t * 1.1 + row) * 3;
            if (x === 0) g.moveTo(x, cy); else g.lineTo(x, cy);
          }
          g.stroke();
        }
        g.fillStyle = 'rgba(255,250,215,0.08)';
        for (var k = 0; k < 14; k++) {
          var bx = wrap(k * 83 - off * 0.9 + Math.sin(t * 1.3 + k) * 14, W + 60) - 30;
          var by = FLOOR_Y + 20 + (k % 4) * 14 + Math.sin(t * 2 + k) * 3;
          g.beginPath();
          g.ellipse(bx, by, 16 + Math.sin(t * 2.4 + k) * 5, 4, 0, 0, TAU);
          g.fill();
        }
        g.restore();

        // pebbles & sea stars
        for (k = 0; k < pebbles.length; k++) {
          var p = pebbles[k];
          var px = wrap(p.x - off, SPAN) - 120;
          if (px < -10 || px > W + 10) continue;
          if (p.star) drawStar(g, px, p.y, 7, '#fb7185');
          else {
            g.fillStyle = p.col;
            g.beginPath();
            g.ellipse(px, p.y, p.r, p.r * 0.65, 0, 0, TAU);
            g.fill();
          }
        }
      }

      function drawStar(g, x, y, r, col) {
        g.fillStyle = col;
        g.beginPath();
        for (var k = 0; k < 10; k++) {
          var a = -Math.PI / 2 + k * Math.PI / 5;
          var rr = k % 2 === 0 ? r : r * 0.45;
          g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.8);
        }
        g.closePath();
        g.fill();
      }

      function drawWeeds(g, back) {
        var off = t * 20;
        g.lineCap = 'round';
        for (var k = 0; k < weeds.length; k++) {
          var wd = weeds[k];
          if (wd.back !== back) continue;
          var bx = wrap(wd.x - off, SPAN) - 120;
          if (bx < -60 || bx > W + 60) continue;
          var segLen = wd.h / wd.segs;
          var px = bx, py = FLOOR_Y + 8;
          g.strokeStyle = back ? 'rgba(20,83,45,0.75)' : wd.col;
          for (var s = 1; s <= wd.segs; s++) {
            var f = s / wd.segs;
            var nx = bx + Math.sin(t * 1.3 + wd.ph + s * 0.45) * s * 1.7 + Math.sin(t * 0.6 + wd.ph) * f * 8;
            var ny = FLOOR_Y + 8 - s * segLen;
            g.lineWidth = wd.w * (1 - f * 0.75);
            g.beginPath();
            g.moveTo(px, py);
            g.lineTo(nx, ny);
            g.stroke();
            px = nx; py = ny;
          }
        }
      }

      function drawCorals(g) {
        var off = t * 20;
        g.lineCap = 'round';
        for (var k = 0; k < corals.length; k++) {
          var c = corals[k];
          var bx = wrap(c.x - off, SPAN) - 120;
          if (bx < -80 || bx > W + 80) continue;
          var by = FLOOR_Y + 12;
          if (c.kind === 'brain') {
            var grd = g.createRadialGradient(bx - 8, by - 22, 4, bx, by - 10, 34);
            grd.addColorStop(0, '#fde68a');
            grd.addColorStop(1, c.col);
            g.fillStyle = grd;
            g.beginPath();
            g.ellipse(bx, by - 6, 32, 24, 0, Math.PI, TAU);
            g.fill();
            g.strokeStyle = 'rgba(120,40,20,0.35)';
            g.lineWidth = 2;
            for (var m = 0; m < 4; m++) {
              g.beginPath();
              g.ellipse(bx, by - 6, 26 - m * 6, 18 - m * 4.5, 0, Math.PI + 0.25, TAU - 0.25);
              g.stroke();
            }
            continue;
          }
          g.strokeStyle = c.col;
          for (var s = 0; s < c.segs.length; s++) {
            var sg = c.segs[s];
            var sw1 = Math.sin(t * 1.1 + c.ph + sg.d) * sg.d * 1.4;
            var sw2 = Math.sin(t * 1.1 + c.ph + sg.d + 1) * (sg.d + 1) * 1.4;
            g.lineWidth = sg.w;
            g.beginPath();
            g.moveTo(bx + sg.x1 + sw1, by + sg.y1);
            g.lineTo(bx + sg.x2 + sw2, by + sg.y2);
            g.stroke();
            if (sg.d === 3) {
              g.fillStyle = '#fff1f2';
              g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3 + s);
              g.beginPath();
              g.arc(bx + sg.x2 + sw2, by + sg.y2, sg.w * 0.55, 0, TAU);
              g.fill();
              g.globalAlpha = 1;
            }
          }
        }
      }

      function drawBubble(g, x, y, r, alpha) {
        g.globalAlpha = alpha;
        g.strokeStyle = 'rgba(230,248,255,0.85)';
        g.lineWidth = Math.max(1, r * 0.18);
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath();
        g.arc(x - r * 0.35, y - r * 0.35, r * 0.28, 0, TAU);
        g.fill();
        g.globalAlpha = 1;
      }

      function drawAmbientBubbles(g) {
        for (var k = 0; k < ambient.length; k++) {
          var b = ambient[k];
          drawBubble(g, b.x, b.y, b.r, 0.55);
        }
        for (k = 0; k < fizz.length; k++) {
          var f = fizz[k];
          drawBubble(g, f.x, f.y, f.r, clamp(f.life / 0.6, 0, 0.9));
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
        g.moveTo(SUB_X + 55, sp2.y - 26);
        g.lineTo(SUB_X + 420, sp2.y - 120 + ay);
        g.lineTo(SUB_X + 420, sp2.y + 70 + ay);
        g.closePath();
        g.fill();
        g.restore();
      }

      function drawSub(g) {
        var sp2 = subPos();
        g.save();
        g.translate(sp2.x, sp2.y);
        g.rotate(sub.tilt + Math.sin(t * 1.3) * 0.03 + Math.sin(t * 30) * sub.wobble * 0.03);

        // propeller
        g.save();
        g.translate(-74, 0);
        var s = Math.cos(sub.prop);
        g.fillStyle = '#fcd34d';
        g.beginPath(); g.ellipse(-4, -12 * s, 4, 11 * Math.abs(s) + 1.5, 0, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(-4, 12 * s, 4, 11 * Math.abs(s) + 1.5, 0, 0, TAU); g.fill();
        g.fillStyle = '#64748b';
        g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.fill();
        g.restore();

        // tail fins
        g.fillStyle = '#0f766e';
        g.beginPath(); g.moveTo(-50, -20); g.lineTo(-74, -40); g.lineTo(-82, -36); g.lineTo(-66, -8); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-50, 20); g.lineTo(-74, 40); g.lineTo(-82, 36); g.lineTo(-66, 8); g.closePath(); g.fill();

        // conning tower + periscope
        g.strokeStyle = '#94a3b8';
        g.lineWidth = 5;
        g.lineCap = 'round';
        g.beginPath(); g.moveTo(6, -52); g.lineTo(6, -72); g.lineTo(18, -72); g.stroke();
        g.fillStyle = '#e0f2fe';
        g.beginPath(); g.arc(21, -72, 3.5, 0, TAU); g.fill();
        var tower = g.createLinearGradient(0, -60, 0, -26);
        tower.addColorStop(0, '#fdba74');
        tower.addColorStop(1, '#ea580c');
        g.fillStyle = tower;
        roundRect(g, -26, -58, 42, 34, 10);
        g.fill();
        g.fillStyle = '#0d9488';
        roundRect(g, -28, -62, 46, 8, 4);
        g.fill();

        // hull
        var hull = g.createLinearGradient(0, -36, 0, 36);
        hull.addColorStop(0, '#fed7aa');
        hull.addColorStop(0.35, '#fb923c');
        hull.addColorStop(1, '#c2410c');
        g.fillStyle = hull;
        g.beginPath(); g.ellipse(0, 0, 68, 36, 0, 0, TAU); g.fill();

        // belly stripe (clipped to hull)
        g.save();
        g.beginPath(); g.ellipse(0, 0, 68, 36, 0, 0, TAU); g.clip();
        g.fillStyle = '#0d9488';
        g.fillRect(-70, 14, 140, 30);
        g.fillStyle = '#fef3c7';
        g.fillRect(-70, 11, 140, 4);
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath(); g.ellipse(-8, -22, 42, 7, -0.05, 0, TAU); g.fill();
        g.restore();
        g.strokeStyle = 'rgba(80,20,0,0.35)';
        g.lineWidth = 2;
        g.beginPath(); g.ellipse(0, 0, 68, 36, 0, 0, TAU); g.stroke();

        // rivets
        g.fillStyle = 'rgba(255,237,213,0.9)';
        for (var k = -3; k <= 3; k++) { g.beginPath(); g.arc(k * 13 - 6, 24, 1.6, 0, TAU); g.fill(); }

        // small portholes
        drawPorthole(g, -42, -4, 7);
        drawPorthole(g, -20, -4, 7);

        // big porthole with the pilot
        g.fillStyle = '#fcd34d';
        g.beginPath(); g.arc(30, -6, 19, 0, TAU); g.fill();
        var glass = g.createRadialGradient(26, -12, 2, 30, -6, 16);
        glass.addColorStop(0, '#e0f2fe');
        glass.addColorStop(1, '#38bdf8');
        g.fillStyle = glass;
        g.beginPath(); g.arc(30, -6, 15, 0, TAU); g.fill();
        drawPilot(g, 30, -3);
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.beginPath(); g.ellipse(24, -14, 5, 3, -0.6, 0, TAU); g.fill();

        // nose / torpedo tube
        g.fillStyle = '#7c2d12';
        g.beginPath(); g.arc(64, 2, 9, 0, TAU); g.fill();
        g.fillStyle = '#0f172a';
        g.beginPath(); g.arc(65, 2, 5.5, 0, TAU); g.fill();
        if (sub.kick > 0) {
          g.fillStyle = 'rgba(224,242,254,' + (sub.kick * 0.8) + ')';
          g.beginPath(); g.arc(72, 2, 6 + sub.kick * 8, 0, TAU); g.fill();
        }

        // headlight lamp
        g.fillStyle = '#fef9c3';
        g.beginPath(); g.arc(52, -24, 5, 0, TAU); g.fill();

        // hurt tint
        if (sub.hurt > 0) {
          g.fillStyle = 'rgba(239,68,68,' + (sub.hurt * 0.5) + ')';
          g.beginPath(); g.ellipse(0, 0, 68, 36, 0, 0, TAU); g.fill();
        }
        g.restore();
      }

      function drawPorthole(g, x, y, r) {
        g.fillStyle = '#fbbf24';
        g.beginPath(); g.arc(x, y, r + 2.5, 0, TAU); g.fill();
        g.fillStyle = '#fef9c3';
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.fillStyle = 'rgba(250,204,21,0.5)';
        g.beginPath(); g.arc(x + 1, y + 1, r * 0.6, 0, TAU); g.fill();
      }

      function drawPilot(g, x, y) {
        var ex = sub.aimX * 1.6, ey = sub.aimY * 1.6;
        // face
        g.fillStyle = '#fde4cf';
        g.beginPath(); g.arc(x, y + 2, 9.5, 0, TAU); g.fill();
        // cap
        g.fillStyle = '#2563eb';
        g.beginPath(); g.arc(x, y - 1, 10, Math.PI, TAU); g.fill();
        g.fillRect(x - 2, y - 3, 13, 3);
        // eyes
        var blink = (t % 3.4) < 0.12;
        var happy = sub.kick > 0.3 || endTimer >= 0;
        g.strokeStyle = '#1e293b';
        g.fillStyle = '#1e293b';
        g.lineWidth = 1.5;
        if (blink || happy) {
          g.beginPath(); g.arc(x - 3.5 + ex, y + 3 + ey, 2, Math.PI, TAU); g.stroke();
          g.beginPath(); g.arc(x + 3.5 + ex, y + 3 + ey, 2, Math.PI, TAU); g.stroke();
        } else {
          g.beginPath(); g.arc(x - 3.5 + ex, y + 3 + ey, 1.7, 0, TAU); g.fill();
          g.beginPath(); g.arc(x + 3.5 + ex, y + 3 + ey, 1.7, 0, TAU); g.fill();
        }
        // mouth
        g.beginPath();
        if (sub.hurt > 0) g.arc(x + ex, y + 9.5, 2.2, Math.PI, TAU);
        else g.arc(x + ex, y + 6.5, 2.6, 0.1, Math.PI - 0.1);
        g.stroke();
        // blush
        g.fillStyle = 'rgba(244,114,182,0.5)';
        g.beginPath(); g.arc(x - 6, y + 6, 1.8, 0, TAU); g.fill();
        g.beginPath(); g.arc(x + 6, y + 6, 1.8, 0, TAU); g.fill();
      }

      function roundRect(g, x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
      }

      // ---------- creatures ----------
      function drawEyes(g, x, y, r, happy, lookX) {
        if (happy) {
          g.strokeStyle = '#1e293b';
          g.lineWidth = Math.max(1.5, r * 0.09);
          g.lineCap = 'round';
          g.beginPath(); g.arc(x, y + r * 0.05, r * 0.16, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
          return;
        }
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(x, y, r * 0.24, 0, TAU); g.fill();
        g.fillStyle = '#1e293b';
        g.beginPath(); g.arc(x + lookX * r * 0.07, y + r * 0.02, r * 0.14, 0, TAU); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(x + lookX * r * 0.07 - r * 0.05, y - r * 0.05, r * 0.05, 0, TAU); g.fill();
      }

      function drawFish(g, c, happy) {
        var r = c.r, pal = c.pal;
        var flap = Math.sin(c.anim * (happy ? 16 : 9) + c.ph) * 0.35;

        // tail (behind, at +x since the fish faces left)
        g.save();
        g.translate(r * 0.85, 0);
        g.rotate(flap);
        g.fillStyle = pal.fin;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(r * 0.5, -r * 0.6, r * 0.95, -r * 0.78);
        g.quadraticCurveTo(r * 0.7, 0, r * 0.95, r * 0.78);
        g.quadraticCurveTo(r * 0.5, r * 0.6, 0, 0);
        g.fill();
        g.restore();

        // dorsal fin
        g.fillStyle = pal.fin;
        g.beginPath();
        g.moveTo(-r * 0.35, -r * 0.62);
        g.quadraticCurveTo(r * 0.05, -r * 1.25 - flap * r * 0.1, r * 0.55, -r * 0.5);
        g.closePath();
        g.fill();

        // body
        var grd = g.createLinearGradient(0, -r * 0.8, 0, r * 0.8);
        grd.addColorStop(0, pal.light);
        grd.addColorStop(0.45, pal.body);
        grd.addColorStop(1, pal.fin);
        g.fillStyle = grd;
        g.beginPath(); g.ellipse(0, 0, r * 1.05, r * 0.78, 0, 0, TAU); g.fill();

        // stripes
        g.save();
        g.beginPath(); g.ellipse(0, 0, r * 1.05, r * 0.78, 0, 0, TAU); g.clip();
        g.fillStyle = pal.stripe;
        g.globalAlpha = 0.85;
        g.fillRect(-r * 0.2, -r, r * 0.2, r * 2);
        g.fillRect(r * 0.35, -r, r * 0.16, r * 2);
        g.globalAlpha = 0.25;
        g.fillStyle = '#fff';
        g.beginPath(); g.ellipse(-r * 0.15, -r * 0.42, r * 0.6, r * 0.14, 0, 0, TAU); g.fill();
        g.restore();

        // pectoral fin
        g.save();
        g.translate(-r * 0.05, r * 0.2);
        g.rotate(0.5 + Math.sin(c.anim * 12 + c.ph) * 0.4);
        g.fillStyle = pal.fin;
        g.globalAlpha = 0.85;
        g.beginPath(); g.ellipse(r * 0.18, 0, r * 0.28, r * 0.12, 0, 0, TAU); g.fill();
        g.restore();
        g.globalAlpha = 1;

        // face
        drawEyes(g, -r * 0.55, -r * 0.16, r, happy, -1);
        g.fillStyle = 'rgba(244,114,182,0.55)';
        g.beginPath(); g.arc(-r * 0.6, r * 0.2, r * 0.1, 0, TAU); g.fill();
        g.strokeStyle = '#7c2d12';
        g.lineWidth = Math.max(1.5, r * 0.07);
        g.lineCap = 'round';
        g.beginPath();
        if (happy) g.arc(-r * 0.86, r * 0.08, r * 0.12, 0.2, Math.PI - 0.2);
        else g.arc(-r * 0.92, r * 0.12, r * 0.08, -0.4, Math.PI * 0.6);
        g.stroke();
      }

      function drawJelly(g, c, happy) {
        var r = c.r, pal = c.pal;
        var pulse = Math.sin(c.anim * 2.6 + c.ph);
        var sx = 1 + pulse * 0.1, sy = 1 - pulse * 0.1;

        // glow
        g.save();
        g.globalCompositeOperation = 'lighter';
        var glow = g.createRadialGradient(0, -r * 0.2, 2, 0, -r * 0.2, r * 1.8);
        glow.addColorStop(0, pal.glow);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = glow;
        g.beginPath(); g.arc(0, -r * 0.2, r * 1.8, 0, TAU); g.fill();
        g.restore();

        // tentacles
        g.strokeStyle = pal.tent;
        g.lineCap = 'round';
        for (var k = 0; k < 5; k++) {
          var bx = (k - 2) * r * 0.32 * sx;
          g.lineWidth = k % 2 ? 2 : 3;
          g.beginPath();
          g.moveTo(bx, r * 0.1);
          for (var s = 1; s <= 6; s++) {
            var yy = r * 0.1 + s * r * 0.24 * (1.1 - pulse * 0.15);
            var xx = bx + Math.sin(c.anim * 4 + k * 1.3 + s * 0.8) * s * 1.6 + s * 1.2;
            g.lineTo(xx, yy);
          }
          g.stroke();
        }

        // dome
        var dome = g.createRadialGradient(-r * 0.3, -r * 0.6, 2, 0, -r * 0.2, r * 1.2);
        dome.addColorStop(0, pal.body + '0.95)');
        dome.addColorStop(1, pal.body + '0.6)');
        g.fillStyle = dome;
        g.beginPath();
        g.ellipse(0, r * 0.1, r * sx, r * 0.95 * sy, 0, Math.PI, TAU);
        // frilly skirt
        for (var f = 0; f <= 6; f++) {
          var fx = r * sx - (f / 6) * 2 * r * sx;
          g.lineTo(fx, r * 0.1 + (f % 2 ? r * 0.16 : 0));
        }
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath(); g.ellipse(-r * 0.35, -r * 0.5 * sy, r * 0.22, r * 0.12, -0.5, 0, TAU); g.fill();

        // face
        drawEyes(g, -r * 0.3, -r * 0.25 * sy, r * 0.85, happy, -1);
        drawEyes(g, r * 0.22, -r * 0.25 * sy, r * 0.85, happy, -1);
        g.strokeStyle = '#4c1d95';
        g.lineWidth = 1.8;
        g.beginPath(); g.arc(-r * 0.04, -r * 0.02, r * (happy ? 0.16 : 0.1), 0.2, Math.PI - 0.2); g.stroke();
      }

      function drawPuffer(g, c, happy) {
        var r = c.r * (1 + c.puff * 0.18);
        var spike = r * (0.18 + c.puff * 0.2);

        // tail
        g.fillStyle = '#d97706';
        g.save();
        g.translate(r * 0.95, 0);
        g.rotate(Math.sin(c.anim * 10 + c.ph) * 0.4);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(r * 0.5, -r * 0.35); g.lineTo(r * 0.5, r * 0.35); g.closePath(); g.fill();
        g.restore();

        // spikes
        g.fillStyle = '#b45309';
        g.beginPath();
        for (var k = 0; k < 16; k++) {
          var a = (k / 16) * TAU + 0.1;
          var ca = Math.cos(a), sa = Math.sin(a);
          g.moveTo(ca * r * 0.9 - sa * 3, sa * r * 0.9 + ca * 3);
          g.lineTo(ca * (r + spike), sa * (r + spike));
          g.lineTo(ca * r * 0.9 + sa * 3, sa * r * 0.9 - ca * 3);
        }
        g.fill();

        // body
        var grd = g.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r);
        grd.addColorStop(0, '#fef3c7');
        grd.addColorStop(0.5, '#fcd34d');
        grd.addColorStop(1, '#f59e0b');
        g.fillStyle = grd;
        g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
        // belly
        g.fillStyle = 'rgba(255,251,235,0.8)';
        g.beginPath(); g.ellipse(0, r * 0.45, r * 0.7, r * 0.42, 0, 0, Math.PI); g.fill();
        // spots
        g.fillStyle = 'rgba(180,83,9,0.45)';
        g.beginPath(); g.arc(r * 0.35, -r * 0.4, r * 0.1, 0, TAU); g.arc(r * 0.6, -r * 0.05, r * 0.08, 0, TAU); g.arc(r * 0.1, -r * 0.65, r * 0.07, 0, TAU); g.fill();
        // side fin
        g.save();
        g.translate(r * 0.15, r * 0.15);
        g.rotate(Math.sin(c.anim * 14 + c.ph) * 0.6);
        g.fillStyle = '#f59e0b';
        g.beginPath(); g.ellipse(r * 0.15, 0, r * 0.25, r * 0.1, 0, 0, TAU); g.fill();
        g.restore();

        // face
        drawEyes(g, -r * 0.42, -r * 0.2, r * 1.1, happy, -1);
        drawEyes(g, -r * 0.02, -r * 0.24, r * 1.0, happy, -1);
        g.fillStyle = '#9a3412';
        g.beginPath();
        if (happy) { g.arc(-r * 0.55, r * 0.22, r * 0.14, 0, Math.PI); }
        else g.ellipse(-r * 0.62, r * 0.22, r * 0.08, r * 0.1 + c.puff * r * 0.04, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(244,114,182,0.5)';
        g.beginPath(); g.arc(-r * 0.2, r * 0.18, r * 0.1, 0, TAU); g.fill();
      }

      function drawCreature(g, c) {
        var happy = c.state === 'caught' && c.trapT >= 0;
        var startled = c.state === 'flee';
        var squash = c.hitT > 0 ? c.hitT / 0.18 : 0;
        var enterScale = easeOutBack(c.enter);

        g.save();
        g.translate(c.x, c.y);
        if (startled) g.scale(-1, 1);             // turn around and swim away
        var tilt = c.state === 'swim' ? Math.sin(c.anim * 1.4 + c.ph) * 0.08 : happy ? Math.sin(c.trapT * 4) * 0.2 : 0;
        g.rotate(tilt);
        g.scale(enterScale * (1 + squash * 0.22), enterScale * (1 - squash * 0.18));

        if (c.kind === 'fish') drawFish(g, c, happy);
        else if (c.kind === 'jelly') drawJelly(g, c, happy);
        else drawPuffer(g, c, happy);

        if (startled) {
          g.scale(-1, 1);
          g.fillStyle = '#fef08a';
          g.font = api.font(Math.round(c.r * 0.8), 900);
          g.textAlign = 'center';
          g.fillText('!', 0, -c.r * 1.2);
        }
        g.restore();

        // trapping bubble
        if (c.state === 'caught') {
          var grow = c.trapT >= 0 ? easeOutBack(Math.min(1, c.trapT / 0.35)) : 0;
          if (grow > 0) {
            var br = c.r * 1.65 * grow;
            var wob = Math.sin(t * 6 + c.ph) * 0.05;
            g.save();
            g.translate(c.x, c.y);
            g.scale(1 + wob, 1 - wob);
            var bg = g.createRadialGradient(-br * 0.3, -br * 0.3, br * 0.1, 0, 0, br);
            bg.addColorStop(0, 'rgba(255,255,255,0.12)');
            bg.addColorStop(0.75, 'rgba(186,230,253,0.14)');
            bg.addColorStop(1, 'rgba(224,242,254,0.55)');
            g.fillStyle = bg;
            g.beginPath(); g.arc(0, 0, br, 0, TAU); g.fill();
            g.strokeStyle = 'rgba(255,255,255,0.75)';
            g.lineWidth = 2.5;
            g.stroke();
            g.strokeStyle = 'rgba(255,255,255,0.9)';
            g.lineWidth = 4;
            g.lineCap = 'round';
            g.beginPath(); g.arc(0, 0, br * 0.78, Math.PI * 1.1, Math.PI * 1.4); g.stroke();
            g.fillStyle = 'rgba(255,255,255,0.9)';
            g.beginPath(); g.arc(br * 0.45, -br * 0.5, br * 0.07, 0, TAU); g.fill();
            // rainbow sheen
            g.strokeStyle = 'rgba(244,114,182,0.35)';
            g.lineWidth = 2;
            g.beginPath(); g.arc(0, 0, br - 3, 0.1, 0.9); g.stroke();
            g.strokeStyle = 'rgba(250,204,21,0.35)';
            g.beginPath(); g.arc(0, 0, br - 3, 0.9, 1.5); g.stroke();
            g.restore();
          }
        }
      }

      function drawLockRing(g, c) {
        var rr = c.r + 14 + Math.sin(t * 8) * 2;
        g.save();
        g.translate(c.x, c.y);
        g.rotate(t * 2);
        g.strokeStyle = 'rgba(250,204,21,0.9)';
        g.lineWidth = 2.5;
        for (var k = 0; k < 4; k++) {
          g.beginPath();
          g.arc(0, 0, rr, k * Math.PI / 2 + 0.2, k * Math.PI / 2 + 1.2);
          g.stroke();
        }
        g.restore();
      }

      function drawTorps(g) {
        for (var k = 0; k < torps.length; k++) {
          var p = torps[k];
          var grd = g.createRadialGradient(p.x - 2, p.y - 2, 1, p.x, p.y, 8);
          grd.addColorStop(0, 'rgba(255,255,255,0.95)');
          grd.addColorStop(1, 'rgba(125,211,252,0.5)');
          g.fillStyle = grd;
          g.beginPath(); g.arc(p.x, p.y, p.isFinal ? 9 : 7, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(255,255,255,0.9)';
          g.lineWidth = 1.5;
          g.stroke();
        }
      }

      function drawEffects(g) {
        for (var k = 0; k < rings.length; k++) {
          var rg = rings[k];
          var f = 1 - rg.life / rg.max;
          g.strokeStyle = 'rgba(' + rg.col + ',' + (1 - f) + ')';
          g.lineWidth = 3 * (1 - f) + 0.5;
          g.beginPath(); g.arc(rg.x, rg.y, rg.r + f * 30, 0, TAU); g.stroke();
        }
        g.fillStyle = '#fde047';
        for (k = 0; k < sparkles.length; k++) {
          var s = sparkles[k];
          var a = s.life / s.max;
          g.globalAlpha = a;
          drawStar(g, s.x, s.y, 3 + a * 3, '#fde047');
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
          api.drawToken(g, c.token, c.x, c.y - c.r - 26, { typed: 0, size: labelSize });
        }
        if (locked && locked.state === 'swim') {
          api.drawToken(g, locked.token, locked.x, locked.y - locked.r - 26, { typed: locked.typed, size: labelSize, active: true });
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
