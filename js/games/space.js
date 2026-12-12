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
  function angleLerp(a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return a + d * t;
  }

  var PLANET_STYLES = [
    { a: '#fca5a5', b: '#b91c1c', ring: 'rgba(254,202,202,0.55)' },
    { a: '#a5f3fc', b: '#0e7490', ring: 'rgba(207,250,254,0.5)' },
    { a: '#fde68a', b: '#b45309', ring: 'rgba(254,243,199,0.55)' },
    { a: '#d8b4fe', b: '#6b21a8', ring: 'rgba(243,232,255,0.5)' }
  ];
  var NEBULA_COLORS = ['rgba(168,85,247,', 'rgba(56,189,248,', 'rgba(236,72,153,', 'rgba(45,212,191,'];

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
      var sparks = [];                     // small line sparks
      var debris = [];                     // explosion chunks
      var waves = [];                      // shockwave rings
      var warp = 1;

      var ship = { ang: 0, recoil: 0, muzzle: 0, shieldT: 0, shieldHitX: 0, shieldHitY: 0, bank: 0 };

      // ---- background (precomputed) ----
      var layers = [
        { n: 80, speed: 14, size: 1, alpha: 0.55, streak: 0 },
        { n: 46, speed: 48, size: 1.6, alpha: 0.75, streak: 0.04 },
        { n: 22, speed: 150, size: 2.2, alpha: 0.95, streak: 0.09 }
      ];
      var stars = [];
      var i;
      for (i = 0; i < layers.length; i++) {
        var arr = [];
        for (var j = 0; j < layers[i].n; j++) arr.push({ x: api.rand(0, W), y: api.rand(0, H), tw: api.rand(0, TAU), hue: Math.random() < 0.2 ? '#bae6fd' : Math.random() < 0.15 ? '#fde68a' : '#ffffff' });
        stars.push(arr);
      }
      var nebulas = [];
      for (i = 0; i < 3; i++) {
        nebulas.push({ x: api.rand(100, W - 100), y: api.rand(0, H), r: api.rand(180, 280), col: NEBULA_COLORS[i % NEBULA_COLORS.length], grad: null, ph: api.rand(0, TAU) });
      }
      var planet = null;
      var moon = { x: W * 0.15, y: H * 0.25, r: 16 };
      function newPlanet(first) {
        var st = api.pick(PLANET_STYLES);
        planet = {
          x: api.pick([api.rand(90, 260), api.rand(W - 260, W - 90)]),
          y: first ? H * 0.3 : -160,
          r: api.rand(55, 85),
          tilt: api.rand(-0.5, 0.5),
          style: st,
          grad: null
        };
      }
      newPlanet(true);

      var cache = null;
      function ensureCache(g) {
        if (cache) return;
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#03040f');
        bg.addColorStop(0.55, '#0a0f2e');
        bg.addColorStop(1, '#1c0c34');
        var flame = g.createLinearGradient(0, 0, 0, 34);
        flame.addColorStop(0, 'rgba(255,255,255,0.95)');
        flame.addColorStop(0.3, 'rgba(125,211,252,0.9)');
        flame.addColorStop(1, 'rgba(99,102,241,0)');
        var glow = g.createRadialGradient(0, 0, 0, 0, 0, 60);
        glow.addColorStop(0, 'rgba(56,189,248,0.45)');
        glow.addColorStop(1, 'rgba(56,189,248,0)');
        var danger = g.createLinearGradient(0, HIT_Y - 30, 0, H);
        danger.addColorStop(0, 'rgba(244,63,94,0)');
        danger.addColorStop(1, 'rgba(244,63,94,0.10)');
        cache = { bg: bg, flame: flame, glow: glow, danger: danger };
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

      function makeRock(r) {
        var v = [], n = 9;
        for (var k = 0; k < n; k++) {
          var a = (k / n) * TAU;
          var rr = r * api.rand(0.75, 1.1);
          v.push(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        return v;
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
        var r = kind === 'elite' ? 38 : kind === 'rock' ? api.rand(20, 26) : kind === 'drone' ? 20 : 22;
        var e = {
          kind: kind, token: token, typed: 0,
          x: x0, y: y, x0: x0, startY: y,
          vy: fallSpeed * (kind === 'elite' ? 0.62 : api.rand(0.9, 1.1)),
          amp: motion === 'sine' ? (gentle ? 30 : api.rand(40, 80)) : 0,
          freq: api.rand(0.8, 1.4),
          ph: api.rand(0, TAU),
          age: 0, r: r,
          rot: api.rand(0, TAU), rotV: kind === 'rock' ? api.rand(-1.2, 1.2) : 0,
          verts: kind === 'rock' ? makeRock(r) : null,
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
        var nx = PX + Math.sin(ship.ang) * 30, ny = PY - Math.cos(ship.ang) * 30;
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
        api.fx.burst(e.x, e.y, col, big ? 30 : 18);
        api.fx.burst(e.x, e.y, '#fde68a', big ? 16 : 8);
        api.fx.shake(big ? 12 : 6);
        api.sfx('explode');
        waves.push({ x: e.x, y: e.y, life: 0.5, max: 0.5, r: e.r * (big ? 3.2 : 2.4) });
        addSparks(e.x, e.y, big ? 26 : 14, '#fff7ed', 420);
        var n = big ? 12 : 7;
        for (var k = 0; k < n; k++) {
          var a = api.rand(0, TAU), v = api.rand(60, 220);
          debris.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: api.rand(0, TAU), rv: api.rand(-8, 8), s: api.rand(3, big ? 9 : 6), life: api.rand(0.5, 0.9), max: 0.9, col: col });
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
              tg.hitT = 0.12;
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

        // --- particles ---
        for (k = sparks.length - 1; k >= 0; k--) {
          var s = sparks[k];
          s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - dt * 3; s.vy *= 1 - dt * 3;
          if (s.life <= 0) sparks.splice(k, 1);
        }
        for (k = debris.length - 1; k >= 0; k--) {
          var db = debris[k];
          db.life -= dt; db.x += db.vx * dt; db.y += db.vy * dt; db.rot += db.rv * dt;
          if (db.life <= 0) debris.splice(k, 1);
        }
        for (k = waves.length - 1; k >= 0; k--) { waves[k].life -= dt; if (waves[k].life <= 0) waves.splice(k, 1); }

        // --- background ---
        warp += ((endTimer >= 0 ? 5 : 1) - warp) * Math.min(1, dt * 2);
        for (var l = 0; l < layers.length; l++) {
          var ly = layers[l], arr = stars[l];
          for (var m = 0; m < arr.length; m++) {
            var st = arr[m];
            st.y += ly.speed * warp * dt;
            if (st.y > H + 10) { st.y = -10; st.x = api.rand(0, W); }
          }
        }
        for (k = 0; k < nebulas.length; k++) {
          var nb = nebulas[k];
          nb.y += 5 * warp * dt;
          if (nb.y - nb.r > H) { nb.y = -nb.r; nb.x = api.rand(100, W - 100); }
        }
        planet.y += 7 * warp * dt;
        if (planet.y - planet.r * 2 > H) newPlanet(false);
        moon.y += 10 * warp * dt;
        if (moon.y - moon.r > H) { moon.y = -40; moon.x = api.rand(40, W - 40); }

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

      // ================= rendering =================
      function drawBackground(g) {
        g.fillStyle = cache.bg;
        g.fillRect(0, 0, W, H);

        // nebulas
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (var k = 0; k < nebulas.length; k++) {
          var nb = nebulas[k];
          if (!nb.grad) {
            nb.grad = g.createRadialGradient(0, 0, 0, 0, 0, nb.r);
            nb.grad.addColorStop(0, nb.col + '0.22)');
            nb.grad.addColorStop(0.5, nb.col + '0.08)');
            nb.grad.addColorStop(1, nb.col + '0)');
          }
          g.save();
          g.translate(nb.x, nb.y);
          g.rotate(nb.ph);
          g.scale(1.5, 0.8 + Math.sin(t * 0.3 + nb.ph) * 0.05);
          g.fillStyle = nb.grad;
          g.beginPath(); g.arc(0, 0, nb.r, 0, TAU); g.fill();
          g.restore();
        }
        g.restore();

        // far stars (twinkling dots)
        var arr = stars[0];
        for (k = 0; k < arr.length; k++) {
          var st = arr[k];
          g.globalAlpha = 0.3 + 0.35 * (1 + Math.sin(t * 2 + st.tw));
          g.fillStyle = st.hue;
          g.fillRect(st.x, st.y, 1.2, 1.2);
        }
        g.globalAlpha = 1;

        drawPlanet(g);
        drawMoon(g);

        // mid & near stars (streaks)
        g.lineCap = 'round';
        for (var l = 1; l < layers.length; l++) {
          var ly = layers[l];
          arr = stars[l];
          g.strokeStyle = l === 1 ? 'rgba(200,220,255,' + ly.alpha + ')' : 'rgba(255,255,255,' + ly.alpha + ')';
          g.lineWidth = ly.size;
          var len = Math.max(1.5, ly.speed * warp * ly.streak);
          g.beginPath();
          for (k = 0; k < arr.length; k++) {
            g.moveTo(arr[k].x, arr[k].y);
            g.lineTo(arr[k].x, arr[k].y - len);
          }
          g.stroke();
        }
      }

      function drawPlanet(g) {
        var p = planet, st = p.style;
        if (!p.grad) {
          p.grad = g.createRadialGradient(-p.r * 0.4, -p.r * 0.4, p.r * 0.1, 0, 0, p.r);
          p.grad.addColorStop(0, st.a);
          p.grad.addColorStop(0.7, st.b);
          p.grad.addColorStop(1, '#0b0b1e');
        }
        g.save();
        g.translate(p.x, p.y);
        g.globalAlpha = 0.9;
        // ring back half
        g.rotate(p.tilt);
        g.strokeStyle = st.ring;
        g.lineWidth = 6;
        g.beginPath(); g.ellipse(0, 0, p.r * 1.75, p.r * 0.42, 0, Math.PI, TAU); g.stroke();
        // body
        g.fillStyle = p.grad;
        g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.fill();
        // bands
        g.save();
        g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.clip();
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(-p.r, -p.r * 0.35, p.r * 2, p.r * 0.16);
        g.fillRect(-p.r, p.r * 0.1, p.r * 2, p.r * 0.1);
        g.fillStyle = 'rgba(0,0,0,0.12)';
        g.fillRect(-p.r, p.r * 0.32, p.r * 2, p.r * 0.12);
        g.restore();
        // ring front half
        g.strokeStyle = st.ring;
        g.lineWidth = 6;
        g.beginPath(); g.ellipse(0, 0, p.r * 1.75, p.r * 0.42, 0, 0, Math.PI); g.stroke();
        g.lineWidth = 2;
        g.strokeStyle = 'rgba(255,255,255,0.25)';
        g.beginPath(); g.ellipse(0, 0, p.r * 1.55, p.r * 0.34, 0, 0, Math.PI); g.stroke();
        g.restore();
        g.globalAlpha = 1;
      }

      function drawMoon(g) {
        g.fillStyle = '#94a3b8';
        g.beginPath(); g.arc(moon.x, moon.y, moon.r, 0, TAU); g.fill();
        g.fillStyle = 'rgba(15,23,42,0.45)';
        g.beginPath(); g.arc(moon.x + 5, moon.y + 4, moon.r * 0.95, 0, TAU); g.fill();
        g.fillStyle = 'rgba(71,85,105,0.8)';
        g.beginPath(); g.arc(moon.x - 5, moon.y - 3, 3, 0, TAU); g.arc(moon.x + 3, moon.y - 7, 2, 0, TAU); g.fill();
      }

      // ---------- player ship ----------
      function drawShip(g) {
        var rx = -Math.sin(ship.ang) * ship.recoil * 6, ry = Math.cos(ship.ang) * ship.recoil * 6;
        g.save();
        g.translate(PX + rx, PY + ry + Math.sin(t * 2.2) * 2);

        // engine glow halo
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = cache.glow;
        g.globalAlpha = 0.7 + Math.sin(t * 20) * 0.1;
        g.beginPath(); g.arc(0, 18, 60, 0, TAU); g.fill();
        g.restore();
        g.globalAlpha = 1;

        g.rotate(ship.ang);

        // flames
        g.save();
        g.globalCompositeOperation = 'lighter';
        var fl = 1 + Math.sin(t * 40) * 0.15 + Math.sin(t * 23) * 0.1 + ship.recoil * 0.3;
        g.fillStyle = cache.flame;
        for (var s = -1; s <= 1; s += 2) {
          g.save();
          g.translate(s * 11, 20);
          g.scale(1, fl);
          g.beginPath();
          g.moveTo(-5, 0);
          g.quadraticCurveTo(0, 40, 5, 0);
          g.closePath();
          g.fill();
          g.restore();
        }
        g.restore();

        // wings
        var wing = g.createLinearGradient(-40, 0, 40, 0);
        wing.addColorStop(0, '#6366f1');
        wing.addColorStop(0.5, '#c7d2fe');
        wing.addColorStop(1, '#6366f1');
        g.fillStyle = wing;
        g.beginPath();
        g.moveTo(0, -12);
        g.lineTo(38, 10);
        g.lineTo(40, 20);
        g.lineTo(14, 16);
        g.lineTo(0, 22);
        g.lineTo(-14, 16);
        g.lineTo(-40, 20);
        g.lineTo(-38, 10);
        g.closePath();
        g.fill();
        // wing tips
        g.fillStyle = '#f472b6';
        g.beginPath(); g.moveTo(38, 10); g.lineTo(42, 0); g.lineTo(42, 22); g.lineTo(40, 20); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-38, 10); g.lineTo(-42, 0); g.lineTo(-42, 22); g.lineTo(-40, 20); g.closePath(); g.fill();
        // wing tip lights
        var blink = (t % 1) < 0.5;
        g.fillStyle = blink ? '#fb7185' : '#4ade80';
        g.beginPath(); g.arc(-42, -1, 2.2, 0, TAU); g.arc(42, -1, 2.2, 0, TAU); g.fill();

        // engine pods
        g.fillStyle = '#334155';
        roundRect(g, -16, 6, 10, 16, 3); g.fill();
        roundRect(g, 6, 6, 10, 16, 3); g.fill();
        g.fillStyle = '#7dd3fc';
        g.fillRect(-14, 19, 6, 3);
        g.fillRect(8, 19, 6, 3);

        // fuselage
        var body = g.createLinearGradient(-12, 0, 12, 0);
        body.addColorStop(0, '#94a3b8');
        body.addColorStop(0.45, '#f8fafc');
        body.addColorStop(1, '#64748b');
        g.fillStyle = body;
        g.beginPath();
        g.moveTo(0, -34);
        g.quadraticCurveTo(12, -14, 10, 18);
        g.lineTo(-10, 18);
        g.quadraticCurveTo(-12, -14, 0, -34);
        g.fill();
        // stripe
        g.fillStyle = '#f472b6';
        g.fillRect(-2, 0, 4, 16);
        // cockpit
        var cp = g.createLinearGradient(0, -24, 0, -4);
        cp.addColorStop(0, '#e0f2fe');
        cp.addColorStop(1, '#0284c7');
        g.fillStyle = cp;
        g.beginPath(); g.ellipse(0, -13, 5, 10, 0, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath(); g.ellipse(-1.5, -17, 1.5, 4, 0, 0, TAU); g.fill();

        // muzzle flash
        if (ship.muzzle > 0) {
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = 'rgba(125,211,252,' + ship.muzzle + ')';
          g.beginPath(); g.arc(0, -36, 5 + ship.muzzle * 7, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,255,255,' + ship.muzzle + ')';
          g.beginPath(); g.arc(0, -36, 3 + ship.muzzle * 3, 0, TAU); g.fill();
          g.restore();
        }
        g.restore();

        drawShield(g);
      }

      function drawShield(g) {
        var base = 0.08 + Math.sin(t * 3) * 0.03;
        var a = base + ship.shieldT * 0.6;
        g.save();
        g.translate(PX, PY);
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = 'rgba(56,189,248,' + a + ')';
        g.lineWidth = 2 + ship.shieldT * 3;
        g.beginPath(); g.arc(0, 0, SHIELD_R + ship.shieldT * 6, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
        // hex shimmer
        g.strokeStyle = 'rgba(125,211,252,' + (a * 0.6) + ')';
        g.lineWidth = 1;
        for (var k = 0; k < 6; k++) {
          var ang = Math.PI * 1.1 + k * 0.16 * Math.PI + Math.sin(t + k) * 0.02;
          var hx = Math.cos(ang) * (SHIELD_R - 8), hy = Math.sin(ang) * (SHIELD_R - 8);
          hex(g, hx, hy, 6);
        }
        if (ship.shieldT > 0) {
          var ix = ship.shieldHitX * SHIELD_R, iy = ship.shieldHitY * SHIELD_R;
          g.fillStyle = 'rgba(186,230,253,' + ship.shieldT * 0.8 + ')';
          g.beginPath(); g.arc(ix, iy, 8 + (1 - ship.shieldT) * 30, 0, TAU); g.fill();
        }
        g.restore();
      }

      function hex(g, x, y, r) {
        g.beginPath();
        for (var k = 0; k < 6; k++) {
          var a = k * Math.PI / 3;
          if (k === 0) g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          else g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        g.closePath();
        g.stroke();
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

      // ---------- enemies ----------
      function drawThruster(g, x, y, len, col) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        var f = len * (1 + Math.sin(t * 35 + x) * 0.2);
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x - 3.5, y);
        g.quadraticCurveTo(x, y - f, x + 3.5, y);
        g.closePath();
        g.fill();
        g.restore();
      }

      function drawDrone(g, e) {
        var r = e.r;
        // body disc
        var grd = g.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r * 1.2);
        grd.addColorStop(0, '#e9d5ff');
        grd.addColorStop(0.5, '#8b5cf6');
        grd.addColorStop(1, '#3b0764');
        g.fillStyle = grd;
        g.beginPath(); g.ellipse(0, 0, r * 1.15, r * 0.85, 0, 0, TAU); g.fill();
        // spinning lights ring
        for (var k = 0; k < 8; k++) {
          var a = k / 8 * TAU + e.age * 2.5;
          var on = (k + Math.floor(e.age * 8)) % 4 === 0;
          g.fillStyle = on ? '#fef08a' : 'rgba(250,204,21,0.35)';
          g.beginPath(); g.arc(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.62, 2.2, 0, TAU); g.fill();
        }
        // eye
        var eg = g.createRadialGradient(0, 0, 1, 0, 0, r * 0.45);
        eg.addColorStop(0, '#fff');
        eg.addColorStop(0.4, '#f0abfc');
        eg.addColorStop(1, '#a21caf');
        g.fillStyle = eg;
        g.beginPath(); g.arc(0, r * 0.05, r * 0.42, 0, TAU); g.fill();
        g.fillStyle = '#1e1b4b';
        g.beginPath(); g.arc(0, r * 0.15, r * 0.15, 0, TAU); g.fill();
      }

      function drawFighter(g, e) {
        var r = e.r;
        drawThruster(g, -r * 0.35, -r * 0.7, 16, 'rgba(251,146,60,0.9)');
        drawThruster(g, r * 0.35, -r * 0.7, 16, 'rgba(251,146,60,0.9)');
        var grd = g.createLinearGradient(-r, 0, r, 0);
        grd.addColorStop(0, '#7f1d1d');
        grd.addColorStop(0.5, '#f87171');
        grd.addColorStop(1, '#7f1d1d');
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(0, r * 1.05);
        g.lineTo(r * 0.35, r * 0.2);
        g.lineTo(r * 1.15, -r * 0.15);
        g.lineTo(r * 1.0, -r * 0.55);
        g.lineTo(r * 0.45, -r * 0.4);
        g.lineTo(r * 0.3, -r * 0.75);
        g.lineTo(-r * 0.3, -r * 0.75);
        g.lineTo(-r * 0.45, -r * 0.4);
        g.lineTo(-r * 1.0, -r * 0.55);
        g.lineTo(-r * 1.15, -r * 0.15);
        g.lineTo(-r * 0.35, r * 0.2);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(254,202,202,0.6)';
        g.lineWidth = 1.5;
        g.stroke();
        // canopy
        g.fillStyle = '#fde047';
        g.beginPath(); g.ellipse(0, r * 0.05, r * 0.17, r * 0.35, 0, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.beginPath(); g.ellipse(-r * 0.05, -r * 0.05, r * 0.05, r * 0.14, 0, 0, TAU); g.fill();
      }

      function drawRock(g, e) {
        var v = e.verts, r = e.r;
        g.rotate(e.rot);
        var grd = g.createRadialGradient(-r * 0.4, -r * 0.4, 2, 0, 0, r * 1.1);
        grd.addColorStop(0, '#d6b38a');
        grd.addColorStop(0.6, '#8b6b4a');
        grd.addColorStop(1, '#3f2e20');
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(v[0], v[1]);
        for (var k = 2; k < v.length; k += 2) g.lineTo(v[k], v[k + 1]);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(253,230,138,0.25)';
        g.lineWidth = 1.5;
        g.stroke();
        g.fillStyle = 'rgba(40,25,15,0.45)';
        g.beginPath(); g.arc(r * 0.25, -r * 0.2, r * 0.22, 0, TAU); g.fill();
        g.beginPath(); g.arc(-r * 0.35, r * 0.3, r * 0.15, 0, TAU); g.fill();
        g.beginPath(); g.arc(r * 0.1, r * 0.45, r * 0.1, 0, TAU); g.fill();
      }

      function drawElite(g, e) {
        var r = e.r;
        // glow
        g.save();
        g.globalCompositeOperation = 'lighter';
        var gl = g.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 1.8);
        gl.addColorStop(0, 'rgba(74,222,128,0.35)');
        gl.addColorStop(1, 'rgba(74,222,128,0)');
        g.fillStyle = gl;
        g.beginPath(); g.arc(0, 0, r * 1.8, 0, TAU); g.fill();
        g.restore();

        drawThruster(g, -r * 0.5, -r * 0.8, 22, 'rgba(74,222,128,0.9)');
        drawThruster(g, r * 0.5, -r * 0.8, 22, 'rgba(74,222,128,0.9)');

        // rotating outer spikes
        g.save();
        g.rotate(e.age * 0.8);
        g.fillStyle = '#14532d';
        g.beginPath();
        for (var k = 0; k < 8; k++) {
          var a = k / 8 * TAU;
          g.moveTo(Math.cos(a - 0.12) * r * 0.9, Math.sin(a - 0.12) * r * 0.9);
          g.lineTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25);
          g.lineTo(Math.cos(a + 0.12) * r * 0.9, Math.sin(a + 0.12) * r * 0.9);
        }
        g.fill();
        g.restore();

        // hexagonal hull
        var grd = g.createRadialGradient(-r * 0.3, -r * 0.3, 3, 0, 0, r);
        grd.addColorStop(0, '#bbf7d0');
        grd.addColorStop(0.5, '#16a34a');
        grd.addColorStop(1, '#052e16');
        g.fillStyle = grd;
        g.beginPath();
        for (k = 0; k < 6; k++) {
          var ha = k / 6 * TAU + Math.PI / 6;
          if (k === 0) g.moveTo(Math.cos(ha) * r, Math.sin(ha) * r);
          else g.lineTo(Math.cos(ha) * r, Math.sin(ha) * r);
        }
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(187,247,208,0.6)';
        g.lineWidth = 2;
        g.stroke();

        // armour progress arc (how much of the word is typed)
        var frac = e.typed / e.token.length;
        g.strokeStyle = 'rgba(15,23,42,0.6)';
        g.lineWidth = 5;
        g.beginPath(); g.arc(0, 0, r * 0.68, 0, TAU); g.stroke();
        g.strokeStyle = '#facc15';
        g.beginPath(); g.arc(0, 0, r * 0.68, -Math.PI / 2, -Math.PI / 2 + frac * TAU); g.stroke();

        // pulsing core
        var pulse = 0.8 + Math.sin(t * 6) * 0.2;
        var core = g.createRadialGradient(0, 0, 1, 0, 0, r * 0.45);
        core.addColorStop(0, '#ffffff');
        core.addColorStop(0.5, '#86efac');
        core.addColorStop(1, 'rgba(22,163,74,0)');
        g.fillStyle = core;
        g.beginPath(); g.arc(0, 0, r * 0.45 * pulse, 0, TAU); g.fill();
      }

      function drawEnemy(g, e) {
        var hit = e.hitT > 0 ? e.hitT / 0.12 : 0;
        g.save();
        g.translate(e.x, e.y);
        if (e.dead) {
          // flicker & shake while the finishing bolt is on its way
          g.translate(Math.sin(t * 90) * 2, 0);
          g.globalAlpha = 0.6 + Math.sin(t * 60) * 0.4;
        }
        var bank = e.amp ? Math.cos(e.age * e.freq + e.ph) * 0.25 : 0;
        if (e.kind !== 'rock') g.rotate(-bank);
        g.scale(1 + hit * 0.15, 1 - hit * 0.1);

        if (e.kind === 'drone') drawDrone(g, e);
        else if (e.kind === 'fighter') drawFighter(g, e);
        else if (e.kind === 'rock') drawRock(g, e);
        else drawElite(g, e);

        if (hit > 0) {
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = 'rgba(255,255,255,' + hit * 0.45 + ')';
          g.beginPath(); g.arc(0, 0, e.r * 0.9, 0, TAU); g.fill();
        }
        g.restore();
        g.globalAlpha = 1;
      }

      function drawLock(g, e) {
        var rr = e.r + 12 + Math.sin(t * 10) * 2;
        g.save();
        g.translate(e.x, e.y);
        g.strokeStyle = 'rgba(250,204,21,0.95)';
        g.lineWidth = 2.5;
        // corner brackets
        for (var k = 0; k < 4; k++) {
          g.save();
          g.rotate(k * Math.PI / 2 + Math.PI / 4);
          g.beginPath();
          g.moveTo(rr - 8, -rr * 0.35);
          g.lineTo(rr, 0);
          g.lineTo(rr - 8, rr * 0.35);
          g.stroke();
          g.restore();
        }
        g.restore();
        // aim line from ship
        g.save();
        g.strokeStyle = 'rgba(250,204,21,0.18)';
        g.setLineDash([6, 8]);
        g.lineDashOffset = -t * 40;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(PX + Math.sin(ship.ang) * 36, PY - Math.cos(ship.ang) * 36);
        g.lineTo(e.x, e.y);
        g.stroke();
        g.restore();
      }

      function drawBullets(g) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        for (var k = 0; k < bullets.length; k++) {
          var b = bullets[k];
          var sp2 = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
          var tx = b.x - b.vx / sp2 * 22, ty = b.y - b.vy / sp2 * 22;
          g.strokeStyle = b.isFinal ? 'rgba(250,204,21,0.6)' : 'rgba(56,189,248,0.55)';
          g.lineWidth = b.isFinal ? 8 : 6;
          g.beginPath(); g.moveTo(tx, ty); g.lineTo(b.x, b.y); g.stroke();
          g.strokeStyle = '#ffffff';
          g.lineWidth = 2.5;
          g.beginPath(); g.moveTo(tx + (b.x - tx) * 0.4, ty + (b.y - ty) * 0.4); g.lineTo(b.x, b.y); g.stroke();
        }
        g.restore();
      }

      function drawEffects(g) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (var k = 0; k < waves.length; k++) {
          var w = waves[k], f = 1 - w.life / w.max;
          g.strokeStyle = 'rgba(253,230,138,' + (1 - f) * 0.8 + ')';
          g.lineWidth = 6 * (1 - f) + 1;
          g.beginPath(); g.arc(w.x, w.y, w.r * (0.3 + f), 0, TAU); g.stroke();
          if (f < 0.25) {
            g.fillStyle = 'rgba(255,255,255,' + (1 - f * 4) * 0.7 + ')';
            g.beginPath(); g.arc(w.x, w.y, w.r * 0.5 * (1 - f * 2), 0, TAU); g.fill();
          }
        }
        g.lineCap = 'round';
        g.lineWidth = 2;
        for (k = 0; k < sparks.length; k++) {
          var s = sparks[k];
          g.strokeStyle = s.col;
          g.globalAlpha = clamp(s.life / 0.3, 0, 1);
          g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03); g.stroke();
        }
        g.restore();
        for (k = 0; k < debris.length; k++) {
          var d = debris[k];
          g.save();
          g.globalAlpha = clamp(d.life / 0.4, 0, 1);
          g.translate(d.x, d.y);
          g.rotate(d.rot);
          g.fillStyle = d.col;
          g.fillRect(-d.s / 2, -d.s / 3, d.s, d.s * 0.66);
          g.restore();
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
          api.drawToken(g, e.token, e.x, e.y + e.r + 22, { typed: 0, size: e.kind === 'elite' ? labelSize + 3 : labelSize });
        }
        if (locked && !locked.dead) {
          api.drawToken(g, locked.token, locked.x, locked.y + locked.r + 22, {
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
          enemies.length = 0; bullets.length = 0; sparks.length = 0; debris.length = 0; waves.length = 0;
          locked = null;
        }
      };
    }
  });
})();
