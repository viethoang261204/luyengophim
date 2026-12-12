/* KeyQuest mini-game: Mưa Thiên Thạch (meteor city defense) */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  TT.registerGame({
    id: 'meteor',
    name: 'Mưa Thiên Thạch',
    icon: '☄️',
    desc: 'Gõ chữ trên thiên thạch để bắn laser bảo vệ thành phố',

    create: function (api) {
      var W = api.W, H = api.H;
      var GROUND = H - 14;
      var speed = clamp(api.level.speed || 0, 0, 1);
      var goal = Math.max(1, api.level.goal | 0);

      // ---- difficulty ------------------------------------------------------
      var maxActive = speed < 0.2 ? 1 : 1 + Math.round(speed * 4);
      var baseFall = lerp(22, 95, speed);              // px / s
      var spawnGap = lerp(3.4, 0.95, speed);           // s between spawns

      // ---- state -----------------------------------------------------------
      var cleared = 0;
      var finished = false;
      var finishTimer = -1;
      var spawnTimer = 0.8;
      var meteors = [];
      var locked = null;
      var lastTarget = undefined;
      var parts = [];      // particles
      var rings = [];      // shockwaves
      var beams = [];      // laser beams
      var t = 0;

      // turret
      var TX = W / 2, TY = GROUND - 30;
      var turret = { ang: -Math.PI / 2, recoil: 0, glow: 0 };

      // ---- background (precomputed) -----------------------------------------
      var stars = [];
      for (var i = 0; i < 140; i++) {
        stars.push({
          x: Math.random() * W, y: Math.random() * (H * 0.72),
          s: Math.random() < 0.12 ? api.rand(1.4, 2.2) : api.rand(0.5, 1.3),
          ph: Math.random() * TAU, sp: api.rand(1, 3.5)
        });
      }
      var nebulas = [
        { x: W * 0.22, y: H * 0.22, r: 260, c: '168,85,247' },
        { x: W * 0.78, y: H * 0.14, r: 220, c: '236,72,153' },
        { x: W * 0.55, y: H * 0.42, r: 300, c: '59,130,246' }
      ];

      // far skyline silhouette
      var farSky = [];
      (function () {
        var x = -10;
        while (x < W + 10) {
          var w = api.rand(24, 60);
          farSky.push({ x: x, w: w, h: api.rand(70, 170), spire: Math.random() < 0.15 });
          x += w + api.rand(-4, 2);
        }
      })();

      // foreground buildings (leave room for the turret)
      var buildings = [];
      (function () {
        var x = 6;
        var palette = ['#1e1b4b', '#231a4f', '#1a1f45', '#2a1d52', '#1b1840'];
        while (x < W - 20) {
          var w = api.rand(52, 96);
          if (x + w > TX - 62 && x < TX + 62) { x = TX + 64; continue; }
          if (x + w > W - 6) w = W - 6 - x;
          if (w < 36) break;
          var h = api.rand(80, 175);
          var b = {
            x: x, w: w, h: h, h0: h, hp: 3, shake: 0, fire: 0,
            color: api.pick(palette), roof: Math.floor(Math.random() * 3),
            windows: [], cracks: []
          };
          var cols = Math.max(2, Math.floor((w - 12) / 14));
          var gapX = (w - cols * 8) / (cols + 1);
          for (var yy = 14; yy < h - 14; yy += 16) {
            for (var c = 0; c < cols; c++) {
              b.windows.push({
                dx: gapX + c * (8 + gapX), dy: yy,
                lit: Math.random() < 0.55,
                warm: Math.random() < 0.7,
                ph: Math.random() * TAU
              });
            }
          }
          buildings.push(b);
          x += w + api.rand(4, 12);
        }
      })();

      function buildingAt(x) {
        for (var i = 0; i < buildings.length; i++) {
          var b = buildings[i];
          if (x >= b.x && x <= b.x + b.w) return b;
        }
        return null;
      }
      function groundAt(x) {
        var b = buildingAt(x);
        return b ? GROUND - b.h : GROUND;
      }

      // ---- particles ---------------------------------------------------------
      function addPart(x, y, vx, vy, life, size, color, grav, add) {
        if (parts.length > 520) parts.shift();
        parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, grav: grav || 0, add: !!add });
      }

      // ---- meteors -----------------------------------------------------------
      function makeShape(r) {
        var pts = [], n = 9 + Math.floor(Math.random() * 4);
        for (var i = 0; i < n; i++) {
          var a = (i / n) * TAU;
          var rr = r * api.rand(0.78, 1.08);
          pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        return pts;
      }

      function spawnMeteor() {
        var token = api.nextToken();
        var r = clamp(16 + token.length * 1.6, 18, 30);
        // pick a target building that is not already threatened
        var target = null;
        for (var tries = 0; tries < 8; tries++) {
          var b = api.pick(buildings);
          var tx = b.x + b.w * api.rand(0.25, 0.75);
          var ok = true;
          for (var j = 0; j < meteors.length; j++) {
            if (Math.abs(meteors[j].tx - tx) < 110) { ok = false; break; }
          }
          target = tx;
          if (ok) break;
        }
        var x0 = clamp(target + api.rand(-180, 180), 50, W - 50);
        var y0 = -r - 10;
        var vy = baseFall * api.rand(0.9, 1.1) / (1 + 0.035 * Math.max(0, token.length - 3));
        var travel = (groundAt(target) - y0) / vy;
        meteors.push({
          token: token, typed: 0, x: x0, y: y0, tx: target,
          vx: (target - x0) / travel, vy: vy, r: r,
          rot: Math.random() * TAU, vr: api.rand(-1.5, 1.5),
          shape: makeShape(r), hitT: 0, born: t, wob: 0
        });
      }

      function danger(m) { return (groundAt(m.x) - m.y) / m.vy; }

      function mostDangerous() {
        var best = null, bd = 1e9;
        for (var i = 0; i < meteors.length; i++) {
          var d = danger(meteors[i]);
          if (d < bd) { bd = d; best = meteors[i]; }
        }
        return best;
      }

      function refreshTarget() {
        var ch = null;
        if (locked) ch = locked.token.charAt(locked.typed);
        else {
          var m = mostDangerous();
          if (m) ch = m.token.charAt(0);
        }
        if (ch !== lastTarget) { lastTarget = ch; api.setTarget(ch); }
      }

      function removeMeteor(m) {
        var idx = meteors.indexOf(m);
        if (idx >= 0) meteors.splice(idx, 1);
        if (locked === m) locked = null;
      }

      function barrelTip() {
        var len = 34 - turret.recoil * 8;
        return { x: TX + Math.cos(turret.ang) * len, y: TY + Math.sin(turret.ang) * len };
      }

      function fireAt(m) {
        turret.ang = Math.atan2(m.y - TY, m.x - TX);
        turret.recoil = 1;
        turret.glow = 1;
        var tip = barrelTip();
        beams.push({ x1: tip.x, y1: tip.y, x2: m.x, y2: m.y, life: 0.16, max: 0.16 });
        if (beams.length > 8) beams.shift();
        api.sfx('laser');
        m.hitT = 0.12;
        m.wob = 1;
        m.y -= 3; // knock-back
        for (var i = 0; i < 7; i++) {
          var a = Math.atan2(TY - m.y, TX - m.x) + api.rand(-0.9, 0.9);
          var s = api.rand(60, 200);
          addPart(m.x, m.y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.2, 0.45), api.rand(1.5, 3), '#a5f3fc', 0, true);
        }
      }

      function explodeMeteor(m) {
        api.sfx('explode');
        api.fx.shake(6);
        api.fx.burst(m.x, m.y, '#fb923c', 22);
        api.fx.text(m.x, m.y - m.r - 10, '+' + m.token.length * 10, '#fde047');
        rings.push({ x: m.x, y: m.y, r: m.r, life: 0.5, max: 0.5, col: '253,224,71' });
        rings.push({ x: m.x, y: m.y, r: m.r * 0.5, life: 0.35, max: 0.35, col: '255,255,255' });
        for (var i = 0; i < 26; i++) {
          var a = Math.random() * TAU, s = api.rand(80, 320);
          addPart(m.x, m.y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.4, 0.9), api.rand(2, 4.5),
            api.pick(['#fde047', '#fb923c', '#f97316', '#fff7ed']), 120, true);
        }
        for (var k = 0; k < 10; k++) {
          var a2 = Math.random() * TAU, s2 = api.rand(60, 220);
          addPart(m.x, m.y, Math.cos(a2) * s2, Math.sin(a2) * s2 - 60, api.rand(0.7, 1.3), api.rand(3, 5.5),
            api.pick(['#57534e', '#78716c', '#44403c']), 420, false);
        }
        removeMeteor(m);
        cleared++;
        api.progress(cleared, goal);
        if (cleared >= goal && !finished) { finished = true; finishTimer = 1.0; }
      }

      function impact(m) {
        var b = buildingAt(m.x);
        var y = b ? GROUND - b.h : GROUND;
        api.sfx('explode');
        api.fx.shake(12);
        api.fx.flash('rgba(239,68,68,0.35)');
        rings.push({ x: m.x, y: y, r: 10, life: 0.6, max: 0.6, col: '248,113,113' });
        for (var i = 0; i < 30; i++) {
          var a = -Math.PI * Math.random(), s = api.rand(80, 300);
          addPart(m.x, y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.5, 1.1), api.rand(2, 5),
            api.pick(['#ef4444', '#f97316', '#fde047', '#78716c']), 500, i % 3 !== 0);
        }
        if (b) {
          b.hp = Math.max(0, b.hp - 1);
          b.shake = 0.5;
          b.fire = Math.min(3, b.fire + 1);
          var newH = Math.max(26, b.h * 0.78);
          b.h = newH;
          b.windows = b.windows.filter(function (w) { return w.dy > b.h0 - newH + 6; });
          for (var w = 0; w < b.windows.length; w++) if (Math.random() < 0.35) b.windows[w].lit = false;
          b.cracks.push({ x: api.rand(0.2, 0.8), len: api.rand(0.25, 0.6), seed: Math.random() });
        }
        removeMeteor(m);
        api.damage();
      }

      // ---- input -------------------------------------------------------------
      function onKey(ch) {
        if (finished || ch === ' ') return;
        if (locked) {
          if (ch === locked.token.charAt(locked.typed)) {
            locked.typed++;
            api.hit();
            fireAt(locked);
            if (locked.typed >= locked.token.length) explodeMeteor(locked);
          } else {
            api.miss();
          }
        } else {
          var best = null, bd = 1e9;
          for (var i = 0; i < meteors.length; i++) {
            var m = meteors[i];
            if (m.token.charAt(0) === ch) {
              var d = danger(m);
              if (d < bd) { bd = d; best = m; }
            }
          }
          if (best) {
            locked = best;
            best.typed = 1;
            api.hit();
            fireAt(best);
            if (best.typed >= best.token.length) explodeMeteor(best);
          } else {
            api.miss();
          }
        }
        refreshTarget();
      }

      // ---- update ------------------------------------------------------------
      function update(dt) {
        t += dt;

        if (finishTimer > 0) {
          finishTimer -= dt;
          if (finishTimer <= 0) { finishTimer = -1; api.complete(); }
        }

        // spawning: never more on screen than tokens still needed
        if (!finished) {
          spawnTimer -= dt;
          var cap = Math.min(maxActive, goal - cleared);
          if (meteors.length < cap && spawnTimer <= 0) {
            spawnMeteor();
            spawnTimer = spawnGap * api.rand(0.8, 1.2);
          }
          if (meteors.length === 0 && spawnTimer > 1.2) spawnTimer = 1.2;
        }

        // meteors
        for (var i = meteors.length - 1; i >= 0; i--) {
          var m = meteors[i];
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          m.rot += m.vr * dt;
          if (m.hitT > 0) m.hitT -= dt;
          m.wob = Math.max(0, m.wob - dt * 4);
          // flame trail
          var n = m.y > -m.r ? 2 : 0;
          for (var k = 0; k < n; k++) {
            addPart(m.x + api.rand(-m.r, m.r) * 0.5, m.y + api.rand(-m.r, m.r) * 0.5,
              -m.vx * 0.6 + api.rand(-20, 20), -m.vy * 0.8 - api.rand(10, 50),
              api.rand(0.35, 0.7), api.rand(m.r * 0.25, m.r * 0.5),
              api.pick(['#fde047', '#fb923c', '#f97316', '#ef4444']), -20, true);
          }
          if (m.y + m.r * 0.6 >= groundAt(m.x)) impact(m);
        }

        // turret aim
        var aimAt = locked || mostDangerous();
        var want = aimAt ? Math.atan2(aimAt.y - TY, aimAt.x - TX) : -Math.PI / 2 + Math.sin(t * 0.8) * 0.4;
        want = clamp(want, -Math.PI + 0.12, -0.12);
        turret.ang += (want - turret.ang) * Math.min(1, dt * 10);
        turret.recoil = Math.max(0, turret.recoil - dt * 7);
        turret.glow = Math.max(0, turret.glow - dt * 4);

        // beams follow their meteor end (just fade)
        for (var bI = beams.length - 1; bI >= 0; bI--) {
          beams[bI].life -= dt;
          if (beams[bI].life <= 0) beams.splice(bI, 1);
        }
        for (var r = rings.length - 1; r >= 0; r--) {
          var rg = rings[r];
          rg.life -= dt;
          rg.r += dt * 260;
          if (rg.life <= 0) rings.splice(r, 1);
        }
        for (var p = parts.length - 1; p >= 0; p--) {
          var q = parts[p];
          q.life -= dt;
          if (q.life <= 0) { parts.splice(p, 1); continue; }
          q.vy += q.grav * dt;
          q.vx *= 1 - dt * 1.5;
          q.vy *= 1 - dt * 0.8;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
        }

        // burning buildings smoke
        for (var bb = 0; bb < buildings.length; bb++) {
          var B = buildings[bb];
          if (B.shake > 0) B.shake -= dt;
          if (B.fire > 0 && Math.random() < dt * 6 * B.fire) {
            var fx = B.x + api.rand(0.15, 0.85) * B.w, fy = GROUND - B.h;
            addPart(fx, fy, api.rand(-8, 8), api.rand(-40, -20), api.rand(0.5, 0.9), api.rand(3, 6), api.pick(['#f97316', '#fbbf24']), -30, true);
            if (Math.random() < 0.5) addPart(fx, fy - 6, api.rand(-6, 10), api.rand(-30, -15), api.rand(1.2, 2), api.rand(5, 9), 'rgba(80,70,90,0.5)', -8, false);
          }
        }

        refreshTarget();
      }

      // ---- render ------------------------------------------------------------
      function drawSky(g) {
        var sky = g.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#0b0420');
        sky.addColorStop(0.5, '#1e0b3d');
        sky.addColorStop(0.85, '#3b1259');
        sky.addColorStop(1, '#5b1a5e');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);

        g.globalCompositeOperation = 'lighter';
        for (var i = 0; i < nebulas.length; i++) {
          var n = nebulas[i];
          var pulse = 0.12 + 0.03 * Math.sin(t * 0.3 + i * 2);
          var ng = g.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
          ng.addColorStop(0, 'rgba(' + n.c + ',' + pulse + ')');
          ng.addColorStop(1, 'rgba(' + n.c + ',0)');
          g.fillStyle = ng;
          g.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
        }
        for (var s = 0; s < stars.length; s++) {
          var st = stars[s];
          var a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * st.sp + st.ph));
          g.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
          g.fillRect(st.x - st.s / 2, st.y - st.s / 2, st.s, st.s);
          if (st.s > 1.4) {
            g.fillStyle = 'rgba(200,220,255,' + (a * 0.35).toFixed(3) + ')';
            g.fillRect(st.x - st.s * 2.5, st.y - 0.4, st.s * 5, 0.8);
            g.fillRect(st.x - 0.4, st.y - st.s * 2.5, 0.8, st.s * 5);
          }
        }
        g.globalCompositeOperation = 'source-over';

        // moon
        var mx = W * 0.86, my = 78;
        var mg = g.createRadialGradient(mx, my, 10, mx, my, 90);
        mg.addColorStop(0, 'rgba(254,240,200,0.35)');
        mg.addColorStop(1, 'rgba(254,240,200,0)');
        g.fillStyle = mg;
        g.fillRect(mx - 90, my - 90, 180, 180);
        g.fillStyle = '#fdf4d7';
        g.beginPath(); g.arc(mx, my, 26, 0, TAU); g.fill();
        g.fillStyle = 'rgba(30,11,61,0.9)';
        g.beginPath(); g.arc(mx + 11, my - 7, 24, 0, TAU); g.fill();

        // city glow on horizon
        var hg = g.createLinearGradient(0, H - 220, 0, H);
        hg.addColorStop(0, 'rgba(236,72,153,0)');
        hg.addColorStop(1, 'rgba(244,114,182,0.28)');
        g.fillStyle = hg;
        g.fillRect(0, H - 220, W, 220);

        // far skyline
        g.fillStyle = '#2a1050';
        for (var f = 0; f < farSky.length; f++) {
          var fb = farSky[f];
          g.fillRect(fb.x, GROUND - fb.h, fb.w, fb.h);
          if (fb.spire) g.fillRect(fb.x + fb.w / 2 - 1.5, GROUND - fb.h - 22, 3, 22);
        }
        g.fillStyle = 'rgba(253,224,71,0.18)';
        for (var f2 = 0; f2 < farSky.length; f2 += 2) {
          var fb2 = farSky[f2];
          if (fb2.spire && Math.sin(t * 3 + f2) > 0) {
            g.fillStyle = 'rgba(248,113,113,0.9)';
            g.fillRect(fb2.x + fb2.w / 2 - 2, GROUND - fb2.h - 24, 4, 4);
            g.fillStyle = 'rgba(253,224,71,0.18)';
          }
        }
      }

      function drawBuildings(g) {
        for (var i = 0; i < buildings.length; i++) {
          var b = buildings[i];
          var sx = b.shake > 0 ? Math.sin(t * 90) * b.shake * 6 : 0;
          var top = GROUND - b.h;
          g.save();
          g.translate(sx, 0);
          var bg = g.createLinearGradient(b.x, 0, b.x + b.w, 0);
          bg.addColorStop(0, b.color);
          bg.addColorStop(1, '#120c2e');
          g.fillStyle = bg;
          g.fillRect(b.x, top, b.w, b.h);
          // rim light
          g.fillStyle = 'rgba(244,114,182,0.25)';
          g.fillRect(b.x, top, 2, b.h);
          // roof details
          g.fillStyle = '#140d33';
          if (b.hp === 3) {
            if (b.roof === 0) g.fillRect(b.x + b.w * 0.15, top - 10, b.w * 0.3, 10);
            else if (b.roof === 1) {
              g.fillRect(b.x + b.w / 2 - 1.5, top - 26, 3, 26);
              if (Math.sin(t * 2.5 + i) > 0.2) {
                g.fillStyle = '#f87171';
                g.beginPath(); g.arc(b.x + b.w / 2, top - 27, 2.5, 0, TAU); g.fill();
              }
            } else {
              g.beginPath();
              g.moveTo(b.x + 4, top); g.lineTo(b.x + b.w / 2, top - 16); g.lineTo(b.x + b.w - 4, top);
              g.fill();
            }
          } else {
            // jagged broken top
            g.beginPath();
            g.moveTo(b.x, top);
            for (var j = 0; j <= 6; j++) g.lineTo(b.x + (b.w * j) / 6, top - ((j * 7 + i * 3) % 9));
            g.lineTo(b.x + b.w, top);
            g.fill();
          }
          // windows
          for (var w = 0; w < b.windows.length; w++) {
            var win = b.windows[w];
            var wy = top + win.dy - (b.h0 - b.h);
            if (wy < top + 6) continue;
            if (win.lit) {
              var fl = 0.75 + 0.25 * Math.sin(t * 1.7 + win.ph);
              g.fillStyle = win.warm ? 'rgba(253,224,71,' + fl.toFixed(2) + ')' : 'rgba(125,211,252,' + fl.toFixed(2) + ')';
            } else {
              g.fillStyle = 'rgba(15,10,40,0.9)';
            }
            g.fillRect(b.x + win.dx, wy, 8, 9);
          }
          // cracks
          if (b.cracks.length) {
            g.strokeStyle = 'rgba(0,0,0,0.6)';
            g.lineWidth = 1.5;
            for (var c = 0; c < b.cracks.length; c++) {
              var cr = b.cracks[c];
              var cx = b.x + cr.x * b.w, cy = top;
              g.beginPath(); g.moveTo(cx, cy);
              for (var s = 1; s <= 5; s++) {
                cx += ((s * 37 + cr.seed * 100) % 14) - 7;
                cy += (b.h * cr.len) / 5;
                g.lineTo(cx, cy);
              }
              g.stroke();
            }
          }
          g.restore();
        }
        // ground
        var gg = g.createLinearGradient(0, GROUND, 0, H);
        gg.addColorStop(0, '#1a1033');
        gg.addColorStop(1, '#07030f');
        g.fillStyle = gg;
        g.fillRect(0, GROUND, W, H - GROUND);
        g.fillStyle = 'rgba(244,114,182,0.35)';
        g.fillRect(0, GROUND, W, 1.5);
      }

      function drawTurret(g) {
        // platform
        g.fillStyle = '#0f172a';
        g.beginPath();
        g.moveTo(TX - 56, GROUND); g.lineTo(TX - 40, GROUND - 16); g.lineTo(TX + 40, GROUND - 16); g.lineTo(TX + 56, GROUND);
        g.fill();
        g.fillStyle = '#334155';
        g.fillRect(TX - 40, GROUND - 18, 80, 4);
        // lights on platform
        for (var i = -2; i <= 2; i++) {
          var on = Math.sin(t * 4 + i) > 0;
          g.fillStyle = on ? '#22d3ee' : '#155e75';
          g.fillRect(TX + i * 14 - 2, GROUND - 10, 4, 3);
        }

        // barrel
        var rec = turret.recoil * 8;
        g.save();
        g.translate(TX, TY);
        g.rotate(turret.ang);
        var bgr = g.createLinearGradient(0, -6, 0, 6);
        bgr.addColorStop(0, '#94a3b8');
        bgr.addColorStop(0.5, '#e2e8f0');
        bgr.addColorStop(1, '#475569');
        g.fillStyle = bgr;
        g.fillRect(4 - rec, -5, 30, 10);
        g.fillStyle = '#1e293b';
        g.fillRect(14 - rec, -6.5, 4, 13);
        g.fillRect(24 - rec, -6.5, 4, 13);
        // muzzle
        g.fillStyle = '#0e7490';
        g.fillRect(32 - rec, -4, 4, 8);
        if (turret.glow > 0) {
          g.globalCompositeOperation = 'lighter';
          var mg = g.createRadialGradient(36 - rec, 0, 0, 36 - rec, 0, 22);
          mg.addColorStop(0, 'rgba(165,243,252,' + turret.glow + ')');
          mg.addColorStop(1, 'rgba(34,211,238,0)');
          g.fillStyle = mg;
          g.beginPath(); g.arc(36 - rec, 0, 22, 0, TAU); g.fill();
          g.globalCompositeOperation = 'source-over';
        }
        g.restore();

        // dome
        var dg = g.createRadialGradient(TX - 6, TY - 8, 2, TX, TY, 22);
        dg.addColorStop(0, '#cbd5e1');
        dg.addColorStop(0.6, '#475569');
        dg.addColorStop(1, '#1e293b');
        g.fillStyle = dg;
        g.beginPath(); g.arc(TX, TY + 4, 20, Math.PI, 0); g.lineTo(TX + 20, GROUND - 16); g.lineTo(TX - 20, GROUND - 16); g.fill();
        // core light
        var pulse = 0.6 + 0.4 * Math.sin(t * 3) + turret.glow * 0.5;
        g.fillStyle = 'rgba(34,211,238,' + Math.min(1, pulse).toFixed(2) + ')';
        g.beginPath(); g.arc(TX, TY + 2, 5, 0, TAU); g.fill();
      }

      function drawMeteor(g, m) {
        var heading = Math.atan2(m.vy, m.vx);
        g.save();
        g.translate(m.x, m.y);

        // glow + flame tail
        g.globalCompositeOperation = 'lighter';
        var glow = g.createRadialGradient(0, 0, m.r * 0.3, 0, 0, m.r * 2.6);
        glow.addColorStop(0, 'rgba(255,214,120,0.55)');
        glow.addColorStop(0.5, 'rgba(255,110,40,0.22)');
        glow.addColorStop(1, 'rgba(255,60,20,0)');
        g.fillStyle = glow;
        g.beginPath(); g.arc(0, 0, m.r * 2.6, 0, TAU); g.fill();

        g.save();
        g.rotate(heading + Math.PI);
        var flick = 1 + 0.12 * Math.sin(t * 30 + m.born);
        var tl = m.r * 5 * flick;
        var tail = g.createLinearGradient(0, 0, tl, 0);
        tail.addColorStop(0, 'rgba(255,240,180,0.85)');
        tail.addColorStop(0.3, 'rgba(251,146,60,0.55)');
        tail.addColorStop(1, 'rgba(239,68,68,0)');
        g.fillStyle = tail;
        g.beginPath();
        g.moveTo(0, -m.r * 0.95);
        g.quadraticCurveTo(tl * 0.45, -m.r * 0.7, tl, 0);
        g.quadraticCurveTo(tl * 0.45, m.r * 0.7, 0, m.r * 0.95);
        g.closePath();
        g.fill();
        g.restore();
        g.globalCompositeOperation = 'source-over';

        // rock
        var sc = 1 + m.wob * 0.12;
        g.save();
        g.scale(sc, 2 - sc);
        g.rotate(m.rot);
        var rg = g.createRadialGradient(-m.r * 0.3, -m.r * 0.3, 1, 0, 0, m.r * 1.1);
        rg.addColorStop(0, '#a8a29e');
        rg.addColorStop(0.55, '#57534e');
        rg.addColorStop(1, '#292524');
        g.fillStyle = rg;
        g.beginPath();
        var sp = m.shape;
        g.moveTo(sp[0], sp[1]);
        for (var i = 2; i < sp.length; i += 2) g.lineTo(sp[i], sp[i + 1]);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(251,146,60,0.9)';
        g.lineWidth = 2;
        g.stroke();
        // craters
        g.fillStyle = 'rgba(28,25,23,0.55)';
        g.beginPath(); g.arc(m.r * 0.3, m.r * 0.15, m.r * 0.22, 0, TAU); g.fill();
        g.beginPath(); g.arc(-m.r * 0.35, m.r * 0.35, m.r * 0.14, 0, TAU); g.fill();
        g.beginPath(); g.arc(-m.r * 0.1, -m.r * 0.4, m.r * 0.11, 0, TAU); g.fill();
        // hot core cracks
        g.strokeStyle = 'rgba(253,186,116,0.8)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(-m.r * 0.5, -m.r * 0.1); g.lineTo(-m.r * 0.1, m.r * 0.05); g.lineTo(m.r * 0.15, -m.r * 0.3);
        g.stroke();
        if (m.hitT > 0) {
          g.fillStyle = 'rgba(207,250,254,' + (m.hitT / 0.12 * 0.8).toFixed(2) + ')';
          g.fill();
        }
        g.restore();

        // lock-on reticle
        if (m === locked) {
          var rr = m.r + 10 + Math.sin(t * 8) * 2;
          g.strokeStyle = '#22d3ee';
          g.lineWidth = 2;
          g.save();
          g.rotate(t * 2);
          for (var k = 0; k < 4; k++) {
            g.beginPath();
            g.arc(0, 0, rr, k * Math.PI / 2 + 0.25, k * Math.PI / 2 + 1.2);
            g.stroke();
          }
          g.restore();
        }
        g.restore();

        var ly = Math.max(20, m.y - m.r - 24);
        api.drawToken(g, m.token, m.x, ly, { typed: m.typed, size: 24, active: m === locked });
      }

      function drawBeams(g) {
        if (!beams.length) return;
        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        for (var i = 0; i < beams.length; i++) {
          var b = beams[i];
          var a = b.life / b.max;
          g.strokeStyle = 'rgba(34,211,238,' + (a * 0.5).toFixed(3) + ')';
          g.lineWidth = 12 * a + 2;
          g.beginPath(); g.moveTo(b.x1, b.y1); g.lineTo(b.x2, b.y2); g.stroke();
          g.strokeStyle = 'rgba(240,253,255,' + a.toFixed(3) + ')';
          g.lineWidth = 3 * a + 1;
          g.beginPath(); g.moveTo(b.x1, b.y1); g.lineTo(b.x2, b.y2); g.stroke();
          var ig = g.createRadialGradient(b.x2, b.y2, 0, b.x2, b.y2, 26 * a + 4);
          ig.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
          ig.addColorStop(1, 'rgba(34,211,238,0)');
          g.fillStyle = ig;
          g.beginPath(); g.arc(b.x2, b.y2, 26 * a + 4, 0, TAU); g.fill();
        }
        g.lineCap = 'butt';
        g.globalCompositeOperation = 'source-over';
      }

      function drawParts(g, additive) {
        g.globalCompositeOperation = additive ? 'lighter' : 'source-over';
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          if (p.add !== additive) continue;
          var a = p.life / p.max;
          g.globalAlpha = a;
          g.fillStyle = p.color;
          var s = p.size * (additive ? 0.5 + a * 0.5 : 1);
          g.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }

      function drawRings(g) {
        for (var i = 0; i < rings.length; i++) {
          var r = rings[i];
          var a = r.life / r.max;
          g.strokeStyle = 'rgba(' + r.col + ',' + a.toFixed(3) + ')';
          g.lineWidth = 6 * a + 1;
          g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.stroke();
        }
      }

      function render(g) {
        drawSky(g);
        drawParts(g, false);
        drawBuildings(g);
        drawTurret(g);
        drawParts(g, true);
        for (var i = 0; i < meteors.length; i++) if (meteors[i] !== locked) drawMeteor(g, meteors[i]);
        if (locked) drawMeteor(g, locked);
        drawBeams(g);
        drawRings(g);
      }

      api.progress(0, goal);
      api.setTarget(null);

      return {
        onKey: onKey,
        update: update,
        render: render,
        destroy: function () { meteors.length = 0; parts.length = 0; beams.length = 0; rings.length = 0; }
      };
    }
  });
})();
