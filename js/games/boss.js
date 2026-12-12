/* KeyQuest — Trận Đánh Boss (passage boss fight, checkpoint of every world)
 * Every correct character fires a magic bolt at the boss (HP = passage length).
 * The boss charges an attack on a timer; each completed word pushes the charge back.
 */
(function () {
  'use strict';

  var W = 960, H = 540;
  var TAU = Math.PI * 2;
  var GROUND = 300, SCENE_H = 334;
  var PANEL = { x: 72, y: 342, w: 816, h: 184 };
  var HERO_X = 150, BOSS_X = 712;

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
  function hash(n) { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); }

  // Boss passages are graded by world (see levels.js):
  //  - worlds 1-2: short text of unaccented Vietnamese words using only the keys learned so far (IME off)
  //  - world 3+  : Vietnamese with accents (Unikey/EVKey/Telex); plain sentences first, numbers/symbols later
  function buildPassage(api) {
    var lv = api.level || {};
    var goal = Math.max(20, lv.goal || 120);
    if (!lv.vi) {
      var txt = String(api.passage(goal) || '');
      var guard = 0;
      while (txt.length < goal * 0.85 && guard++ < 8) txt += ' ' + String(api.passage(Math.max(10, goal - txt.length - 1)) || '');
      txt = txt.replace(/\s+/g, ' ').trim();
      if (txt.length > goal * 1.15) { var cut = txt.lastIndexOf(' ', Math.floor(goal * 1.1)); if (cut > goal * 0.6) txt = txt.slice(0, cut); }
      return txt || 'da la ha';
    }
    var C = TT.content || {};
    var pool = (C.VI || []).concat(C.VI_SENTENCES || []);
    var w = lv.world || 3;
    pool = pool.filter(function (s) {
      if (w <= 4 && /[0-9@#$%&*=()\[\]{}<>\/"]/.test(s)) return false; // no digits/symbols before their worlds
      if (w <= 3 && s.length > 70) return false;                          // first accented boss: short sentences
      return true;
    });
    if (!pool.length) return 'Học, học nữa, học mãi.';
    var bag = pool.slice(), out = '';
    while (bag.length) {
      var room = goal * 1.15 - out.length - (out ? 1 : 0);
      var fit = bag.filter(function (s) { return s.length <= room; });
      if (!fit.length) {
        if (out) break;
        fit = [bag.reduce(function (m, s) { return s.length < m.length ? s : m; })];
      }
      var pickS = fit[(Math.random() * fit.length) | 0];
      bag.splice(bag.indexOf(pickS), 1);
      out += (out ? ' ' : '') + pickS;
      if (out.length >= goal * 0.85) break;
    }
    return out.normalize('NFC').replace(/\s+/g, ' ').trim();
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
      draw: function (g, idx, errT, wrongCh, t, wrongAt, soft) {
        if (!lines) layout(g);
        theme.bg(g, box, t);
        g.save();
        g.beginPath(); g.rect(box.x + 4, box.y + 4, box.w - 8, box.h - 8); g.clip();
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
              if (wrongAt && wrongAt[i]) {
                g.fillStyle = theme.err;
                if (ch !== ' ') g.fillText(ch, cx, cy);
                g.fillRect(cx, cy + FS * 0.62, cw - 1, 2);
              } else if (ch !== ' ') { g.fillStyle = theme.typed; g.fillText(ch, cx, cy); }
            } else if (i === idx) {
              var err = errT > 0 || !!soft;
              var sh = errT > 0 ? Math.sin(t * 80) * 6 * Math.min(1, errT / 0.3) : 0;
              var pulse = 0.75 + 0.25 * Math.sin(t * 8);
              g.save();
              g.shadowColor = err ? theme.err : theme.cur;
              g.shadowBlur = 16 * pulse;
              g.fillStyle = err ? theme.err : theme.cur;
              rr(g, cx - 3 + sh, cy - LH * 0.42, cw + 6, LH * 0.84, 6);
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
              if (errT > 0 && wrongCh) {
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
        var gt = g.createLinearGradient(0, box.y, 0, box.y + fh);
        gt.addColorStop(0, theme.fade); gt.addColorStop(1, theme.fade0);
        g.fillStyle = gt; g.fillRect(box.x, box.y, box.w, fh);
        var gb = g.createLinearGradient(0, box.y + box.h - fh, 0, box.y + box.h);
        gb.addColorStop(0, theme.fade0); gb.addColorStop(1, theme.fade);
        g.fillStyle = gb; g.fillRect(box.x, box.y + box.h - fh, box.w, fh);
        g.restore();
      }
    };
  }

  function lerp(a, b, k) { return a + (b - a) * k; }
  function easeOutBounce(x) {
    var n = 7.5625, d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) { x -= 1.5 / d; return n * x * x + 0.75; }
    if (x < 2.5 / d) { x -= 2.25 / d; return n * x * x + 0.9375; }
    x -= 2.625 / d; return n * x * x + 0.984375;
  }

  // ---------- scroll (parchment) panel theme ----------
  var PARCHMENT = {
    typed: 'rgba(21,128,61,0.55)',
    upcoming: '#3b2414',
    cur: '#7c3aed',
    curText: '#ffffff',
    caret: '#a78bfa',
    err: '#dc2626',
    word: 'rgba(59,36,20,0.3)',
    fade: 'rgba(236,220,182,1)',
    fade0: 'rgba(236,220,182,0)',
    bg: function (g, b) {
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.55)';
      g.shadowBlur = 18;
      g.shadowOffsetY = 5;
      var gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
      gr.addColorStop(0, '#f3e7c9'); gr.addColorStop(0.5, '#ecdcb6'); gr.addColorStop(1, '#dcc493');
      g.fillStyle = gr;
      g.fillRect(b.x, b.y, b.w, b.h);
      g.restore();
      // aged edges
      g.strokeStyle = 'rgba(120,80,40,0.35)';
      g.lineWidth = 3;
      g.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
      // rolled ends
      for (var s = 0; s < 2; s++) {
        var x = s ? b.x + b.w - 6 : b.x - 22;
        var rg = g.createLinearGradient(x, 0, x + 28, 0);
        rg.addColorStop(0, '#6b3f1d'); rg.addColorStop(0.45, '#c08a4e'); rg.addColorStop(1, '#5a3417');
        g.fillStyle = rg;
        rr(g, x, b.y - 10, 28, b.h + 20, 12); g.fill();
        g.fillStyle = '#facc15';
        rr(g, x + 4, b.y - 16, 20, 8, 3); g.fill();
        rr(g, x + 4, b.y + b.h + 8, 20, 8, 3); g.fill();
      }
    }
  };

  // ---------- boss roster (one per world) ----------
  var BOSSES = [
    { form: 'slime', name: 'Vua Slime', c1: '#4ade80', c2: '#15803d', c3: '#bbf7d0', glow: '#a3e635', atk: '#86efac',
      sprite: 'boss1_slime', fw: 36, fh: 36, scale: 6, yOff: 22, shadowRx: 96, mouth: [-46, -54],
      sky: ['#0b1d1a', '#123a2c', '#2f5d3a'], sil: 'trees', ground: ['#2d4a22', '#14240f'], amb: 'fireflies', moon: true },
    { form: 'golem', name: 'Golem Đá', c1: '#a8a29e', c2: '#57534e', c3: '#d6d3d1', glow: '#fb923c', atk: '#a8a29e',
      sprite: 'boss2_golem', fw: 34, fh: 34, scale: 6, yOff: 10, shadowRx: 92, mouth: [-72, -130],
      sky: ['#0c0a09', '#1c1917', '#3f2a1d'], sil: 'crystals', ground: ['#44403c', '#1c1917'], amb: 'dust' },
    { form: 'dragon', name: 'Rồng Lửa', c1: '#ef4444', c2: '#7f1d1d', c3: '#fca5a5', glow: '#f97316', atk: '#f97316',
      sprite: 'boss3_fire_dragon', fw: 32, fh: 32, scale: 6, yOff: 6, shadowRx: 96, mouth: [-84, -118],
      belly: '#fcd34d', horn: '#fef3c7', sky: ['#1a0505', '#5b1010', '#c2410c'], sil: 'volcano', ground: ['#3b0d0d', '#140404'], amb: 'embers', lava: true },
    { form: 'robot', name: 'Robot Thép', c1: '#94a3b8', c2: '#334155', c3: '#e2e8f0', glow: '#ef4444', atk: '#ef4444',
      sprite: 'boss4_robot', fw: 32, fh: 32, scale: 6, yOff: 6, shadowRx: 90, mouth: [-12, -170],
      sky: ['#020617', '#1e293b', '#475569'], sil: 'towers', ground: ['#374151', '#111827'], amb: 'rain', storm: true },
    { form: 'wizard', name: 'Phù Thủy Bóng Tối', c1: '#6d28d9', c2: '#1e1b4b', c3: '#facc15', glow: '#c084fc', atk: '#a855f7',
      sprite: 'boss5_wizard', fw: 32, fh: 32, scale: 6, yOff: 6, shadowRx: 80, mouth: [-66, -160],
      sky: ['#0f0420', '#2e1065', '#6b21a8'], sil: 'castle', ground: ['#3b3150', '#140d22'], amb: 'stars', moon: true },
    { form: 'dragon', name: 'Rồng Băng', c1: '#38bdf8', c2: '#1e3a8a', c3: '#e0f2fe', glow: '#67e8f9', atk: '#a5f3fc',
      sprite: 'boss6_ice_dragon', fw: 32, fh: 32, scale: 6, yOff: 6, shadowRx: 96, mouth: [-82, -106],
      belly: '#e0f2fe', horn: '#f8fafc', sky: ['#0c1e3a', '#1e3a8a', '#7dd3fc'], sil: 'icebergs', ground: ['#dbeafe', '#93c5fd'], amb: 'snow' },
    { form: 'octopus', name: 'Bạch Tuộc Khổng Lồ', c1: '#f472b6', c2: '#9d174d', c3: '#fbcfe8', glow: '#fde047', atk: '#312e81',
      sprite: 'boss7_octopus', fw: 32, fh: 32, scale: 6, yOff: 6, shadowRx: 96, mouth: [-52, -92],
      sky: ['#082f49', '#0e7490', '#22d3ee'], sil: 'coral', ground: ['#d6b77a', '#8a6d3b'], amb: 'bubbles' },
    { form: 'octopus', name: 'Kraken', c1: '#14b8a6', c2: '#134e4a', c3: '#99f6e4', glow: '#a3e635', atk: '#2dd4bf', kraken: true,
      sprite: 'boss8_kraken', fw: 52, fh: 38, scale: 5, yOff: 6, shadowRx: 118, mouth: [-4, -64],
      sky: ['#020617', '#0f2a3d', '#164e63'], sil: 'waves', ground: ['#1e3a4a', '#0b1a24'], amb: 'rain', storm: true },
    { form: 'golem', name: 'Titan Sấm Sét', c1: '#64748b', c2: '#1e293b', c3: '#cbd5e1', glow: '#38bdf8', atk: '#7dd3fc', titan: true,
      sprite: 'boss9_titan', fw: 32, fh: 32, scale: 6, yOff: 6, shadowRx: 90, mouth: [-66, -132],
      sky: ['#030712', '#1e1b4b', '#3730a3'], sil: 'peaks', ground: ['#334155', '#0f172a'], amb: 'rain', storm: true },
    { form: 'keylord', name: 'Chúa Tể Bàn Phím', c1: '#374151', c2: '#111827', c3: '#9ca3af', glow: '#f43f5e', atk: '#f43f5e',
      sprite: 'boss10_keylord', fw: 46, fh: 40, scale: 5, yOff: 9, shadowRx: 112, mouth: [-2, -114],
      sky: ['#05010d', '#1e0b3a', '#4c0519'], sil: 'grid', ground: ['#1e0b3a', '#05010d'], amb: 'stars' }
  ];
  // fallback attack launch offsets by form (individual bosses override via B.mouth)
  var MOUTH = { slime: [-46, -68], golem: [-72, -134], dragon: [-84, -118], robot: [-12, -170],
    wizard: [-66, -160], octopus: [-52, -92], keylord: [-2, -118] };

  function glowDot(g, x, y, r, col, blur) {
    g.save();
    g.shadowColor = col;
    g.shadowBlur = blur || 16;
    g.fillStyle = col;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.restore();
  }

  function vgrad(g, y0, y1, a, b) {
    var gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, a); gr.addColorStop(1, b);
    return gr;
  }

  // ---------- CC0 pixel-art sprite loader & file://-safe flash tint ----------
  var SPRITE_BASE = 'assets/boss/';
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
  preloadSprite('hero');
  for (var bi = 0; bi < BOSSES.length; bi++) preloadSprite(BOSSES[bi].sprite);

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

  function drawSpriteFrame(g, key, frameIdx, fw, fh, dx, dy, dw, dh, flashCol) {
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
        g.drawImage(tintCanvas, 0, 0, fw, fh, dx, dy, dw, dh);
        return true;
      }
    }
    g.drawImage(rec.img, sx, 0, fw, fh, dx, dy, dw, dh);
    return true;
  }

  function drawBossSprite(g, B, st, flashing) {
    var frame = (st.wind > 0.12 || (st.charge > 0.78 && Math.sin(st.t * 10) > 0)) ? 1 : 0;
    var dw = B.fw * B.scale;
    var dh = B.fh * B.scale;
    var dx = -Math.round(dw / 2);
    var dy = -dh + (B.yOff || 0);
    // subtle elemental rim glow behind sprite when charging or winding up
    var glowK = Math.max(st.wind, st.charge > 0.55 ? (st.charge - 0.55) / 0.45 : 0);
    if (glowK > 0 && !flashing) {
      g.save();
      g.shadowColor = B.glow;
      g.shadowBlur = 12 + glowK * 18;
      drawSpriteFrame(g, B.sprite, frame, B.fw, B.fh, dx, dy, dw, dh, null);
      g.restore();
      return;
    }
    if (!drawSpriteFrame(g, B.sprite, frame, B.fw, B.fh, dx, dy, dw, dh, flashing ? '#ffffff' : null)) {
      // graceful fallback placeholder if sprite is still decoding
      g.fillStyle = flashing ? '#ffffff' : B.c1;
      rr(g, -64, -150, 128, 150, 16);
      g.fill();
    }
  }

  // ---------- hero knight-mage ----------
  var HERO_FW = 32, HERO_FH = 32, HERO_SCALE = 4;

  function heroTip(h) {
    var casting = h.cast > 0.15;
    var lunge = Math.round(h.cast * 6);
    // Wand tip sits at (26.5, 10.5) idle and (26.5, 7.5) casting in 32x32 frame
    return {
      x: HERO_X + h.kx + lunge + 42,
      y: GROUND - (casting ? 94 : 82)
    };
  }

  function drawHero(g, h, t) {
    g.save();
    g.translate(HERO_X + h.kx, GROUND);
    g.fillStyle = 'rgba(0,0,0,0.38)';
    g.beginPath(); g.ellipse(0, 3, 36, 8, 0, 0, TAU); g.fill();
    var hurtBlink = h.hurt > 0 && Math.floor(t * 18) % 2 === 0;
    if (hurtBlink) g.globalAlpha = 0.72;
    var casting = h.cast > 0.15;
    var bob = Math.round(Math.sin(t * 4) * 2);
    var lunge = Math.round(h.cast * 6);
    var dw = HERO_FW * HERO_SCALE;
    var dh = HERO_FH * HERO_SCALE;
    var dx = -Math.round(dw / 2) + lunge;
    var dy = -dh + 4 + bob;
    var drawn = drawSpriteFrame(g, 'hero', casting ? 1 : 0, HERO_FW, HERO_FH, dx, dy, dw, dh, hurtBlink ? '#ffffff' : null);
    if (!drawn) {
      g.fillStyle = hurtBlink ? '#ffffff' : '#38bdf8';
      rr(g, -22, -96 + bob, 44, 96, 10);
      g.fill();
    }
    if (h.cast > 0.05) {
      glowDot(g, lunge + 42, -(casting ? 94 : 82) + bob, 4 + h.cast * 4, '#67e8f9', 12 + h.cast * 14);
    }
    g.restore();
  }

  // ---------- the game ----------
  TT.registerGame({
    id: 'boss',
    name: 'Trận Đánh Boss',
    icon: '👹',
    desc: 'Gõ thật nhanh để phóng phép thuật hạ gục Boss trước khi nó tung đòn',
    create: function (api) {
      var world = clamp((api.level && api.level.world) || 1, 1, 10);
      var B = BOSSES[(world - 1) % BOSSES.length];
      preloadSprite(B.sprite);

      var text = buildPassage(api);
      var total = text.length;
      var speed = clamp((api.level && api.level.speed) || 0, 0, 1);
      var wpm = Math.max(6, (api.level && api.level.targetWpm) || 15);
      var interval = lerp(14, 5, speed);
      var push = clamp(1.2 * 60 / (interval * wpm), 0.1, 0.55);
      var panel = makePanel(api, text, PANEL, PARCHMENT);

      var t = 0, phase = 'intro', introT = 0, landed = false, dieT = 0, completed = false;
      var idx = 0, errT = 0, wrongCh = '', wrongAt = {}, softErr = false;
      var hp = total, hpVis = total, hpTrail = total;
      var charge = 0, chargeKick = 0, attack = null, proj = null;
      var bolts = [], pops = [], amb = [], stars = [], debris = [];
      var hero = { kx: 0, cast: 0, hurt: 0 };
      var st = { t: 0, wind: 0, charge: 0, kick: 0, blink: 1 };
      var bossFlash = 0, bossKick = 0;
      var lightning = { t: 0, next: 3, pts: null };
      var boomDone = false, explT = 0;

      // ambient particles & stars
      for (var i = 0; i < 46; i++) {
        amb.push({ x: api.rand(0, W), y: api.rand(0, GROUND), s: api.rand(0, 100), v: api.rand(0.6, 1.4) });
      }
      for (var j = 0; j < 50; j++) stars.push({ x: api.rand(0, W), y: api.rand(0, 190), s: api.rand(0, 10), r: api.rand(0.6, 1.8) });

      api.setTarget(text[0]);
      api.progress(0, total);
      api.sfx('boss');

      function bossCenter() { return { x: BOSS_X, y: GROUND - 108 }; }

      function pop(x, y, str, col, size) {
        if (pops.length > 40) pops.shift();
        pops.push({ x: x, y: y, str: str, col: col, size: size || 22, t: 0, vx: api.rand(-30, 30) });
      }

      function fireBolt(big) {
        var tip = heroTip(hero);
        var c = bossCenter();
        var tx = c.x + api.rand(-50, 40), ty = c.y + api.rand(-60, 50);
        if (bolts.length > 30) bolts.shift();
        bolts.push({
          x0: tip.x, y0: tip.y, x1: tx, y1: ty,
          cx: (tip.x + tx) / 2 + api.rand(-40, 40), cy: Math.min(tip.y, ty) - api.rand(40, 120),
          u: 0, dur: big ? 0.32 : 0.24, big: big,
          col: big ? '#fde047' : (Math.random() < 0.5 ? '#67e8f9' : '#c4b5fd')
        });
        hero.cast = 1;
      }

      function boltPos(b, u) {
        var a = 1 - u;
        return { x: a * a * b.x0 + 2 * a * u * b.cx + u * u * b.x1, y: a * a * b.y0 + 2 * a * u * b.cy + u * u * b.y1 };
      }

      function wordDone() {
        var before = charge;
        charge = Math.max(0, charge - push);
        if (before > 0.05 && phase === 'fight' && !attack) {
          chargeKick = 0.4;
          pop(W / 2 + 170, 92, 'Đẩy lùi!', '#22d3ee', 16);
        }
      }

      function startAttack() {
        attack = { st: 'wind', t: 0 };
        api.sfx('powerup');
      }

      function launch() {
        var m = B.mouth || MOUTH[B.form];
        var sx = BOSS_X + m[0], sy = GROUND + m[1];
        proj = { x0: sx, y0: sy, x1: HERO_X + 6, y1: GROUND - 50, t: 0,
          dur: B.form === 'robot' ? 0.35 : 0.55, kind: B.form, rot: 0 };
        attack.st = 'fly';
        attack.t = 0;
        charge = 0;
        api.sfx(B.form === 'robot' ? 'laser' : 'whoosh');
        api.fx.shake(4);
      }

      function impact() {
        attack = null; proj = null;
        hero.hurt = 1.1;
        hero.kx = -26;
        api.fx.shake(16);
        api.fx.flash('rgba(239,68,68,0.45)');
        api.fx.burst(HERO_X, GROUND - 50, B.atk, 28);
        api.sfx('hurt');
        pop(HERO_X, GROUND - 120, '-1 ❤', '#f87171', 26);
        api.damage();
      }

      function startDying() {
        phase = 'dying';
        dieT = 0;
        api.setTarget(null);
        api.sfx('explode');
        api.fx.shake(10);
      }

      function chargeInterval() { return interval; }

      // ---------- background ----------
      function drawBackground(g) {
        var sk = g.createLinearGradient(0, 0, 0, GROUND);
        sk.addColorStop(0, B.sky[0]); sk.addColorStop(0.6, B.sky[1]); sk.addColorStop(1, B.sky[2]);
        g.fillStyle = sk;
        g.fillRect(0, 0, W, SCENE_H);
        if (B.amb === 'stars' || B.moon) {
          for (var i = 0; i < stars.length; i++) {
            var s = stars[i];
            g.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + s.s))) + ')';
            g.fillRect(s.x, s.y, s.r, s.r);
          }
        }
        if (B.moon) {
          var mg = g.createRadialGradient(170, 80, 10, 170, 80, 110);
          mg.addColorStop(0, 'rgba(254,249,195,0.5)'); mg.addColorStop(1, 'rgba(254,249,195,0)');
          g.fillStyle = mg; g.fillRect(60, -30, 220, 220);
          g.fillStyle = '#fef9c3';
          g.beginPath(); g.arc(170, 80, 34, 0, TAU); g.fill();
          g.fillStyle = 'rgba(0,0,0,0.08)';
          g.beginPath(); g.arc(160, 72, 8, 0, TAU); g.arc(182, 92, 6, 0, TAU); g.fill();
        }
        if (B.storm && lightning.t > 0) {
          g.fillStyle = 'rgba(219,234,254,' + (lightning.t * 0.35) + ')';
          g.fillRect(0, 0, W, SCENE_H);
          if (lightning.pts) {
            g.save();
            g.strokeStyle = 'rgba(255,255,255,' + lightning.t + ')';
            g.shadowColor = '#93c5fd'; g.shadowBlur = 20;
            g.lineWidth = 3;
            g.beginPath();
            for (var p = 0; p < lightning.pts.length; p += 2) {
              if (p === 0) g.moveTo(lightning.pts[0], lightning.pts[1]);
              else g.lineTo(lightning.pts[p], lightning.pts[p + 1]);
            }
            g.stroke();
            g.restore();
          }
        }
        drawSilhouette(g);
        // ground
        g.fillStyle = vgrad(g, GROUND - 8, SCENE_H, B.ground[0], B.ground[1]);
        g.fillRect(0, GROUND - 8, W, SCENE_H - GROUND + 8);
        g.fillStyle = 'rgba(255,255,255,0.12)';
        g.fillRect(0, GROUND - 8, W, 2);
        drawGroundDetail(g);
        g.fillStyle = '#0b0a12';
        g.fillRect(0, SCENE_H, W, H - SCENE_H);
      }

      function drawSilhouette(g) {
        var i, x, h;
        switch (B.sil) {
          case 'trees':
            for (var layer = 0; layer < 2; layer++) {
              g.fillStyle = layer ? '#0a1f14' : '#16392a';
              for (i = 0; i < 16; i++) {
                x = i * 64 + (layer ? 30 : 0) + hash(i + layer * 20) * 20;
                h = 90 + hash(i * 3 + layer) * 80 + layer * 20;
                var gy = GROUND - 6;
                g.beginPath(); g.moveTo(x - 30, gy); g.lineTo(x, gy - h); g.lineTo(x + 30, gy); g.fill();
                g.beginPath(); g.moveTo(x - 24, gy - h * 0.45); g.lineTo(x, gy - h * 1.1); g.lineTo(x + 24, gy - h * 0.45); g.fill();
              }
            }
            g.fillStyle = 'rgba(134,239,172,0.07)';
            g.fillRect(0, GROUND - 60, W, 60);
            break;
          case 'crystals':
            g.fillStyle = '#0c0a09';
            g.beginPath(); g.moveTo(0, 0);
            for (i = 0; i <= 24; i++) { x = i * 40; g.lineTo(x, 10 + hash(i) * 60 * (i % 2)); }
            g.lineTo(W, 0); g.fill();
            for (i = 0; i < 9; i++) {
              x = 40 + i * 110 + hash(i * 7) * 40;
              h = 40 + hash(i * 5) * 60;
              var pul = 0.5 + 0.5 * Math.sin(t * 2 + i);
              g.save();
              g.shadowColor = i % 2 ? '#a78bfa' : '#22d3ee'; g.shadowBlur = 12 + pul * 10;
              g.fillStyle = i % 2 ? 'rgba(167,139,250,0.8)' : 'rgba(34,211,238,0.8)';
              g.beginPath(); g.moveTo(x - 12, GROUND - 6); g.lineTo(x - 4, GROUND - 6 - h); g.lineTo(x + 6, GROUND - 6 - h * 0.8); g.lineTo(x + 12, GROUND - 6); g.fill();
              g.beginPath(); g.moveTo(x + 6, GROUND - 6); g.lineTo(x + 18, GROUND - 6 - h * 0.6); g.lineTo(x + 24, GROUND - 6); g.fill();
              g.restore();
            }
            break;
          case 'volcano':
            g.fillStyle = '#2a0a0a';
            g.beginPath(); g.moveTo(180, GROUND); g.lineTo(390, 90); g.lineTo(470, 90); g.lineTo(700, GROUND); g.fill();
            var vg = g.createRadialGradient(430, 90, 4, 430, 90, 90);
            vg.addColorStop(0, 'rgba(253,186,116,0.9)'); vg.addColorStop(1, 'rgba(249,115,22,0)');
            g.fillStyle = vg; g.fillRect(340, 0, 180, 180);
            g.strokeStyle = 'rgba(249,115,22,0.8)'; g.lineWidth = 4;
            g.beginPath(); g.moveTo(420, 92); g.quadraticCurveTo(400, 170, 360, GROUND - 6); g.moveTo(448, 92); g.quadraticCurveTo(480, 180, 520, GROUND - 6); g.stroke();
            g.fillStyle = '#1a0606';
            g.beginPath(); g.moveTo(0, GROUND); g.lineTo(0, 200); g.lineTo(80, 160); g.lineTo(150, 220); g.lineTo(240, GROUND);
            g.moveTo(W, GROUND); g.lineTo(W, 180); g.lineTo(880, 150); g.lineTo(780, 230); g.lineTo(700, GROUND); g.fill();
            break;
          case 'towers':
            for (i = 0; i < 12; i++) {
              x = i * 86 + hash(i) * 30;
              h = 80 + hash(i * 9) * 130;
              g.fillStyle = '#0f172a';
              g.fillRect(x, GROUND - 6 - h, 50, h);
              g.fillStyle = 'rgba(248,113,113,' + (Math.sin(t * 3 + i) > 0 ? 0.9 : 0.2) + ')';
              g.fillRect(x + 22, GROUND - 10 - h, 6, 4);
              g.fillStyle = 'rgba(253,224,71,0.5)';
              for (var wy = GROUND - h + 10; wy < GROUND - 20; wy += 18) if (hash(i * 13 + wy) < 0.4) g.fillRect(x + 10, wy, 30, 4);
            }
            break;
          case 'castle':
            g.fillStyle = '#12081f';
            g.fillRect(300, 140, 360, GROUND - 140);
            for (i = 0; i < 4; i++) {
              x = 270 + i * 120;
              g.fillRect(x, 90 + (i % 2) * 30, 60, GROUND);
              g.beginPath(); g.moveTo(x - 6, 92 + (i % 2) * 30); g.lineTo(x + 30, 40 + (i % 2) * 30); g.lineTo(x + 66, 92 + (i % 2) * 30); g.fill();
              g.fillStyle = 'rgba(250,204,21,' + (0.5 + 0.3 * Math.sin(t * 2 + i)) + ')';
              g.fillRect(x + 25, 130 + (i % 2) * 30, 10, 16);
              g.fillStyle = '#12081f';
            }
            // bats
            g.fillStyle = '#05010a';
            for (i = 0; i < 4; i++) {
              var bx = (t * 40 + i * 240) % (W + 80) - 40, byy = 60 + i * 22 + Math.sin(t * 3 + i) * 10, fl = Math.sin(t * 16 + i) * 6;
              g.beginPath(); g.moveTo(bx, byy); g.lineTo(bx - 12, byy - 4 - fl); g.lineTo(bx - 6, byy + 2); g.lineTo(bx, byy + 3); g.lineTo(bx + 6, byy + 2); g.lineTo(bx + 12, byy - 4 - fl); g.fill();
            }
            break;
          case 'icebergs':
            for (var l2 = 0; l2 < 2; l2++) {
              g.fillStyle = l2 ? '#bfdbfe' : '#93c5fd';
              g.beginPath(); g.moveTo(0, GROUND);
              for (i = 0; i <= 16; i++) g.lineTo(i * 60, GROUND - 60 - l2 * -20 - hash(i * 3 + l2 * 50) * (140 - l2 * 50));
              g.lineTo(W, GROUND); g.fill();
            }
            break;
          case 'coral':
            for (i = 0; i < 5; i++) {
              var rx = 80 + i * 200 + Math.sin(t * 0.5 + i) * 20;
              var rg = g.createLinearGradient(rx, 0, rx + 60, GROUND);
              rg.addColorStop(0, 'rgba(255,255,255,0.18)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
              g.fillStyle = rg;
              g.beginPath(); g.moveTo(rx, 0); g.lineTo(rx + 50, 0); g.lineTo(rx + 140, GROUND); g.lineTo(rx + 60, GROUND); g.fill();
            }
            for (i = 0; i < 14; i++) {
              x = i * 72 + hash(i) * 30;
              g.strokeStyle = i % 3 ? '#15803d' : '#0f766e';
              g.lineWidth = 6; g.lineCap = 'round';
              g.beginPath(); g.moveTo(x, GROUND - 4);
              for (var sgm = 1; sgm <= 5; sgm++) g.lineTo(x + Math.sin(t * 1.5 + i + sgm * 0.8) * 8 * sgm / 5, GROUND - 4 - sgm * (14 + hash(i) * 10));
              g.stroke();
            }
            g.fillStyle = '#fb7185';
            g.beginPath(); g.arc(250, GROUND - 14, 16, 0, TAU); g.arc(268, GROUND - 26, 12, 0, TAU); g.arc(880, GROUND - 16, 18, 0, TAU); g.fill();
            break;
          case 'waves':
            for (var wl = 0; wl < 3; wl++) {
              g.fillStyle = ['#0b2a3a', '#0f3a4d', '#134e63'][wl];
              g.beginPath(); g.moveTo(0, GROUND);
              for (x = 0; x <= W; x += 24) g.lineTo(x, GROUND - 90 + wl * 28 + Math.sin(x * 0.012 + t * (1.2 + wl * 0.4) + wl) * (18 - wl * 4));
              g.lineTo(W, GROUND); g.fill();
            }
            break;
          case 'peaks':
            g.fillStyle = '#1e1b4b';
            g.beginPath(); g.moveTo(0, GROUND);
            for (i = 0; i <= 12; i++) g.lineTo(i * 80, GROUND - 40 - hash(i * 7) * 170 * (i % 2 ? 1 : 0.5));
            g.lineTo(W, GROUND); g.fill();
            g.fillStyle = '#0f0d2e';
            g.beginPath(); g.moveTo(0, GROUND);
            for (i = 0; i <= 16; i++) g.lineTo(i * 60, GROUND - 20 - hash(i * 3 + 9) * 70);
            g.lineTo(W, GROUND); g.fill();
            break;
          case 'grid':
            var sun = g.createLinearGradient(0, 70, 0, 200);
            sun.addColorStop(0, '#f43f5e'); sun.addColorStop(1, '#7c3aed');
            g.fillStyle = sun;
            g.beginPath(); g.arc(480, 190, 100, Math.PI, 0); g.fill();
            g.fillStyle = B.sky[2];
            for (i = 0; i < 5; i++) g.fillRect(380, 140 + i * 11, 200, 2 + i);
            g.fillStyle = 'rgba(244,63,94,0.25)';
            g.font = api.mono(22, 800); g.textAlign = 'center'; g.textBaseline = 'middle';
            for (i = 0; i < 8; i++) {
              var kx = (i * 131 + t * 12) % W, ky = 60 + hash(i) * 120 + Math.sin(t + i) * 8;
              rr(g, kx - 14, ky - 14, 28, 28, 6); g.fill();
            }
            break;
        }
      }

      function drawGroundDetail(g) {
        var i;
        if (B.lava) {
          g.save();
          g.shadowColor = '#f97316'; g.shadowBlur = 12;
          g.strokeStyle = 'rgba(251,146,60,' + (0.6 + 0.3 * Math.sin(t * 3)) + ')';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(0, GROUND + 14); g.lineTo(120, GROUND + 6); g.lineTo(200, GROUND + 22); g.lineTo(330, GROUND + 12);
          g.moveTo(520, GROUND + 18); g.lineTo(640, GROUND + 8); g.lineTo(760, GROUND + 24); g.lineTo(960, GROUND + 10);
          g.stroke();
          g.restore();
        } else if (B.sil === 'grid') {
          g.strokeStyle = 'rgba(244,63,94,0.5)';
          g.lineWidth = 1.5;
          g.beginPath();
          for (i = -10; i <= 10; i++) { g.moveTo(480 + i * 30, GROUND - 6); g.lineTo(480 + i * 120, SCENE_H); }
          var off = (t * 20) % 12;
          for (i = 0; i < 4; i++) { var y = GROUND - 2 + i * 12 + off; if (y < SCENE_H) { g.moveTo(0, y); g.lineTo(W, y); } }
          g.stroke();
        } else if (B.sil === 'castle' || B.sil === 'towers') {
          g.strokeStyle = 'rgba(0,0,0,0.3)';
          g.lineWidth = 2;
          g.beginPath();
          for (i = 0; i < 16; i++) { g.moveTo(i * 64, GROUND - 6); g.lineTo(i * 64 - 20, SCENE_H); }
          g.moveTo(0, GROUND + 14); g.lineTo(W, GROUND + 14);
          g.stroke();
        } else {
          g.fillStyle = 'rgba(0,0,0,0.15)';
          for (i = 0; i < 20; i++) g.fillRect(hash(i) * W, GROUND + 4 + hash(i * 3) * 24, 10 + hash(i * 7) * 20, 3);
        }
      }

      function updateAmbient(dt) {
        for (var i = 0; i < amb.length; i++) {
          var p = amb[i];
          switch (B.amb) {
            case 'fireflies': p.x += Math.sin(t * 0.8 + p.s) * 14 * dt; p.y += Math.cos(t * 0.6 + p.s) * 10 * dt; break;
            case 'dust': p.y += 8 * p.v * dt; p.x += Math.sin(t + p.s) * 6 * dt; break;
            case 'embers': p.y -= 40 * p.v * dt; p.x += Math.sin(t * 2 + p.s) * 20 * dt; break;
            case 'rain': p.y += 620 * p.v * dt; p.x -= 140 * dt; break;
            case 'snow': p.y += 26 * p.v * dt; p.x += Math.sin(t + p.s) * 18 * dt; break;
            case 'bubbles': p.y -= 34 * p.v * dt; p.x += Math.sin(t * 2 + p.s) * 12 * dt; break;
          }
          if (p.y > GROUND) { p.y = -10; p.x = api.rand(0, W + 100); }
          if (p.y < -12) { p.y = GROUND; p.x = api.rand(0, W); }
          if (p.x < -20) p.x += W + 40;
          if (p.x > W + 20) p.x -= W + 40;
        }
      }

      function drawAmbient(g) {
        var i, p;
        switch (B.amb) {
          case 'fireflies':
            for (i = 0; i < amb.length; i += 2) {
              p = amb[i];
              var a = 0.3 + 0.7 * Math.abs(Math.sin(t * 2 + p.s));
              g.fillStyle = 'rgba(217,249,157,' + (a * 0.25) + ')';
              g.beginPath(); g.arc(p.x, p.y, 6, 0, TAU); g.fill();
              g.fillStyle = 'rgba(236,252,203,' + a + ')';
              g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
            }
            break;
          case 'dust':
            g.fillStyle = 'rgba(214,211,209,0.35)';
            for (i = 0; i < amb.length; i++) g.fillRect(amb[i].x, amb[i].y, 2, 2);
            break;
          case 'embers':
            for (i = 0; i < amb.length; i++) {
              p = amb[i];
              g.fillStyle = 'rgba(251,146,60,' + (0.4 + 0.6 * (p.y / GROUND)) + ')';
              g.fillRect(p.x, p.y, 3, 3);
            }
            break;
          case 'rain':
            g.strokeStyle = 'rgba(191,219,254,0.35)';
            g.lineWidth = 1.2;
            g.beginPath();
            for (i = 0; i < amb.length; i++) { p = amb[i]; g.moveTo(p.x, p.y); g.lineTo(p.x + 5, p.y - 18); }
            g.stroke();
            break;
          case 'snow':
            g.fillStyle = 'rgba(255,255,255,0.85)';
            for (i = 0; i < amb.length; i++) { p = amb[i]; g.beginPath(); g.arc(p.x, p.y, 1.5 + p.v, 0, TAU); g.fill(); }
            break;
          case 'bubbles':
            g.strokeStyle = 'rgba(224,242,254,0.55)';
            g.lineWidth = 1.5;
            for (i = 0; i < amb.length; i += 2) { p = amb[i]; g.beginPath(); g.arc(p.x, p.y, 2 + p.v * 3, 0, TAU); g.stroke(); }
            break;
        }
      }

      // ---------- boss & effects ----------
      function drawBoss(g) {
        if (phase === 'dying' && dieT > 1.5) return;
        var ox = 0, oy = 0, sx = 1 + Math.sin(t * 2) * 0.012, sy = 1 - Math.sin(t * 2) * 0.012;
        if (phase === 'intro' && introT < 0.7) oy = -460 * (1 - easeOutBounce(introT / 0.7));
        sx *= 1 + st.wind * 0.07; sy *= 1 + st.wind * 0.07;
        ox += st.wind * Math.sin(t * 60) * 4 + bossKick * 7;
        if (charge > 0.8 && !attack) ox += Math.sin(t * 45) * 2;
        if (phase === 'dying') {
          ox += Math.sin(t * 70) * 9;
          var shr = clamp((dieT - 1.0) / 0.5, 0, 1);
          sx *= 1 - shr * 0.3; sy *= 1 - shr * 0.3;
        }
        // shadow
        g.fillStyle = 'rgba(0,0,0,' + (0.38 * clamp(1 + oy / 460, 0, 1)) + ')';
        g.beginPath(); g.ellipse(BOSS_X, GROUND + 2, B.shadowRx || 100, 13, 0, 0, TAU); g.fill();
        // charge aura
        var auraK = Math.max(st.wind, charge > 0.4 ? (charge - 0.4) / 0.6 : 0);
        if (auraK > 0 && phase === 'fight') {
          var ag = g.createRadialGradient(BOSS_X, GROUND - 130, 30, BOSS_X, GROUND - 130, 200);
          ag.addColorStop(0, 'rgba(239,68,68,0)');
          ag.addColorStop(0.6, 'rgba(239,68,68,' + (0.18 * auraK * (0.7 + 0.3 * Math.sin(t * 12))) + ')');
          ag.addColorStop(1, 'rgba(239,68,68,0)');
          g.fillStyle = ag;
          g.fillRect(BOSS_X - 200, GROUND - 330, 400, 400);
        }
        g.save();
        g.translate(BOSS_X + ox, GROUND + oy);
        g.scale(sx, sy);
        var flashing = bossFlash > 0 || (phase === 'dying' && Math.floor(dieT * 14) % 2 === 0);
        drawBossSprite(g, B, st, flashing);
        g.restore();
        // enraged steam
        if (phase === 'fight' && hp / total < 0.3) {
          for (var k = 0; k < 3; k++) {
            var u = (t * 0.8 + k / 3) % 1;
            g.fillStyle = 'rgba(248,113,113,' + (0.35 * (1 - u)) + ')';
            g.beginPath(); g.arc(BOSS_X - 40 + k * 40 + Math.sin(t * 3 + k) * 8, GROUND - 250 - u * 50, 8 + u * 14, 0, TAU); g.fill();
          }
        }
      }

      function drawProjectile(g) {
        if (attack && attack.st === 'wind') {
          var m = B.mouth || MOUTH[B.form];
          var k = attack.t / 0.6;
          glowDot(g, BOSS_X + m[0], GROUND + m[1], 6 + k * 18, B.atk, 30 * k);
          g.strokeStyle = 'rgba(255,255,255,' + (0.6 * k) + ')';
          g.lineWidth = 2;
          g.beginPath();
          for (var i = 0; i < 6; i++) {
            var a = i * TAU / 6 + t * 4, r = 60 * (1 - k) + 10;
            g.moveTo(BOSS_X + m[0] + Math.cos(a) * r, GROUND + m[1] + Math.sin(a) * r);
            g.lineTo(BOSS_X + m[0] + Math.cos(a) * (r + 12), GROUND + m[1] + Math.sin(a) * (r + 12));
          }
          g.stroke();
        }
        if (!proj) return;
        var u = clamp(proj.t / proj.dur, 0, 1);
        if (proj.kind === 'robot') {
          g.save();
          g.shadowColor = B.atk; g.shadowBlur = 30;
          g.strokeStyle = B.atk; g.lineWidth = 14 * (1 - u * 0.5);
          g.beginPath(); g.moveTo(proj.x0, proj.y0); g.lineTo(proj.x1, proj.y1); g.stroke();
          g.strokeStyle = '#fff'; g.lineWidth = 4;
          g.stroke();
          g.restore();
          return;
        }
        var lob = proj.kind === 'slime' || proj.kind === 'golem' || proj.kind === 'octopus';
        for (var tr = 5; tr >= 0; tr--) {
          var uu = Math.max(0, u - tr * 0.03);
          var x = lerp(proj.x0, proj.x1, uu);
          var y = lerp(proj.y0, proj.y1, uu) - (lob ? Math.sin(uu * Math.PI) * 120 : Math.sin(uu * Math.PI) * 20);
          var r = (proj.kind === 'golem' ? 22 : 18) * (1 - tr * 0.12);
          if (tr === 0) {
            if (proj.kind === 'golem') {
              g.save();
              g.translate(x, y); g.rotate(proj.t * 10);
              g.fillStyle = B.c1;
              g.beginPath(); g.moveTo(-r, -4); g.lineTo(-6, -r); g.lineTo(r, -8); g.lineTo(r - 2, 10); g.lineTo(-4, r); g.closePath(); g.fill();
              g.strokeStyle = B.c2; g.lineWidth = 3; g.stroke();
              g.restore();
            } else if (proj.kind === 'keylord') {
              g.save();
              g.translate(x, y); g.rotate(proj.t * 8);
              g.fillStyle = '#f8fafc'; rr(g, -16, -16, 32, 32, 6); g.fill();
              g.fillStyle = B.atk; g.font = api.mono(18, 900); g.textAlign = 'center'; g.textBaseline = 'middle';
              g.fillText('X', 0, 1);
              g.restore();
            } else {
              glowDot(g, x, y, r, B.atk, 26);
              g.fillStyle = 'rgba(255,255,255,0.7)';
              g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, TAU); g.fill();
            }
          } else {
            g.fillStyle = B.atk;
            g.globalAlpha = 0.12 * (6 - tr);
            g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
            g.globalAlpha = 1;
          }
        }
      }

      function drawBolts(g) {
        for (var i = 0; i < bolts.length; i++) {
          var b = bolts[i];
          for (var k = 4; k >= 1; k--) {
            var q = boltPos(b, Math.max(0, b.u - k * 0.045));
            g.globalAlpha = 0.14 * (5 - k);
            g.fillStyle = b.col;
            g.beginPath(); g.arc(q.x, q.y, (b.big ? 7 : 4.5) * (1 - k * 0.12), 0, TAU); g.fill();
          }
          g.globalAlpha = 1;
          var p = boltPos(b, b.u);
          glowDot(g, p.x, p.y, b.big ? 8 : 5, b.col, b.big ? 22 : 14);
          g.fillStyle = '#fff';
          g.beginPath(); g.arc(p.x, p.y, b.big ? 3.5 : 2.2, 0, TAU); g.fill();
        }
      }

      function drawPops(g) {
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (var i = 0; i < pops.length; i++) {
          var p = pops[i];
          var k = p.t / 0.9;
          var sc = k < 0.15 ? 0.6 + k / 0.15 * 0.6 : 1.2 - Math.min(0.2, (k - 0.15));
          g.save();
          g.globalAlpha = clamp((1 - k) * 2, 0, 1);
          g.translate(p.x + p.vx * p.t, p.y - p.t * 60);
          g.scale(sc, sc);
          g.font = api.font(p.size, 900);
          g.lineWidth = 5; g.strokeStyle = 'rgba(15,23,42,0.85)';
          g.strokeText(p.str, 0, 0);
          g.fillStyle = p.col;
          g.fillText(p.str, 0, 0);
          g.restore();
        }
      }

      function drawBars(g) {
        var a = phase === 'intro' ? clamp((introT - 0.8) / 0.4, 0, 1) : 1;
        if (a <= 0) return;
        g.save();
        g.globalAlpha = a;
        var w = 440, x = W / 2 - w / 2 + 120, y = 46, h = 20;
        // name
        g.font = api.font(17, 900);
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.7)';
        g.strokeText('☠ ' + B.name, x, y - 14);
        g.fillStyle = '#fecaca';
        g.fillText('☠ ' + B.name, x, y - 14);
        g.textAlign = 'right';
        g.font = api.font(14, 800);
        g.strokeText(Math.ceil(hpVis) + ' / ' + total, x + w, y - 14);
        g.fillStyle = '#f8fafc';
        g.fillText(Math.ceil(hpVis) + ' / ' + total, x + w, y - 14);
        // hp bar
        g.fillStyle = 'rgba(2,6,23,0.85)';
        rr(g, x - 3, y - 3, w + 6, h + 6, 8); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.85)';
        if (hpTrail > 0) { rr(g, x, y, w * hpTrail / total, h, 6); g.fill(); }
        if (hpVis > 0) {
          var hg = g.createLinearGradient(0, y, 0, y + h);
          hg.addColorStop(0, '#f87171'); hg.addColorStop(0.5, '#dc2626'); hg.addColorStop(1, '#7f1d1d');
          g.fillStyle = hg;
          rr(g, x, y, Math.max(6, w * hpVis / total), h, 6); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.3)';
          g.fillRect(x + 4, y + 3, Math.max(0, w * hpVis / total - 8), 4);
        }
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
        g.beginPath();
        for (var s = 1; s < 10; s++) { g.moveTo(x + w * s / 10, y); g.lineTo(x + w * s / 10, y + h); }
        g.stroke();
        // charge bar
        var cy = y + h + 12, cw = 300, cx = x + w - cw, ch = 11;
        g.font = api.font(12, 800);
        g.textAlign = 'right';
        var danger = charge > 0.75 || attack;
        g.fillStyle = danger && Math.sin(t * 18) > 0 ? '#fca5a5' : '#fde68a';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.6)';
        g.strokeText('⚡ BOSS TÍCH NĂNG', cx - 8, cy + ch / 2 + 1);
        g.fillText('⚡ BOSS TÍCH NĂNG', cx - 8, cy + ch / 2 + 1);
        g.fillStyle = 'rgba(2,6,23,0.85)';
        rr(g, cx - 2, cy - 2, cw + 4, ch + 4, 6); g.fill();
        var cv = attack ? 1 : charge;
        if (cv > 0) {
          var cg = g.createLinearGradient(cx, 0, cx + cw, 0);
          cg.addColorStop(0, '#facc15'); cg.addColorStop(0.6, '#f97316'); cg.addColorStop(1, '#ef4444');
          g.fillStyle = cg;
          rr(g, cx, cy, Math.max(5, cw * cv), ch, 5); g.fill();
        }
        if (chargeKick > 0) {
          g.save();
          g.shadowColor = '#22d3ee'; g.shadowBlur = 16;
          g.strokeStyle = 'rgba(34,211,238,' + (chargeKick / 0.4) + ')';
          g.lineWidth = 2.5;
          rr(g, cx - 3, cy - 3, cw + 6, ch + 6, 7); g.stroke();
          g.restore();
        }
        g.restore();
      }

      function drawIntroBanner(g) {
        if (phase !== 'intro') return;
        var k = clamp((introT - 0.6) / 0.3, 0, 1) * clamp((2.0 - introT) / 0.3, 0, 1);
        if (k <= 0) return;
        g.save();
        g.globalAlpha = k;
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fillRect(0, 130, W, 80);
        for (var i = 0; i < W; i += 40) {
          g.fillStyle = '#facc15';
          g.beginPath(); g.moveTo(i + (t * 60 % 40), 130); g.lineTo(i + 20 + (t * 60 % 40), 130); g.lineTo(i + 10 + (t * 60 % 40), 138); g.lineTo(i - 10 + (t * 60 % 40), 138); g.fill();
          g.beginPath(); g.moveTo(i - (t * 60 % 40), 210); g.lineTo(i + 20 - (t * 60 % 40), 210); g.lineTo(i + 10 - (t * 60 % 40), 202); g.lineTo(i - 10 - (t * 60 % 40), 202); g.fill();
        }
        var sc = 1 + 0.4 * Math.max(0, 1 - (introT - 0.6) / 0.25);
        g.translate(W / 2, 170);
        g.scale(sc, sc);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = api.font(15, 900);
        g.fillStyle = '#fca5a5';
        g.fillText('⚠  TRẬN ĐÁNH BOSS — THẾ GIỚI ' + world + '  ⚠', 0, -16);
        g.font = api.font(34, 900);
        g.lineWidth = 6; g.strokeStyle = '#450a0a';
        g.strokeText(B.name.toUpperCase(), 0, 14);
        g.fillStyle = '#fef2f2';
        g.fillText(B.name.toUpperCase(), 0, 14);
        g.restore();
      }

      function drawVictory(g) {
        if (phase !== 'dying') return;
        if (dieT > 1.5) {
          var k = clamp((dieT - 1.5) / 0.4, 0, 1);
          // shockwave ring
          var r = (dieT - 1.5) * 600;
          g.strokeStyle = 'rgba(255,255,255,' + Math.max(0, 1 - (dieT - 1.5) * 1.5) + ')';
          g.lineWidth = 10;
          g.beginPath(); g.arc(BOSS_X, GROUND - 120, r, 0, TAU); g.stroke();
          // rays
          g.save();
          g.translate(W / 2, 150);
          g.rotate(t * 0.4);
          g.fillStyle = 'rgba(250,204,21,' + (0.14 * k) + ')';
          for (var i = 0; i < 12; i++) {
            g.rotate(TAU / 12);
            g.beginPath(); g.moveTo(0, 0); g.lineTo(-40, -420); g.lineTo(40, -420); g.fill();
          }
          g.restore();
          var sc = easeOutBack(k) * (1 + Math.sin(t * 5) * 0.03);
          g.save();
          g.translate(W / 2, 150);
          g.scale(sc, sc);
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = api.font(76, 900);
          g.lineWidth = 12; g.strokeStyle = '#451a03';
          g.strokeText('VICTORY!', 0, 0);
          var vg = g.createLinearGradient(0, -40, 0, 40);
          vg.addColorStop(0, '#fef08a'); vg.addColorStop(1, '#f59e0b');
          g.fillStyle = vg;
          g.fillText('VICTORY!', 0, 0);
          g.font = api.font(20, 800);
          g.lineWidth = 5;
          g.strokeText('Đã hạ gục ' + B.name + '!', 0, 56);
          g.fillStyle = '#fff';
          g.fillText('Đã hạ gục ' + B.name + '!', 0, 56);
          g.restore();
        }
      }

      function drawDebris(g) {
        for (var i = 0; i < debris.length; i++) {
          var d = debris[i];
          g.save();
          g.translate(d.x, d.y);
          g.rotate(d.r);
          g.globalAlpha = clamp(1 - d.t / 1.6, 0, 1);
          g.fillStyle = d.c;
          g.fillRect(-d.s / 2, -d.s / 2, d.s, d.s);
          g.restore();
        }
      }

      return {
        viText: (api.level && api.level.vi) ? text : null,
        viIdx: function () { return idx; },
        viReady: function () { return phase === 'fight'; },
        // Vietnamese mode: the current word is shown as "not finished yet" (no error counted)
        viSoft: function (on) { softErr = !!on; },
        // Vietnamese mode: a wrong word was committed with Space -> mark it red, count the errors, move on
        viSkip: function (to, errs) {
          if (phase !== 'fight') return;
          to = Math.min(total, to);
          for (var k = idx; k < to; k++) wrongAt[k] = true;
          for (var e = 0; e < Math.max(1, errs); e++) api.miss();
          errT = 0.3; wrongCh = '';
          idx = to; softErr = false;
          api.progress(idx, total);
          if (idx >= total) { phase = 'final'; api.setTarget(null); if (attack) { attack = null; proj = null; } }
          else api.setTarget(text[idx]);
        },
        onKey: function (ch) {
          if (phase !== 'fight') return;
          var need = text[idx];
          if (ch === need) {
            idx++;
            api.hit();
            var endWord = ch === ' ' || idx >= total;
            if (ch !== ' ') fireBolt(endWord);
            else hero.cast = Math.max(hero.cast, 0.5);
            if (endWord) wordDone();
            api.progress(idx, total);
            if (idx >= total) {
              phase = 'final';
              api.setTarget(null);
              if (attack) { attack = null; proj = null; }
            } else {
              api.setTarget(text[idx]);
            }
          } else {
            api.miss();
            errT = 0.3;
            wrongCh = ch;
          }
        },

        update: function (dt) {
          t += dt;
          st.t = t;
          panel.update(dt, idx);
          if (errT > 0) errT = Math.max(0, errT - dt);
          if (chargeKick > 0) chargeKick = Math.max(0, chargeKick - dt);
          if (bossFlash > 0) bossFlash = Math.max(0, bossFlash - dt);
          bossKick *= Math.exp(-dt * 14);
          st.kick = bossKick;
          hero.cast = Math.max(0, hero.cast - dt * 5);
          hero.kx *= Math.exp(-dt * 6);
          if (hero.hurt > 0) hero.hurt = Math.max(0, hero.hurt - dt);
          var bl = (t % 3.7);
          st.blink = bl < 0.12 ? Math.abs(bl - 0.06) / 0.06 : 1;
          updateAmbient(dt);

          // lightning
          if (B.storm) {
            lightning.t = Math.max(0, lightning.t - dt * 3);
            lightning.next -= dt;
            if (lightning.next <= 0) {
              lightning.next = api.rand(2.5, 6);
              lightning.t = 1;
              var lx = api.rand(60, W - 60), pts = [lx, 0], ly = 0;
              while (ly < 220) { ly += api.rand(20, 40); lx += api.rand(-30, 30); pts.push(lx, ly); }
              lightning.pts = pts;
            }
          }

          // bolts
          for (var i = bolts.length - 1; i >= 0; i--) {
            var b = bolts[i];
            b.u += dt / b.dur;
            if (b.u >= 1) {
              bolts.splice(i, 1);
              bossFlash = 0.05;
              bossKick = Math.min(1.5, bossKick + 0.5);
              api.fx.burst(b.x1, b.y1, b.col, b.big ? 12 : 5);
              pop(b.x1 + api.rand(-20, 20), b.y1 - 10, '-1', b.big ? '#fde047' : '#e0f2fe', b.big ? 26 : 18);
              if (b.big) api.fx.shake(3);
            }
          }
          // HP = everything typed minus bolts still in flight (spaces count instantly)
          hp = Math.max(0, total - (idx - bolts.length));
          hpVis += (hp - hpVis) * Math.min(1, dt * 14);
          if (hpTrail > hpVis) hpTrail = Math.max(hpVis, hpTrail - dt * total * 0.25);

          for (var p = pops.length - 1; p >= 0; p--) { pops[p].t += dt; if (pops[p].t > 0.9) pops.splice(p, 1); }
          for (var d = debris.length - 1; d >= 0; d--) {
            var db = debris[d];
            db.t += dt; db.x += db.vx * dt; db.y += db.vy * dt; db.vy += 600 * dt; db.r += db.vr * dt;
            if (db.y > GROUND) { db.y = GROUND; db.vy *= -0.35; db.vx *= 0.7; }
            if (db.t > 1.6) debris.splice(d, 1);
          }

          st.charge = charge;
          st.wind = attack && attack.st === 'wind' ? clamp(attack.t / 0.6, 0, 1) : Math.max(0, st.wind - dt * 4);

          if (phase === 'intro') {
            introT += dt;
            if (introT >= 0.7 && !landed) {
              landed = true;
              api.fx.shake(14);
              api.fx.burst(BOSS_X - 90, GROUND - 4, '#a8a29e', 14);
              api.fx.burst(BOSS_X + 90, GROUND - 4, '#a8a29e', 14);
              api.sfx('explode');
            }
            if (introT >= 2.0) phase = 'fight';
          } else if (phase === 'fight') {
            if (!attack) {
              charge += dt / chargeInterval();
              if (charge >= 1) { charge = 1; startAttack(); }
            } else {
              attack.t += dt;
              if (attack.st === 'wind' && attack.t >= 0.6) launch();
              else if (attack.st === 'fly' && proj) {
                proj.t += dt;
                if (proj.t >= proj.dur) impact();
              }
            }
          } else if (phase === 'final') {
            if (bolts.length === 0) startDying();
          } else if (phase === 'dying') {
            dieT += dt;
            explT -= dt;
            if (dieT < 1.5 && explT <= 0) {
              explT = 0.09;
              var ex = BOSS_X + api.rand(-100, 100), ey = GROUND - api.rand(20, 230);
              api.fx.burst(ex, ey, api.pick([B.c1, B.glow, '#fde047', '#fff']), 14);
              if (Math.random() < 0.35) { api.sfx('explode'); api.fx.shake(6); }
            }
            if (dieT >= 1.5 && !boomDone) {
              boomDone = true;
              api.fx.flash('rgba(255,255,255,0.9)');
              api.fx.shake(22);
              api.sfx('explode');
              api.fx.burst(BOSS_X, GROUND - 120, B.c1, 40);
              api.fx.burst(BOSS_X, GROUND - 120, '#fde047', 30);
              api.fx.burst(BOSS_X, GROUND - 120, B.glow, 30);
              for (var q = 0; q < 18; q++) {
                debris.push({ x: BOSS_X + api.rand(-60, 60), y: GROUND - api.rand(60, 200), vx: api.rand(-320, 320), vy: api.rand(-520, -120),
                  r: 0, vr: api.rand(-10, 10), s: api.rand(6, 16), c: q % 2 ? B.c1 : B.c2, t: 0 });
              }
            }
            if (dieT >= 1.9 && dieT - dt < 1.9) api.sfx('powerup');
            if (dieT >= 3.1 && !completed) {
              completed = true;
              api.complete();
            }
          }
        },

        render: function (g) {
          drawBackground(g);
          drawAmbient(g);
          drawBoss(g);
          drawDebris(g);
          drawHero(g, hero, t);
          drawBolts(g);
          drawProjectile(g);
          drawPops(g);
          drawBars(g);
          drawIntroBanner(g);
          drawVictory(g);
          panel.draw(g, idx, errT, wrongCh, t, wrongAt, softErr);
          if (phase === 'intro') {
            g.fillStyle = 'rgba(30,16,6,0.35)';
            g.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
          }
        },

        destroy: function () { bolts.length = 0; pops.length = 0; debris.length = 0; }
      };
    }
  });
})();
