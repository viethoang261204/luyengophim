/* KeyQuest — Đường Đua Tốc Độ (passage racing game)
 * The player's car advances with every correct character; two AI rivals
 * drive at constant speeds derived from level.targetWpm (0.8x and 1.0x).
 * Visuals: CC0 pixel-art sprites, tiles, and multi-layer parallax backgrounds
 * (see assets/racer/CREDITS.md).
 */
(function () {
  'use strict';

  var W = 960, H = 540;
  var TAU = Math.PI * 2;
  var ROAD_TOP = 214, ROAD_BOT = 322;
  var PANEL = { x: 20, y: 334, w: 920, h: 192 };
  var PLAYER_SX = 300;          // screen x of the player car (camera anchor)
  var PX_PER_CHAR = 26;         // world pixels per typed character
  var PODIUM_TIME = 1.3;        // seconds of podium flourish before complete()

  // ---------- small helpers ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mod(a, b) { return ((a % b) + b) % b; }
  function easeOutBack(x) { var c = 1.70158; x = clamp(x, 0, 1) - 1; return 1 + (c + 1) * x * x * x + c * x * x; }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // Crisp stepped pixel-art box frame (no blurred edges, authentic arcade UI)
  function pxBox(g, x, y, w, h, fill, border, hi) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    g.fillStyle = border || '#0f172a';
    g.fillRect(x + 2, y, w - 4, h);
    g.fillRect(x, y + 2, w, h - 4);
    g.fillStyle = fill;
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    if (hi) {
      g.fillStyle = hi;
      g.fillRect(x + 4, y + 2, w - 8, 2);
    }
  }

  // ---------- CC0 pixel-art sprite loader & file://-safe tinting ----------
  var SPRITE_BASE = 'assets/racer/';
  var SPRITES = {};
  function preloadSprite(key) {
    if (!key) return null;
    if (SPRITES[key]) return SPRITES[key];
    var rec = { img: new Image(), ready: false, failed: false };
    rec.img.onload = function () { rec.ready = true; };
    rec.img.onerror = function () { rec.failed = true; };
    rec.img.src = SPRITE_BASE + key + '.png';
    SPRITES[key] = rec;
    return rec;
  }

  // Preload core shared assets eagerly
  var CORE_SPRITES = [
    'car_player', 'car_rival_a', 'car_rival_b',
    'fx_flame', 'fx_puff',
    'road_tile', 'curb_tile', 'barrier_tile', 'checker_line',
    'gantry_start', 'gantry_finish', 'lamp_post', 'grandstand', 'billboard',
    'start_lights', 'flag_checkered', 'trophy'
  ];
  for (var si = 0; si < CORE_SPRITES.length; si++) preloadSprite(CORE_SPRITES[si]);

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

  function drawSprite(g, key, dx, dy, scale) {
    var rec = SPRITES[key];
    if (!rec || !rec.ready || !rec.img.naturalWidth) return false;
    var s = scale || 1;
    g.imageSmoothingEnabled = false;
    g.drawImage(
      rec.img,
      0, 0, rec.img.naturalWidth, rec.img.naturalHeight,
      Math.round(dx), Math.round(dy),
      Math.round(rec.img.naturalWidth * s), Math.round(rec.img.naturalHeight * s)
    );
    return true;
  }

  function drawSpriteFrame(g, key, frameIdx, fw, fh, dx, dy, dw, dh, flashCol) {
    var rec = SPRITES[key];
    if (!rec || !rec.ready || !rec.img.naturalWidth) return false;
    var sx = frameIdx * fw;
    if (sx + fw > rec.img.naturalWidth) sx = 0;
    g.imageSmoothingEnabled = false;
    dx = Math.round(dx); dy = Math.round(dy);
    dw = Math.round(dw); dh = Math.round(dh);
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

  // Tile a pixel-art sprite horizontally at integer scale `sc` with seamless scrolling
  function drawTiledX(g, key, scrollX, y, sc) {
    var rec = SPRITES[key];
    if (!rec || !rec.ready || !rec.img.naturalWidth) return false;
    var tw = rec.img.naturalWidth * sc;
    var th = rec.img.naturalHeight * sc;
    var off = Math.round(mod(scrollX, tw));
    var ry = Math.round(y);
    g.imageSmoothingEnabled = false;
    for (var x = -off; x < W; x += tw) {
      g.drawImage(rec.img, 0, 0, rec.img.naturalWidth, rec.img.naturalHeight, x, ry, tw, th);
    }
    return true;
  }

  // ---------- 4 CC0 Pixel-Art Track Themes (rotate by world) ----------
  var TRACK_THEMES = [
    { // World 1, 5, 9: OutRun Neon Dusk
      name: 'outrun',
      fallbackSky: ['#120428', '#581c87', '#db2777'],
      sky: 'bg_outrun_sky',
      hero: { key: 'sun_outrun', x: 560, y: 38, par: 0.015, span: 60, sc: 2 },
      far: 'bg_outrun_far', farPar: 0.07, farY: ROAD_TOP - 134,
      near: 'bg_outrun_near', nearPar: 0.18, nearY: ROAD_TOP - 210,
      trees: null,
      lampGlow: 'rgba(254,240,138,0.22)',
      panelBorder: '#facc15'
    },
    { // World 2, 6, 10: Golden Sunset GP
      name: 'sunset',
      fallbackSky: ['#d97706', '#f59e0b', '#fdba74'],
      sky: 'bg_sunset_sky',
      hero: { key: 'cloud_sunset', x: 460, y: 12, par: 0.025, span: 1200, sc: 2, drift: 8 },
      far: 'bg_sunset_far', farPar: 0.07, farY: ROAD_TOP - 134,
      near: 'bg_sunset_near', nearPar: 0.18, nearY: ROAD_TOP - 210,
      trees: null,
      lampGlow: null,
      panelBorder: '#fb923c'
    },
    { // World 3, 7: Alpine Mountain Dusk
      name: 'alpine',
      fallbackSky: ['#312e81', '#7e4a6b', '#b97a89'],
      sky: 'bg_alpine_sky',
      hero: { key: 'moon_alpine', x: 618, y: 16, par: 0.01, span: 40, sc: 2 },
      far: 'bg_alpine_far', farPar: 0.06, farY: ROAD_TOP - 178,
      near: 'bg_alpine_mid', nearPar: 0.14, nearY: ROAD_TOP - 188,
      trees: 'bg_alpine_trees', treesPar: 0.32, treesY: ROAD_TOP - 102,
      lampGlow: 'rgba(254,240,138,0.2)',
      panelBorder: '#f472b6'
    },
    { // World 4, 8: Midnight Cyber GP
      name: 'night',
      fallbackSky: ['#020617', '#0f172a', '#1d4ed8'],
      sky: 'bg_night_sky',
      hero: { key: 'cloud_night', x: 460, y: 12, par: 0.025, span: 1200, sc: 2, drift: 6 },
      far: 'bg_night_far', farPar: 0.07, farY: ROAD_TOP - 134,
      near: 'bg_outrun_near', nearPar: 0.18, nearY: ROAD_TOP - 210,
      trees: null,
      lampGlow: 'rgba(56,189,248,0.22)',
      panelBorder: '#38bdf8'
    }
  ];

  function buildPassage(api) {
    var goal = Math.max(8, (api.level && api.level.goal) || 120);
    var txt = String(api.passage(goal) || '');
    var guard = 0;
    while (txt.length < goal * 0.9 && guard++ < 8) {
      var more = String(api.passage(Math.max(12, goal - txt.length - 1)) || '');
      if (!more) break;
      txt += ' ' + more;
    }
    txt = txt.replace(/\s+/g, ' ').trim();
    if (txt.length > goal * 1.15) {
      var cut = txt.lastIndexOf(' ', Math.floor(goal * 1.1));
      if (cut > goal * 0.7) txt = txt.slice(0, cut);
    }
    return txt || 'go go go';
  }

  // ---------- passage text panel (cursor, highlight, auto-scroll) ----------
  function makePanel(api, text, box, theme) {
    var FS = 24, LH = 38, PAD = 22;
    var lines = null, cw = 14, scroll = 0;

    function layout(g) {
      g.font = api.mono(FS, 600);
      cw = g.measureText('M').width || FS * 0.6;
      var cols = Math.max(8, Math.floor((box.w - PAD * 2) / cw) - 1);
      lines = [];
      var s = 0, n = text.length;
      while (s < n) {
        var e = Math.min(n, s + cols);
        if (e < n) {
          var b = text.lastIndexOf(' ', e);
          if (b >= s) e = b + 1; // keep the space at the end of the line
        }
        lines.push({ s: s, e: e });
        s = e;
      }
    }
    function lineOf(idx) {
      for (var k = 0; k < lines.length; k++) if (idx < lines[k].e) return k;
      return lines.length - 1;
    }

    return {
      update: function (dt, idx) {
        if (!lines) return;
        var target = Math.max(0, lineOf(idx) - 1) * LH;
        var maxS = Math.max(0, lines.length * LH - (box.h - PAD * 2));
        target = Math.min(target, maxS);
        scroll += (target - scroll) * Math.min(1, dt * 10);
      },
      draw: function (g, idx, errT, wrongCh, t) {
        if (!lines) layout(g);
        theme.bg(g, box, t);
        g.save();
        g.beginPath(); g.rect(box.x + 6, box.y + 6, box.w - 12, box.h - 12); g.clip();
        g.font = api.mono(FS, 600);
        g.textBaseline = 'middle';
        g.textAlign = 'left';
        var top = box.y + PAD - scroll;
        var x0 = box.x + PAD;
        // end of current word (for underline)
        var wordEnd = text.indexOf(' ', idx);
        if (wordEnd < 0) wordEnd = text.length;
        for (var li = 0; li < lines.length; li++) {
          var cy = top + li * LH + LH / 2;
          if (cy < box.y - LH || cy > box.y + box.h + LH) continue;
          var ln = lines[li];
          for (var i = ln.s; i < ln.e; i++) {
            var ch = text[i];
            var cx = x0 + (i - ln.s) * cw;
            if (i < idx) {
              if (ch !== ' ') { g.fillStyle = theme.typed; g.fillText(ch, cx, cy); }
            } else if (i === idx) {
              var err = errT > 0;
              var sh = err ? Math.sin(t * 80) * 6 * Math.min(1, errT / 0.3) : 0;
              var pulse = 0.75 + 0.25 * Math.sin(t * 8);
              g.save();
              g.shadowColor = err ? theme.err : theme.cur;
              g.shadowBlur = 14 * pulse;
              g.fillStyle = err ? theme.err : theme.cur;
              rr(g, cx - 3 + sh, cy - LH * 0.42, cw + 6, LH * 0.84, 4);
              g.fill();
              g.restore();
              g.fillStyle = theme.curText;
              if (ch === ' ') {
                g.globalAlpha = 0.7;
                g.fillRect(cx + cw * 0.15 + sh, cy + FS * 0.22, cw * 0.7, 3);
                g.fillRect(cx + cw * 0.15 + sh, cy + FS * 0.06, 2, FS * 0.18);
                g.fillRect(cx + cw * 0.85 - 2 + sh, cy + FS * 0.06, 2, FS * 0.18);
                g.globalAlpha = 1;
              } else {
                g.fillText(ch, cx + sh, cy);
              }
              // blinking caret
              if (Math.sin(t * 9) > -0.2) {
                g.fillStyle = err ? theme.err : theme.caret;
                g.fillRect(cx - 3 + sh, cy + LH * 0.42 + 2, cw + 6, 3);
              }
              // wrongly typed character floats above the cursor
              if (err && wrongCh) {
                g.save();
                g.globalAlpha = Math.min(1, errT / 0.2);
                g.font = api.mono(16, 800);
                g.fillStyle = theme.err;
                g.textAlign = 'center';
                g.fillText(wrongCh === ' ' ? '␣' : wrongCh, cx + cw / 2, cy - LH * 0.62 - (0.3 - errT) * 30);
                g.restore();
                g.font = api.mono(FS, 600);
                g.textAlign = 'left';
              }
            } else {
              if (i < wordEnd) {
                g.fillStyle = theme.word;
                g.fillRect(cx, cy + FS * 0.62, cw - 1, 2);
              }
              if (ch !== ' ') { g.fillStyle = theme.upcoming; g.fillText(ch, cx, cy); }
            }
          }
        }
        // soft fade at top / bottom edges
        var fh = 16;
        var gt = g.createLinearGradient(0, box.y + 4, 0, box.y + 4 + fh);
        gt.addColorStop(0, theme.fade); gt.addColorStop(1, theme.fade0);
        g.fillStyle = gt; g.fillRect(box.x + 4, box.y + 4, box.w - 8, fh);
        var gb = g.createLinearGradient(0, box.y + box.h - 4 - fh, 0, box.y + box.h - 4);
        gb.addColorStop(0, theme.fade0); gb.addColorStop(1, theme.fade);
        g.fillStyle = gb; g.fillRect(box.x + 4, box.y + box.h - 4 - fh, box.w - 8, fh);
        g.restore();
      }
    };
  }

  function makeArcadePanelTheme(accentCol) {
    return {
      typed: 'rgba(74,222,128,0.55)',
      upcoming: '#e2e8f0',
      cur: '#facc15',
      curText: '#0f172a',
      caret: '#fde68a',
      err: '#ef4444',
      word: 'rgba(148,163,184,0.35)',
      fade: 'rgba(15,23,42,1)',
      fade0: 'rgba(15,23,42,0)',
      bg: function (g, b) {
        // Stepped pixel-art arcade frame
        pxBox(g, b.x, b.y, b.w, b.h, '#0f172a', '#020617', null);
        // Inner retro bezel
        g.fillStyle = '#334155';
        g.fillRect(b.x + 4, b.y + 2, b.w - 8, 2);
        g.fillRect(b.x + 4, b.y + b.h - 4, b.w - 8, 2);
        g.fillRect(b.x + 2, b.y + 4, 2, b.h - 8);
        g.fillRect(b.x + b.w - 4, b.y + 4, 2, b.h - 8);
        // Accent corner brackets
        g.fillStyle = accentCol || '#facc15';
        g.fillRect(b.x + 4, b.y + 2, 18, 2);
        g.fillRect(b.x + 2, b.y + 4, 2, 14);
        g.fillRect(b.x + b.w - 22, b.y + 2, 18, 2);
        g.fillRect(b.x + b.w - 4, b.y + 4, 2, 14);
        g.fillRect(b.x + 4, b.y + b.h - 4, 18, 2);
        g.fillRect(b.x + 2, b.y + b.h - 18, 2, 14);
        g.fillRect(b.x + b.w - 22, b.y + b.h - 4, 18, 2);
        g.fillRect(b.x + b.w - 4, b.y + b.h - 18, 2, 14);
        // Subtle racing-flag pixel corner accent (top-right)
        for (var i = 0; i < 6; i++) for (var j = 0; j < 2; j++) {
          g.fillStyle = (i + j) % 2 ? 'rgba(248,250,252,0.16)' : 'rgba(2,6,23,0.35)';
          g.fillRect(b.x + b.w - 58 + i * 8, b.y + 8 + j * 8, 8, 8);
        }
      }
    };
  }

  // ---------- drawing: pixel-art cars ----------
  function drawCar(g, c, x, y, scaleInt, t) {
    var dw = c.fw * scaleInt;
    var dh = c.fh * scaleInt;
    var rx = Math.round(x);
    var ry = Math.round(y);
    var bx = Math.round(c.shakeX);
    var by = Math.round(c.bounce);

    // Crisp stepped pixel-art ground shadow beneath tires
    var sw = Math.round(dw * 0.88);
    g.fillStyle = 'rgba(2,6,23,0.48)';
    g.fillRect(rx - Math.round(sw / 2) + 4, ry - 4, sw - 8, 8);
    g.fillRect(rx - Math.round(sw / 2), ry - 2, sw, 4);

    g.save();
    g.translate(rx + bx, ry - by);
    // Subtle integer-friendly pitch during acceleration or mistake shake
    if (Math.abs(c.tilt) > 0.004) g.rotate(c.tilt);

    var dx = -Math.round(dw / 2);
    var dy = -dh + scaleInt; // tires sit firmly on lane line y

    // Animated pixel exhaust boost flame behind tailpipe
    if (c.flame > 0.05) {
      var flFrame = Math.floor(t * 22 + c.lane) % 3;
      var flSc = scaleInt;
      var flW = 12 * flSc;
      var flH = 7 * flSc;
      var flX = dx - flW + scaleInt * 2;
      var flY = dy + Math.round(dh * 0.52) - Math.round(flH / 2);
      if (!drawSpriteFrame(g, 'fx_flame', flFrame, 12, 7, flX, flY, flW, flH, null)) {
        g.fillStyle = '#fb923c';
        g.fillRect(flX + 8, flY + 4, flW - 8, flH - 8);
      }
    }

    // 2-frame wheel rotation driven by actual travel distance c.wheel
    var frameIdx = Math.floor(Math.abs(c.wheel) * 1.4) % 2;
    var flashCol = (c.shakeT > 0.16 && Math.floor(t * 24) % 2 === 0) ? 'rgba(248,113,113,0.75)' : null;
    var drawn = drawSpriteFrame(g, c.sprite, frameIdx, c.fw, c.fh, dx, dy, dw, dh, flashCol);
    if (!drawn) {
      // Graceful pixel fallback while sprite decodes
      pxBox(g, dx + 4, dy + 8, dw - 8, dh - 14, c.body, '#0f172a', c.light);
      g.fillStyle = c.accent;
      g.fillRect(dx + 8, dy + Math.round(dh * 0.45), dw - 16, 4);
      g.fillStyle = '#0f172a';
      g.fillRect(dx + 14, dy + dh - 14, 16, 14);
      g.fillRect(dx + dw - 30, dy + dh - 14, 16, 14);
    }
    g.restore();
  }

  // ---------- the game ----------
  TT.registerGame({
    id: 'racer',
    name: 'Đường Đua Tốc Độ',
    icon: '🏎️',
    desc: 'Gõ đúng đoạn văn để tăng tốc và vượt qua hai đối thủ',
    create: function (api) {
      var world = clamp((api.level && api.level.world) || 1, 1, 10);
      var T = TRACK_THEMES[(world - 1) % TRACK_THEMES.length];
      preloadSprite(T.sky);
      preloadSprite(T.far);
      preloadSprite(T.near);
      if (T.trees) preloadSprite(T.trees);
      if (T.hero) preloadSprite(T.hero.key);

      var text = buildPassage(api);
      var total = text.length;
      var targetWpm = Math.max(6, (api.level && api.level.targetWpm) || 20);
      var TRACK = Math.max(1200, total * PX_PER_CHAR);
      // Integer scales: rivals at 3x (crisp far/mid perspective), player F1 at 4x (hero foreground)
      var LANES = [
        { y: 248, s: 0.8, scale: 3 },
        { y: 282, s: 0.9, scale: 3 },
        { y: 318, s: 1.0, scale: 4 }
      ];

      function mkCar(o) {
        o.pos = 0; o.extra = 0; o.world = 0; o.vel = 0; o.coastV = 0;
        o.wheel = 0; o.bounce = 0; o.tilt = 0; o.shakeX = 0; o.flame = 0;
        o.finished = false; o.puffT = 0; o.shakeT = 0; o.finishAt = 0;
        return o;
      }
      var player = mkCar({
        name: 'BẠN', num: '1', lane: 2, player: true,
        sprite: 'car_player', fw: 38, fh: 15,
        body: '#ef4444', light: '#fca5a5', dark: '#7f1d1d', accent: '#fde047'
      });
      var rivalA = mkCar({
        name: 'Thỏ Xanh', num: '7', lane: 0, wpm: Math.round(targetWpm * 0.8),
        sprite: 'car_rival_a', fw: 37, fh: 15,
        body: '#3b82f6', light: '#93c5fd', dark: '#1e3a8a', accent: '#f8fafc'
      });
      var rivalB = mkCar({
        name: 'Báo Tím', num: '9', lane: 1, wpm: Math.round(targetWpm),
        sprite: 'car_rival_b', fw: 38, fh: 16,
        body: '#a855f7', light: '#d8b4fe', dark: '#4c1d95', accent: '#22d3ee'
      });
      rivalA.cps = rivalA.wpm * 5 / 60;
      rivalB.cps = rivalB.wpm * 5 / 60;
      var rivals = [rivalA, rivalB];
      var cars = [rivalA, rivalB, player]; // draw order: far lane -> near lane

      var puffs = [];
      var streaks = [];
      var panel = makePanel(api, text, PANEL, makeArcadePanelTheme(T.panelBorder));

      var t = 0, cd = 0, phase = 'count', raceT = 0, goT = 0;
      var idx = 0, errT = 0, wrongCh = '';
      var camX = 0, lead = 0;
      var finishT = 0, place = 0, standings = null, completed = false;
      var announce = [];  // {text, t, col}
      var startedSfx = false;

      api.setTarget(text[0]);
      api.progress(0, total);

      function worldOf(c) { return (c.pos / total) * TRACK + c.extra; }

      function spawnPuff(c, sy, sc, red) {
        if (puffs.length > 70) puffs.shift();
        var hw = (c.fw * sc) / 2;
        puffs.push({
          wx: c.world - hw - 4,
          y: sy - 4 * sc,
          sc: Math.max(2, sc - 1),
          life: 0,
          max: 0.65,
          red: !!red
        });
      }

      function finishRace() {
        phase = 'finish';
        finishT = 0;
        var done = [], left = [];
        for (var i = 0; i < rivals.length; i++) (rivals[i].finished ? done : left).push(rivals[i]);
        done.sort(function (a, b) { return a.finishAt - b.finishAt; });
        left.sort(function (a, b) { return b.pos - a.pos; });
        place = done.length + 1;
        standings = done.concat([player], left);
        player.finished = true;
        player.coastV = Math.max(player.vel, 160);
        api.setTarget(null);
        api.progress(total, total);
        api.sfx(place === 1 ? 'powerup' : 'coin');
        api.fx.flash(place === 1 ? 'rgba(250,204,21,0.35)' : 'rgba(255,255,255,0.25)');
        var cols = ['#facc15', '#ef4444', '#22d3ee', '#a3e635', '#f472b6'];
        for (var k = 0; k < 6; k++) api.fx.burst(200 + k * 112, 90 + (k % 2) * 40, cols[k % cols.length], 22);
      }

      function currentPlace() {
        var p = 1;
        for (var i = 0; i < rivals.length; i++) if (worldOf(rivals[i]) > worldOf(player) + 0.5) p++;
        return p;
      }

      // ---------- pixel-art background rendering ----------
      function drawSkyAndParallax(g) {
        // 1. Dithered pixel sky (tiled at 2x)
        if (!drawTiledX(g, T.sky, camX * 0.01, 0, 2)) {
          var gr = g.createLinearGradient(0, 0, 0, ROAD_TOP);
          gr.addColorStop(0, T.fallbackSky[0]);
          gr.addColorStop(0.55, T.fallbackSky[1]);
          gr.addColorStop(1, T.fallbackSky[2]);
          g.fillStyle = gr;
          g.fillRect(0, 0, W, ROAD_TOP);
        }

        // 2. Hero sky centerpiece (pixel retro sun, moon, or billowing sunset/night cloud)
        if (T.hero) {
          var h = T.hero;
          var hx;
          if (h.drift) {
            hx = mod(h.x - t * h.drift - camX * h.par, h.span) - 240;
          } else {
            hx = h.x - mod(camX * h.par, h.span);
          }
          drawSprite(g, h.key, hx, h.y, h.sc);
        }

        // 3. Far parallax skyline / distant peak (2x integer scale)
        drawTiledX(g, T.far, camX * T.farPar, T.farY, 2);

        // 4. Near parallax neon city / mountain range (2x integer scale)
        drawTiledX(g, T.near, camX * T.nearPar, T.nearY, 2);

        // 5. Optional pine forest band (Alpine Dusk theme)
        if (T.trees) {
          drawTiledX(g, T.trees, camX * T.treesPar, T.treesY, 2);
        }
      }

      function drawTracksideScenery(g) {
        var P = 760;
        var off = Math.round(mod(camX * 0.55, P));
        var base = ROAD_TOP - 12; // sits cleanly behind the red/white safety barrier
        var cheerFrame = Math.floor(t * (phase === 'finish' ? 7 : 3)) % 2;

        for (var k = -1; k < 3; k++) {
          var ox = k * P - off;
          if (ox > W + 40 || ox + P < -40) continue;

          // Cheering pixel stadium grandstand (160x40 @ 2x = 320x80)
          var gx = ox + 24;
          if (gx < W && gx + 320 > 0) {
            if (!drawSpriteFrame(g, 'grandstand', cheerFrame, 160, 40, gx, base - 80, 320, 80, null)) {
              pxBox(g, gx, base - 72, 320, 72, '#334155', '#0f172a', '#ef4444');
            }
          }

          // Streetlamp 1 (15x29 @ 2x = 30x58)
          var l1x = ox + 372;
          if (l1x < W + 20 && l1x + 30 > -20) {
            drawSprite(g, 'lamp_post', l1x, base - 58, 2);
            if (T.lampGlow) {
              g.fillStyle = T.lampGlow;
              g.fillRect(l1x + 2, base - 50, 8, 6);
              g.fillRect(l1x + 20, base - 50, 8, 6);
            }
          }

          // KEYQUEST GRAND PRIX pixel billboard (88x40 @ 2x = 176x80)
          var bx = ox + 432;
          if (bx < W && bx + 176 > 0) {
            if (!drawSprite(g, 'billboard', bx, base - 80, 2)) {
              pxBox(g, bx, base - 76, 176, 52, '#f59e0b', '#0f172a', '#fde047');
            }
          }

          // Streetlamp 2
          var l2x = ox + 656;
          if (l2x < W + 20 && l2x + 30 > -20) {
            drawSprite(g, 'lamp_post', l2x, base - 58, 2);
            if (T.lampGlow) {
              g.fillStyle = T.lampGlow;
              g.fillRect(l2x + 2, base - 50, 8, 6);
              g.fillRect(l2x + 20, base - 50, 8, 6);
            }
          }
        }
      }

      function drawRoad(g) {
        var sx = Math.round(camX);

        // Top red/white trackside safety barrier (24x9 @ 2x = 48x18)
        if (!drawTiledX(g, 'barrier_tile', sx, ROAD_TOP - 16, 2)) {
          g.fillStyle = '#475569';
          g.fillRect(0, ROAD_TOP - 14, W, 14);
        }

        // 3-lane pixel asphalt road (64x54 @ 2x = 128x108, exact ROAD_TOP..ROAD_BOT)
        if (!drawTiledX(g, 'road_tile', sx, ROAD_TOP, 2)) {
          g.fillStyle = '#242c3b';
          g.fillRect(0, ROAD_TOP, W, ROAD_BOT - ROAD_TOP);
        }

        // Top red/white rumble curb (24x4 @ 2x = 48x8)
        if (!drawTiledX(g, 'curb_tile', sx, ROAD_TOP - 2, 2)) {
          g.fillStyle = '#ef4444';
          g.fillRect(0, ROAD_TOP - 2, W, 6);
        }

        // Bottom red/white rumble curb (24x4 @ 2x = 48x8)
        if (!drawTiledX(g, 'curb_tile', sx, ROAD_BOT, 2)) {
          g.fillStyle = '#ef4444';
          g.fillRect(0, ROAD_BOT, W, 8);
        }

        // Dark arcade console deck beneath track
        g.fillStyle = '#0b1020';
        g.fillRect(0, ROAD_BOT + 8, W, H - ROAD_BOT - 8);
      }

      function drawLineMarker(g, wx, kind) {
        var x = Math.round(PLAYER_SX + lead + (wx - camX));
        if (x < -100 || x > W + 100) return;
        // Checkered road strip (12x54 @ 2x = 24x108)
        if (!drawSprite(g, 'checker_line', x - 12, ROAD_TOP, 2)) {
          g.fillStyle = '#f8fafc';
          g.fillRect(x - 10, ROAD_TOP, 20, ROAD_BOT - ROAD_TOP);
        }
        // Overhead pixel truss gantry (76x54 @ 2x = 152x108)
        var gKey = kind === 'start' ? 'gantry_start' : 'gantry_finish';
        if (!drawSprite(g, gKey, x - 76, ROAD_TOP - 108, 2)) {
          pxBox(g, x - 70, ROAD_TOP - 100, 140, 32, kind === 'start' ? '#16a34a' : '#dc2626', '#0f172a', '#fff');
        }
      }

      function drawPuffs(g) {
        for (var i = 0; i < puffs.length; i++) {
          var p = puffs[i];
          var k = p.life / p.max;
          var x = Math.round(PLAYER_SX + lead + (p.wx - camX) - k * 28);
          var y = Math.round(p.y - k * 10);
          var fr = Math.min(2, Math.floor(k * 3));
          var sc = p.sc;
          var sz = 8 * sc;
          g.save();
          g.globalAlpha = clamp(1 - k * 0.85, 0.1, 0.9);
          var tint = p.red ? '#f87171' : null;
          if (!drawSpriteFrame(g, 'fx_puff', fr, 8, 8, x - sz / 2, y - sz / 2, sz, sz, tint)) {
            g.fillStyle = p.red ? '#f87171' : '#cbd5e1';
            g.fillRect(x - 4, y - 4, 8, 8);
          }
          g.restore();
        }
      }

      function drawNameTag(g, c, x, y, sc) {
        var label = c.player ? 'BẠN' : c.name + ' · ' + c.wpm + ' WPM';
        g.font = api.font(12, 800);
        var w = Math.ceil(g.measureText(label).width) + 14;
        var h = 20;
        var halfW = Math.round((c.fw * sc) / 2);
        // Sit cleanly in the car's own lane beside the nose so no car sprite is ever obscured
        var ty = Math.round(y - 16);
        var onRight = (x + halfW + w + 18) < W;
        var bx = onRight ? Math.round(x + halfW + 10) : Math.round(x - halfW - w - 10);
        var fill = c.player ? '#dc2626' : 'rgba(15,23,42,0.88)';
        var hi = c.player ? '#fde047' : c.body;
        pxBox(g, bx, ty - 10, w, h, fill, '#020617', hi);
        // tiny horizontal pixel pointer toward the car
        if (onRight) {
          g.fillStyle = '#020617';
          g.fillRect(bx - 2, ty - 3, 2, 6);
          g.fillRect(bx - 4, ty - 1, 2, 2);
          g.fillStyle = fill;
          g.fillRect(bx - 2, ty - 2, 4, 4);
        } else {
          g.fillStyle = '#020617';
          g.fillRect(bx + w, ty - 3, 2, 6);
          g.fillRect(bx + w + 2, ty - 1, 2, 2);
          g.fillStyle = fill;
          g.fillRect(bx + w - 2, ty - 2, 4, 4);
        }
        g.fillStyle = '#ffffff';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(label, bx + Math.round(w / 2), ty + 0.5);
      }

      function drawOffscreen(g, c, x, y) {
        var right = x > W;
        var ax = right ? W - 20 : 20;
        var ry = Math.round(y);
        var dist = Math.round(Math.abs(c.world - player.world) / 10);
        // Pixel arrow badge
        pxBox(g, right ? ax - 10 : ax - 8, ry - 10, 18, 20, c.body, '#020617', c.light);
        g.fillStyle = '#ffffff';
        g.font = api.font(12, 900);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(right ? '▶' : '◀', ax + (right ? -1 : 1), ry + 0.5);

        var txt = (right ? '+' : '-') + dist + 'm';
        g.font = api.font(12, 800);
        var tw = Math.ceil(g.measureText(txt).width) + 10;
        pxBox(g, right ? ax - tw - 14 : ax + 14, ry - 10, tw, 20, 'rgba(15,23,42,0.88)', '#020617', c.body);
        g.fillStyle = '#f8fafc';
        g.textAlign = 'center';
        g.fillText(txt, right ? ax - tw / 2 - 14 : ax + tw / 2 + 14, ry + 0.5);
      }

      function drawMiniMap(g) {
        var x0 = 330, x1 = 626, y = 22;
        pxBox(g, x0 - 18, y - 14, x1 - x0 + 56, 28, 'rgba(15,23,42,0.88)', '#020617', '#475569');
        // Pixel track bar
        g.fillStyle = '#334155';
        g.fillRect(x0, y - 2, x1 - x0, 4);
        g.fillStyle = '#94a3b8';
        for (var dx = x0; dx < x1; dx += 12) g.fillRect(dx, y - 1, 6, 2);

        // Waving pixel checkered flag at finish end
        var ff = Math.floor(t * 5) % 2;
        if (!drawSpriteFrame(g, 'flag_checkered', ff, 14, 12, x1 + 6, y - 11, 28, 24, null)) {
          g.fillStyle = '#f8fafc';
          g.fillRect(x1 + 8, y - 8, 12, 10);
        }

        // Racer markers (crisp pixel squares with borders)
        for (var k = 0; k < cars.length; k++) {
          var c = cars[k];
          var f = clamp(c.pos / total, 0, 1);
          var px = Math.round(x0 + f * (x1 - x0));
          var sz = c.player ? 12 : 10;
          var my = y - Math.round(sz / 2) + (c.player ? 0 : (k === 0 ? -2 : 2));
          g.fillStyle = '#020617';
          g.fillRect(px - Math.round(sz / 2) - 2, my - 2, sz + 4, sz + 4);
          g.fillStyle = '#ffffff';
          g.fillRect(px - Math.round(sz / 2) - 1, my - 1, sz + 2, sz + 2);
          g.fillStyle = c.body;
          g.fillRect(px - Math.round(sz / 2), my, sz, sz);
        }
      }

      function drawHud(g) {
        var mins = raceT / 60;
        var wpm = phase === 'count' || raceT < 1.5 ? 0 : Math.round(idx / 5 / mins);
        pxBox(g, 16, 46, 134, 52, 'rgba(15,23,42,0.88)', '#020617', '#facc15');
        g.fillStyle = '#94a3b8';
        g.font = api.font(11, 800);
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText('TỐC ĐỘ', 28, 60);
        g.fillStyle = '#facc15';
        g.font = api.font(24, 900);
        g.fillText(wpm ? String(wpm) : '--', 28, 83);
        g.fillStyle = '#e2e8f0';
        g.font = api.font(12, 800);
        g.fillText('WPM', 88, 85);

        var p = phase === 'finish' ? place : currentPlace();
        var rankCol = p === 1 ? '#facc15' : p === 2 ? '#e2e8f0' : '#fb923c';
        pxBox(g, W - 150, 46, 134, 52, 'rgba(15,23,42,0.88)', '#020617', rankCol);
        g.fillStyle = '#94a3b8';
        g.font = api.font(11, 800);
        g.fillText('HẠNG', W - 138, 60);
        g.fillStyle = rankCol;
        g.font = api.font(26, 900);
        g.fillText(p + '', W - 138, 83);
        g.fillStyle = '#e2e8f0';
        g.font = api.font(13, 800);
        g.fillText('/ 3', W - 114, 85);
      }

      function drawCountdown(g) {
        var cx = W / 2, cy = 114;
        var n = Math.floor(cd);
        var state = phase === 'count' ? clamp(n, 0, 2) : 3;
        // Pixel F1 starting lights (56x22 @ 3x = 168x66)
        if (!drawSpriteFrame(g, 'start_lights', state, 56, 22, cx - 84, cy - 33, 168, 66, null)) {
          pxBox(g, cx - 84, cy - 33, 168, 66, '#1e293b', '#020617', '#64748b');
        }
        var label, k;
        if (phase === 'count') { label = String(3 - n); k = cd - n; }
        else { label = 'GO!'; k = goT; }
        var sc = 1 + 0.85 * Math.max(0, 1 - k * 4);
        g.save();
        g.translate(cx, cy + 72);
        g.scale(sc, sc);
        g.globalAlpha = phase === 'count' ? 1 : clamp(1 - (goT - 0.4) / 0.4, 0, 1);
        g.font = api.font(52, 900);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 8; g.strokeStyle = '#0f172a';
        g.strokeText(label, 0, 0);
        g.fillStyle = phase === 'count' ? '#fde047' : '#4ade80';
        g.fillText(label, 0, 0);
        g.restore();
      }

      function drawPodium(g) {
        var k = clamp(finishT / 0.35, 0, 1);
        g.fillStyle = 'rgba(2,6,23,' + (0.62 * k) + ')';
        g.fillRect(0, 0, W, ROAD_BOT + 8);
        var cx = W / 2, base = 308;
        var order = [1, 0, 2]; // 2nd left, 1st centre, 3rd right
        var heights = [68, 96, 48];
        var cols = ['#cbd5e1', '#facc15', '#fb923c'];
        var darks = ['#64748b', '#a16207', '#c2410c'];

        for (var s = 0; s < 3; s++) {
          var rank = order[s];
          var e = easeOutBack((finishT - 0.1 - s * 0.08) / 0.45);
          var h = Math.max(8, Math.round(heights[s] * e));
          var x = cx - 216 + s * 144;
          // Crisp pixel-art podium block
          pxBox(g, x, base - h, 144, h + 4, darks[s], '#020617', cols[s]);
          g.fillStyle = cols[s];
          g.fillRect(x + 4, base - h + 4, 136, Math.min(26, Math.max(4, h - 8)));
          if (e > 0.3) {
            g.fillStyle = '#0f172a';
            g.font = api.font(24, 900);
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(String(rank + 1), x + 72, base - h + 17);
            var c = standings[rank];
            if (c) {
              var bob = Math.round(Math.sin(t * 6 + s) * 2);
              drawCar(g, c, x + 72, base - h - 2 + bob, 3, t);
              g.font = api.font(13, 800);
              g.fillStyle = c.player ? '#fde047' : '#e2e8f0';
              g.fillText(c.name, x + 72, base - h - 54);
            }
          }
        }

        // Golden pixel trophy & waving checkered flags beside victory title
        var titles = ['VÔ ĐỊCH!', 'HẠNG NHÌ!', 'HẠNG BA'];
        var ts = easeOutBack(finishT / 0.4);
        var ff = Math.floor(t * 6) % 2;
        g.save();
        g.translate(cx, 78);
        g.scale(ts, ts);
        if (place === 1) {
          drawSprite(g, 'trophy', -170, -26, 3);
          drawSpriteFrame(g, 'flag_checkered', ff, 14, 12, 126, -18, 42, 36, null);
        } else {
          drawSpriteFrame(g, 'flag_checkered', ff, 14, 12, -168, -18, 42, 36, null);
          drawSpriteFrame(g, 'flag_checkered', (ff + 1) % 2, 14, 12, 126, -18, 42, 36, null);
        }
        g.font = api.font(44, 900);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 8; g.strokeStyle = '#0f172a';
        g.strokeText(titles[place - 1], 0, 0);
        g.fillStyle = place === 1 ? '#facc15' : '#f8fafc';
        g.fillText(titles[place - 1], 0, 0);
        g.restore();
      }

      return {
        onKey: function (ch) {
          if (phase !== 'race') return;
          var need = text[idx];
          if (ch === need) {
            idx++;
            api.hit();
            player.flame = 1;
            if (idx >= total) { finishRace(); return; }
            api.setTarget(text[idx]);
            api.progress(idx, total);
          } else {
            api.miss();
            errT = 0.3;
            wrongCh = ch;
            player.shakeT = 0.3;
            spawnPuff(player, LANES[player.lane].y, LANES[player.lane].scale, true);
          }
        },

        update: function (dt) {
          t += dt;
          if (errT > 0) errT = Math.max(0, errT - dt);
          panel.update(dt, idx);

          if (phase === 'count') {
            if (!startedSfx) { startedSfx = true; api.sfx('pop'); }
            var prev = Math.floor(cd);
            cd += dt;
            if (Math.floor(cd) !== prev) {
              if (cd >= 3) { phase = 'race'; goT = 0; api.sfx('whoosh'); api.fx.shake(4); }
              else api.sfx('pop');
            }
          } else {
            raceT += dt;
            goT += dt;
          }

          // rivals
          var racing = phase !== 'count';
          for (var r = 0; r < rivals.length; r++) {
            var rv = rivals[r];
            if (!racing) { rv.vel = 0; continue; }
            if (!rv.finished) {
              rv.pos = Math.min(total, rv.pos + rv.cps * dt);
              rv.vel = rv.cps * (TRACK / total);
              rv.flame = 0.45 + 0.2 * Math.sin(t * 13 + r);
              if (rv.pos >= total) {
                rv.finished = true;
                rv.finishAt = raceT;
                rv.coastV = rv.vel;
                if (phase === 'race') announce.push({ text: rv.name + ' đã về đích!', t: 0, col: rv.body });
              }
            } else {
              rv.extra += rv.coastV * dt;
              rv.coastV *= Math.exp(-dt * 1.6);
              rv.vel = rv.coastV;
              rv.flame = 0;
            }
          }

          // player
          var prevW = player.world;
          if (!player.finished) {
            player.pos += (idx - player.pos) * Math.min(1, dt * 7);
          } else {
            player.pos += (total - player.pos) * Math.min(1, dt * 7);
            player.extra += player.coastV * dt;
            player.coastV *= Math.exp(-dt * 1.4);
          }
          for (var i = 0; i < cars.length; i++) cars[i].world = worldOf(cars[i]);
          var instV = dt > 0 ? (player.world - prevW) / dt : 0;
          player.vel += (instV - player.vel) * Math.min(1, dt * 6);
          player.flame = Math.max(0, player.flame - dt * 3);
          lead += (clamp(player.vel * 0.25, 0, 70) - lead) * Math.min(1, dt * 2);
          camX = player.world;

          if (player.shakeT > 0) {
            player.shakeT -= dt;
            player.shakeX = Math.sin(t * 90) * 4 * Math.max(0, player.shakeT / 0.3);
            player.tilt = Math.sin(t * 50) * 0.03;
          } else { player.shakeX = 0; player.tilt = -clamp(player.flame * 0.025, 0, 0.025); }

          for (var j = 0; j < cars.length; j++) {
            var c = cars[j];
            c.wheel += (c.vel * dt) / 12;
            c.bounce = Math.abs(Math.sin(t * 28 + j * 2)) * Math.min(2, c.vel / 110);
            c.puffT -= dt * Math.min(14, c.vel / 18);
            if (c.puffT < 0 && c.vel > 15) {
              c.puffT = 1;
              spawnPuff(c, LANES[c.lane].y, LANES[c.lane].scale, false);
            }
          }
          for (var p = puffs.length - 1; p >= 0; p--) {
            puffs[p].life += dt;
            if (puffs[p].life >= puffs[p].max) puffs.splice(p, 1);
          }
          // pixel speed streaks
          if (player.vel > 90 && streaks.length < 14 && Math.random() < dt * player.vel / 25) {
            streaks.push({ x: W + 20, y: Math.round(api.rand(ROAD_TOP + 10, ROAD_BOT - 6) / 2) * 2, len: Math.round(api.rand(36, 96) / 2) * 2, life: 0 });
          }
          for (var s = streaks.length - 1; s >= 0; s--) {
            var st = streaks[s];
            st.life += dt;
            st.x -= (600 + player.vel * 2) * dt;
            if (st.x + st.len < -20) streaks.splice(s, 1);
          }
          for (var a = announce.length - 1; a >= 0; a--) {
            announce[a].t += dt;
            if (announce[a].t > 2.2) announce.splice(a, 1);
          }

          if (phase === 'finish') {
            finishT += dt;
            if (finishT > 0.5 && finishT - dt <= 0.5) api.fx.burst(W / 2, 110, '#facc15', 30);
            if (finishT >= PODIUM_TIME && !completed) {
              completed = true;
              api.complete();
            }
          }
        },

        render: function (g) {
          g.imageSmoothingEnabled = false;
          drawSkyAndParallax(g);
          drawTracksideScenery(g);
          drawRoad(g);
          drawLineMarker(g, 60, 'start');
          drawLineMarker(g, TRACK + 60, 'finish');

          // Crisp 2px pixel speed lines
          g.fillStyle = 'rgba(248,250,252,0.3)';
          for (var s = 0; s < streaks.length; s++) {
            g.fillRect(Math.round(streaks[s].x), streaks[s].y, streaks[s].len, 2);
          }

          drawPuffs(g);

          for (var i = 0; i < cars.length; i++) {
            var c = cars[i];
            var L = LANES[c.lane];
            var x = PLAYER_SX + lead + (c.world - camX);
            if (x > W + 80 || x < -80) continue;
            drawCar(g, c, x, L.y, L.scale, t);
          }
          if (phase !== 'finish') {
            for (var ti = 0; ti < cars.length; ti++) {
              var tc = cars[ti];
              var TL = LANES[tc.lane];
              var tx = PLAYER_SX + lead + (tc.world - camX);
              if (tx > W + 80 || tx < -80) drawOffscreen(g, tc, tx, TL.y - 16);
              else drawNameTag(g, tc, tx, TL.y, TL.scale);
            }
          }

          drawMiniMap(g);
          if (phase !== 'finish') drawHud(g);

          for (var a = 0; a < announce.length; a++) {
            var an = announce[a];
            var al = clamp(Math.min(an.t / 0.2, (2.2 - an.t) / 0.4), 0, 1);
            g.save();
            g.globalAlpha = al;
            g.font = api.font(16, 900);
            g.textAlign = 'center'; g.textBaseline = 'middle';
            var aw = Math.ceil(g.measureText(an.text).width) + 28;
            pxBox(g, W / 2 - aw / 2, 50 + a * 34, aw, 28, 'rgba(15,23,42,0.92)', '#020617', an.col);
            g.fillStyle = an.col;
            g.fillText(an.text, W / 2, 64.5 + a * 34);
            g.restore();
          }

          if (phase === 'count' || (phase === 'race' && goT < 0.8)) drawCountdown(g);
          if (phase === 'finish') drawPodium(g);

          panel.draw(g, idx, errT, wrongCh, t);
          if (phase === 'count') {
            g.fillStyle = 'rgba(2,6,23,0.48)';
            g.fillRect(PANEL.x + 2, PANEL.y + 2, PANEL.w - 4, PANEL.h - 4);
            g.fillStyle = '#fde68a';
            g.font = api.font(18, 800);
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText('Chuẩn bị... đặt tay lên hàng phím cơ sở!', W / 2, PANEL.y + PANEL.h - 24);
          }
        },

        destroy: function () { puffs.length = 0; streaks.length = 0; }
      };
    }
  });
})();
