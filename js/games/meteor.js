/* KeyQuest mini-game: Mưa Thiên Thạch (meteor city defense — pixel-art edition) */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------- CC0 pixel-art sprite loader & file://-safe flash tint ----------
  var SPRITE_BASE = 'assets/meteor/';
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
    'bg_sky', 'buildings_atlas', 'ground_tile',
    'turret_base', 'turret_cannon', 'meteors', 'flame_tail', 'fx_sheet'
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
      var explosions = []; // pixel-art animated explosion sprites
      var t = 0;

      // turret
      var TX = W / 2, TY = GROUND - 30;
      var turret = { ang: -Math.PI / 2, recoil: 0, glow: 0 };

      // ---- background (precomputed pixel stars) ----------------------------
      var stars = [];
      for (var i = 0; i < 95; i++) {
        stars.push({
          x: Math.floor(Math.random() * (W / 3)) * 3,
          y: Math.floor(Math.random() * ((H * 0.64) / 3)) * 3,
          big: Math.random() < 0.16,
          ph: Math.random() * TAU,
          sp: api.rand(1.2, 3.6),
          col: Math.random() < 0.2 ? '#bae6fd' : (Math.random() < 0.15 ? '#fde68a' : '#ffffff')
        });
      }

      // foreground buildings (leave room for the turret bunker in the middle)
      var buildings = [];
      (function () {
        var x = 8;
        var palette = ['#1e1b4b', '#231a4f', '#1a1f45', '#2a1d52', '#1b1840'];
        var idx = 0;
        while (x < W - 24) {
          var cols = api.pick([2, 3, 3, 4]);
          var w = cols * 24; // clean multiple of 24px pixel window tile
          if (x + w > TX - 66 && x < TX + 66) { x = TX + 68; continue; }
          if (x + w > W - 8) {
            cols = Math.floor((W - 8 - x) / 24);
            if (cols < 2) break;
            w = cols * 24;
          }
          var rows = Math.floor(api.rand(4, 8)); // 96..168 px tall
          var h = rows * 24;
          var b = {
            x: x, w: w, h: h, h0: h, cols: cols, rows: rows,
            hp: 3, shake: 0, fire: 0,
            style: idx % 3,
            color: api.pick(palette),
            roof: idx % 3,
            propCol: Math.floor(Math.random() * cols),
            windows: [], cracks: []
          };
          for (var r = 0; r < rows; r++) {
            for (var c = 0; c < cols; c++) {
              b.windows.push({
                row: r, col: c,
                dy: r * 24 + 12,
                lit: Math.random() < 0.56,
                warm: Math.random() < 0.68,
                ph: Math.random() * TAU
              });
            }
          }
          buildings.push(b);
          idx++;
          x += w + api.pick([6, 8, 12]);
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

      // ---- particles & explosions ------------------------------------------
      function addPart(x, y, vx, vy, life, size, color, grav, add) {
        if (parts.length > 420) parts.shift();
        parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, grav: grav || 0, add: !!add });
      }

      function addExplosion(x, y, scale) {
        if (explosions.length > 16) explosions.shift();
        explosions.push({ x: x, y: y, life: 0.36, max: 0.36, scale: scale || 3 });
      }

      // ---- meteors ---------------------------------------------------------
      function spawnMeteor() {
        var token = api.nextToken();
        var r = clamp(16 + token.length * 1.6, 18, 30);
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
          rot: Math.random() * TAU, vr: api.rand(-1.2, 1.2),
          variant: Math.floor(Math.random() * 3),
          hitT: 0, born: t, wob: 0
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
        var len = 38 - turret.recoil * 8;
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
        for (var i = 0; i < 8; i++) {
          var a = Math.atan2(TY - m.y, TX - m.x) + api.rand(-0.9, 0.9);
          var s = api.rand(60, 200);
          addPart(m.x, m.y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.2, 0.42), api.pick([3, 4]), '#a5f3fc', 0, true);
        }
      }

      function explodeMeteor(m) {
        api.sfx('explode');
        api.fx.shake(6);
        api.fx.burst(m.x, m.y, '#fb923c', 18);
        api.fx.text(m.x, m.y - m.r - 10, '+' + m.token.length * 10, '#fde047');
        addExplosion(m.x, m.y, m.r > 24 ? 3 : 2.5);
        rings.push({ x: m.x, y: m.y, r: m.r, life: 0.45, max: 0.45, col: '253,224,71' });
        for (var i = 0; i < 20; i++) {
          var a = Math.random() * TAU, s = api.rand(80, 300);
          addPart(m.x, m.y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.35, 0.8), api.pick([3, 4, 6]),
            api.pick(['#fde047', '#fb923c', '#f97316', '#fff7ed']), 120, true);
        }
        for (var k = 0; k < 10; k++) {
          var a2 = Math.random() * TAU, s2 = api.rand(60, 220);
          addPart(m.x, m.y, Math.cos(a2) * s2, Math.sin(a2) * s2 - 60, api.rand(0.7, 1.2), api.pick([4, 6]),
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
        addExplosion(m.x, y - 10, 3.5);
        rings.push({ x: m.x, y: y, r: 10, life: 0.55, max: 0.55, col: '248,113,113' });
        for (var i = 0; i < 24; i++) {
          var a = -Math.PI * Math.random(), s = api.rand(80, 290);
          addPart(m.x, y, Math.cos(a) * s, Math.sin(a) * s, api.rand(0.45, 1.0), api.pick([3, 4, 6]),
            api.pick(['#ef4444', '#f97316', '#fde047', '#78716c']), 500, i % 3 !== 0);
        }
        if (b) {
          b.hp = Math.max(0, b.hp - 1);
          b.shake = 0.5;
          b.fire = Math.min(3, b.fire + 1);
          var newH = Math.max(32, Math.round((b.h * 0.78) / 4) * 4);
          b.h = newH;
          b.windows = b.windows.filter(function (w) { return w.dy > b.h0 - newH + 6; });
          for (var w = 0; w < b.windows.length; w++) if (Math.random() < 0.35) b.windows[w].lit = false;
          b.cracks.push({ x: api.rand(0.2, 0.8), len: api.rand(0.25, 0.6), seed: Math.random() });
        }
        removeMeteor(m);
        api.damage();
      }

      // ---- input -----------------------------------------------------------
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
          if (meteors.length < cap && spawnTimer <= 0) {
            spawnMeteor();
            spawnTimer = spawnGap * api.rand(0.8, 1.2);
          }
          if (meteors.length === 0 && spawnTimer > 1.2) spawnTimer = 1.2;
        }

        for (var i = meteors.length - 1; i >= 0; i--) {
          var m = meteors[i];
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          m.rot += m.vr * dt;
          if (m.hitT > 0) m.hitT -= dt;
          m.wob = Math.max(0, m.wob - dt * 4);
          // pixel ember sparks trailing behind meteor
          if (m.y > -m.r && Math.random() < dt * 28) {
            addPart(m.x + api.rand(-m.r, m.r) * 0.45, m.y + api.rand(-m.r, m.r) * 0.45,
              -m.vx * 0.55 + api.rand(-24, 24), -m.vy * 0.75 - api.rand(12, 48),
              api.rand(0.28, 0.58), api.pick([3, 4]),
              api.pick(['#fde047', '#fb923c', '#f97316', '#ef4444']), -20, true);
          }
          if (m.y + m.r * 0.6 >= groundAt(m.x)) impact(m);
        }

        // turret aim
        var aimAt = locked || mostDangerous();
        var want = aimAt ? Math.atan2(aimAt.y - TY, aimAt.x - TX) : -Math.PI / 2 + Math.sin(t * 0.8) * 0.4;
        want = clamp(want, -Math.PI + 0.14, -0.14);
        turret.ang += (want - turret.ang) * Math.min(1, dt * 10);
        turret.recoil = Math.max(0, turret.recoil - dt * 7);
        turret.glow = Math.max(0, turret.glow - dt * 4);

        for (var bI = beams.length - 1; bI >= 0; bI--) {
          beams[bI].life -= dt;
          if (beams[bI].life <= 0) beams.splice(bI, 1);
        }
        for (var ex = explosions.length - 1; ex >= 0; ex--) {
          explosions[ex].life -= dt;
          if (explosions[ex].life <= 0) explosions.splice(ex, 1);
        }
        for (var r = rings.length - 1; r >= 0; r--) {
          var rg = rings[r];
          rg.life -= dt;
          rg.r += dt * 240;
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

        for (var bb = 0; bb < buildings.length; bb++) {
          var B = buildings[bb];
          if (B.shake > 0) B.shake -= dt;
          if (B.fire > 0 && Math.random() < dt * 4 * B.fire) {
            var fx = B.x + api.rand(0.18, 0.82) * B.w, fy = GROUND - B.h;
            addPart(fx, fy, api.rand(-8, 8), api.rand(-42, -22), api.rand(0.45, 0.85), api.pick([3, 4]), api.pick(['#f97316', '#fde047']), -30, true);
          }
        }

        refreshTarget();
      }

      // ---- render ----------------------------------------------------------
      function drawSky(g) {
        if (!drawSprite(g, 'bg_sky', 0, 0, 320, 180, 0, 0, W, H, null)) {
          g.fillStyle = '#180c34';
          g.fillRect(0, 0, W, H);
        }

        // Crisp twinkling pixel stars snapped to 3px grid
        for (var s = 0; s < stars.length; s++) {
          var st = stars[s];
          var wave = 0.5 + 0.5 * Math.sin(t * st.sp + st.ph);
          if (wave < 0.25) continue;
          g.globalAlpha = wave > 0.72 ? 0.95 : 0.45;
          g.fillStyle = st.col;
          g.fillRect(st.x, st.y, 3, 3);
          if (st.big && wave > 0.65) {
            g.globalAlpha = 0.4;
            g.fillRect(st.x - 3, st.y, 9, 3);
            g.fillRect(st.x, st.y - 3, 3, 9);
          }
        }
        g.globalAlpha = 1;
      }

      function drawBuildings(g) {
        var hasAtlas = SPRITES.buildings_atlas && SPRITES.buildings_atlas.ready;
        var tileSz = 24; // 16px source drawn cleanly at 24px (1.5x) or snapped crisp

        for (var i = 0; i < buildings.length; i++) {
          var b = buildings[i];
          var sx = b.shake > 0 ? Math.round(Math.sin(t * 90) * b.shake * 6) : 0;
          var bx = Math.round(b.x + sx);
          var top = Math.round(GROUND - b.h);
          var rowY = b.style * 16;

          g.save();
          if (hasAtlas) {
            // Clip building body cleanly to [bx, top, b.w, b.h] so damaged height shrinks cleanly
            g.save();
            g.beginPath();
            g.rect(bx, top, b.w, b.h);
            g.clip();

            var visRows = Math.ceil(b.h / tileSz) + 1;
            var dropPx = b.h0 - b.h;
            for (var r = 0; r < visRows; r++) {
              var ty = GROUND - (r + 1) * tileSz;
              var origRow = b.rows - 1 - r;
              for (var c = 0; c < b.cols; c++) {
                var tx = bx + c * tileSz;
                var win = null;
                if (origRow >= 0) {
                  for (var wi = 0; wi < b.windows.length; wi++) {
                    if (b.windows[wi].row === origRow && b.windows[wi].col === c) {
                      win = b.windows[wi];
                      break;
                    }
                  }
                }
                var colIdx = 0;
                if (win && win.lit) {
                  var fl = Math.sin(t * 1.4 + win.ph);
                  if (fl > -0.82) colIdx = win.warm ? 1 : 2;
                }
                drawSprite(g, 'buildings_atlas', colIdx * 16, rowY, 16, 16, tx, ty, tileSz, tileSz, null);
              }
            }
            // Subtle pixel left-edge rim highlight & dark outer outline
            g.fillStyle = 'rgba(244,114,182,0.22)';
            g.fillRect(bx, top, 2, b.h);
            g.restore();

            // Crisp dark 2px vertical border framing the tower
            g.fillStyle = '#0c0818';
            g.fillRect(bx - 2, top, 2, b.h);
            g.fillRect(bx + b.w, top, 2, b.h);

            // Roof cap tiles (intact cornice vs jagged shattered rubble)
            var roofCol = b.hp === 3 ? 3 : 4;
            for (var rc = 0; rc < b.cols; rc++) {
              drawSprite(g, 'buildings_atlas', roofCol * 16, rowY, 16, 16, bx + rc * tileSz, top - 16, tileSz, 20, null);
            }

            // Rooftop prop when intact (beacon / radar / vent)
            if (b.hp === 3) {
              var px = bx + b.propCol * tileSz;
              drawSprite(g, 'buildings_atlas', 5 * 16, rowY, 16, 16, px, top - 34, 24, 24, null);
              if (b.style === 0 && Math.sin(t * 3.2 + i) > 0.1) {
                // Blinking red pixel beacon glow
                g.fillStyle = 'rgba(248,113,113,0.45)';
                g.fillRect(px + 4, top - 32, 16, 12);
                g.fillStyle = '#fef08a';
                g.fillRect(px + 10, top - 28, 4, 4);
              }
            }
          } else {
            // Fallback while sprites decode
            g.fillStyle = b.color;
            g.fillRect(bx, top, b.w, b.h);
          }

          // Pixel cracks on damaged buildings
          if (b.cracks.length) {
            g.fillStyle = '#090612';
            for (var ci = 0; ci < b.cracks.length; ci++) {
              var cr = b.cracks[ci];
              var cx = Math.round(bx + cr.x * b.w);
              var cy = top + 4;
              var steps = 6;
              for (var s = 0; s < steps; s++) {
                var dx = (((s * 37 + Math.floor(cr.seed * 100)) % 9) - 4) * 2;
                var segH = Math.max(4, Math.round((b.h * cr.len) / steps));
                g.fillRect(cx, cy, 3, segH);
                cx += dx;
                cy += segH - 2;
              }
            }
          }

          // Animated pixel-art flames & smoke on burning buildings
          if (b.fire > 0) {
            var fFrame = Math.floor(t * 9 + i) % 2;
            var flames = Math.min(b.fire, b.cols);
            for (var fi = 0; fi < flames; fi++) {
              var fx = bx + Math.round(((fi + 0.5) / flames) * b.w) - 16;
              var fy = top - 26;
              drawSprite(g, 'fx_sheet', (5 + fFrame) * 32, 0, 32, 32, fx, fy, 32, 32, null);
              // Rising pixel smoke puff
              var smkY = top - 34 - ((Math.floor(t * 24 + fi * 19 + i * 11)) % 28);
              g.globalAlpha = 0.42;
              drawSprite(g, 'fx_sheet', 7 * 32, 0, 32, 32, fx + 2, smkY, 26, 26, null);
              g.globalAlpha = 1;
            }
          }
          g.restore();
        }

        // Pixel-art fortified ground deck along GROUND
        if (SPRITES.ground_tile && SPRITES.ground_tile.ready) {
          for (var gx = 0; gx < W; gx += 64) {
            drawSprite(g, 'ground_tile', 0, 0, 32, 16, gx, GROUND - 2, 64, 24, null);
          }
        } else {
          g.fillStyle = '#1a1033';
          g.fillRect(0, GROUND, W, H - GROUND);
        }
      }

      function drawTurret(g) {
        var baseFrame = Math.floor(t * 3.5) % 2;
        var fireFrame = turret.glow > 0.25 ? 1 : 0;
        var rec = Math.round(turret.recoil * 8);

        // 1. Rotating heavy plasma railgun barrel (drawn pivoted at TX, TY)
        g.save();
        g.translate(Math.round(TX), Math.round(TY));
        g.rotate(turret.ang);
        // Pivot in 40x24 sprite is at (10, 12); drawn at 2x = 80x48 so pivot is at (20, 24)
        var drawnBarrel = drawSprite(g, 'turret_cannon', fireFrame * 40, 0, 40, 24, -20 - rec, -24, 80, 48, null);
        if (!drawnBarrel) {
          g.fillStyle = '#94a3b8';
          g.fillRect(4 - rec, -5, 34, 10);
        }
        g.restore();

        // 2. Fortified bunker base & cyan energy dome (64x32 drawn at 2x = 128x64)
        var bx = Math.round(TX - 64);
        var by = Math.round(GROUND - 58);
        var drawnBase = drawSprite(g, 'turret_base', baseFrame * 64, 0, 64, 32, bx, by, 128, 64, null);
        if (!drawnBase) {
          g.fillStyle = '#334155';
          g.fillRect(TX - 44, GROUND - 22, 88, 22);
        }

        // Subtle pixel pulse glow when firing
        if (turret.glow > 0.1) {
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = turret.glow * 0.45;
          g.fillStyle = '#22d3ee';
          g.fillRect(Math.round(TX - 10), Math.round(TY - 14), 20, 14);
          g.restore();
        }
      }

      function drawMeteor(g, m) {
        var heading = Math.atan2(m.vy, m.vx);
        var scale = m.r >= 26 ? 3 : 2;
        var drawSz = 32 * scale; // 64px or 96px crisp integer scale
        var animFrame = Math.floor(t * 10 + m.born * 7) % 2;

        g.save();
        g.translate(Math.round(m.x), Math.round(m.y));

        // 1. Pixel-art roaring comet flame plume behind meteor
        g.save();
        g.rotate(heading + Math.PI);
        var tailW = Math.round(64 * (scale * 0.95));
        var tailH = Math.round(24 * (scale * 0.95));
        if (!drawSprite(g, 'flame_tail', animFrame * 64, 0, 64, 24, 4, -Math.round(tailH / 2), tailW, tailH, null)) {
          g.fillStyle = '#f97316';
          g.fillRect(0, -10, 60, 20);
        }
        g.restore();

        // 2. Pixel-art meteor boulder sprite with wobble & hit flash
        var sc = 1 + m.wob * 0.12;
        g.save();
        g.scale(sc, 2 - sc);
        // Step rotation slightly to preserve crisp retro feel while spinning
        g.rotate(m.rot);
        var spriteIdx = (m.variant % 3) * 2 + animFrame;
        var flash = m.hitT > 0 ? '#cffafe' : null;
        if (!drawSprite(g, 'meteors', spriteIdx * 32, 0, 32, 32, -Math.round(drawSz / 2), -Math.round(drawSz / 2), drawSz, drawSz, flash)) {
          g.fillStyle = flash ? '#cffafe' : '#78716c';
          g.beginPath(); g.arc(0, 0, m.r, 0, TAU); g.fill();
        }
        g.restore();

        // 3. Crisp pixel-art cyan lock-on reticle brackets when locked
        if (m === locked) {
          var retPulse = Math.round(Math.sin(t * 10) * 3);
          var retSz = drawSz + 18 + retPulse * 2;
          drawSprite(g, 'fx_sheet', 8 * 32, 0, 32, 32, -Math.round(retSz / 2), -Math.round(retSz / 2), retSz, retSz, null);
        }
        g.restore();

        // Keep readable token label pill above meteor
        var ly = Math.max(22, Math.round(m.y - drawSz * 0.48 - 20));
        api.drawToken(g, m.token, Math.round(m.x), ly, { typed: m.typed, size: 24, active: m === locked });
      }

      function drawBeams(g) {
        if (!beams.length) return;
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (var i = 0; i < beams.length; i++) {
          var b = beams[i];
          var a = b.life / b.max;
          // Outer cyan plasma beam
          g.strokeStyle = 'rgba(34,211,238,' + (a * 0.65).toFixed(3) + ')';
          g.lineWidth = Math.max(4, Math.round((10 * a + 2) / 2) * 2);
          g.beginPath(); g.moveTo(b.x1, b.y1); g.lineTo(b.x2, b.y2); g.stroke();
          // Crisp bright white-cyan inner laser core
          g.strokeStyle = 'rgba(240,253,255,' + a.toFixed(3) + ')';
          g.lineWidth = Math.max(2, Math.round(3 * a + 1));
          g.beginPath(); g.moveTo(b.x1, b.y1); g.lineTo(b.x2, b.y2); g.stroke();
          // Pixel-art star impact spark at hit point
          var spSz = Math.round((24 + 16 * a) / 2) * 2;
          drawSprite(g, 'fx_sheet', 0, 0, 32, 32, Math.round(b.x2 - spSz / 2), Math.round(b.y2 - spSz / 2), spSz, spSz, '#a5f3fc');
        }
        g.restore();
      }

      function drawExplosions(g) {
        for (var i = 0; i < explosions.length; i++) {
          var ex = explosions[i];
          var prog = 1 - ex.life / ex.max;
          var frame = clamp(Math.floor(prog * 5), 0, 4);
          var sz = Math.round(32 * ex.scale);
          drawSprite(g, 'fx_sheet', frame * 32, 0, 32, 32, Math.round(ex.x - sz / 2), Math.round(ex.y - sz / 2), sz, sz, null);
        }
      }

      function drawParts(g, additive) {
        g.globalCompositeOperation = additive ? 'lighter' : 'source-over';
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          if (p.add !== additive) continue;
          var a = p.life / p.max;
          g.globalAlpha = a;
          g.fillStyle = p.color;
          var s = Math.max(2, Math.round((p.size * (additive ? 0.6 + a * 0.5 : 1)) / 2) * 2);
          var px = Math.round((p.x - s / 2) / 2) * 2;
          var py = Math.round((p.y - s / 2) / 2) * 2;
          g.fillRect(px, py, s, s);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }

      function drawRings(g) {
        for (var i = 0; i < rings.length; i++) {
          var r = rings[i];
          var a = r.life / r.max;
          g.strokeStyle = 'rgba(' + r.col + ',' + (a * 0.85).toFixed(3) + ')';
          g.lineWidth = Math.max(2, Math.round(4 * a + 1));
          // Stepped octagonal pixel shockwave ring
          g.beginPath();
          var segs = 12;
          for (var k = 0; k <= segs; k++) {
            var ang = (k / segs) * TAU;
            var rx = Math.round(r.x + Math.cos(ang) * r.r);
            var ry = Math.round(r.y + Math.sin(ang) * r.r);
            if (k === 0) g.moveTo(rx, ry); else g.lineTo(rx, ry);
          }
          g.stroke();
        }
      }

      function render(g) {
        g.imageSmoothingEnabled = false;
        drawSky(g);
        drawParts(g, false);
        drawBuildings(g);
        drawTurret(g);
        drawParts(g, true);
        for (var i = 0; i < meteors.length; i++) if (meteors[i] !== locked) drawMeteor(g, meteors[i]);
        if (locked) drawMeteor(g, locked);
        drawBeams(g);
        drawExplosions(g);
        drawRings(g);
      }

      api.progress(0, goal);
      api.setTarget(null);

      return {
        onKey: onKey,
        update: update,
        render: render,
        destroy: function () { meteors.length = 0; parts.length = 0; beams.length = 0; rings.length = 0; explosions.length = 0; }
      };
    }
  });
})();
