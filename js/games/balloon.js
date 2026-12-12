/* KeyQuest mini-game: Lễ Hội Bóng Bay (balloon)
 * Sunset fair. Balloons carrying words float up; a kid with a toy dart
 * blaster fires a dart on every correct key and pops a balloon when its
 * word is complete. Balloons that escape off the top cost a heart.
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
  function ellipse(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); }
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
      var balloons = [], darts = [], confetti = [], strings = [], shreds = [];
      var cleared = 0, locked = null, lastTarget;
      var spawnTimer = gentle ? 0.8 : 0.5;
      var finished = false, finishT = 0;
      var time = 0;
      var kid = { aim: -Math.PI / 2, recoil: 0, sad: 0, cheer: 0, blink: 2, mouth: 0 };

      var stars = [];
      for (var i = 0; i < 40; i++) stars.push({ x: hash(i) * W, y: hash(i + 100) * 170, r: 0.6 + hash(i + 200) * 1.4, p: hash(i + 300) * 6 });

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
        balloons.push({
          token: token, typed: 0,
          x0: x, x: x, y: H + 60,
          vy: (baseRise / lenF) * api.rand(0.9, 1.1),
          col: PALETTE[(Math.random() * PALETTE.length) | 0],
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
          b.tilt = Math.cos(time * b.swayF + b.ph) * 0.09;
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

        // particles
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

      // ---------- drawing: scene ----------
      function ensureGrads(g) {
        if (gradCtx === g && skyGrad) return;
        gradCtx = g;
        skyGrad = g.createLinearGradient(0, 0, 0, HORIZON);
        skyGrad.addColorStop(0, '#1e1b4b');
        skyGrad.addColorStop(0.3, '#5b21b6');
        skyGrad.addColorStop(0.6, '#db2777');
        skyGrad.addColorStop(0.85, '#fb923c');
        skyGrad.addColorStop(1, '#fde68a');
        groundGrad = g.createLinearGradient(0, HORIZON, 0, H);
        groundGrad.addColorStop(0, '#5b2a5e');
        groundGrad.addColorStop(1, '#1e0f2e');
      }

      function drawSky(g) {
        g.fillStyle = skyGrad;
        g.fillRect(0, 0, W, HORIZON + 2);
        for (var i = 0; i < stars.length; i++) {
          var s = stars[i];
          var a = (0.35 + 0.65 * Math.abs(Math.sin(time * 1.3 + s.p))) * (1 - s.y / 200);
          g.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
          g.fillRect(s.x, s.y, s.r, s.r);
        }
        // setting sun
        var sx = 300, sy = HORIZON - 10;
        var gl = g.createRadialGradient(sx, sy, 30, sx, sy, 230);
        gl.addColorStop(0, 'rgba(255,214,120,0.7)');
        gl.addColorStop(1, 'rgba(255,214,120,0)');
        g.fillStyle = gl;
        g.fillRect(sx - 230, sy - 230, 460, 240);
        var sg = g.createLinearGradient(0, sy - 90, 0, sy);
        sg.addColorStop(0, '#fff3bf'); sg.addColorStop(1, '#ff8a3d');
        g.fillStyle = sg;
        g.beginPath(); g.arc(sx, sy, 90, Math.PI, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(219,39,119,0.55)';
        for (var k = 0; k < 4; k++) g.fillRect(sx - 92, sy - 34 + k * 9, 184, 2 + k);
        // far hills
        g.fillStyle = 'rgba(76,29,149,0.55)';
        g.beginPath(); g.moveTo(0, HORIZON + 2);
        for (var x = 0; x <= W; x += 24) g.lineTo(x, HORIZON - 24 - Math.sin(x * 0.009 + 1) * 16 - Math.sin(x * 0.023) * 8);
        g.lineTo(W, HORIZON + 2); g.closePath(); g.fill();
      }

      function drawFerris(g) {
        var cx = 770, cy = 250, R = 150;
        var col = 'rgba(46,16,80,0.92)';
        g.strokeStyle = col; g.lineCap = 'round';
        // legs
        g.lineWidth = 8;
        g.beginPath();
        g.moveTo(cx, cy); g.lineTo(cx - 80, HORIZON + 4);
        g.moveTo(cx, cy); g.lineTo(cx + 80, HORIZON + 4);
        g.stroke();
        var rot = time * 0.12;
        // spokes
        g.lineWidth = 2;
        g.beginPath();
        for (var i = 0; i < 16; i++) {
          var a = rot + i * Math.PI / 8;
          g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        }
        g.stroke();
        g.lineWidth = 5;
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 3;
        g.beginPath(); g.arc(cx, cy, R * 0.62, 0, Math.PI * 2); g.stroke();
        g.fillStyle = col;
        g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
        // rim lights
        for (i = 0; i < 32; i++) {
          var a2 = rot + i * Math.PI / 16;
          var on = (Math.floor(time * 4) + i) % 3 !== 0;
          g.fillStyle = on ? 'rgba(255,236,153,0.95)' : 'rgba(255,236,153,0.25)';
          g.beginPath(); g.arc(cx + Math.cos(a2) * R, cy + Math.sin(a2) * R, 2.4, 0, Math.PI * 2); g.fill();
        }
        // gondolas
        for (i = 0; i < 8; i++) {
          var a3 = rot + i * Math.PI / 4;
          var gx = cx + Math.cos(a3) * R, gy = cy + Math.sin(a3) * R;
          var swing = Math.sin(time * 1.5 + i) * 0.08;
          g.save();
          g.translate(gx, gy); g.rotate(swing);
          g.strokeStyle = col; g.lineWidth = 2;
          g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 8); g.stroke();
          g.fillStyle = col;
          rrect(g, -11, 8, 22, 16, 5); g.fill();
          g.fillStyle = 'rgba(255,214,120,0.8)';
          g.fillRect(-7, 12, 5, 5); g.fillRect(2, 12, 5, 5);
          g.restore();
        }
      }

      function drawTent(g, x, w, h, c1, c2, seed) {
        var base = HORIZON + 6;
        var wallH = h * 0.45, roofH = h * 0.55;
        var top = base - wallH;
        // walls (striped)
        g.save();
        g.beginPath(); g.rect(x - w / 2, top, w, wallH); g.clip();
        var sw = w / 10;
        for (var i = 0; i < 10; i++) {
          g.fillStyle = i % 2 ? c1 : c2;
          g.fillRect(x - w / 2 + i * sw, top, sw + 0.5, wallH);
        }
        g.fillStyle = 'rgba(30,10,40,0.25)';
        g.fillRect(x - w / 2, top, w, wallH);
        g.restore();
        // entrance
        g.fillStyle = '#2a0f35';
        g.beginPath(); g.moveTo(x - 20, base); g.lineTo(x, top + 8); g.lineTo(x + 20, base); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,200,100,0.35)';
        g.beginPath(); g.moveTo(x - 12, base); g.lineTo(x, top + 22); g.lineTo(x + 12, base); g.closePath(); g.fill();
        // roof
        g.save();
        g.beginPath();
        g.moveTo(x - w / 2 - 12, top); g.lineTo(x, top - roofH); g.lineTo(x + w / 2 + 12, top); g.closePath();
        g.clip();
        for (i = -6; i < 6; i++) {
          g.fillStyle = (i + 6) % 2 ? c1 : c2;
          g.beginPath();
          g.moveTo(x, top - roofH);
          g.lineTo(x + i * (w / 10) * 1.25, top + 2);
          g.lineTo(x + (i + 1) * (w / 10) * 1.25, top + 2);
          g.closePath(); g.fill();
        }
        g.restore();
        // scallop trim
        var n = 9, sx = (w + 24) / n;
        for (i = 0; i < n; i++) {
          g.fillStyle = i % 2 ? c1 : c2;
          g.beginPath(); g.arc(x - w / 2 - 12 + sx * (i + 0.5), top, sx / 2, 0, Math.PI); g.fill();
        }
        // pole + flag
        var px = x, py = top - roofH;
        g.strokeStyle = '#3b1f4a'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 26); g.stroke();
        var wave = Math.sin(time * 5 + seed) * 4;
        g.fillStyle = c1;
        g.beginPath();
        g.moveTo(px, py - 26);
        g.quadraticCurveTo(px + 12, py - 30 + wave, px + 24, py - 22 + wave);
        g.lineTo(px, py - 14);
        g.closePath(); g.fill();
      }

      function drawLights(g) {
        // string of bulbs between tents
        var pts = [[40, 360], [210, 340], [380, 352], [560, 330], [700, 345], [940, 336]];
        g.strokeStyle = 'rgba(30,10,40,0.8)'; g.lineWidth = 1.5;
        g.beginPath();
        for (var i = 0; i < pts.length - 1; i++) {
          var a = pts[i], b = pts[i + 1];
          var mx = (a[0] + b[0]) / 2, my = Math.max(a[1], b[1]) + 30;
          g.moveTo(a[0], a[1]); g.quadraticCurveTo(mx, my, b[0], b[1]);
        }
        g.stroke();
        var k = 0;
        for (i = 0; i < pts.length - 1; i++) {
          a = pts[i]; b = pts[i + 1];
          mx = (a[0] + b[0]) / 2; my = Math.max(a[1], b[1]) + 30;
          for (var t = 0.1; t < 1; t += 0.16) {
            var u = 1 - t;
            var x = u * u * a[0] + 2 * u * t * mx + t * t * b[0];
            var y = u * u * a[1] + 2 * u * t * my + t * t * b[1];
            var on = Math.sin(time * 3 + k * 1.7) > -0.3;
            var c = CONFETTI[k % 7];
            if (on) {
              g.globalAlpha = 0.35; g.fillStyle = c;
              g.beginPath(); g.arc(x, y + 4, 7, 0, Math.PI * 2); g.fill();
              g.globalAlpha = 1;
            }
            g.fillStyle = on ? c : 'rgba(80,60,90,0.9)';
            g.beginPath(); g.arc(x, y + 4, 3, 0, Math.PI * 2); g.fill();
            k++;
          }
        }
      }

      function drawBunting(g, y0, sag, seed) {
        var x0 = -20, x1 = W + 20;
        g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(W / 2, y0 + sag * 2, x1, y0); g.stroke();
        var n = 22;
        for (var i = 0; i < n; i++) {
          var t = (i + 0.5) / n, u = 1 - t;
          var x = u * u * x0 + 2 * u * t * (W / 2) + t * t * x1;
          var y = u * u * y0 + 2 * u * t * (y0 + sag * 2) + t * t * y0;
          var sw = Math.sin(time * 2.2 + i * 0.7 + seed) * 0.12;
          g.save();
          g.translate(x, y); g.rotate(sw);
          g.fillStyle = CONFETTI[(i + seed) % 7];
          g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.lineTo(0, 26); g.closePath(); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.25)';
          g.beginPath(); g.moveTo(-14, 0); g.lineTo(0, 0); g.lineTo(0, 26); g.closePath(); g.fill();
          g.restore();
        }
      }

      function drawGround(g) {
        g.fillStyle = groundGrad;
        g.fillRect(0, HORIZON, W, H - HORIZON);
        // grass tufts silhouette
        g.fillStyle = '#2a1238';
        g.beginPath();
        g.moveTo(0, H);
        for (var x = 0; x <= W; x += 16) g.lineTo(x, H - 18 - hash(x) * 10 - (x % 32 ? 0 : 6));
        g.lineTo(W, H); g.closePath(); g.fill();
      }

      // ---------- drawing: balloons ----------
      function drawString(g, x, y, len, bend) {
        g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + bend, y + len * 0.33, x - bend, y + len * 0.66, x + bend * 0.5, y + len);
        g.stroke();
      }

      function drawBalloon(g, b) {
        if (b.state === 'gone') return;
        g.save();
        g.globalAlpha = b.alpha;
        // string
        var bend = Math.cos(time * b.swayF + b.ph) * 10;
        drawString(g, b.x, b.y + RY + 6, 72, bend);
        g.translate(b.x, b.y);
        g.rotate(b.tilt);
        var w = b.wob;
        var sx = 1 + Math.sin(time * 40) * 0.09 * w, sy = 1 - Math.sin(time * 40) * 0.09 * w;
        if (b.state === 'doomed') { sx *= 1.08; sy *= 1.08; }
        g.scale(sx, sy);
        var c = b.col;
        var gr = g.createRadialGradient(-10, -14, 3, 0, 0, RY + 6);
        gr.addColorStop(0, c[0]); gr.addColorStop(0.45, c[1]); gr.addColorStop(1, c[2]);
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(0, -RY);
        g.bezierCurveTo(RX * 1.12, -RY, RX * 1.08, RY * 0.45, 0, RY);
        g.bezierCurveTo(-RX * 1.08, RY * 0.45, -RX * 1.12, -RY, 0, -RY);
        g.closePath();
        g.fill();
        // knot
        g.fillStyle = c[2];
        g.beginPath(); g.moveTo(0, RY - 2); g.lineTo(-5, RY + 7); g.lineTo(5, RY + 7); g.closePath(); g.fill();
        // highlights
        g.fillStyle = 'rgba(255,255,255,0.55)';
        ellipse(g, -RX * 0.42, -RY * 0.45, 6, 12, 0.45); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath(); g.arc(-RX * 0.2, -RY * 0.75, 2.6, 0, Math.PI * 2); g.fill();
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
        if (danger && locked !== b) opts.bg = 'rgba(153,27,27,' + (0.82 + Math.sin(time * 10) * 0.1).toFixed(3) + ')';
        if (b.state === 'doomed') opts.bg = 'rgba(22,101,52,0.9)';
        api.drawToken(g, b.token, b.x, b.y + 4, opts);
      }

      // ---------- drawing: kid ----------
      function drawKid(g) {
        var bob = Math.sin(time * 3) * 1.5 + (kid.cheer > 0 ? -Math.abs(Math.sin(time * 14)) * 8 : 0);
        // crate
        g.fillStyle = '#8b5a2b';
        g.fillRect(KX - 40, KY - 4, 80, 18);
        g.fillStyle = '#a9713b';
        g.fillRect(KX - 40, KY - 4, 80, 4);
        g.strokeStyle = '#5c3a1a'; g.lineWidth = 2;
        g.strokeRect(KX - 40, KY - 4, 80, 18);

        g.save();
        g.translate(KX, KY - 4 + bob);
        // shadow
        // legs
        g.fillStyle = '#364fc7';
        rrect(g, -13, -26, 10, 24, 4); g.fill();
        rrect(g, 3, -26, 10, 24, 4); g.fill();
        g.fillStyle = '#f1f3f5';
        rrect(g, -16, -6, 15, 7, 3); g.fill();
        rrect(g, 2, -6, 15, 7, 3); g.fill();
        // body hoodie
        var hg = g.createLinearGradient(0, -66, 0, -22);
        hg.addColorStop(0, '#38d9a9'); hg.addColorStop(1, '#0ca678');
        g.fillStyle = hg;
        rrect(g, -20, -66, 40, 44, 12); g.fill();
        g.fillStyle = '#087f5b';
        rrect(g, -10, -42, 20, 10, 4); g.fill(); // pocket
        g.fillStyle = '#ffd43b';
        g.beginPath();
        // star badge
        for (var i = 0; i < 10; i++) {
          var r = i % 2 ? 2.4 : 5.5, a = -Math.PI / 2 + i * Math.PI / 5;
          g.lineTo(-8 + Math.cos(a) * r, -56 + Math.sin(a) * r);
        }
        g.closePath(); g.fill();
        // back arm (left) waving when cheering
        g.save();
        g.translate(-17, -60);
        g.rotate(kid.cheer > 0 ? -2.4 + Math.sin(time * 16) * 0.3 : (kid.sad > 0 ? 0.3 : 0.5));
        g.fillStyle = '#20c997';
        rrect(g, -5, 0, 10, 24, 5); g.fill();
        g.fillStyle = '#f8c8a0';
        g.beginPath(); g.arc(0, 26, 5.5, 0, Math.PI * 2); g.fill();
        g.restore();

        // head
        g.save();
        g.translate(0, -84);
        g.rotate(kid.sad > 0 ? Math.sin(time * 6) * 0.06 : (kid.aim + Math.PI / 2) * 0.15);
        g.fillStyle = '#f8c8a0';
        g.beginPath(); g.arc(0, 0, 19, 0, Math.PI * 2); g.fill();
        // ears
        g.beginPath(); g.arc(-19, 2, 5, 0, Math.PI * 2); g.arc(19, 2, 5, 0, Math.PI * 2); g.fill();
        // hair curls
        g.fillStyle = '#5c3a1a';
        g.beginPath();
        g.arc(-12, -10, 8, 0, Math.PI * 2); g.arc(-2, -14, 9, 0, Math.PI * 2); g.arc(10, -11, 8, 0, Math.PI * 2);
        g.arc(-17, -2, 5, 0, Math.PI * 2); g.arc(17, -3, 5, 0, Math.PI * 2);
        g.fill();
        // cap (orange with visor tilted)
        g.fillStyle = '#ff6b35';
        g.beginPath(); g.arc(0, -12, 16, Math.PI, Math.PI * 2); g.fill();
        rrect(g, 4, -14, 24, 5, 2.5); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(0, -28, 3.5, 0, Math.PI * 2); g.fill();
        // eyes follow aim
        var lx = Math.cos(kid.aim) * 2.2, ly = Math.sin(kid.aim) * 2.2;
        if (kid.blink < 0) {
          g.strokeStyle = '#212529'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(-10, 0); g.lineTo(-4, 0); g.moveTo(4, 0); g.lineTo(10, 0); g.stroke();
        } else {
          g.fillStyle = '#fff';
          ellipse(g, -7, 0, 4.5, 5.5); g.fill();
          ellipse(g, 7, 0, 4.5, 5.5); g.fill();
          g.fillStyle = '#212529';
          g.beginPath(); g.arc(-7 + lx, ly, 2.6, 0, Math.PI * 2); g.arc(7 + lx, ly, 2.6, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff';
          g.beginPath(); g.arc(-6 + lx, ly - 1.2, 0.9, 0, Math.PI * 2); g.arc(8 + lx, ly - 1.2, 0.9, 0, Math.PI * 2); g.fill();
        }
        // cheeks
        g.fillStyle = 'rgba(255,107,107,0.45)';
        ellipse(g, -12, 7, 4, 2.5); g.fill(); ellipse(g, 12, 7, 4, 2.5); g.fill();
        // mouth
        g.strokeStyle = '#7a2e0e'; g.lineWidth = 2; g.lineCap = 'round';
        if (kid.sad > 0) {
          g.beginPath(); g.arc(0, 14, 5, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke();
        } else if (kid.mouth > 0.2 || kid.cheer > 0) {
          g.fillStyle = '#7a2e0e';
          ellipse(g, 0, 10, 3.5, 2 + kid.mouth * 2 + (kid.cheer > 0 ? 2 : 0)); g.fill();
        } else {
          g.beginPath(); g.arc(0, 7, 5, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
        }
        g.restore();
        g.restore();

        // blaster arm (world coords, rotates to aim)
        g.save();
        g.translate(KX + 14, KY - 62 + bob);
        g.rotate(kid.aim);
        g.translate(-kid.recoil * 8, 0);
        g.fillStyle = '#20c997';
        rrect(g, -4, -5, 22, 10, 5); g.fill();
        g.fillStyle = '#f8c8a0';
        g.beginPath(); g.arc(20, 0, 5.5, 0, Math.PI * 2); g.fill();
        // toy blaster
        var bg = g.createLinearGradient(0, -8, 0, 8);
        bg.addColorStop(0, '#ffd43b'); bg.addColorStop(1, '#f08c00');
        g.fillStyle = bg;
        rrect(g, 14, -7, 32, 14, 6); g.fill();
        g.fillStyle = '#e8590c';
        g.fillRect(40, -5, 7, 10);
        g.fillStyle = '#4dabf7';
        g.beginPath(); g.arc(26, 0, 3.5, 0, Math.PI * 2); g.fill();
        g.restore();

        // muzzle flash
        if (kid.recoil > 0.5) {
          var m = muzzle();
          g.fillStyle = 'rgba(255,244,180,' + ((kid.recoil - 0.5) * 1.6).toFixed(3) + ')';
          g.beginPath(); g.arc(m.x, m.y + bob, 9 * kid.recoil, 0, Math.PI * 2); g.fill();
        }
      }

      function drawDarts(g) {
        for (var i = 0; i < darts.length; i++) {
          var d = darts[i];
          g.save();
          g.translate(d.x, d.y);
          g.rotate(d.a);
          // motion trail
          var tr = g.createLinearGradient(-40, 0, 0, 0);
          tr.addColorStop(0, 'rgba(255,255,255,0)');
          tr.addColorStop(1, d.final ? 'rgba(253,224,71,0.8)' : 'rgba(255,255,255,0.6)');
          g.fillStyle = tr;
          g.fillRect(-40, -1.5, 40, 3);
          // shaft
          g.fillStyle = '#e9ecef';
          g.fillRect(-14, -1.5, 18, 3);
          // tip
          g.fillStyle = '#868e96';
          g.beginPath(); g.moveTo(4, -3); g.lineTo(12, 0); g.lineTo(4, 3); g.closePath(); g.fill();
          // fletching
          g.fillStyle = d.final ? '#fcc419' : '#ff6b6b';
          g.beginPath(); g.moveTo(-14, 0); g.lineTo(-20, -6); g.lineTo(-10, 0); g.lineTo(-20, 6); g.closePath(); g.fill();
          g.restore();
        }
      }

      function drawParticles(g) {
        var i;
        for (i = 0; i < strings.length; i++) {
          var s = strings[i];
          g.save();
          g.globalAlpha = 0.85;
          g.translate(s.x, s.y); g.rotate(s.rot);
          drawString(g, 0, 0, 70, Math.sin(s.t * 8 + s.ph) * 12);
          g.restore();
        }
        for (i = 0; i < shreds.length; i++) {
          var sh = shreds[i];
          g.save();
          g.globalAlpha = clamp(1 - sh.t / 0.9, 0, 1);
          g.translate(sh.x, sh.y); g.rotate(sh.rot);
          g.fillStyle = sh.c;
          g.beginPath(); g.moveTo(-6, -3); g.lineTo(5, -5); g.lineTo(3, 4); g.lineTo(-4, 3); g.closePath(); g.fill();
          g.restore();
        }
        for (i = 0; i < confetti.length; i++) {
          var c = confetti[i];
          g.save();
          g.globalAlpha = clamp((c.life - c.t) * 2, 0, 1);
          g.translate(c.x, c.y); g.rotate(c.rot);
          g.scale(1, Math.abs(Math.cos(c.t * 9 + c.ph)) + 0.15);
          g.fillStyle = c.c;
          g.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
          g.restore();
        }
      }

      // ---------- render ----------
      function render(g) {
        ensureGrads(g);
        drawSky(g);
        drawFerris(g);
        drawTent(g, 130, 190, 150, '#e03131', '#fff5f5', 1);
        drawTent(g, 600, 160, 130, '#1c7ed6', '#fff9db', 2);
        drawTent(g, 370, 120, 100, '#f59f00', '#fff4e6', 3);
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
          g.fillStyle = 'rgba(15,23,42,0.55)';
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
        destroy: function () { balloons.length = 0; darts.length = 0; confetti.length = 0; strings.length = 0; shreds.length = 0; }
      };
    }
  });
})();
