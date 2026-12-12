/* KeyQuest mini-game: Phi Đội Ngân Hà (space)
 * Vertical word-typing shooter. Enemy ships and asteroids descend toward the
 * player's ship carrying words. Every correct key turns the ship toward the
 * locked target and fires a bolt; finishing the word blows the enemy up.
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function wrap(v, span) { return ((v % span) + span) % span; }
  function angleLerp(a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return a + d * t;
  }

  // ---------- CC0 pixel-art sprite loader & file://-safe flash tint ----------
  var SPRITE_BASE = 'assets/space/';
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
    'player_ship', 'enemy_drone', 'enemy_fighter', 'enemy_elite',
    'asteroids', 'laser_bolts', 'explosion',
    'bg_space', 'bg_stars', 'planets', 'moon'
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

  function drawSpriteCell(g, key, col, row, fw, fh, dx, dy, dw, dh, flashCol) {
    var rec = SPRITES[key];
    if (!rec || !rec.ready || !rec.img.naturalWidth) return false;
    var sx = col * fw, sy = row * fh;
    if (sx + fw > rec.img.naturalWidth) sx = 0;
    if (sy + fh > rec.img.naturalHeight) sy = 0;
    g.imageSmoothingEnabled = false;
    if (flashCol) {
      var tc = getTintBuffer(fw, fh);
      if (tc) {
        tc.imageSmoothingEnabled = false;
        tc.globalCompositeOperation = 'source-over';
        tc.clearRect(0, 0, fw, fh);
        tc.drawImage(rec.img, sx, sy, fw, fh, 0, 0, fw, fh);
        tc.globalCompositeOperation = 'source-atop';
        tc.fillStyle = flashCol;
        tc.fillRect(0, 0, fw, fh);
        tc.globalCompositeOperation = 'source-over';
        g.drawImage(tintCanvas, 0, 0, fw, fh, dx, dy, dw, dh);
        return true;
      }
    }
    g.drawImage(rec.img, sx, sy, fw, fh, dx, dy, dw, dh);
    return true;
  }

  TT.registerGame({
    id: 'space',
    name: 'Phi Đội Ngân Hà',
    icon: '🚀',
    desc: 'Gõ chữ để phi thuyền bắn hạ phi đội địch trước khi chúng lao tới',

    create: function (api) {
      var W = api.W, H = api.H;
      var level = api.level || {};
      var goal = Math.max(1, level.goal | 0);
      var sp = clamp(+level.speed || 0, 0, 1);
      var gentle = sp < 0.2;

      // ---- difficulty tuning ----
      var maxActive = gentle ? 1 : Math.min(6, 2 + Math.floor(sp * 4.5));
      var fallSpeed = gentle ? 13 + sp * 30 : 20 + sp * 56;   // px / s
      var spawnGap = gentle ? 0.6 : lerp(3.0, 0.9, sp);
      var labelSize = gentle ? 28 : 21;

      var PX = W / 2, PY = H - 64;
      var HIT_Y = PY - 44;                 // enemies past this line hit the shield
      var SHIELD_R = 52;

      // ---- state ----
      var t = 0;
      var cleared = 0;
      var finished = false;
      var endTimer = -1;
      var spawnTimer = 1.0;
      var locked = null;
      var lastTarget;
      var pending = [];                    // tokens drawn from engine but not yet used
      var score = 0;

      var enemies = [];
      var bullets = [];
      var sparks = [];                     // small pixel sparks
      var debris = [];                     // explosion pixel chunks
      var waves = [];                      // shockwave rings
      var explosions = [];                 // multi-frame pixel sprite explosions
      var warp = 1;
      var bgScroll = 0;
      var starScroll = 0;

      var ship = { ang: 0, recoil: 0, muzzle: 0, shieldT: 0, shieldHitX: 0, shieldHitY: 0, bank: 0 };

      // ---- background (precomputed) ----
      var layers = [
        { n: 64, speed: 14, size: 2, alpha: 0.6, streak: 0 },
        { n: 38, speed: 48, size: 2, alpha: 0.8, streak: 0.045 },
        { n: 18, speed: 150, size: 3, alpha: 0.95, streak: 0.085 }
      ];
      var stars = [];
      var i;
      for (i = 0; i < layers.length; i++) {
        var arr = [];
        for (var j = 0; j < layers[i].n; j++) {
          arr.push({
            x: api.rand(0, W), y: api.rand(0, H), tw: api.rand(0, TAU),
            cross: i === 0 && Math.random() < 0.14,
            hue: Math.random() < 0.22 ? '#bae6fd' : Math.random() < 0.16 ? '#fde68a' : '#ffffff'
          });
        }
        stars.push(arr);
      }

      var planetIdx = (Math.random() * 4) | 0;
      var planet = null;
      var moon = { x: W * 0.16, y: H * 0.24, r: 28 };
      function newPlanet(first) {
        planetIdx = (planetIdx + 1 + ((Math.random() * 3) | 0)) % 4;
        planet = {
          x: api.pick([api.rand(120, 260), api.rand(W - 260, W - 120)]),
          y: first ? H * 0.30 : -150,
          r: 72,
          kind: planetIdx
        };
      }
      newPlanet(true);
      moon.x = planet.x < W / 2 ? api.rand(W - 220, W - 100) : api.rand(100, 220);

      var cache = null;
      function ensureCache(g) {
        if (cache) return;
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#040514');
        bg.addColorStop(0.55, '#0c1030');
        bg.addColorStop(1, '#1a0c36');
        var glow = g.createRadialGradient(0, 0, 0, 0, 0, 56);
        glow.addColorStop(0, 'rgba(56,189,248,0.42)');
        glow.addColorStop(1, 'rgba(56,189,248,0)');
        var eliteGlow = g.createRadialGradient(0, 0, 10, 0, 0, 68);
        eliteGlow.addColorStop(0, 'rgba(74,222,128,0.32)');
        eliteGlow.addColorStop(1, 'rgba(74,222,128,0)');
        var danger = g.createLinearGradient(0, HIT_Y - 30, 0, H);
        danger.addColorStop(0, 'rgba(244,63,94,0)');
        danger.addColorStop(1, 'rgba(244,63,94,0.12)');
        cache = { bg: bg, glow: glow, eliteGlow: eliteGlow, danger: danger };
      }

      // ================= helpers =================
      function takeToken() { return pending.length ? pending.shift() : api.nextToken(); }

      function aliveCount() {
        var n = 0;
        for (var k = 0; k < enemies.length; k++) if (!enemies[k].dead) n++;
        return n;
      }

      function targetable(e) { return !e.dead && e.y > -24; }

      function mostDangerous() {
        var best = null;
        for (var k = 0; k < enemies.length; k++) {
          var e = enemies[k];
          if (targetable(e) && (!best || e.y > best.y)) best = e;
        }
        return best;
      }

      function refreshTarget() {
        var ch = null;
        if (locked && !locked.dead) ch = locked.token.charAt(locked.typed);
        else {
          var d = mostDangerous();
          if (d) ch = d.token.charAt(0);
        }
        if (ch !== lastTarget) { lastTarget = ch; api.setTarget(ch); }
      }

      function pickX(width) {
        var best = PX, bestScore = -Infinity;
        for (var k = 0; k < 7; k++) {
          var x = api.rand(110 + width / 2, W - 110 - width / 2);
          var near = 9999;
          for (var m = 0; m < enemies.length; m++) {
            var e = enemies[m];
            if (e.y < 160) near = Math.min(near, Math.abs(e.x0 - x));
          }
          var score = near - Math.abs(x - PX) * 0.15;
          if (score > bestScore) { bestScore = score; best = x; }
        }
        return best;
      }

      function makeEnemy(kind, token, x0, y, motion) {
        var r = kind === 'elite' ? 42 : kind === 'rock' ? 25 : kind === 'drone' ? 22 : 24;
        var e = {
          kind: kind, token: token, typed: 0,
          variant: kind === 'rock' ? ((Math.random() * 3) | 0) : 0,
          x: x0, y: y, x0: x0, startY: y,
          vy: fallSpeed * (kind === 'elite' ? 0.62 : api.rand(0.9, 1.1)),
          amp: motion === 'sine' ? (gentle ? 30 : api.rand(40, 80)) : 0,
          freq: api.rand(0.8, 1.4),
          ph: api.rand(0, TAU),
          age: 0, r: r,
          rot: api.rand(0, TAU), rotV: kind === 'rock' ? api.rand(-1.2, 1.2) : 0,
          hitT: 0, dead: false, dieT: 0, flash: 0,
          worth: 1
        };
        enemies.push(e);
        return e;
      }

      function spawnWave() {
        var active = aliveCount();
        var remaining = goal - cleared - active;
        var room = Math.min(remaining, maxActive - active);
        if (room <= 0) return;

        // occasional elite with a longer word
        var hasElite = false;
        for (var k = 0; k < enemies.length; k++) if (enemies[k].kind === 'elite' && !enemies[k].dead) hasElite = true;
        if (sp > 0.6 && !hasElite && Math.random() < 0.2) {
          while (pending.length < 3) pending.push(api.nextToken());
          var li = 0;
          for (k = 1; k < pending.length; k++) if (pending[k].length > pending[li].length) li = k;
          var tok = pending.splice(li, 1)[0];
          makeEnemy('elite', tok, pickX(80), -50, 'sine').amp = 50;
          api.sfx('boss');
          return;
        }

        var size = 1;
        if (!gentle && sp > 0.3) size = Math.min(room, 1 + Math.floor(Math.random() * (sp > 0.6 ? 3 : 2)));
        var formation = api.pick(['line', 'column', 'vee']);
        var motion = gentle ? 'straight' : api.pick(['straight', 'sine', 'sine']);
        var kind = api.pick(['drone', 'fighter', 'fighter', 'rock']);
        var spread = 96;
        var cx = pickX(size > 1 && formation !== 'column' ? spread * (size - 1) : 0);
        for (var n = 0; n < size; n++) {
          var off = n - (size - 1) / 2;
          var x = cx, y = -40;
          if (formation === 'line') x = cx + off * spread;
          else if (formation === 'column') y = -40 - n * 80;
          else { x = cx + off * spread; y = -40 - Math.abs(off) * 60; }
          makeEnemy(kind, takeToken(), x, y, motion);
        }
      }

      function fire(e, isFinal) {
        var nx = PX + Math.sin(ship.ang) * 32, ny = PY - Math.cos(ship.ang) * 32;
        bullets.push({ x: nx, y: ny, px: nx, py: ny, vx: Math.sin(ship.ang) * 900, vy: -Math.cos(ship.ang) * 900, target: e, isFinal: isFinal, life: 1.5 });
        ship.recoil = 1;
        ship.muzzle = 1;
      }

      function addSparks(x, y, n, col, spd) {
        for (var k = 0; k < n; k++) {
          if (sparks.length > 160) sparks.shift();
          var a = api.rand(0, TAU), v = api.rand(spd * 0.4, spd);
          sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: api.rand(0.2, 0.45), max: 0.45, col: col });
        }
      }

      function explode(e, big) {
        var col = e.kind === 'elite' ? '#4ade80' : e.kind === 'rock' ? '#fdba74' : e.kind === 'drone' ? '#c084fc' : '#f87171';
        api.fx.burst(e.x, e.y, col, big ? 28 : 16);
        api.fx.burst(e.x, e.y, '#fde68a', big ? 14 : 8);
        api.fx.shake(big ? 12 : 6);
        api.sfx('explode');
        explosions.push({ x: e.x, y: e.y, t: 0, dur: big ? 0.55 : 0.42, scale: big ? 6 : 4 });
        if (big) {
          explosions.push({ x: e.x - 24, y: e.y - 16, t: -0.08, dur: 0.42, scale: 4 });
          explosions.push({ x: e.x + 22, y: e.y + 14, t: -0.14, dur: 0.42, scale: 4 });
        }
        waves.push({ x: e.x, y: e.y, life: 0.48, max: 0.48, r: e.r * (big ? 2.8 : 2.1) });
        addSparks(e.x, e.y, big ? 24 : 12, '#fff7ed', 400);
        var n = big ? 12 : 7;
        for (var k = 0; k < n; k++) {
          var a = api.rand(0, TAU), v = api.rand(60, 220);
          debris.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: big ? 6 : 4, life: api.rand(0.45, 0.85), max: 0.85, col: col });
        }
      }

      function destroyEnemy(e) {
        var idx = enemies.indexOf(e);
        if (idx !== -1) enemies.splice(idx, 1);
      }

      function completeEnemy(e) {
        e.dead = true;
        e.dieT = 0;
        cleared += e.worth;
        api.progress(Math.min(cleared, goal), goal);
        var pts = 10 * e.token.length * (e.kind === 'elite' ? 2 : 1);
        score += pts;
        api.fx.text(e.x, e.y - e.r - 10, '+' + pts, e.kind === 'elite' ? '#4ade80' : '#facc15');
        api.sfx('coin');
        if (locked === e) locked = null;
        if (cleared >= goal && endTimer < 0) endTimer = 1.8;
      }

      function shieldHit(e) {
        api.damage();
        api.sfx('hurt');
        api.fx.shake(12);
        api.fx.flash('rgba(56,189,248,0.25)');
        ship.shieldT = 1;
        var dx = e.x - PX, dy = e.y - PY, d = Math.sqrt(dx * dx + dy * dy) || 1;
        ship.shieldHitX = dx / d;
        ship.shieldHitY = dy / d;
        e.x = PX + ship.shieldHitX * SHIELD_R;
        e.y = PY + ship.shieldHitY * SHIELD_R;
        explode(e, false);
        if (locked === e) locked = null;
        e.dead = true;
        destroyEnemy(e);
      }

      // ================= update =================
      function update(dt) {
        t += dt;

        // --- spawning ---
        var active = aliveCount();
        if (active === 0) spawnTimer = Math.min(spawnTimer, 0.5);
        spawnTimer -= dt;
        if (spawnTimer <= 0 && endTimer < 0) {
          spawnWave();
          spawnTimer = spawnGap * api.rand(0.85, 1.2) * (active > 0 ? 1 : 0.6);
        }

        // --- enemies ---
        for (var k = enemies.length - 1; k >= 0; k--) {
          var e = enemies[k];
          e.age += dt;
          e.hitT = Math.max(0, e.hitT - dt);
          e.rot += e.rotV * dt;
          if (e.dead) {
            e.dieT += dt;
            e.y -= 20 * dt;
            if (e.dieT > 0.6) { explode(e, e.kind === 'elite'); destroyEnemy(e); }
            continue;
          }
          e.y += e.vy * dt;
          var p = clamp((e.y - e.startY) / (HIT_Y - e.startY), 0, 1);
          e.x = lerp(e.x0, PX, p * p * 0.9) + e.amp * Math.sin(e.age * e.freq + e.ph) * (1 - p * 0.7);
          var dx = e.x - PX, dy = e.y - PY;
          if (e.y > HIT_Y || dx * dx + dy * dy < (SHIELD_R + e.r * 0.6) * (SHIELD_R + e.r * 0.6)) shieldHit(e);
        }
        if (locked && locked.dead) locked = null;

        // --- ship ---
        var focus = locked || mostDangerous();
        var targetAng = 0;
        if (focus) targetAng = clamp(Math.atan2(focus.x - PX, PY - focus.y), -1.25, 1.25);
        if (!locked) targetAng *= 0.35;
        targetAng += Math.sin(t * 1.2) * 0.03;
        ship.ang = angleLerp(ship.ang, targetAng, Math.min(1, dt * (locked ? 18 : 4)));
        ship.recoil = Math.max(0, ship.recoil - dt * 8);
        ship.muzzle = Math.max(0, ship.muzzle - dt * 10);
        ship.shieldT = Math.max(0, ship.shieldT - dt * 1.4);

        // --- bullets ---
        for (k = bullets.length - 1; k >= 0; k--) {
          var b = bullets[k];
          b.life -= dt;
          b.px = b.x; b.py = b.y;
          var tg = b.target;
          if (tg && enemies.indexOf(tg) !== -1) {
            var bx = tg.x - b.x, by = tg.y - b.y;
            var d = Math.sqrt(bx * bx + by * by) || 1;
            var spd = 1250;
            b.vx += (bx / d * spd - b.vx) * Math.min(1, dt * 14);
            b.vy += (by / d * spd - b.vy) * Math.min(1, dt * 14);
            if (d < tg.r * 0.8 + 8) {
              tg.hitT = 0.14;
              if (!tg.dead) tg.y -= 4;
              addSparks(b.x, b.y, 6, '#7dd3fc', 260);
              if (b.isFinal) { explode(tg, tg.kind === 'elite'); destroyEnemy(tg); }
              bullets.splice(k, 1);
              continue;
            }
          }
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (b.life <= 0 || b.y < -30 || b.x < -30 || b.x > W + 30) bullets.splice(k, 1);
        }

        // --- particles & explosions ---
        for (k = explosions.length - 1; k >= 0; k--) {
          explosions[k].t += dt;
          if (explosions[k].t >= explosions[k].dur) explosions.splice(k, 1);
        }
        for (k = sparks.length - 1; k >= 0; k--) {
          var s = sparks[k];
          s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - dt * 3; s.vy *= 1 - dt * 3;
          if (s.life <= 0) sparks.splice(k, 1);
        }
        for (k = debris.length - 1; k >= 0; k--) {
          var db = debris[k];
          db.life -= dt; db.x += db.vx * dt; db.y += db.vy * dt;
          if (db.life <= 0) debris.splice(k, 1);
        }
        for (k = waves.length - 1; k >= 0; k--) { waves[k].life -= dt; if (waves[k].life <= 0) waves.splice(k, 1); }

        // --- background ---
        warp += ((endTimer >= 0 ? 5 : 1) - warp) * Math.min(1, dt * 2);
        bgScroll += 10 * warp * dt;
        starScroll += 24 * warp * dt;
        for (var l = 0; l < layers.length; l++) {
          var ly = layers[l], arr = stars[l];
          for (var m = 0; m < arr.length; m++) {
            var st = arr[m];
            st.y += ly.speed * warp * dt;
            if (st.y > H + 10) { st.y = -10; st.x = api.rand(0, W); }
          }
        }
        planet.y += 7 * warp * dt;
        if (planet.y - 120 > H) newPlanet(false);
        moon.y += 11 * warp * dt;
        if (moon.y - 48 > H) { moon.y = -48; moon.x = api.rand(60, W - 60); }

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
        if (locked && locked.dead) locked = null;

        if (locked) {
          if (locked.token.charAt(locked.typed) === ch) {
            locked.typed++;
            api.hit();
            aimAt(locked);
            var done = locked.typed >= locked.token.length;
            var e = locked;
            fire(e, done);
            if (done) completeEnemy(e);
          } else {
            api.miss();
          }
        } else {
          var best = null;
          for (var k = 0; k < enemies.length; k++) {
            var c = enemies[k];
            if (targetable(c) && c.token.charAt(0) === ch && (!best || c.y > best.y)) best = c;
          }
          if (best) {
            locked = best;
            best.typed = 1;
            api.hit();
            aimAt(best);
            var fin = best.typed >= best.token.length;
            fire(best, fin);
            if (fin) completeEnemy(best);
          } else {
            api.miss();
          }
        }
        refreshTarget();
      }

      // snap the ship toward the target so the bolt leaves in the right direction
      function aimAt(e) {
        var a = clamp(Math.atan2(e.x - PX, PY - e.y), -1.25, 1.25);
        ship.ang = angleLerp(ship.ang, a, 0.75);
      }

      // ================= pixel-art rendering =================
      function drawMirroredTile(g, img, sw, sh, scrollY) {
        // Seamless vertical loop using alternating upright + vertically-flipped tiles
        var span = H * 2;
        var off = Math.floor(wrap(scrollY, span));
        for (var idx = -1; idx <= 2; idx++) {
          var y0 = off - idx * H;
          if (y0 > H || y0 + H < 0) continue;
          if ((idx & 1) === 0) {
            g.drawImage(img, 0, 0, sw, sh, 0, y0, W, H);
          } else {
            g.save();
            g.translate(0, y0 + H);
            g.scale(1, -1);
            g.drawImage(img, 0, 0, sw, sh, 0, 0, W, H);
            g.restore();
          }
        }
      }

      function drawBackground(g) {
        g.imageSmoothingEnabled = false;
        // 1. Dithered deep-space nebula backdrop
        var bg = SPRITES.bg_space;
        if (bg && bg.ready && bg.img.naturalWidth) {
          drawMirroredTile(g, bg.img, 320, 180, bgScroll);
        } else {
          g.fillStyle = cache.bg;
          g.fillRect(0, 0, W, H);
        }

        // 2. Parallax pixel star clusters (Ansimuz bg_stars.png)
        var bs = SPRITES.bg_stars;
        if (bs && bs.ready && bs.img.naturalWidth) {
          var sy = Math.floor(wrap(starScroll, H));
          g.globalAlpha = 0.78;
          g.drawImage(bs.img, 0, 0, 320, 180, 0, sy - H, W, H);
          g.drawImage(bs.img, 0, 0, 320, 180, 0, sy, W, H);
          g.globalAlpha = 1;
        }

        // 3. Far twinkling pixel stars & tiny pixel cross-stars
        var arr = stars[0];
        for (var k = 0; k < arr.length; k++) {
          var st = arr[k];
          var tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + st.tw));
          var sx = Math.round(st.x), sy2 = Math.round(st.y);
          g.globalAlpha = tw;
          g.fillStyle = st.hue;
          if (st.cross && tw > 0.65) {
            g.fillRect(sx - 3, sy2, 7, 1);
            g.fillRect(sx, sy2 - 3, 1, 7);
            g.fillRect(sx - 1, sy2 - 1, 3, 3);
          } else {
            g.fillRect(sx, sy2, 2, 2);
          }
        }
        g.globalAlpha = 1;

        // 4. Pixel planet & pixel cratered moon
        drawPlanet(g);
        drawMoon(g);

        // 5. Mid & near pixel warp streaks
        for (var l = 1; l < layers.length; l++) {
          var ly = layers[l];
          arr = stars[l];
          g.fillStyle = l === 1 ? 'rgba(186,216,255,' + ly.alpha + ')' : 'rgba(240,249,255,' + ly.alpha + ')';
          var len = Math.max(3, Math.round(ly.speed * warp * ly.streak));
          var sz = ly.size;
          for (k = 0; k < arr.length; k++) {
            g.fillRect(Math.round(arr[k].x), Math.round(arr[k].y - len), sz, len);
          }
        }
      }

      function drawPlanet(g) {
        var p = planet;
        var dw = 96 * 2, dh = 96 * 2;
        if (!drawSpriteCell(g, 'planets', p.kind, 0, 96, 96, Math.round(p.x - dw / 2), Math.round(p.y - dh / 2), dw, dh, null)) {
          g.fillStyle = '#334155';
          g.beginPath(); g.arc(p.x, p.y, 56, 0, TAU); g.fill();
        }
      }

      function drawMoon(g) {
        var dw = 32 * 2, dh = 32 * 2;
        if (!drawSpriteCell(g, 'moon', 0, 0, 32, 32, Math.round(moon.x - dw / 2), Math.round(moon.y - dh / 2), dw, dh, null)) {
          g.fillStyle = '#94a3b8';
          g.beginPath(); g.arc(moon.x, moon.y, 18, 0, TAU); g.fill();
        }
      }

      // ---------- player ship ----------
      function drawShip(g) {
        var rx = -Math.sin(ship.ang) * ship.recoil * 6, ry = Math.cos(ship.ang) * ship.recoil * 6;
        g.save();
        g.translate(Math.round(PX + rx), Math.round(PY + ry + Math.sin(t * 2.2) * 2));

        // Subtle engine glow halo
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = cache.glow;
        g.globalAlpha = 0.65 + Math.sin(t * 20) * 0.1;
        g.beginPath(); g.arc(0, 16, 54, 0, TAU); g.fill();
        g.restore();
        g.globalAlpha = 1;

        g.rotate(ship.ang);

        // Choose banking column (0..4) from aim angle, and thruster flame row (0..1)
        var bankCol = clamp(Math.round(2 + ship.ang * 1.8), 0, 4);
        var flameRow = Math.floor(t * 14) % 2;
        var scale = 3;
        var dw = 18 * scale, dh = 26 * scale; // 54x78
        if (!drawSpriteCell(g, 'player_ship', bankCol, flameRow, 18, 26, -(dw >> 1), -(dh >> 1) + 4, dw, dh, null)) {
          g.fillStyle = '#60a5fa';
          g.fillRect(-16, -24, 32, 48);
        }

        // Crisp pixel muzzle flash
        if (ship.muzzle > 0) {
          var ms = Math.round(6 + ship.muzzle * 8);
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = 'rgba(125,211,252,' + ship.muzzle + ')';
          g.fillRect(-(ms >> 1), -38 - (ms >> 1), ms, ms);
          g.fillStyle = 'rgba(255,255,255,' + ship.muzzle + ')';
          g.fillRect(-3, -41, 6, 6);
          g.restore();
        }
        g.restore();

        drawShield(g);
      }

      function drawShield(g) {
        var base = 0.08 + Math.sin(t * 3) * 0.03;
        var a = base + ship.shieldT * 0.65;
        g.save();
        g.translate(PX, PY);
        g.globalCompositeOperation = 'lighter';
        // Stepped pixel-arc energy shield along top hemisphere
        g.fillStyle = 'rgba(56,189,248,' + a + ')';
        var rad = SHIELD_R + ship.shieldT * 5;
        var segs = 22;
        for (var k = 0; k <= segs; k++) {
          var ang = Math.PI * 1.06 + (k / segs) * Math.PI * 0.88;
          var sx = Math.round(Math.cos(ang) * rad);
          var sy = Math.round(Math.sin(ang) * rad);
          g.fillRect(sx - 2, sy - 2, 4, 4);
        }
        if (ship.shieldT > 0) {
          var ix = Math.round(ship.shieldHitX * SHIELD_R), iy = Math.round(ship.shieldHitY * SHIELD_R);
          var br = Math.round(12 + (1 - ship.shieldT) * 26);
          g.fillStyle = 'rgba(186,230,253,' + ship.shieldT * 0.8 + ')';
          g.fillRect(ix - (br >> 1), iy - (br >> 1), br, br);
        }
        g.restore();
      }

      // ---------- enemies ----------
      function drawEnemy(g, e) {
        var hit = e.hitT > 0 ? e.hitT / 0.14 : 0;
        var flashing = e.hitT > 0.05;
        g.save();
        g.translate(Math.round(e.x), Math.round(e.y));
        if (e.dead) {
          g.translate(Math.round(Math.sin(t * 90) * 2), 0);
          g.globalAlpha = 0.65 + Math.sin(t * 60) * 0.35;
        }
        var bank = e.amp ? Math.cos(e.age * e.freq + e.ph) * 0.22 : 0;
        if (e.kind !== 'rock') g.rotate(-bank);
        else g.rotate(e.rot);
        g.scale(1 + hit * 0.12, 1 - hit * 0.08);

        var drawn = false;
        if (e.kind === 'drone') {
          var dFrame = Math.floor(e.age * 10 + e.ph) % 2;
          var dw = 18 * 3, dh = 18 * 3; // 54x54
          drawn = drawSpriteCell(g, 'enemy_drone', dFrame, 0, 18, 18, -(dw >> 1), -(dh >> 1), dw, dh, flashing ? '#ffffff' : null);
          if (!drawn) { g.fillStyle = flashing ? '#ffffff' : '#a855f7'; g.fillRect(-20, -20, 40, 40); }
        } else if (e.kind === 'fighter') {
          var fFrame = Math.floor(e.age * 12 + e.ph) % 2;
          var fw = 34 * 3, fh = 18 * 3; // 102x54
          drawn = drawSpriteCell(g, 'enemy_fighter', fFrame, 0, 34, 18, -(fw >> 1), -(fh >> 1), fw, fh, flashing ? '#ffffff' : null);
          if (!drawn) { g.fillStyle = flashing ? '#ffffff' : '#ef4444'; g.fillRect(-34, -20, 68, 40); }
        } else if (e.kind === 'rock') {
          var rw = 20 * 3, rh = 20 * 3; // 60x60
          drawn = drawSpriteCell(g, 'asteroids', e.variant, 0, 20, 20, -(rw >> 1), -(rh >> 1), rw, rh, flashing ? '#ffffff' : null);
          if (!drawn) { g.fillStyle = flashing ? '#ffffff' : '#a87b54'; g.fillRect(-22, -22, 44, 44); }
        } else {
          // Elite heavy emerald dreadnought
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = cache.eliteGlow;
          g.beginPath(); g.arc(0, 0, 68, 0, TAU); g.fill();
          g.restore();

          var eFrame = Math.floor(e.age * 10 + e.ph) % 2;
          var ew = 34 * 3, eh = 34 * 3; // 102x102
          drawn = drawSpriteCell(g, 'enemy_elite', eFrame, 0, 34, 34, -(ew >> 1), -(eh >> 1), ew, eh, flashing ? '#ffffff' : null);
          if (!drawn) { g.fillStyle = flashing ? '#ffffff' : '#22c55e'; g.fillRect(-36, -36, 72, 72); }

          // Typing armor progress bar right above elite hull
          if (!e.dead && e.token.length > 0) {
            var frac = e.typed / e.token.length;
            var bw = 64, bh = 6;
            g.fillStyle = 'rgba(15,23,42,0.85)';
            g.fillRect(-bw / 2 - 1, -58, bw + 2, bh + 2);
            g.fillStyle = '#4ade80';
            g.fillRect(-bw / 2, -57, Math.round(bw * (1 - frac)), bh);
            if (frac > 0) {
              g.fillStyle = '#facc15';
              g.fillRect(-bw / 2 + Math.round(bw * (1 - frac)), -57, Math.round(bw * frac), bh);
            }
          }
        }

        g.restore();
        g.globalAlpha = 1;
      }

      function drawLock(g, e) {
        var rr = Math.round(e.r + 16 + Math.sin(t * 10) * 2);
        var cx = Math.round(e.x), cy = Math.round(e.y);
        var arm = 12, th = 3;
        g.fillStyle = '#facc15';
        // Crisp pixel corner brackets
        g.fillRect(cx - rr, cy - rr, arm, th);
        g.fillRect(cx - rr, cy - rr, th, arm);
        g.fillRect(cx + rr - arm, cy - rr, arm, th);
        g.fillRect(cx + rr - th, cy - rr, th, arm);
        g.fillRect(cx - rr, cy + rr - th, arm, th);
        g.fillRect(cx - rr, cy + rr - arm, th, arm);
        g.fillRect(cx + rr - arm, cy + rr - th, arm, th);
        g.fillRect(cx + rr - th, cy + rr - arm, th, arm);

        // Aim line from ship
        g.save();
        g.strokeStyle = 'rgba(250,204,21,0.22)';
        g.setLineDash([6, 8]);
        g.lineDashOffset = -t * 44;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(PX + Math.sin(ship.ang) * 38, PY - Math.cos(ship.ang) * 38);
        g.lineTo(cx, cy);
        g.stroke();
        g.restore();
      }

      function drawBullets(g) {
        var bf = Math.floor(t * 16) % 2;
        for (var k = 0; k < bullets.length; k++) {
          var b = bullets[k];
          var ang = Math.atan2(b.vx, -b.vy);
          g.save();
          g.translate(Math.round(b.x), Math.round(b.y));
          g.rotate(ang);
          var row = b.isFinal ? 1 : 0;
          var sz = b.isFinal ? 36 : 32;
          if (!drawSpriteCell(g, 'laser_bolts', bf, row, 16, 16, -(sz >> 1), -(sz >> 1), sz, sz, null)) {
            g.fillStyle = b.isFinal ? '#facc15' : '#38bdf8';
            g.fillRect(-3, -12, 6, 24);
          }
          g.restore();
        }
      }

      function drawEffects(g) {
        // Multi-frame pixel sprite explosions
        for (var k = 0; k < explosions.length; k++) {
          var ex = explosions[k];
          if (ex.t < 0) continue;
          var fi = Math.min(4, Math.floor((ex.t / ex.dur) * 5));
          var sz = 16 * ex.scale;
          drawSpriteCell(g, 'explosion', fi, 0, 16, 16, Math.round(ex.x - sz / 2), Math.round(ex.y - sz / 2), sz, sz, null);
        }

        // Shockwaves & pixel sparks
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (k = 0; k < waves.length; k++) {
          var w = waves[k], f = 1 - w.life / w.max;
          g.strokeStyle = 'rgba(253,230,138,' + (1 - f) * 0.7 + ')';
          g.lineWidth = Math.max(2, Math.round(5 * (1 - f)));
          g.beginPath(); g.arc(Math.round(w.x), Math.round(w.y), Math.round(w.r * (0.35 + f)), 0, TAU); g.stroke();
        }
        for (k = 0; k < sparks.length; k++) {
          var s = sparks[k];
          g.fillStyle = s.col;
          g.globalAlpha = clamp(s.life / 0.3, 0, 1);
          g.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 1, 3, 3);
        }
        g.restore();

        // Crisp square pixel debris chunks
        for (k = 0; k < debris.length; k++) {
          var d = debris[k];
          g.globalAlpha = clamp(d.life / 0.4, 0, 1);
          g.fillStyle = d.col;
          g.fillRect(Math.round(d.x - d.s / 2), Math.round(d.y - d.s / 2), d.s, d.s);
        }
        g.globalAlpha = 1;
      }

      function render(g) {
        ensureCache(g);
        drawBackground(g);

        // subtle danger zone near the ship
        g.fillStyle = cache.danger;
        g.fillRect(0, HIT_Y - 30, W, H - HIT_Y + 30);

        var k, e;
        if (locked && !locked.dead) drawLock(g, locked);
        for (k = 0; k < enemies.length; k++) drawEnemy(g, enemies[k]);
        drawBullets(g);
        drawShip(g);
        drawEffects(g);

        // labels (locked one on top)
        for (k = 0; k < enemies.length; k++) {
          e = enemies[k];
          if (e.dead || e === locked) continue;
          var yOff = e.kind === 'elite' ? 66 : 42;
          api.drawToken(g, e.token, e.x, e.y + yOff, { typed: 0, size: e.kind === 'elite' ? labelSize + 3 : labelSize });
        }
        if (locked && !locked.dead) {
          var lyOff = locked.kind === 'elite' ? 66 : 42;
          api.drawToken(g, locked.token, locked.x, locked.y + lyOff, {
            typed: locked.typed, size: locked.kind === 'elite' ? labelSize + 3 : labelSize, active: true
          });
        }
      }

      api.progress(0, goal);
      refreshTarget();

      return {
        onKey: onKey,
        update: update,
        render: render,
        destroy: function () {
          enemies.length = 0; bullets.length = 0; sparks.length = 0; debris.length = 0; waves.length = 0; explosions.length = 0;
          locked = null;
        }
      };
    }
  });
})();
