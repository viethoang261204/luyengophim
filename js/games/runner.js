/* KeyQuest mini-game: Đồi Phiêu Lưu (runner)
 * A little fox adventurer runs across sunny hills. Critters carrying word-signs
 * walk toward it; typing a critter's word makes the fox leap and stomp it.
 * Pixel-art sprites: Sunny Land (CC0) & Kenney Pixel Platformer (CC0) — see assets/runner/CREDITS.md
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

  // ---------- CC0 pixel-art sprite loader & file://-safe flash tint ----------
  var SPRITE_BASE = 'assets/runner/';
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
    'fox', 'critter_shell', 'critter_slime', 'critter_beetle', 'stomp_puff',
    'bg_sky', 'bg_hills', 'bg_hills_far', 'ground',
    'tree', 'bush', 'house', 'decor', 'blocks', 'coin'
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

  var KINDS = {
    shell:  { w: 66, h: 52, color: '#22c55e', label: 56, sprite: 'critter_shell',  fw: 35, fh: 32, scale: 3, yOff: 2 },
    slime:  { w: 68, h: 48, color: '#818cf8', label: 52, sprite: 'critter_slime',  fw: 36, fh: 28, scale: 3, yOff: 2 },
    beetle: { w: 58, h: 48, color: '#f43f5e', label: 52, sprite: 'critter_beetle', fw: 24, fh: 24, scale: 3, yOff: 2 }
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
            dustTimer = 0.13;
            dust.push({ x: fox.x - 18, y: GY - 3, r: api.rand(3, 6), t: 0 });
          }
        } else {
          fox.t += dt / fox.dur;
          var k = Math.min(1, fox.t);
          if (fox.mode === 'leap') {
            var c2 = fox.target;
            var landY = c2.h * 0.8;
            fox.x = lerp(fox.fx, c2.x - 4, k);
            fox.y = lerp(fox.fy, landY, k) + fox.arc * 4 * k * (1 - k);
            fox.rot = Math.sin(k * Math.PI) * 0.16;
            if (fox.t >= 1) {
              stomp(c2);
              if (fox.jobs.length) startLeap(fox.jobs.shift());
              else startReturn();
            }
          } else if (fox.mode === 'return') {
            fox.x = lerp(fox.fx, HOME, k);
            fox.y = lerp(fox.fy, 0, k) + fox.arc * 4 * k * (1 - k);
            fox.rot = fox.spin ? -k * Math.PI * 2 : -Math.sin(k * Math.PI) * 0.15;
            if (fox.t >= 1) {
              fox.mode = 'run'; fox.x = HOME; fox.y = 0; fox.rot = 0;
              fox.squash = 0.45;
              for (var d = 0; d < 4; d++) dust.push({ x: HOME + api.rand(-18, 18), y: GY - 3, r: api.rand(4, 8), t: 0 });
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
          du.t += dt; du.x -= scrollSpeed * dt; du.y -= 14 * dt; du.r += 8 * dt;
          if (du.t > 0.45) dust.splice(i, 1);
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

      // ---------- drawing: pixel-art background ----------
      function drawSky(g) {
        var rec = SPRITES.bg_sky;
        if (rec && rec.ready && rec.img.naturalWidth) {
          g.imageSmoothingEnabled = false;
          var tw = rec.img.naturalWidth * 2;  // 768
          var th = rec.img.naturalHeight * 2; // 480
          var off = mod(scroll * 0.05 + time * 4, tw);
          for (var x = -off; x < W; x += tw) {
            g.drawImage(rec.img, Math.round(x), -10, tw, th);
          }
          return;
        }
        if (!skyGrad || skyCtx !== g) {
          skyCtx = g;
          skyGrad = g.createLinearGradient(0, 0, 0, GY);
          skyGrad.addColorStop(0, '#5ce6ff');
          skyGrad.addColorStop(0.6, '#b8f3ff');
          skyGrad.addColorStop(1, '#34b4f0');
        }
        g.fillStyle = skyGrad;
        g.fillRect(0, 0, W, GY + 2);
      }

      function drawParallaxHills(g, key, speedFactor, scale, baseY) {
        var rec = SPRITES[key];
        if (!rec || !rec.ready || !rec.img.naturalWidth) return;
        g.imageSmoothingEnabled = false;
        var tw = rec.img.naturalWidth * scale;
        var th = rec.img.naturalHeight * scale;
        var off = mod(scroll * speedFactor, tw);
        for (var x = -off; x < W; x += tw) {
          g.drawImage(rec.img, Math.round(x), Math.round(baseY), tw, th);
        }
      }

      function drawScenery(g) {
        // Midground trees (with occasional flips), cozy cottages, and bushes scrolling behind the path
        var TW = 260, off = scroll * 0.56;
        var i0 = Math.floor(off / TW) - 1, i1 = i0 + Math.ceil(W / TW) + 2;
        for (var i = i0; i <= i1; i++) {
          var h = hash(i * 2.31 + 17.7);
          var x = i * TW - off + (hash(i * 4.7 + 50) - 0.5) * 90;
          if (h < 0.36) {
            var tr = SPRITES.tree;
            if (tr && tr.ready) {
              var tw = tr.img.naturalWidth * 2, th = tr.img.naturalHeight * 2;
              var flip = hash(i * 9.3) > 0.5;
              g.save();
              g.imageSmoothingEnabled = false;
              if (flip) {
                g.translate(Math.round(x), 0);
                g.scale(-1, 1);
                g.drawImage(tr.img, -Math.round(tw / 2), GY - th + 6, tw, th);
              } else {
                g.drawImage(tr.img, Math.round(x - tw / 2), GY - th + 6, tw, th);
              }
              g.restore();
            }
          } else if (h < 0.58) {
            var hs = SPRITES.house;
            if (hs && hs.ready) {
              var hw = hs.img.naturalWidth * 2, hh = hs.img.naturalHeight * 2;
              drawWhole(g, 'house', x - hw / 2, GY - hh + 6, 2);
            }
          } else if (h < 0.88) {
            var bu = SPRITES.bush;
            if (bu && bu.ready) {
              var bw = bu.img.naturalWidth * 2, bh = bu.img.naturalHeight * 2;
              drawWhole(g, 'bush', x - bw / 2, GY - bh + 4, 2);
            }
          }
        }
      }

      function drawBlocks(g) {
        var TW = 440, off = scroll;
        var i0 = Math.floor(off / TW) - 1, i1 = i0 + Math.ceil(W / TW) + 2;
        var shimmer = Math.floor(time * 3) % 2;
        var coinFrame = Math.floor(time * 8) % 4;
        for (var i = i0; i <= i1; i++) {
          if (hash(i * 3.1) > 0.62) continue;
          var n = 1 + ((hash(i + 7) * 3) | 0);
          var bx = i * TW - off + 120;
          var by = GY - 210 - hash(i + 13) * 44;
          for (var j = 0; j < n; j++) {
            var x = Math.round(bx + j * 38);
            var y = Math.round(by + Math.sin(time * 2 + i + j * 0.6) * 3);
            var isQ = n === 1 || j === ((n / 2) | 0);
            // crisp pixel drop shadow
            g.fillStyle = 'rgba(26,18,40,0.22)';
            g.fillRect(x + 4, y + 4, 36, 36);
            if (!drawFrame(g, 'blocks', isQ ? shimmer : 2, 18, 18, x, y, 36, 36, null)) {
              g.fillStyle = isQ ? '#facc15' : '#c25934';
              g.fillRect(x, y, 36, 36);
            }
            if (isQ) {
              var cy = Math.round(y - 36 + Math.sin(time * 4 + i) * 4);
              drawFrame(g, 'coin', coinFrame, 18, 18, x, cy, 36, 36, null);
            }
          }
        }
      }

      function drawGround(g) {
        var rec = SPRITES.ground;
        if (rec && rec.ready && rec.img.naturalWidth) {
          g.imageSmoothingEnabled = false;
          var tw = rec.img.naturalWidth * 3;  // 288
          var th = rec.img.naturalHeight * 3; // 144
          var off = mod(scroll, tw);
          for (var x = -off; x < W; x += tw) {
            g.drawImage(rec.img, Math.round(x), GY - 4, tw, th);
          }
        } else {
          g.fillStyle = '#5c3c49';
          g.fillRect(0, GY, W, H - GY);
          g.fillStyle = '#56c242';
          g.fillRect(0, GY, W, 16);
        }

        // Foreground pixel decor along the grass rim (grass tufts, mushrooms, rocks, signposts)
        var DW = 132, doff = scroll;
        var d0 = Math.floor(doff / DW) - 1, d1 = d0 + Math.ceil(W / DW) + 2;
        for (var i = d0; i <= d1; i++) {
          var h = hash(i * 5.9 + 2.1);
          if (h > 0.72) continue;
          var slot = h < 0.28 ? 0 : h < 0.48 ? 1 : h < 0.6 ? 2 : h < 0.67 ? 3 : 4;
          var dx = i * DW - doff + hash(i + 91) * 50;
          drawFrame(g, 'decor', slot, 26, 22, dx - 26, GY - 42, 52, 44, null);
        }
      }

      // ---------- drawing: fox ----------
      function drawFox(g) {
        var air = fox.mode !== 'run';
        var hurtBlink = fox.hurt > 0 && Math.floor(fox.hurt * 20) % 2 === 0;
        var bx = fox.x - fox.kb * 34;

        // crisp pixel ground shadow
        var sh = clamp(1 - fox.y / 260, 0.3, 1);
        g.fillStyle = 'rgba(28,16,38,' + (0.28 * sh).toFixed(3) + ')';
        ellipse(g, Math.round(bx), GY + 3, 28 * sh, 6 * sh); g.fill();

        // select animation frame from 10-frame Sunny Land sheet
        // 0..5 run, 6 jump-up, 7 jump-down, 8..9 hurt
        var frame;
        if (fox.hurt > 0.25) {
          frame = 8 + (Math.floor(time * 12) % 2);
        } else if (air) {
          frame = fox.t < 0.5 ? 6 : 7;
        } else if (finished && fox.y > 4) {
          frame = 6;
        } else {
          frame = Math.floor(fox.anim * 0.9) % 6;
        }

        var fw = 33, fh = 32, sc = 3;
        var dw = fw * sc, dh = fh * sc; // 99 x 96

        g.save();
        g.translate(Math.round(bx), Math.round(GY - fox.y));
        if (hurtBlink) g.globalAlpha = 0.75;
        var sq = fox.squash;
        if (Math.abs(fox.rot) > 0.01 || fox.kb > 0.01) {
          g.translate(0, -34);
          g.rotate(fox.rot - fox.kb * 0.25);
          g.translate(0, 34);
        }
        if (Math.abs(sq) > 0.015) {
          g.scale(1 + sq * 0.22, 1 - sq * 0.22);
        }

        var flashCol = hurtBlink ? '#ffffff' : null;
        if (!drawFrame(g, 'fox', frame, fw, fh, -Math.round(dw / 2), -dh + 3, dw, dh, flashCol)) {
          g.fillStyle = flashCol || '#f76707';
          rrect(g, -22, -60, 44, 60, 8); g.fill();
        }
        g.restore();
      }

      // ---------- drawing: critters ----------
      function drawCritter(g, c) {
        var k = KINDS[c.kind];
        g.save();
        g.globalAlpha = c.alpha;
        g.translate(Math.round(c.x), GY);

        // ground shadow
        g.fillStyle = 'rgba(28,16,38,0.24)';
        ellipse(g, 0, 3, c.w * 0.45, 5); g.fill();

        // frame selection & lively motion per critter kind
        var frame = 0;
        var hopY = 0;
        if (c.kind === 'shell') {
          // Sunny Land Frog: playful hop cycle
          var cyc = mod(c.phase * 0.55, 4);
          if (c.state === 'squash') {
            frame = 0;
          } else if (cyc < 1.6) {
            frame = Math.floor(cyc * 1.25) % 2;
          } else if (cyc < 2.8) {
            frame = 2;
            hopY = Math.sin(((cyc - 1.6) / 1.2) * Math.PI) * 18;
          } else {
            frame = 3;
          }
        } else if (c.kind === 'slime') {
          // Sunny Land Opossum: smooth 6-frame scurry
          frame = c.state === 'squash' ? 0 : (Math.floor(c.phase * 1.1) % 6);
        } else {
          // Kenney Spiked Beetle: 2-frame walk, frame 2 squashed!
          frame = c.state === 'squash' ? 2 : (Math.floor(c.phase * 0.9) % 2);
        }

        var dw = k.fw * k.scale, dh = k.fh * k.scale;
        var flashCol = null;

        if (c.state === 'squash') {
          var sk = Math.min(1, c.st / 0.08);
          var sy = c.kind === 'beetle' ? lerp(1, 0.55, sk) : lerp(1, 0.28, sk);
          var sx = lerp(1, 1.38, sk);
          g.scale(sx, sy);
          if (c.st < 0.09) flashCol = '#ffffff';
        } else if (c.state === 'doomed') {
          g.translate(Math.round(Math.sin(time * 55) * 2), 0);
          if (Math.floor(time * 24) % 2 === 0) flashCol = '#fef08a';
        } else {
          g.translate(0, -Math.round(hopY));
        }

        if (!drawFrame(g, k.sprite, frame, k.fw, k.fh, -Math.round(dw / 2), -dh + k.yOff, dw, dh, flashCol)) {
          g.fillStyle = flashCol || c.color;
          rrect(g, -24, -44, 48, 44, 8); g.fill();
        }
        g.restore();

        // Sunny Land star-puff animation + pixel dizzy stars on stomp!
        if (c.state === 'squash') {
          g.save();
          g.globalAlpha = c.alpha;
          if (c.st < 0.42) {
            var pf = Math.min(5, Math.floor((c.st / 0.42) * 6));
            drawFrame(g, 'stomp_puff', pf, 40, 41, c.x - 40, GY - 78, 80, 82, null);
          }
          // pixel dizzy stars
          for (var s = 0; s < 3; s++) {
            var a = time * 6 + s * 2.1;
            var sx2 = Math.round(c.x + Math.cos(a) * 22);
            var sy2 = Math.round(GY - 24 + Math.sin(a) * 6);
            g.fillStyle = '#2d1b2e';
            g.fillRect(sx2 - 3, sy2 - 3, 7, 7);
            g.fillStyle = '#fde047';
            g.fillRect(sx2 - 2, sy2 - 2, 5, 5);
          }
          g.restore();
        }
      }

      function drawLabel(g, c) {
        if (c.state === 'squash') return;
        var top = GY - c.h;
        var ly = Math.round(top - 36 + Math.sin(time * 3 + c.labelBob) * 3);
        var px = Math.round(c.x + 4);
        // crisp pixel-art wooden sign pole with 1px dark outline
        var poleH = Math.max(8, Math.round(top + 8 - ly));
        g.fillStyle = '#2d1b2e';
        g.fillRect(px - 3, ly, 7, poleH);
        g.fillStyle = '#9c5a2b';
        g.fillRect(px - 2, ly, 5, poleH);
        g.fillStyle = '#d48c46';
        g.fillRect(px - 2, ly, 2, poleH);

        var danger = c.state === 'walk' && c.x - HOME < 210;
        var isLock = locked === c;
        var opts = {
          typed: c.state === 'doomed' ? c.token.length : c.typed,
          size: gentle ? 30 : 26,
          active: isLock
        };
        if (danger && !isLock) opts.bg = 'rgba(153,27,27,' + (0.86 + Math.sin(time * 10) * 0.1).toFixed(3) + ')';
        if (c.state === 'doomed') opts.bg = 'rgba(22,101,52,0.92)';
        api.drawToken(g, c.token, px, ly, opts);
      }

      function drawCoins(g) {
        for (var i = 0; i < coins.length; i++) {
          var c = coins[i];
          var cf = Math.floor(c.spin * 1.4) % 4;
          g.globalAlpha = clamp(1.6 - c.t * 1.5, 0, 1);
          if (!drawFrame(g, 'coin', cf, 18, 18, c.x - 18, c.y - 18, 36, 36, null)) {
            g.fillStyle = '#ffe066';
            g.fillRect(c.x - 6, c.y - 8, 12, 16);
          }
        }
        g.globalAlpha = 1;
      }

      function drawDust(g) {
        for (var i = 0; i < dust.length; i++) {
          var d = dust[i];
          var a = 0.72 * (1 - d.t / 0.45);
          var sz = Math.max(4, Math.round(d.r * 1.5 / 3) * 3);
          g.fillStyle = 'rgba(255,250,235,' + a.toFixed(3) + ')';
          g.fillRect(Math.round(d.x - sz / 2), Math.round(d.y - sz / 2), sz, sz);
        }
      }

      // ---------- render ----------
      function render(g) {
        drawSky(g);
        drawParallaxHills(g, 'bg_hills_far', 0.14, 2, GY - 235);
        drawParallaxHills(g, 'bg_hills',     0.28, 2, GY - 195);
        drawScenery(g);
        drawBlocks(g);
        drawGround(g);
        drawDust(g);

        for (var i = 0; i < critters.length; i++) drawCritter(g, critters[i]);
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
          g.fillStyle = 'rgba(15,23,42,0.72)';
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
