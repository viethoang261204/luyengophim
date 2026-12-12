/* KeyQuest mini-game: Đồi Phiêu Lưu (runner)
 * A little fox adventurer runs across sunny hills. Critters carrying word-signs
 * walk toward it; typing a critter's word makes the fox leap and stomp it.
 */
(function () {
  'use strict';

  var GY = 440;      // ground top (screen y)
  var HOME = 210;    // fox home x

  // ---------- small helpers ----------
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mod(a, n) { return ((a % n) + n) % n; }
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

  var KINDS = {
    shell:  { w: 62, h: 42, color: '#14b8a6', label: 52 },
    slime:  { w: 54, h: 40, color: '#a855f7', label: 50 },
    beetle: { w: 60, h: 36, color: '#f43f5e', label: 48 }
  };
  var KIND_NAMES = ['shell', 'slime', 'beetle'];

  TT.registerGame({
    id: 'runner',
    name: 'Đồi Phiêu Lưu',
    icon: '🦊',
    desc: 'Gõ chữ trên tấm biển để cáo nhỏ nhảy lên dẫm bẹp sinh vật!',

    create: function (api) {
      var W = api.W, H = api.H;
      var lv = api.level || {};
      var SPD = clamp(+lv.speed || 0, 0, 1);
      var GOAL = Math.max(1, (lv.goal | 0) || 10);
      var gentle = SPD < 0.2;

      // ---------- difficulty ----------
      var maxOn = gentle ? 1 : Math.min(5, 2 + Math.round(SPD * 3));
      var spawnGap = (gentle ? 1.3 : lerp(3.0, 0.9, SPD)) * (lv.mode === 'char' && !gentle ? 0.6 : 1);
      var baseWalk = 50 + SPD * 155;          // screen px/s (≈15s at speed 0, ≈4s at speed 1)
      var scrollSpeed = 70 + SPD * 110;       // ground scroll px/s

      // ---------- state ----------
      var toSpawn = GOAL;      // fresh tokens still to request
      var pending = [];        // requeued tokens (critter reached fox)
      var critters = [];
      var cleared = 0;
      var locked = null;
      var lastTarget;          // undefined → force first setTarget
      var spawnTimer = gentle ? 1.2 : 0.8;
      var finished = false, finishT = 0;
      var scroll = 0, time = 0;
      var coins = [], dust = [];
      var dustTimer = 0;

      var clouds = [];
      for (var i = 0; i < 8; i++) {
        clouds.push({ x: hash(i * 3.3) * (W + 300), y: 40 + hash(i * 7.7) * 150, s: 0.6 + hash(i * 1.9) * 0.8, p: 0.06 + hash(i * 5.1) * 0.18 });
      }
      clouds.sort(function (a, b) { return a.p - b.p; });

      var fox = {
        x: HOME, y: 0, mode: 'run', t: 0, dur: 0.3, fx: HOME, fy: 0, arc: 80,
        target: null, jobs: [], anim: 0, squash: 0, hurt: 0, kb: 0, rot: 0, spin: false, blink: 2
      };

      var skyGrad = null, skyCtx = null;

      api.progress(0, GOAL);

      // ---------- target helpers ----------
      function mostDangerous() {
        var best = null;
        for (var i = 0; i < critters.length; i++) {
          var c = critters[i];
          if (c.state === 'walk' && (!best || c.x < best.x)) best = c;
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
      function spawn() {
        var token = pending.length ? pending.shift() : (toSpawn--, api.nextToken());
        var kind = KIND_NAMES[(Math.random() * KIND_NAMES.length) | 0];
        var k = KINDS[kind];
        var lenF = 1 + 0.06 * Math.max(0, token.length - 1);
        critters.push({
          token: token, typed: 0, kind: kind, w: k.w, h: k.h, color: k.color, labelH: k.label,
          x: W + 50, vx: (baseWalk / lenF) * api.rand(0.92, 1.08),
          phase: Math.random() * 6, state: 'walk', st: 0, alpha: 1, labelBob: Math.random() * 6
        });
      }
      function activeCount() {
        var n = 0;
        for (var i = 0; i < critters.length; i++) if (critters[i].state !== 'squash') n++;
        return n;
      }
      function rightmostX() {
        var m = -1e9;
        for (var i = 0; i < critters.length; i++) if (critters[i].x > m) m = critters[i].x;
        return m;
      }

      // ---------- fox actions ----------
      function startLeap(c) {
        var dist = Math.abs(c.x - fox.x);
        fox.mode = 'leap'; fox.t = 0; fox.target = c;
        fox.fx = fox.x; fox.fy = fox.y;
        fox.dur = 0.26 + dist / 2600;
        fox.arc = 70 + dist * 0.12;
        fox.spin = false; fox.rot = 0;
        fox.squash = -0.35; // stretch on take-off
        api.sfx('jump');
      }
      function startReturn() {
        var dist = Math.abs(HOME - fox.x);
        fox.mode = 'return'; fox.t = 0; fox.target = null;
        fox.fx = fox.x; fox.fy = fox.y;
        fox.dur = 0.3 + dist / 2400;
        fox.arc = 60 + dist * 0.1;
        fox.spin = dist > 220;
      }
      function stomp(c) {
        c.state = 'squash'; c.st = 0;
        var cy = GY - c.h * 0.5;
        api.sfx('pop');
        api.fx.burst(c.x, cy, c.color, 18);
        api.fx.burst(c.x, cy, '#fde047', 8);
        api.fx.shake(5);
        api.fx.text(c.x, GY - c.h - 70, '+' + c.token.length * 10, '#facc15');
        for (var i = 0; i < 3; i++) {
          coins.push({ x: c.x, y: GY - c.h, vx: api.rand(-90, 90), vy: api.rand(-460, -330), t: 0, spin: Math.random() * 6 });
        }
        api.sfx('coin');
        fox.squash = 0.45;
      }
      function hurtBy(c) {
        api.damage();
        api.sfx('hurt');
        api.fx.shake(12);
        api.fx.flash('rgba(239,68,68,0.28)');
        api.fx.burst(c.x, GY - c.h * 0.5, '#ffffff', 14);
        pending.push(c.token);
        if (locked === c) locked = null;
        fox.hurt = 1; fox.kb = 1;
      }

      // ---------- typing ----------
      function complete(c) {
        cleared++;
        api.progress(cleared, GOAL);
        c.state = 'doomed';
        if (locked === c) locked = null;
        fox.jobs.push(c);
      }

      function onKey(ch) {
        if (finished) return;
        if (ch === ' ') return;
        if (locked) {
          if (locked.token.charAt(locked.typed) === ch) {
            locked.typed++;
            api.hit();
            fox.squash = Math.max(fox.squash, 0.12);
            if (locked.typed >= locked.token.length) complete(locked);
          } else {
            api.miss();
          }
        } else {
          var best = null;
          for (var i = 0; i < critters.length; i++) {
            var c = critters[i];
            if (c.state === 'walk' && c.token.charAt(0) === ch && (!best || c.x < best.x)) best = c;
          }
          if (best) {
            locked = best; best.typed = 1;
            api.hit();
            fox.squash = Math.max(fox.squash, 0.12);
            if (best.typed >= best.token.length) complete(best);
          } else {
            api.miss();
          }
        }
        refreshTarget();
      }

      // ---------- update ----------
      function update(dt) {
        time += dt;
        scroll += scrollSpeed * dt;

        // spawn
        if (!finished && (toSpawn > 0 || pending.length)) {
          if (activeCount() < maxOn) {
            spawnTimer -= dt;
            if (spawnTimer <= 0 && rightmostX() < W - 150) {
              spawn();
              spawnTimer = spawnGap * api.rand(0.85, 1.2);
            }
          }
        }

        // critters
        for (var i = critters.length - 1; i >= 0; i--) {
          var c = critters[i];
          c.phase += dt * (c.state === 'walk' ? 9 : 2);
          if (c.state === 'walk') {
            c.x -= c.vx * dt;
            if (c.x - c.w * 0.5 < HOME + 18) {
              hurtBy(c);
              critters.splice(i, 1);
              continue;
            }
          } else if (c.state === 'doomed') {
            if (c.x > HOME + 50) c.x -= scrollSpeed * dt * 0.6;
          } else if (c.state === 'squash') {
            c.st += dt;
            c.x -= scrollSpeed * dt;
            if (c.st > 0.55) c.alpha = Math.max(0, 1 - (c.st - 0.55) / 0.35);
            if (c.st > 0.9) { critters.splice(i, 1); continue; }
          }
        }

        // fox
        fox.blink -= dt;
        if (fox.blink < -0.12) fox.blink = api.rand(1.8, 4);
        fox.squash *= Math.pow(0.0008, dt);
        fox.hurt = Math.max(0, fox.hurt - dt * 1.1);
        fox.kb = Math.max(0, fox.kb - dt * 2.6);

        if (fox.mode === 'run') {
          fox.anim += dt * 15;
          if (fox.jobs.length) startLeap(fox.jobs.shift());
          // running dust
          dustTimer -= dt;
          if (dustTimer <= 0 && fox.mode === 'run') {
            dustTimer = 0.12;
            dust.push({ x: fox.x - 14, y: GY - 2, r: api.rand(3, 6), t: 0 });
          }
        } else {
          fox.t += dt / fox.dur;
          var k = Math.min(1, fox.t);
          if (fox.mode === 'leap') {
            var c2 = fox.target;
            var landY = c2.h * 0.8;
            fox.x = lerp(fox.fx, c2.x - 4, k);
            fox.y = lerp(fox.fy, landY, k) + fox.arc * 4 * k * (1 - k);
            fox.rot = Math.sin(k * Math.PI) * 0.25;
            if (fox.t >= 1) {
              stomp(c2);
              if (fox.jobs.length) startLeap(fox.jobs.shift());
              else startReturn();
            }
          } else if (fox.mode === 'return') {
            fox.x = lerp(fox.fx, HOME, k);
            fox.y = lerp(fox.fy, 0, k) + fox.arc * 4 * k * (1 - k);
            fox.rot = fox.spin ? -k * Math.PI * 2 : -Math.sin(k * Math.PI) * 0.2;
            if (fox.t >= 1) {
              fox.mode = 'run'; fox.x = HOME; fox.y = 0; fox.rot = 0;
              fox.squash = 0.5;
              for (var d = 0; d < 4; d++) dust.push({ x: HOME + api.rand(-18, 18), y: GY - 2, r: api.rand(4, 8), t: 0 });
              if (fox.jobs.length) startLeap(fox.jobs.shift());
            }
          }
        }

        // coins
        for (i = coins.length - 1; i >= 0; i--) {
          var co = coins[i];
          co.t += dt; co.vy += 1100 * dt;
          co.x += co.vx * dt - scrollSpeed * dt * 0.3; co.y += co.vy * dt; co.spin += dt * 14;
          if (co.t > 1.1) coins.splice(i, 1);
        }
        // dust
        for (i = dust.length - 1; i >= 0; i--) {
          var du = dust[i];
          du.t += dt; du.x -= scrollSpeed * dt; du.y -= 14 * dt; du.r += 10 * dt;
          if (du.t > 0.5) dust.splice(i, 1);
        }

        // win
        if (!finished && cleared >= GOAL && fox.mode === 'run' && !fox.jobs.length) {
          finished = true; finishT = 0;
          api.sfx('powerup');
          api.fx.text(W / 2, 200, 'Tuyệt vời!', '#fde047');
        }
        if (finished) {
          finishT += dt;
          if (fox.mode === 'run' && finishT < 1.2) fox.y = Math.abs(Math.sin(finishT * 7)) * 26;
          if (finishT >= 1.3 && finishT - dt < 1.3) { fox.y = 0; api.complete(); }
        }

        refreshTarget();
      }

      // ---------- drawing: background ----------
      function drawSky(g) {
        if (!skyGrad || skyCtx !== g) {
          skyCtx = g;
          skyGrad = g.createLinearGradient(0, 0, 0, GY);
          skyGrad.addColorStop(0, '#2f8ff0');
          skyGrad.addColorStop(0.55, '#7cc8ff');
          skyGrad.addColorStop(1, '#d4f1ff');
        }
        g.fillStyle = skyGrad;
        g.fillRect(0, 0, W, GY + 2);
      }

      function drawSun(g) {
        var sx = 830, sy = 92;
        g.save();
        g.translate(sx, sy);
        // glow
        var gl = g.createRadialGradient(0, 0, 20, 0, 0, 110);
        gl.addColorStop(0, 'rgba(255,240,150,0.55)');
        gl.addColorStop(1, 'rgba(255,240,150,0)');
        g.fillStyle = gl;
        g.fillRect(-110, -110, 220, 220);
        // rays
        g.save();
        g.rotate(time * 0.25);
        g.fillStyle = '#ffd43b';
        for (var i = 0; i < 12; i++) {
          g.rotate(Math.PI / 6);
          var L = 62 + Math.sin(time * 3 + i) * 5;
          g.beginPath(); g.moveTo(-7, -44); g.lineTo(0, -L); g.lineTo(7, -44); g.closePath(); g.fill();
        }
        g.restore();
        // face
        var fg = g.createRadialGradient(-12, -12, 5, 0, 0, 42);
        fg.addColorStop(0, '#fff6b0'); fg.addColorStop(1, '#ffc21a');
        g.fillStyle = fg;
        g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#7a4a00'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.arc(-13, -6, 6, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        g.beginPath(); g.arc(13, -6, 6, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        g.beginPath(); g.arc(0, 6, 14, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
        g.fillStyle = 'rgba(255,120,90,0.45)';
        ellipse(g, -24, 8, 6, 4); g.fill();
        ellipse(g, 24, 8, 6, 4); g.fill();
        g.restore();
      }

      function drawCloud(g, x, y, s) {
        g.save(); g.translate(x, y); g.scale(s, s);
        g.fillStyle = 'rgba(160,200,235,0.55)';
        g.beginPath();
        g.arc(-36, 10, 22, 0, Math.PI * 2); g.arc(0, 4, 30, 0, Math.PI * 2); g.arc(36, 10, 22, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(-36, 4, 22, 0, Math.PI * 2); g.arc(-10, -12, 26, 0, Math.PI * 2);
        g.arc(18, -6, 28, 0, Math.PI * 2); g.arc(40, 6, 20, 0, Math.PI * 2);
        g.rect(-36, 4, 76, 22);
        g.fill();
        g.restore();
      }

      function drawHills(g, off, baseY, amp, f1, f2, seed, fill, top) {
        g.beginPath();
        g.moveTo(0, GY + 2);
        for (var x = 0; x <= W + 20; x += 20) {
          var y = baseY - (Math.sin((x + off) * f1 + seed) * amp + Math.sin((x + off) * f2 + seed * 2.3) * amp * 0.5);
          g.lineTo(x, y);
        }
        g.lineTo(W, GY + 2);
        g.closePath();
        g.fillStyle = fill;
        g.fill();
        if (top) { g.strokeStyle = top; g.lineWidth = 4; g.stroke(); }
      }

      function drawTrees(g) {
        var TW = 170, off = scroll * 0.6;
        var i0 = Math.floor(off / TW) - 1, i1 = i0 + Math.ceil(W / TW) + 2;
        for (var i = i0; i <= i1; i++) {
          var h = hash(i);
          var x = i * TW - off + hash(i + 50) * 80;
          if (h < 0.5) {
            var th = 50 + hash(i + 9) * 40;
            g.fillStyle = '#8b5a2b';
            g.fillRect(x - 6, GY - th, 12, th);
            var sway = Math.sin(time * 1.5 + i) * 2;
            g.fillStyle = '#2f9e44';
            g.beginPath();
            g.arc(x + sway, GY - th - 18, 30, 0, Math.PI * 2);
            g.arc(x - 22 + sway, GY - th + 2, 22, 0, Math.PI * 2);
            g.arc(x + 22 + sway, GY - th + 2, 22, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = 'rgba(255,255,255,0.18)';
            g.beginPath(); g.arc(x - 8 + sway, GY - th - 28, 12, 0, Math.PI * 2); g.fill();
          } else if (h < 0.8) {
            g.fillStyle = '#37b24d';
            g.beginPath();
            g.arc(x - 18, GY - 10, 16, 0, Math.PI * 2);
            g.arc(x, GY - 18, 20, 0, Math.PI * 2);
            g.arc(x + 18, GY - 10, 16, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = '#ff8fab';
            g.beginPath(); g.arc(x - 6, GY - 24, 3, 0, Math.PI * 2); g.arc(x + 10, GY - 16, 3, 0, Math.PI * 2); g.fill();
          }
        }
      }

      function drawBlocks(g) {
        var TW = 440, off = scroll;
        var i0 = Math.floor(off / TW) - 1, i1 = i0 + Math.ceil(W / TW) + 2;
        for (var i = i0; i <= i1; i++) {
          if (hash(i * 3.1) > 0.6) continue;
          var n = 1 + ((hash(i + 7) * 3) | 0);
          var bx = i * TW - off + 120;
          var by = GY - 200 - hash(i + 13) * 50;
          for (var j = 0; j < n; j++) {
            var x = bx + j * 42;
            var y = by + Math.sin(time * 2 + i + j * 0.6) * 3;
            var isQ = n === 1 || j === ((n / 2) | 0);
            g.fillStyle = 'rgba(0,0,0,0.15)';
            g.fillRect(x + 4, y + 4, 40, 40);
            if (isQ) {
              var gr = g.createLinearGradient(x, y, x, y + 40);
              gr.addColorStop(0, '#ffd54a'); gr.addColorStop(1, '#f08c00');
              g.fillStyle = gr;
            } else g.fillStyle = '#d9480f';
            g.fillRect(x, y, 40, 40);
            g.strokeStyle = isQ ? '#a85d00' : '#862e08'; g.lineWidth = 2;
            g.strokeRect(x + 1, y + 1, 38, 38);
            if (isQ) {
              g.fillStyle = '#a85d00';
              g.fillRect(x + 4, y + 4, 3, 3); g.fillRect(x + 33, y + 4, 3, 3);
              g.fillRect(x + 4, y + 33, 3, 3); g.fillRect(x + 33, y + 33, 3, 3);
              g.font = api.font(26, 900); g.textAlign = 'center'; g.textBaseline = 'middle';
              g.fillStyle = '#7a3e00'; g.fillText('?', x + 22, y + 23);
              g.fillStyle = '#fff8e1'; g.fillText('?', x + 20, y + 21);
              // hovering coin
              var cw = Math.abs(Math.cos(time * 3 + i)) * 9 + 1.5;
              var cy = y - 22 + Math.sin(time * 4 + i) * 4;
              g.fillStyle = '#f59f00'; ellipse(g, x + 20, cy, cw + 1.5, 12); g.fill();
              g.fillStyle = '#ffe066'; ellipse(g, x + 20, cy, cw, 10); g.fill();
            } else {
              g.strokeStyle = 'rgba(80,20,0,0.5)'; g.lineWidth = 2;
              g.beginPath();
              g.moveTo(x, y + 20); g.lineTo(x + 40, y + 20);
              g.moveTo(x + 20, y); g.lineTo(x + 20, y + 20);
              g.moveTo(x + 10, y + 20); g.lineTo(x + 10, y + 40);
              g.moveTo(x + 30, y + 20); g.lineTo(x + 30, y + 40);
              g.stroke();
            }
          }
        }
      }

      function drawGround(g) {
        // dirt bricks
        var BW = 64, BH = 34, top = GY + 16;
        g.fillStyle = '#8f4a1c';
        g.fillRect(0, top, W, H - top);
        var off = scroll;
        for (var r = 0; top + r * BH < H; r++) {
          var y = top + r * BH;
          var shift = (r % 2) * (BW / 2);
          var i0 = Math.floor((off - shift) / BW) - 1;
          for (var i = i0; i < i0 + W / BW + 3; i++) {
            var x = i * BW - off + shift;
            var h = hash(i * 13.7 + r * 91.1);
            g.fillStyle = h < 0.33 ? '#c06a2f' : h < 0.66 ? '#b8622a' : '#c97435';
            g.fillRect(x + 2, y + 2, BW - 4, BH - 4);
            g.fillStyle = 'rgba(255,220,170,0.18)';
            g.fillRect(x + 2, y + 2, BW - 4, 4);
            g.fillStyle = 'rgba(70,30,5,0.35)';
            g.fillRect(x + 8 + h * 30, y + 10 + hash(i + r) * 12, 4, 3);
            g.fillRect(x + 40 - h * 20, y + 20 - h * 8, 3, 3);
          }
        }
        // grass band
        var gg = g.createLinearGradient(0, GY, 0, GY + 18);
        gg.addColorStop(0, '#8ce99a'); gg.addColorStop(0.25, '#51cf66'); gg.addColorStop(1, '#2b8a3e');
        g.fillStyle = gg;
        g.fillRect(0, GY, W, 18);
        // scallops / tufts
        g.fillStyle = '#2b8a3e';
        var t0 = Math.floor(off / 24) - 1;
        g.beginPath();
        for (var k = t0; k < t0 + W / 24 + 3; k++) {
          var tx = k * 24 - off;
          g.moveTo(tx, GY + 17); g.arc(tx + 12, GY + 17, 12, 0, Math.PI);
        }
        g.fill();
        g.fillStyle = '#69db7c';
        g.beginPath();
        for (k = t0; k < t0 + W / 24 + 3; k++) {
          tx = k * 24 - off + 6;
          var hh = 5 + hash(k) * 6;
          g.moveTo(tx, GY + 1); g.lineTo(tx + 3, GY - hh); g.lineTo(tx + 6, GY + 1);
        }
        g.fill();
      }

      // ---------- drawing: fox ----------
      function drawFox(g) {
        var air = fox.mode !== 'run';
        var hurtBlink = fox.hurt > 0 && Math.floor(fox.hurt * 20) % 2 === 0;
        var bx = fox.x - fox.kb * 34;

        // shadow
        var sh = clamp(1 - fox.y / 260, 0.3, 1);
        g.fillStyle = 'rgba(0,0,0,' + (0.22 * sh) + ')';
        ellipse(g, bx, GY + 2, 26 * sh, 6 * sh); g.fill();

        g.save();
        g.translate(bx, GY - fox.y);
        if (hurtBlink) g.globalAlpha = 0.45;
        var sq = fox.squash;
        g.translate(0, -26); g.rotate(fox.rot - fox.kb * 0.35); g.translate(0, 26);
        g.scale(1 + sq * 0.3, 1 - sq * 0.3);

        var p = fox.anim;
        var bob = air ? 0 : Math.abs(Math.sin(p)) * -3;
        g.translate(0, bob);

        // tail
        g.save();
        g.translate(-18, -26);
        g.rotate(-0.45 + Math.sin(time * 9) * 0.18 + (air ? -0.4 : 0));
        g.fillStyle = '#f76707';
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(-18, -22, -40, -10);
        g.quadraticCurveTo(-26, 6, 0, 6);
        g.fill();
        g.fillStyle = '#fff4e6';
        g.beginPath();
        g.moveTo(-30, -15);
        g.quadraticCurveTo(-38, -16, -40, -10);
        g.quadraticCurveTo(-36, -4, -28, -4);
        g.closePath();
        g.fill();
        g.restore();

        // legs
        function leg(hx, ph, back) {
          var a = air ? (back ? 0.9 : -0.9) : Math.sin(p + ph) * 0.8;
          var fx = hx + Math.sin(a) * 13, fy = -14 + Math.cos(a) * 14;
          g.strokeStyle = back ? '#c2410c' : '#e8590c';
          g.lineWidth = 7; g.lineCap = 'round';
          g.beginPath(); g.moveTo(hx, -16); g.lineTo(fx, fy); g.stroke();
          g.fillStyle = '#3b2416';
          ellipse(g, fx + 2, fy, 5, 3.5); g.fill();
        }
        leg(-10, Math.PI, true);
        leg(12, 0, true);

        // body
        var bg = g.createLinearGradient(0, -40, 0, -10);
        bg.addColorStop(0, '#ff922b'); bg.addColorStop(1, '#e8590c');
        g.fillStyle = bg;
        ellipse(g, 0, -24, 22, 14); g.fill();
        g.fillStyle = '#fff4e6';
        ellipse(g, 6, -17, 12, 7); g.fill();
        // satchel
        g.fillStyle = '#8b5a2b';
        rrect(g, -14, -36, 14, 12, 3); g.fill();
        g.fillStyle = '#ffd43b'; g.fillRect(-9, -32, 4, 3);

        leg(-6, 0, false);
        leg(16, Math.PI, false);

        // scarf tails
        var wv = Math.sin(time * 14) * 4;
        g.fillStyle = '#0ca678';
        g.beginPath();
        g.moveTo(10, -38);
        g.quadraticCurveTo(-6, -44 + wv, -22, -40 - wv);
        g.lineTo(-20, -33 - wv);
        g.quadraticCurveTo(-6, -36 + wv * 0.5, 10, -32);
        g.closePath(); g.fill();
        g.fillStyle = '#ffd43b';
        g.fillRect(-16, -39 - wv * 0.7, 3, 5);

        // head
        g.save();
        g.translate(22, -44);
        // ears
        g.fillStyle = '#f76707';
        g.beginPath(); g.moveTo(-10, -8); g.lineTo(-7, -26); g.lineTo(2, -11); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-1, -11); g.lineTo(7, -25); g.lineTo(11, -7); g.closePath(); g.fill();
        g.fillStyle = '#5c2c0c';
        g.beginPath(); g.moveTo(-7, -11); g.lineTo(-6, -21); g.lineTo(-1, -12); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(2, -11); g.lineTo(7, -20); g.lineTo(8, -9); g.closePath(); g.fill();
        // skull
        var hg = g.createRadialGradient(-4, -6, 2, 0, 0, 16);
        hg.addColorStop(0, '#ffa94d'); hg.addColorStop(1, '#f76707');
        g.fillStyle = hg;
        g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
        // muzzle
        g.fillStyle = '#fff4e6';
        g.beginPath();
        g.moveTo(0, -1); g.quadraticCurveTo(14, -4, 19, 2); g.quadraticCurveTo(12, 11, 0, 10);
        g.quadraticCurveTo(-4, 4, 0, -1); g.fill();
        g.fillStyle = '#212529';
        g.beginPath(); g.arc(19, 1, 3.2, 0, Math.PI * 2); g.fill();
        // eye
        if (fox.hurt > 0.3) {
          g.strokeStyle = '#212529'; g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(1, -8); g.lineTo(7, -2); g.moveTo(7, -8); g.lineTo(1, -2); g.stroke();
        } else if (fox.blink < 0) {
          g.strokeStyle = '#212529'; g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(1, -5); g.lineTo(8, -5); g.stroke();
        } else {
          g.fillStyle = '#212529'; ellipse(g, 4, -5, 3, 4); g.fill();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(5, -7, 1.2, 0, Math.PI * 2); g.fill();
        }
        g.fillStyle = 'rgba(255,107,107,0.5)';
        ellipse(g, 6, 4, 3.5, 2.2); g.fill();
        g.strokeStyle = '#5c2c0c'; g.lineWidth = 1.6; g.lineCap = 'round';
        g.beginPath(); g.arc(12, 5, 3.5, 0.1 * Math.PI, 0.8 * Math.PI); g.stroke();
        g.restore();

        // scarf band
        g.fillStyle = '#12b886';
        rrect(g, 6, -38, 18, 8, 4); g.fill();
        g.fillStyle = '#ffd43b'; g.fillRect(13, -38, 3, 8);

        g.restore();
      }

      // ---------- drawing: critters ----------
      function drawShell(g, c) {
        var p = c.phase;
        // feet
        g.fillStyle = '#82c91e';
        for (var i = 0; i < 4; i++) {
          var fx = -20 + i * 13, lift = Math.max(0, Math.sin(p + i * 1.6)) * 4;
          ellipse(g, fx, -4 - lift, 6, 5); g.fill();
        }
        // head
        var hb = Math.sin(p * 0.5) * 1.5;
        g.fillStyle = '#94d82d';
        g.beginPath(); g.arc(-31, -17 + hb, 11, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; ellipse(g, -35, -20 + hb, 4.5, 5.5); g.fill();
        g.fillStyle = '#212529'; ellipse(g, -36.5, -19.5 + hb, 2.4, 3.2); g.fill();
        g.strokeStyle = '#2b8a3e'; g.lineWidth = 1.6;
        g.beginPath(); g.arc(-34, -12 + hb, 4, 0.2 * Math.PI, 0.9 * Math.PI); g.stroke();
        // shell
        var sg = g.createLinearGradient(0, -42, 0, -6);
        sg.addColorStop(0, '#63e6be'); sg.addColorStop(1, '#087f5b');
        g.fillStyle = sg;
        g.beginPath(); g.ellipse(0, -8, 28, 32, 0, Math.PI, Math.PI * 2); g.closePath(); g.fill();
        g.fillStyle = '#fff3bf';
        rrect(g, -30, -11, 60, 7, 3.5); g.fill();
        g.fillStyle = 'rgba(8,80,60,0.45)';
        ellipse(g, 0, -24, 8, 7); g.fill();
        ellipse(g, -15, -16, 6, 5); g.fill();
        ellipse(g, 15, -16, 6, 5); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        ellipse(g, -9, -31, 9, 4, -0.4); g.fill();
        // leaf sprout
        g.save();
        g.translate(4, -39);
        g.rotate(Math.sin(time * 4 + c.labelBob) * 0.3);
        g.strokeStyle = '#2b8a3e'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -6); g.stroke();
        g.fillStyle = '#51cf66';
        ellipse(g, 5, -8, 7, 3.5, -0.5); g.fill();
        g.restore();
      }

      function drawSlime(g, c) {
        var hop = Math.abs(Math.sin(c.phase * 0.6));
        var lift = hop * 10;
        var sq = c.state === 'walk' ? 1 - (1 - hop) * 0.18 : 1;
        g.save();
        g.translate(0, -lift);
        g.scale(1 + (1 - sq) * 0.8, sq);
        var sg = g.createRadialGradient(-8, -28, 4, 0, -16, 34);
        sg.addColorStop(0, '#e5dbff'); sg.addColorStop(0.35, '#b197fc'); sg.addColorStop(1, '#6741d9');
        g.fillStyle = sg;
        var wob = Math.sin(time * 6 + c.labelBob) * 2;
        g.beginPath();
        g.moveTo(-27, 0);
        g.bezierCurveTo(-30, -24, -14, -40 - wob, 0, -40 - wob);
        g.bezierCurveTo(14, -40 - wob, 30, -24, 27, 0);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.55)';
        ellipse(g, -10, -29, 6, 3.5, -0.5); g.fill();
        // face
        g.fillStyle = '#212529';
        ellipse(g, -11, -17, 3.4, 4.6); g.fill();
        ellipse(g, 3, -17, 3.4, 4.6); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(-12, -19, 1.3, 0, Math.PI * 2); g.arc(2, -19, 1.3, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#e64980';
        ellipse(g, -4, -8, 4, 2.6); g.fill();
        g.restore();
        if (lift > 2) {
          g.fillStyle = 'rgba(0,0,0,0.12)';
          ellipse(g, 0, 0, 24 - lift, 4); g.fill();
        }
      }

      function drawBeetle(g, c) {
        var p = c.phase;
        // legs
        g.strokeStyle = '#212529'; g.lineWidth = 2.5; g.lineCap = 'round';
        g.beginPath();
        for (var i = 0; i < 3; i++) {
          var hx = -12 + i * 13, sw = Math.sin(p + i * 2.1) * 5;
          g.moveTo(hx, -12); g.lineTo(hx - 4 + sw, -5); g.lineTo(hx - 6 + sw, 0);
        }
        g.stroke();
        // head + horn
        g.fillStyle = '#343a40';
        g.beginPath(); g.arc(-24, -16, 10, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#495057'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(-28, -22); g.quadraticCurveTo(-40, -28, -36, -40); g.stroke();
        g.fillStyle = '#fff3bf';
        g.beginPath(); g.arc(-28, -18, 3.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#212529';
        g.beginPath(); g.arc(-29, -18, 1.8, 0, Math.PI * 2); g.fill();
        // shell
        var sg = g.createLinearGradient(0, -36, 0, -6);
        sg.addColorStop(0, '#ff8787'); sg.addColorStop(0.5, '#e03131'); sg.addColorStop(1, '#a51111');
        g.fillStyle = sg;
        ellipse(g, 4, -18, 25, 15); g.fill();
        g.strokeStyle = '#7a0d0d'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-18, -18); g.lineTo(28, -18); g.stroke();
        g.fillStyle = '#212529';
        g.beginPath();
        g.arc(-4, -25, 3.5, 0, Math.PI * 2); g.arc(12, -25, 3.5, 0, Math.PI * 2);
        g.arc(2, -11, 3, 0, Math.PI * 2); g.arc(16, -12, 3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.5)';
        ellipse(g, -4, -29, 8, 3, -0.2); g.fill();
      }

      function drawCritter(g, c) {
        g.save();
        g.globalAlpha = c.alpha;
        g.translate(c.x, GY);
        // shadow
        g.fillStyle = 'rgba(0,0,0,0.18)';
        ellipse(g, 0, 2, c.w * 0.5, 5); g.fill();
        if (c.state === 'squash') {
          var k = Math.min(1, c.st / 0.09);
          var sy = lerp(1, 0.22, k), sx = lerp(1, 1.5, k);
          g.scale(sx, sy);
        } else if (c.state === 'doomed') {
          g.translate(Math.sin(time * 60) * 1.2, 0);
          var wb = 1 + Math.sin(time * 30) * 0.03;
          g.scale(1 / wb, wb);
        } else {
          g.translate(0, Math.abs(Math.sin(c.phase)) * -1.5);
        }
        if (c.kind === 'shell') drawShell(g, c);
        else if (c.kind === 'slime') drawSlime(g, c);
        else drawBeetle(g, c);
        if (c.state === 'squash') {
          // dizzy stars
          g.restore();
          g.save();
          g.globalAlpha = c.alpha;
          g.fillStyle = '#ffe066';
          for (var s = 0; s < 3; s++) {
            var a = time * 6 + s * 2.1;
            g.beginPath(); g.arc(c.x + Math.cos(a) * 18, GY - 18 + Math.sin(a) * 5, 3, 0, Math.PI * 2); g.fill();
          }
        }
        g.restore();
      }

      function drawLabel(g, c) {
        if (c.state === 'squash') return;
        var top = GY - c.h;
        var ly = top - 34 + Math.sin(time * 3 + c.labelBob) * 3;
        // sign pole
        g.strokeStyle = '#8b5a2b'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(c.x + 6, top + 6); g.lineTo(c.x + 6, ly); g.stroke();
        var danger = c.state === 'walk' && c.x - HOME < 210;
        var isLock = locked === c;
        var opts = {
          typed: c.state === 'doomed' ? c.token.length : c.typed,
          size: gentle ? 30 : 26,
          active: isLock
        };
        if (danger && !isLock) opts.bg = 'rgba(153,27,27,' + (0.82 + Math.sin(time * 10) * 0.1) + ')';
        if (c.state === 'doomed') opts.bg = 'rgba(22,101,52,0.9)';
        api.drawToken(g, c.token, c.x + 6, ly, opts);
      }

      function drawCoins(g) {
        for (var i = 0; i < coins.length; i++) {
          var c = coins[i];
          var w = Math.abs(Math.cos(c.spin)) * 8 + 1.5;
          g.globalAlpha = clamp(1.6 - c.t * 1.5, 0, 1);
          g.fillStyle = '#f08c00'; ellipse(g, c.x, c.y, w + 1.5, 11); g.fill();
          g.fillStyle = '#ffe066'; ellipse(g, c.x, c.y, w, 9); g.fill();
        }
        g.globalAlpha = 1;
      }

      function drawDust(g) {
        for (var i = 0; i < dust.length; i++) {
          var d = dust[i];
          g.fillStyle = 'rgba(255,255,255,' + (0.6 * (1 - d.t / 0.5)) + ')';
          g.beginPath(); g.arc(d.x, d.y, d.r, 0, Math.PI * 2); g.fill();
        }
      }

      // ---------- render ----------
      function render(g) {
        drawSky(g);
        drawSun(g);
        for (var i = 0; i < clouds.length; i++) {
          var cl = clouds[i];
          var cx = mod(cl.x - scroll * cl.p - time * 6, W + 300) - 150;
          drawCloud(g, cx, cl.y, cl.s);
        }
        drawHills(g, scroll * 0.15, GY - 150, 40, 0.004, 0.011, 1.3, '#a5d8c4', null);
        drawHills(g, scroll * 0.3, GY - 80, 34, 0.006, 0.014, 4.1, '#74c69d', '#95e0b5');
        drawTrees(g);
        drawBlocks(g);
        drawGround(g);
        drawDust(g);

        for (i = 0; i < critters.length; i++) drawCritter(g, critters[i]);
        drawFox(g);
        drawCoins(g);
        for (i = 0; i < critters.length; i++) drawLabel(g, critters[i]);

        // hurt vignette
        if (fox.hurt > 0) {
          var vg = g.createLinearGradient(0, 0, 260, 0);
          vg.addColorStop(0, 'rgba(239,68,68,' + (0.45 * fox.hurt) + ')');
          vg.addColorStop(1, 'rgba(239,68,68,0)');
          g.fillStyle = vg;
          g.fillRect(0, 0, 260, H);
        }

        // beginner hint
        if (gentle && time < 6 && cleared === 0) {
          g.globalAlpha = clamp(6 - time, 0, 1);
          g.font = api.font(24, 800);
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillStyle = 'rgba(15,23,42,0.55)';
          rrect(g, W / 2 - 230, 150, 460, 46, 23); g.fill();
          g.fillStyle = '#fff';
          g.fillText('Gõ chữ trên tấm biển để cáo nhảy lên!', W / 2, 174);
          g.globalAlpha = 1;
        }
      }

      refreshTarget();

      return {
        onKey: onKey,
        update: update,
        render: render,
        destroy: function () { critters.length = 0; coins.length = 0; dust.length = 0; }
      };
    }
  });
})();
