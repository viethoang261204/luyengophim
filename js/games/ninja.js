/* KeyQuest mini-game: Võ Đường Ninja (fruit slicing dojo) */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  var FRUITS = {
    watermelon: { skin: '#15803d', skin2: '#166534', light: '#4ade80', flesh: '#ef4444', flesh2: '#fca5a5', rind: '#bbf7d0', juice: '#f43f5e', r: 1.15 },
    orange:     { skin: '#f97316', skin2: '#c2410c', light: '#fdba74', flesh: '#fb923c', flesh2: '#fed7aa', rind: '#fff7ed', juice: '#fb923c', r: 0.92 },
    apple:      { skin: '#dc2626', skin2: '#7f1d1d', light: '#fca5a5', flesh: '#fef3c7', flesh2: '#fffbeb', rind: '#fecaca', juice: '#fde68a', r: 0.9 },
    peach:      { skin: '#fb7185', skin2: '#ea580c', light: '#fed7aa', flesh: '#fbbf24', flesh2: '#fde68a', rind: '#fecdd3', juice: '#fdba74', r: 0.95 }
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

      // ---- scenery (precomputed) --------------------------------------------
      function ridge(base, amp, step, seed) {
        var pts = [];
        for (var x = -20; x <= W + 20; x += step) {
          var y = base - amp * (0.5 + 0.5 * Math.sin(x * 0.006 + seed)) - amp * 0.45 * Math.sin(x * 0.017 + seed * 3) - api.rand(0, amp * 0.12);
          pts.push(x, y);
        }
        return pts;
      }
      var mountains = [
        { pts: ridge(H * 0.62, 150, 24, 1.3), col: '#6b4a8a', par: 0.15 },
        { pts: ridge(H * 0.7, 110, 20, 4.1), col: '#4c2f6b', par: 0.3 },
        { pts: ridge(H * 0.8, 70, 16, 2.2), col: '#2f1b47', par: 0.5 }
      ];
      var petals = [];
      for (var i = 0; i < 46; i++) {
        petals.push({
          x: Math.random() * W, y: Math.random() * H,
          vx: api.rand(12, 34), vy: api.rand(14, 30),
          rot: Math.random() * TAU, vr: api.rand(-2, 2),
          s: api.rand(3, 6), ph: Math.random() * TAU
        });
      }
      var bamboo = [
        { x: 18, w: 13, h: H, ph: 0 }, { x: 40, w: 10, h: H * 0.95, ph: 1.4 },
        { x: W - 30, w: 14, h: H, ph: 0.7 }, { x: W - 58, w: 10, h: H * 0.9, ph: 2.2 }, { x: W - 76, w: 8, h: H * 0.8, ph: 3.1 }
      ];
      var lanterns = [
        { x: W * 0.3, len: 40, ph: 0 }, { x: W * 0.52, len: 60, ph: 1.3 }, { x: W * 0.74, len: 36, ph: 2.6 }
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
        // landing / launch spots away from other fruits
        var x0 = 0;
        for (var tries = 0; tries < 8; tries++) {
          x0 = api.rand(280, W - 140);
          var ok = true;
          for (var j = 0; j < fruits.length; j++) if (Math.abs(fruits[j].x - x0) < 130) { ok = false; break; }
          if (ok) break;
        }
        var y0 = H + r + 8;
        var apex = api.rand(110, 190);                      // apex y (leave room for the label)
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
        ninja.pose = Math.max(ninja.pose, 0.18);
        var c = FRUITS[f.type].juice;
        for (var i = 0; i < 5; i++) {
          var a = Math.random() * TAU, s = api.rand(40, 130);
          addPart(f.x, f.y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.25, 0.5), api.rand(2, 3.5), c, 300);
        }
      }

      function slice(f) {
        var spec = FRUITS[f.type];
        var ang = api.rand(-0.9, 0.9) + (Math.random() < 0.5 ? 0 : Math.PI); // slash direction
        var cutRot = ang; // halves separate perpendicular to the cut line
        var nx = -Math.sin(ang), ny = Math.cos(ang);
        for (var k = -1; k <= 1; k += 2) {
          halves.push({
            type: f.type, r: f.r, x: f.x, y: f.y,
            rot: cutRot + (k < 0 ? 0 : Math.PI),
            vr: k * api.rand(1.5, 3.5),
            vx: f.vx * 0.4 + nx * k * api.rand(70, 120),
            vy: Math.min(f.vy, 0) * 0.3 + ny * k * 60 - 120,
            g: Math.max(f.g, 500), life: 2.5
          });
        }
        if (halves.length > 16) halves.splice(0, halves.length - 16);
        var L = f.r * 2.6;
        slashes.push({ x1: f.x - Math.cos(ang) * L, y1: f.y - Math.sin(ang) * L, x2: f.x + Math.cos(ang) * L, y2: f.y + Math.sin(ang) * L, life: 0.32, max: 0.32 });
        for (var i = 0; i < 22; i++) {
          var a = Math.random() * TAU, s = api.rand(80, 300);
          addPart(f.x, f.y, Math.cos(a) * s, Math.sin(a) * s - 60, api.rand(0.4, 0.9), api.rand(2.5, 5.5), i % 4 === 0 ? spec.flesh2 : spec.juice, 600);
        }
        splats.push({ x: f.x, y: f.y, r: f.r * 1.3, col: spec.juice, life: 1.4, max: 1.4, seed: Math.random() * 10 });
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
        var sky = g.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#2b1650');
        sky.addColorStop(0.35, '#7c3a74');
        sky.addColorStop(0.62, '#e0766a');
        sky.addColorStop(0.8, '#f8b26a');
        sky.addColorStop(1, '#f8b26a');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);

        // moon
        var mx = W * 0.68, my = 150;
        var mg = g.createRadialGradient(mx, my, 40, mx, my, 200);
        mg.addColorStop(0, 'rgba(255,236,200,0.55)');
        mg.addColorStop(1, 'rgba(255,236,200,0)');
        g.fillStyle = mg;
        g.fillRect(mx - 200, my - 200, 400, 400);
        var mf = g.createRadialGradient(mx - 20, my - 20, 10, mx, my, 92);
        mf.addColorStop(0, '#fffbeb');
        mf.addColorStop(1, '#fcd9a4');
        g.fillStyle = mf;
        g.beginPath(); g.arc(mx, my, 90, 0, TAU); g.fill();
        g.fillStyle = 'rgba(224,150,110,0.18)';
        g.beginPath(); g.arc(mx - 28, my + 18, 18, 0, TAU); g.fill();
        g.beginPath(); g.arc(mx + 30, my - 26, 12, 0, TAU); g.fill();
        g.beginPath(); g.arc(mx + 18, my + 40, 9, 0, TAU); g.fill();

        // drifting clouds band across the moon
        g.fillStyle = 'rgba(255,214,200,0.25)';
        for (var c = 0; c < 3; c++) {
          var cx = ((t * (8 + c * 4) + c * 340) % (W + 300)) - 150;
          var cy = 120 + c * 50;
          g.beginPath();
          g.ellipse(cx, cy, 110, 9, 0, 0, TAU);
          g.ellipse(cx + 60, cy - 7, 60, 7, 0, 0, TAU);
          g.fill();
        }

        // mountains
        for (var m = 0; m < mountains.length; m++) {
          var mt = mountains[m];
          var off = Math.sin(t * 0.1) * 6 * mt.par;
          g.fillStyle = mt.col;
          g.beginPath();
          g.moveTo(-20, H);
          for (var i = 0; i < mt.pts.length; i += 2) g.lineTo(mt.pts[i] + off, mt.pts[i + 1]);
          g.lineTo(W + 20, H);
          g.closePath();
          g.fill();
          if (m === 1) drawPagoda(g, W * 0.2 + off, mt.pts[Math.round((W * 0.2 + 20) / 20) * 2 + 1] + 4);
          // mist
          var mist = g.createLinearGradient(0, H * 0.5 + m * 50, 0, H * 0.8 + m * 40);
          mist.addColorStop(0, 'rgba(248,178,140,0)');
          mist.addColorStop(1, 'rgba(248,178,140,0.18)');
          g.fillStyle = mist;
          g.fillRect(0, H * 0.5 + m * 50, W, H * 0.4);
        }

        // torii gate silhouette
        drawTorii(g, W * 0.86, FLOOR);

        // dojo floor
        var fg = g.createLinearGradient(0, FLOOR, 0, H);
        fg.addColorStop(0, '#7c4a2a');
        fg.addColorStop(1, '#3b2414');
        g.fillStyle = fg;
        g.fillRect(0, FLOOR, W, H - FLOOR);
        g.fillStyle = 'rgba(255,200,140,0.35)';
        g.fillRect(0, FLOOR, W, 2);
        g.strokeStyle = 'rgba(30,15,5,0.45)';
        g.lineWidth = 1;
        g.beginPath();
        for (var py = FLOOR + 16; py < H; py += 16) { g.moveTo(0, py); g.lineTo(W, py); }
        for (var row = 0, yy = FLOOR; yy < H; yy += 16, row++) {
          for (var px = (row % 2) * 70; px < W; px += 140) { g.moveTo(px, yy); g.lineTo(px, yy + 16); }
        }
        g.stroke();
      }

      function drawPagoda(g, x, y) {
        g.fillStyle = '#3d2457';
        for (var k = 0; k < 3; k++) {
          var w = 44 - k * 10, yy = y - k * 18;
          g.fillRect(x - w * 0.35, yy - 12, w * 0.7, 12);
          g.beginPath();
          g.moveTo(x - w / 2 - 6, yy - 10); g.quadraticCurveTo(x, yy - 22, x + w / 2 + 6, yy - 10);
          g.lineTo(x + w / 2 - 4, yy - 14); g.lineTo(x - w / 2 + 4, yy - 14);
          g.fill();
        }
        g.fillRect(x - 1, y - 70, 2, 16);
      }

      function drawTorii(g, x, y) {
        g.fillStyle = '#7f1d1d';
        g.fillRect(x - 48, y - 110, 9, 110);
        g.fillRect(x + 39, y - 110, 9, 110);
        g.fillRect(x - 56, y - 86, 112, 8);
        g.beginPath();
        g.moveTo(x - 72, y - 120); g.quadraticCurveTo(x, y - 110, x + 72, y - 120);
        g.lineTo(x + 66, y - 108); g.quadraticCurveTo(x, y - 100, x - 66, y - 108);
        g.closePath();
        g.fill();
        g.fillStyle = '#1c1917';
        g.beginPath();
        g.moveTo(x - 74, y - 124); g.quadraticCurveTo(x, y - 114, x + 74, y - 124);
        g.lineTo(x + 72, y - 119); g.quadraticCurveTo(x, y - 109, x - 72, y - 119);
        g.fill();
      }

      function drawBamboo(g) {
        for (var i = 0; i < bamboo.length; i++) {
          var b = bamboo[i];
          var sway = Math.sin(t * 0.9 + b.ph) * 6;
          var segs = 7, segH = b.h / segs;
          for (var s = 0; s < segs; s++) {
            var y0 = H - s * segH, y1 = y0 - segH;
            var x0 = b.x + sway * (s / segs) * (s / segs);
            var x1 = b.x + sway * ((s + 1) / segs) * ((s + 1) / segs);
            var bg = g.createLinearGradient(x0 - b.w / 2, 0, x0 + b.w / 2, 0);
            bg.addColorStop(0, '#14532d');
            bg.addColorStop(0.4, '#4d7c0f');
            bg.addColorStop(1, '#1a2e05');
            g.fillStyle = bg;
            g.beginPath();
            g.moveTo(x0 - b.w / 2, y0); g.lineTo(x1 - b.w / 2, y1 + 2);
            g.lineTo(x1 + b.w / 2, y1 + 2); g.lineTo(x0 + b.w / 2, y0);
            g.fill();
            g.fillStyle = '#1a2e05';
            g.fillRect(x1 - b.w / 2 - 1, y1, b.w + 2, 3);
            if (s % 2 === 1) {
              var dir = (i + s) % 2 ? 1 : -1;
              g.fillStyle = '#365314';
              g.save();
              g.translate(x1, y1);
              g.rotate(dir * (0.5 + Math.sin(t * 1.4 + s + b.ph) * 0.1));
              g.beginPath();
              g.ellipse(dir * 20, 0, 22, 4.5, 0, 0, TAU);
              g.fill();
              g.restore();
            }
          }
        }
      }

      function drawLanterns(g) {
        g.strokeStyle = 'rgba(40,20,20,0.8)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(-10, 6);
        g.quadraticCurveTo(W / 2, 46, W + 10, 6);
        g.stroke();
        for (var i = 0; i < lanterns.length; i++) {
          var L = lanterns[i];
          var ax = L.x, ay = 6 + 40 * (1 - Math.pow((L.x - W / 2) / (W / 2 + 10), 2));
          var sw = Math.sin(t * 1.3 + L.ph) * 0.12;
          g.save();
          g.translate(ax, ay);
          g.rotate(sw);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(0, L.len); g.stroke();
          g.translate(0, L.len + 24);
          var glow = g.createRadialGradient(0, 0, 4, 0, 0, 70);
          glow.addColorStop(0, 'rgba(255,170,90,0.45)');
          glow.addColorStop(1, 'rgba(255,120,60,0)');
          g.fillStyle = glow;
          g.beginPath(); g.arc(0, 0, 70, 0, TAU); g.fill();
          var body = g.createRadialGradient(-6, -6, 2, 0, 0, 26);
          body.addColorStop(0, '#fde68a');
          body.addColorStop(0.4, '#f87171');
          body.addColorStop(1, '#991b1b');
          g.fillStyle = body;
          g.beginPath(); g.ellipse(0, 0, 18, 22, 0, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(127,29,29,0.6)';
          g.lineWidth = 1;
          for (var r = -12; r <= 12; r += 6) {
            g.beginPath(); g.ellipse(0, r, Math.sqrt(1 - (r * r) / 484) * 18, 1.6, 0, 0, TAU); g.stroke();
          }
          g.fillStyle = '#292524';
          g.fillRect(-9, -25, 18, 5);
          g.fillRect(-9, 20, 18, 5);
          g.strokeStyle = '#f59e0b';
          g.beginPath(); g.moveTo(0, 25); g.lineTo(0, 36); g.stroke();
          g.restore();
          g.strokeStyle = 'rgba(40,20,20,0.8)';
          g.lineWidth = 1.5;
        }
      }

      function drawPetals(g) {
        g.fillStyle = '#fbcfe8';
        for (var i = 0; i < petals.length; i++) {
          var p = petals[i];
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.rot);
          g.scale(1, 0.55 + 0.45 * Math.sin(t * 3 + p.ph));
          g.globalAlpha = 0.85;
          g.beginPath();
          g.moveTo(0, -p.s);
          g.quadraticCurveTo(p.s, 0, 0, p.s);
          g.quadraticCurveTo(-p.s, 0, 0, -p.s);
          g.fill();
          g.restore();
        }
        g.globalAlpha = 1;
      }

      // ---- render: fruit ---------------------------------------------------
      function drawSkin(g, type, r) {
        var s = FRUITS[type];
        var grd = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.05);
        grd.addColorStop(0, s.light);
        grd.addColorStop(0.45, s.skin);
        grd.addColorStop(1, s.skin2);
        g.fillStyle = grd;
        g.beginPath();
        if (type === 'watermelon') g.ellipse(0, 0, r * 1.12, r * 0.92, 0, 0, TAU);
        else if (type === 'apple') {
          g.moveTo(0, -r * 0.7);
          g.bezierCurveTo(r * 0.6, -r * 1.15, r * 1.25, -r * 0.4, r * 0.95, r * 0.4);
          g.bezierCurveTo(r * 0.75, r * 1.05, r * 0.2, r * 1.05, 0, r * 0.9);
          g.bezierCurveTo(-r * 0.2, r * 1.05, -r * 0.75, r * 1.05, -r * 0.95, r * 0.4);
          g.bezierCurveTo(-r * 1.25, -r * 0.4, -r * 0.6, -r * 1.15, 0, -r * 0.7);
        } else g.arc(0, 0, r, 0, TAU);
        g.fill();

        if (type === 'watermelon') {
          g.strokeStyle = 'rgba(5,46,22,0.75)';
          g.lineWidth = r * 0.12;
          for (var k = -2; k <= 2; k++) {
            g.beginPath();
            g.ellipse(0, 0, Math.abs(k) * r * 0.28 + r * 0.06, r * 0.9, 0, -Math.PI / 2, Math.PI / 2, k < 0);
            g.stroke();
          }
        } else if (type === 'orange') {
          g.fillStyle = 'rgba(154,52,18,0.25)';
          for (var d = 0; d < 14; d++) {
            var a = d * 2.4, rr = r * (0.2 + (d % 5) * 0.15);
            g.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, 2, 2);
          }
          g.fillStyle = '#3f6212';
          g.beginPath(); g.arc(0, -r * 0.92, r * 0.1, 0, TAU); g.fill();
          drawLeaf(g, r * 0.1, -r * 0.95, r * 0.45, -0.5);
        } else if (type === 'apple') {
          g.strokeStyle = '#57381c';
          g.lineWidth = r * 0.09;
          g.beginPath(); g.moveTo(0, -r * 0.65); g.quadraticCurveTo(r * 0.05, -r * 1.0, r * 0.18, -r * 1.15); g.stroke();
          drawLeaf(g, r * 0.12, -r * 0.95, r * 0.42, -0.3);
        } else if (type === 'peach') {
          g.strokeStyle = 'rgba(194,65,12,0.45)';
          g.lineWidth = r * 0.06;
          g.beginPath(); g.moveTo(0, -r * 0.95); g.quadraticCurveTo(-r * 0.35, 0, -r * 0.05, r * 0.95); g.stroke();
          var blush = g.createRadialGradient(r * 0.35, r * 0.3, 0, r * 0.35, r * 0.3, r * 0.7);
          blush.addColorStop(0, 'rgba(225,29,72,0.45)');
          blush.addColorStop(1, 'rgba(225,29,72,0)');
          g.fillStyle = blush;
          g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
          drawLeaf(g, r * 0.05, -r * 0.95, r * 0.5, -0.7);
        }
        // specular
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath(); g.ellipse(-r * 0.4, -r * 0.42, r * 0.22, r * 0.12, -0.6, 0, TAU); g.fill();
      }

      function drawLeaf(g, x, y, len, ang) {
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.fillStyle = '#4d7c0f';
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(len * 0.5, -len * 0.4, len, 0);
        g.quadraticCurveTo(len * 0.5, len * 0.3, 0, 0);
        g.fill();
        g.strokeStyle = 'rgba(26,46,5,0.6)';
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.9, 0); g.stroke();
        g.restore();
      }

      // cut face seen at a slight angle (half lies in y <= 0 of local frame)
      function drawFlesh(g, type, r) {
        var s = FRUITS[type];
        var rx = type === 'watermelon' ? r * 1.1 : r * 0.96;
        var ry = r * 0.36;
        g.fillStyle = s.rind;
        g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill();
        var fg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        fg.addColorStop(0, s.flesh2);
        fg.addColorStop(1, s.flesh);
        g.fillStyle = fg;
        g.beginPath(); g.ellipse(0, 0, rx * 0.88, ry * 0.82, 0, 0, TAU); g.fill();
        if (type === 'watermelon') {
          g.fillStyle = '#1c1917';
          for (var i = 0; i < 7; i++) {
            g.beginPath(); g.ellipse((i - 3) * rx * 0.22, ((i % 2) - 0.5) * ry * 0.6, 2.2, 3.2, 0.3, 0, TAU); g.fill();
          }
        } else if (type === 'orange') {
          g.strokeStyle = 'rgba(255,247,237,0.85)';
          g.lineWidth = 1.2;
          g.beginPath();
          for (var k = 0; k < 8; k++) {
            var a = (k / 8) * TAU;
            g.moveTo(0, 0); g.lineTo(Math.cos(a) * rx * 0.85, Math.sin(a) * ry * 0.8);
          }
          g.stroke();
        } else if (type === 'apple') {
          g.fillStyle = '#57381c';
          g.beginPath(); g.ellipse(-5, 0, 2.5, 4, 0.4, 0, TAU); g.ellipse(5, 0, 2.5, 4, -0.4, 0, TAU); g.fill();
        } else if (type === 'peach') {
          g.fillStyle = '#9a3412';
          g.beginPath(); g.ellipse(0, 0, rx * 0.3, ry * 0.5, 0, 0, TAU); g.fill();
        }
      }

      function drawFruit(g, f) {
        var squash = 1 + Math.sin(f.wob * 18) * f.wob * 0.12;
        // shadow-ish glow when locked
        if (f === locked) {
          var lg = g.createRadialGradient(f.x, f.y, f.r * 0.8, f.x, f.y, f.r * 1.9);
          lg.addColorStop(0, 'rgba(255,255,255,0.45)');
          lg.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = lg;
          g.beginPath(); g.arc(f.x, f.y, f.r * 1.9, 0, TAU); g.fill();
        }
        g.save();
        g.translate(f.x, f.y);
        g.scale(squash, 2 - squash);
        g.rotate(f.rot);
        drawSkin(g, f.type, f.r);
        if (f.flash > 0) {
          g.globalAlpha = f.flash / 0.12 * 0.7;
          g.fillStyle = '#fff';
          g.beginPath(); g.arc(0, 0, f.r * 1.1, 0, TAU); g.fill();
          g.globalAlpha = 1;
        }
        g.restore();
        var ly = Math.max(22, f.y - f.r - 26);
        api.drawToken(g, f.token, f.x, ly, { typed: f.typed, size: 24, active: f === locked });
      }

      function drawHalf(g, h) {
        var a = Math.min(1, h.life / 0.5);
        g.save();
        g.globalAlpha = a;
        g.translate(h.x, h.y);
        g.rotate(h.rot);
        g.save();
        g.beginPath();
        g.rect(-h.r * 1.4, -h.r * 1.4, h.r * 2.8, h.r * 1.4);
        g.clip();
        g.rotate(-Math.PI / 2); // keep stripes/stem oriented across the cut
        drawSkin(g, h.type, h.r);
        g.restore();
        drawFlesh(g, h.type, h.r);
        g.restore();
        g.globalAlpha = 1;
      }

      function drawSlashes(g) {
        g.lineCap = 'round';
        for (var i = 0; i < slashes.length; i++) {
          var s = slashes[i];
          var a = s.life / s.max;
          var p = 1 - a;
          // the blade streak grows quickly then fades
          var k = Math.min(1, p * 4);
          var ex = s.x1 + (s.x2 - s.x1) * k, ey = s.y1 + (s.y2 - s.y1) * k;
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = 'rgba(125,211,252,' + (a * 0.6).toFixed(3) + ')';
          g.lineWidth = 14 * a + 2;
          g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(ex, ey); g.stroke();
          g.globalCompositeOperation = 'source-over';
          g.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
          g.lineWidth = 4 * a + 1;
          g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(ex, ey); g.stroke();
        }
        g.lineCap = 'butt';
      }

      function drawSplats(g) {
        for (var i = 0; i < splats.length; i++) {
          var s = splats[i];
          var a = s.life / s.max;
          g.globalAlpha = a * 0.55;
          g.fillStyle = s.col;
          g.beginPath();
          for (var k = 0; k < 10; k++) {
            var ang = (k / 10) * TAU;
            var rr = s.r * (0.6 + 0.4 * Math.abs(Math.sin(k * 2.3 + s.seed))) * (1.2 - a * 0.2);
            if (k === 0) g.moveTo(s.x + Math.cos(ang) * rr, s.y + Math.sin(ang) * rr);
            else g.lineTo(s.x + Math.cos(ang) * rr, s.y + Math.sin(ang) * rr);
          }
          g.closePath();
          g.fill();
        }
        g.globalAlpha = 1;
      }

      function drawParts(g) {
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          g.globalAlpha = Math.min(1, p.life / p.max * 1.5);
          g.fillStyle = p.color;
          g.beginPath(); g.arc(p.x, p.y, p.size, 0, TAU); g.fill();
        }
        g.globalAlpha = 1;
      }

      // ---- render: ninja ---------------------------------------------------
      function drawNinja(g) {
        var n = ninja;
        var slashing = n.pose > 0;
        var k = slashing ? Math.min(1, n.pose / 0.42) : 0; // 1 at start of slash
        var bob = slashing ? 0 : Math.sin(t * 3) * 2;
        var lean = slashing ? 0.25 : 0;

        // shadow
        g.fillStyle = 'rgba(0,0,0,0.3)';
        g.beginPath(); g.ellipse(n.x, n.y + 2, 40, 7, 0, 0, TAU); g.fill();

        g.save();
        g.translate(n.x, n.y);
        g.scale(n.face, 1);

        // legs
        g.fillStyle = '#1e1b3a';
        if (slashing) {
          g.beginPath(); g.moveTo(-6, -40); g.lineTo(-30, -2); g.lineTo(-20, 0); g.lineTo(2, -34); g.fill();
          g.beginPath(); g.moveTo(4, -40); g.lineTo(28, -4); g.lineTo(38, -2); g.lineTo(16, -42); g.fill();
        } else {
          g.fillRect(-14, -40 + bob, 11, 40 - bob);
          g.fillRect(4, -40 + bob, 11, 40 - bob);
        }
        g.fillStyle = '#0f0d1f';
        g.fillRect(slashing ? -34 : -16, -6, 16, 6);
        g.fillRect(slashing ? 26 : 3, -6, 16, 6);

        g.save();
        g.translate(0, -40 + bob);
        g.rotate(lean);

        // scarf tails (behind)
        var wave = Math.sin(t * 6);
        g.strokeStyle = '#dc2626';
        g.lineWidth = 5;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-12, -56);
        g.quadraticCurveTo(-34, -60 + wave * 6, -52 - k * 10, -50 + wave * 10);
        g.moveTo(-12, -54);
        g.quadraticCurveTo(-30, -46 - wave * 5, -46 - k * 8, -38 - wave * 8);
        g.stroke();
        g.lineCap = 'butt';

        // sword on back when idle
        if (!slashing) {
          g.strokeStyle = '#78350f';
          g.lineWidth = 4;
          g.beginPath(); g.moveTo(-18, -2); g.lineTo(14, -56); g.stroke();
          g.strokeStyle = '#facc15';
          g.lineWidth = 2;
          g.beginPath(); g.moveTo(8, -46); g.lineTo(16, -42); g.stroke();
        }

        // torso
        var tg = g.createLinearGradient(-18, -40, 18, 0);
        tg.addColorStop(0, '#3b3478');
        tg.addColorStop(1, '#1e1b3a');
        g.fillStyle = tg;
        g.beginPath();
        g.moveTo(-17, 0); g.lineTo(-19, -34); g.quadraticCurveTo(0, -44, 19, -34); g.lineTo(17, 0);
        g.closePath();
        g.fill();
        // gi crossing
        g.strokeStyle = '#6d64c2';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(-10, -37); g.lineTo(6, -12); g.moveTo(10, -37); g.lineTo(-2, -20); g.stroke();
        // belt
        g.fillStyle = '#dc2626';
        g.fillRect(-18, -12, 36, 6);
        g.fillRect(-20, -10, 6, 12);

        // head
        g.fillStyle = '#2a2554';
        g.beginPath(); g.arc(0, -56, 17, 0, TAU); g.fill();
        // face slot
        g.fillStyle = '#f2c9a0';
        g.beginPath();
        g.moveTo(-12, -60); g.quadraticCurveTo(2, -64, 16, -60); g.lineTo(16, -51); g.quadraticCurveTo(2, -48, -12, -51);
        g.closePath();
        g.fill();
        // eyes
        g.fillStyle = '#111827';
        if (n.blink > 0) {
          g.fillRect(0, -56, 6, 1.5); g.fillRect(9, -56, 5, 1.5);
        } else if (slashing) {
          g.beginPath(); g.moveTo(-1, -58); g.lineTo(6, -55); g.lineTo(-1, -54); g.fill();
          g.beginPath(); g.moveTo(9, -55); g.lineTo(15, -58); g.lineTo(15, -54); g.fill();
        } else {
          g.beginPath(); g.ellipse(3, -56, 2.2, 3, 0, 0, TAU); g.ellipse(12, -56, 2, 3, 0, 0, TAU); g.fill();
          g.fillStyle = '#fff';
          g.fillRect(3.5, -58, 1, 1); g.fillRect(12.5, -58, 1, 1);
        }
        // headband
        g.fillStyle = '#dc2626';
        g.fillRect(-17, -66, 34, 5);
        g.fillStyle = '#e5e7eb';
        g.fillRect(5, -65.5, 6, 4);

        // arms + sword
        g.fillStyle = '#2a2554';
        if (slashing) {
          var sw = -1.9 + (1 - k) * 2.6; // sweep from high-back to forward-down
          g.save();
          g.translate(8, -32);
          g.rotate(sw);
          g.fillRect(0, -4, 22, 8);
          g.fillStyle = '#f2c9a0';
          g.beginPath(); g.arc(24, 0, 4.5, 0, TAU); g.fill();
          // katana
          g.fillStyle = '#78350f';
          g.fillRect(20, -2, 14, 4);
          g.fillStyle = '#facc15';
          g.fillRect(33, -5, 3, 10);
          var bl = g.createLinearGradient(36, -2, 36, 2);
          bl.addColorStop(0, '#f8fafc');
          bl.addColorStop(1, '#94a3b8');
          g.fillStyle = bl;
          g.beginPath(); g.moveTo(36, -2); g.lineTo(96, -4); g.lineTo(100, 0); g.lineTo(36, 2); g.fill();
          g.restore();
          // swoosh arc
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = 'rgba(186,230,253,' + (k * 0.8).toFixed(3) + ')';
          g.lineWidth = 10 * k + 2;
          g.beginPath();
          g.arc(8, -32, 88, -1.9, sw, false);
          g.stroke();
          g.strokeStyle = 'rgba(255,255,255,' + k.toFixed(3) + ')';
          g.lineWidth = 2;
          g.stroke();
          g.globalCompositeOperation = 'source-over';
          // back arm
          g.fillStyle = '#2a2554';
          g.save(); g.translate(-10, -32); g.rotate(2.3); g.fillRect(0, -4, 18, 8); g.restore();
        } else {
          g.save(); g.translate(-14, -32); g.rotate(1.9 + Math.sin(t * 3) * 0.05); g.fillRect(0, -4, 22, 8); g.restore();
          g.save(); g.translate(14, -32); g.rotate(1.25 - Math.sin(t * 3) * 0.05); g.fillRect(0, -4, 22, 8); g.restore();
          g.fillStyle = '#f2c9a0';
          g.beginPath(); g.arc(-20, -11, 4.5, 0, TAU); g.arc(21, -11, 4.5, 0, TAU); g.fill();
        }
        g.restore();
        g.restore();
      }

      function render(g) {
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
        destroy: function () { fruits.length = 0; halves.length = 0; parts.length = 0; }
      };
    }
  });
})();
