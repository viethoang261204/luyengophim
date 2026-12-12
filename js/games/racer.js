/* KeyQuest — Đường Đua Tốc Độ (passage racing game)
 * The player's car advances with every correct character; two AI rivals
 * drive at constant speeds derived from level.targetWpm (0.8x and 1.0x).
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
  function hash(n) { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); }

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
              if (ch !== ' ') { g.fillStyle = theme.typed; g.fillText(ch, cx, cy); }
            } else if (i === idx) {
              var err = errT > 0;
              var sh = err ? Math.sin(t * 80) * 6 * Math.min(1, errT / 0.3) : 0;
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

  var GLASS = {
    typed: 'rgba(74,222,128,0.5)',
    upcoming: '#e2e8f0',
    cur: '#facc15',
    curText: '#0f172a',
    caret: '#fde68a',
    err: '#ef4444',
    word: 'rgba(148,163,184,0.35)',
    fade: 'rgba(15,23,42,1)',
    fade0: 'rgba(15,23,42,0)',
    bg: function (g, b, t) {
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.5)';
      g.shadowBlur = 18;
      g.shadowOffsetY = 4;
      var gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
      gr.addColorStop(0, '#1e293b'); gr.addColorStop(1, '#0f172a');
      g.fillStyle = gr;
      rr(g, b.x, b.y, b.w, b.h, 16); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(250,204,21,0.35)';
      g.lineWidth = 2;
      rr(g, b.x + 1, b.y + 1, b.w - 2, b.h - 2, 15); g.stroke();
      // racing-flag corner accent
      for (var i = 0; i < 4; i++) for (var j = 0; j < 2; j++) {
        g.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.25)';
        g.fillRect(b.x + b.w - 52 + i * 9, b.y + 10 + j * 9, 9, 9);
      }
    }
  };

  // ---------- drawing: cars ----------
  function drawWheel(g, x, y, r, rot) {
    g.save();
    g.translate(x, y);
    g.fillStyle = '#0b0f19';
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
    g.fillStyle = '#9ca3af';
    g.beginPath(); g.arc(0, 0, r * 0.58, 0, TAU); g.fill();
    g.rotate(rot);
    g.strokeStyle = '#4b5563';
    g.lineWidth = 2.4;
    g.beginPath();
    for (var k = 0; k < 3; k++) {
      var a = k * Math.PI / 3;
      g.moveTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
      g.lineTo(-Math.cos(a) * r * 0.55, -Math.sin(a) * r * 0.55);
    }
    g.stroke();
    g.fillStyle = '#e5e7eb';
    g.beginPath(); g.arc(0, 0, r * 0.18, 0, TAU); g.fill();
    g.restore();
  }

  function drawCar(api, g, c, x, y, s, t) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    // ground shadow
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(2, 2, 62, 7, 0, 0, TAU); g.fill();

    g.translate(c.shakeX, -c.bounce);
    g.rotate(c.tilt);

    // exhaust flame
    if (c.flame > 0.04) {
      var fl = c.flame * (0.75 + Math.random() * 0.5);
      g.fillStyle = 'rgba(251,146,60,0.9)';
      g.beginPath(); g.moveTo(-57, -18); g.lineTo(-57 - 26 * fl, -14); g.lineTo(-57, -10); g.closePath(); g.fill();
      g.fillStyle = 'rgba(254,240,138,0.95)';
      g.beginPath(); g.moveTo(-57, -16); g.lineTo(-57 - 13 * fl, -14); g.lineTo(-57, -12); g.closePath(); g.fill();
    }
    // rear wing
    g.fillStyle = c.dark;
    g.fillRect(-52, -36, 5, 12);
    g.fillStyle = c.accent;
    rr(g, -62, -42, 24, 7, 2); g.fill();

    // body
    var gr = g.createLinearGradient(0, -47, 0, -6);
    gr.addColorStop(0, c.light); gr.addColorStop(0.55, c.body); gr.addColorStop(1, c.dark);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-54, -6);
    g.lineTo(-57, -24);
    g.quadraticCurveTo(-55, -31, -44, -31);
    g.lineTo(-20, -31);
    g.quadraticCurveTo(-10, -47, 8, -46);
    g.quadraticCurveTo(22, -45, 30, -31);
    g.lineTo(50, -25);
    g.quadraticCurveTo(63, -21, 61, -10);
    g.quadraticCurveTo(60, -6, 54, -6);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 1.5;
    g.stroke();

    // racing stripe
    g.fillStyle = c.accent;
    g.beginPath();
    g.moveTo(-56, -21); g.lineTo(50, -19); g.lineTo(58, -15); g.lineTo(-55, -16);
    g.closePath(); g.fill();

    // canopy
    var cg = g.createLinearGradient(0, -44, 0, -31);
    cg.addColorStop(0, '#e0f2fe'); cg.addColorStop(1, '#0ea5e9');
    g.fillStyle = cg;
    g.beginPath();
    g.moveTo(-14, -31); g.quadraticCurveTo(-6, -43, 8, -43); g.quadraticCurveTo(19, -42, 25, -31);
    g.closePath(); g.fill();
    // driver helmet
    g.fillStyle = c.helmet;
    g.beginPath(); g.arc(3, -35, 6.5, 0, TAU); g.fill();
    g.fillStyle = '#0f172a';
    rr(g, 4, -38, 6.5, 3.5, 1.5); g.fill();
    // glare
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(8, -31, 10, -2.4, -1.7); g.stroke();

    // number roundel
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(-28, -22, 8, 0, TAU); g.fill();
    g.fillStyle = '#111827';
    g.font = api.font(11, 900);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(c.num, -28, -21.5);

    // headlight
    g.fillStyle = '#fef9c3';
    g.beginPath(); g.ellipse(56, -18, 3.5, 2.2, 0, 0, TAU); g.fill();

    drawWheel(g, -34, -9, 12, c.wheel);
    drawWheel(g, 38, -9, 12, c.wheel);
    g.restore();
  }

  // ---------- the game ----------
  TT.registerGame({
    id: 'racer',
    name: 'Đường Đua Tốc Độ',
    icon: '🏎️',
    desc: 'Gõ đúng đoạn văn để tăng tốc và vượt qua hai đối thủ',
    create: function (api) {
      var text = buildPassage(api);
      var total = text.length;
      var targetWpm = Math.max(6, (api.level && api.level.targetWpm) || 20);
      var TRACK = Math.max(1200, total * PX_PER_CHAR);
      var LANES = [
        { y: 250, s: 0.8 },
        { y: 282, s: 0.9 },
        { y: 316, s: 1.0 }
      ];

      function mkCar(o) {
        o.pos = 0; o.extra = 0; o.world = 0; o.vel = 0; o.coastV = 0;
        o.wheel = 0; o.bounce = 0; o.tilt = 0; o.shakeX = 0; o.flame = 0;
        o.finished = false; o.puffT = 0; o.shakeT = 0; o.finishAt = 0;
        return o;
      }
      var player = mkCar({ name: 'BẠN', num: '1', lane: 2, player: true,
        body: '#ef4444', light: '#fca5a5', dark: '#7f1d1d', accent: '#fde047', helmet: '#f8fafc' });
      var rivalA = mkCar({ name: 'Thỏ Xanh', num: '7', lane: 0, wpm: Math.round(targetWpm * 0.8),
        body: '#3b82f6', light: '#93c5fd', dark: '#1e3a8a', accent: '#f8fafc', helmet: '#fbbf24' });
      var rivalB = mkCar({ name: 'Báo Tím', num: '9', lane: 1, wpm: Math.round(targetWpm),
        body: '#a855f7', light: '#d8b4fe', dark: '#4c1d95', accent: '#22d3ee', helmet: '#f472b6' });
      rivalA.cps = rivalA.wpm * 5 / 60;
      rivalB.cps = rivalB.wpm * 5 / 60;
      var rivals = [rivalA, rivalB];
      var cars = [rivalA, rivalB, player]; // draw order: far lane -> near lane

      // background data
      var city = [];
      var CITY_P = 1500;
      (function () {
        var x = 0, k = 0;
        while (x < CITY_P - 60) {
          var w = api.rand(46, 104), h = api.rand(40, 120);
          city.push({ x: x, w: w, h: h, seed: k++, top: api.rand(0, 1) < 0.3 });
          x += w + api.rand(2, 14);
        }
      })();
      var clouds = [];
      for (var ci = 0; ci < 6; ci++) clouds.push({ x: api.rand(0, W + 300), y: api.rand(30, 120), s: api.rand(0.6, 1.3), v: api.rand(6, 16) });
      var puffs = [];
      var streaks = [];
      var panel = makePanel(api, text, PANEL, GLASS);

      var t = 0, cd = 0, phase = 'count', raceT = 0, goT = 0;
      var idx = 0, errT = 0, wrongCh = '';
      var camX = 0, lead = 0;
      var finishT = 0, place = 0, standings = null, completed = false;
      var announce = [];  // {text, t}
      var startedSfx = false;

      api.setTarget(text[0]);
      api.progress(0, total);

      function worldOf(c) { return (c.pos / total) * TRACK + c.extra; }

      function spawnPuff(c, sy, s, red) {
        if (puffs.length > 70) puffs.shift();
        puffs.push({ wx: c.world - 58 * s, y: sy - 14 * s, r: 4 * s, life: 0, max: 0.7, red: !!red });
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

      // ---------- background rendering ----------
      function drawSky(g) {
        var gr = g.createLinearGradient(0, 0, 0, ROAD_TOP);
        gr.addColorStop(0, '#1e1b4b');
        gr.addColorStop(0.45, '#7c3aed');
        gr.addColorStop(0.8, '#f472b6');
        gr.addColorStop(1, '#fdba74');
        g.fillStyle = gr;
        g.fillRect(0, 0, W, ROAD_TOP);
        // sun
        var sx = 700 - mod(camX * 0.02, 40), sy = 150;
        var sg = g.createRadialGradient(sx, sy, 10, sx, sy, 120);
        sg.addColorStop(0, 'rgba(254,240,138,0.9)');
        sg.addColorStop(0.3, 'rgba(251,191,36,0.45)');
        sg.addColorStop(1, 'rgba(251,191,36,0)');
        g.fillStyle = sg;
        g.fillRect(sx - 120, sy - 120, 240, 240);
        g.fillStyle = '#fde68a';
        g.beginPath(); g.arc(sx, sy, 44, 0, TAU); g.fill();
        // retro sun stripes
        g.fillStyle = 'rgba(244,114,182,0.75)';
        for (var i = 0; i < 4; i++) g.fillRect(sx - 46, sy + 8 + i * 9, 92, 2 + i);
        // clouds
        for (var c = 0; c < clouds.length; c++) {
          var cl = clouds[c];
          var x = mod(cl.x - t * cl.v - camX * 0.03, W + 300) - 150;
          g.fillStyle = 'rgba(255,228,240,0.55)';
          g.beginPath();
          g.ellipse(x, cl.y, 46 * cl.s, 12 * cl.s, 0, 0, TAU);
          g.ellipse(x + 22 * cl.s, cl.y - 8 * cl.s, 26 * cl.s, 12 * cl.s, 0, 0, TAU);
          g.ellipse(x - 18 * cl.s, cl.y - 5 * cl.s, 20 * cl.s, 9 * cl.s, 0, 0, TAU);
          g.fill();
        }
      }

      function drawMountains(g, par, base, amp, col, seed) {
        var off = camX * par;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(0, ROAD_TOP);
        for (var x = 0; x <= W + 30; x += 30) {
          var wx = (x + off) * 0.01 + seed;
          var y = base - amp * (0.55 * Math.abs(Math.sin(wx * 0.9)) + 0.3 * Math.sin(wx * 2.3 + 1) + 0.15 * Math.sin(wx * 5.1));
          g.lineTo(x, y);
        }
        g.lineTo(W + 30, ROAD_TOP);
        g.closePath();
        g.fill();
      }

      function drawCity(g) {
        var off = mod(camX * 0.25, CITY_P);
        var base = 200;
        for (var k = -1; k < 2; k++) {
          var ox = k * CITY_P - off;
          if (ox > W || ox + CITY_P < 0) continue;
          for (var i = 0; i < city.length; i++) {
            var b = city[i];
            var x = ox + b.x;
            if (x > W || x + b.w < 0) continue;
            g.fillStyle = '#3b0764';
            g.fillRect(x, base - b.h, b.w, b.h);
            if (b.top) {
              g.fillRect(x + b.w * 0.45, base - b.h - 16, 3, 16);
              g.fillStyle = Math.sin(t * 4 + b.seed) > 0 ? '#f87171' : '#7f1d1d';
              g.fillRect(x + b.w * 0.45 - 1, base - b.h - 19, 5, 4);
            }
            g.fillStyle = 'rgba(253,224,71,0.75)';
            for (var wy = base - b.h + 8; wy < base - 10; wy += 13) {
              for (var wx = x + 6; wx < x + b.w - 8; wx += 11) {
                if (hash(b.seed * 31 + wx * 0.37 + wy * 1.7) < 0.33) g.fillRect(wx, wy, 5, 6);
              }
            }
          }
        }
      }

      function drawGrandstand(g) {
        var P = 900, off = mod(camX * 0.6, P);
        var base = 206;
        for (var k = -1; k < 2; k++) {
          var ox = k * P - off;
          if (ox > W || ox + P < 0) continue;
          // stand
          var sx = ox + 40, sw = 520;
          if (sx < W && sx + sw > 0) {
            g.fillStyle = '#334155';
            g.fillRect(sx, base - 58, sw, 58);
            g.fillStyle = '#1e293b';
            g.beginPath(); g.moveTo(sx - 14, base - 58); g.lineTo(sx + sw + 14, base - 58);
            g.lineTo(sx + sw, base - 70); g.lineTo(sx, base - 70); g.closePath(); g.fill();
            g.fillStyle = '#ef4444';
            for (var r = 0; r < 13; r++) if (r % 2 === 0) g.fillRect(sx + r * (sw / 13), base - 70, sw / 13, 5);
            // crowd
            var cols = ['#fde047', '#f472b6', '#60a5fa', '#f87171', '#a3e635', '#f8fafc', '#fb923c'];
            for (var row = 0; row < 3; row++) {
              var ry = base - 46 + row * 15;
              for (var cx = 8 + (row % 2) * 6; cx < sw - 8; cx += 12) {
                var hs = hash(cx * 1.3 + row * 91 + k * 7);
                var jump = Math.max(0, Math.sin(t * (6 + hs * 4) + hs * 20)) * (phase === 'finish' ? 6 : 2.5);
                g.fillStyle = cols[(hs * cols.length) | 0];
                g.fillRect(sx + cx - 3, ry - jump + 3, 7, 8);
                g.beginPath(); g.arc(sx + cx + 0.5, ry - jump, 3.2, 0, TAU); g.fill();
              }
            }
          }
          // billboard
          var bx = ox + 620;
          if (bx < W && bx + 220 > 0) {
            g.fillStyle = '#0f172a';
            g.fillRect(bx + 30, base - 40, 6, 40); g.fillRect(bx + 170, base - 40, 6, 40);
            var bg = g.createLinearGradient(bx, 0, bx + 210, 0);
            bg.addColorStop(0, '#f59e0b'); bg.addColorStop(1, '#ef4444');
            g.fillStyle = bg;
            rr(g, bx, base - 92, 210, 54, 6); g.fill();
            g.fillStyle = '#fff';
            g.font = api.font(22, 900);
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText('KEYQUEST GP', bx + 105, base - 65);
          }
        }
      }

      function drawRoad(g) {
        // barrier
        g.fillStyle = '#475569';
        g.fillRect(0, ROAD_TOP - 10, W, 10);
        var off = mod(camX, 40);
        for (var x = -off; x < W; x += 40) {
          g.fillStyle = '#ef4444'; g.fillRect(x, ROAD_TOP - 4, 20, 6);
          g.fillStyle = '#f8fafc'; g.fillRect(x + 20, ROAD_TOP - 4, 20, 6);
        }
        // asphalt
        var gr = g.createLinearGradient(0, ROAD_TOP, 0, ROAD_BOT);
        gr.addColorStop(0, '#1f2937'); gr.addColorStop(1, '#374151');
        g.fillStyle = gr;
        g.fillRect(0, ROAD_TOP + 2, W, ROAD_BOT - ROAD_TOP - 2);
        // texture specks
        g.fillStyle = 'rgba(255,255,255,0.05)';
        var so = mod(camX, 64);
        for (var sx = -so; sx < W; sx += 64) {
          g.fillRect(sx + 10, ROAD_TOP + 22, 3, 2);
          g.fillRect(sx + 40, ROAD_TOP + 60, 4, 2);
          g.fillRect(sx + 25, ROAD_TOP + 88, 3, 2);
        }
        // lane dividers
        var lo = mod(camX, 70);
        g.fillStyle = 'rgba(248,250,252,0.7)';
        for (var lx = -lo; lx < W; lx += 70) {
          g.fillRect(lx, 262, 36, 3);
          g.fillRect(lx, 295, 38, 3);
        }
        // bottom curb
        for (var bx = -off; bx < W; bx += 40) {
          g.fillStyle = '#ef4444'; g.fillRect(bx, ROAD_BOT, 20, 7);
          g.fillStyle = '#f8fafc'; g.fillRect(bx + 20, ROAD_BOT, 20, 7);
        }
        g.fillStyle = '#0b1020';
        g.fillRect(0, ROAD_BOT + 7, W, H - ROAD_BOT - 7);
      }

      function drawLineMarker(g, wx, label, colA) {
        var x = PLAYER_SX + lead + (wx - camX);
        if (x < -80 || x > W + 80) return;
        // checkered strip
        var cs = 9;
        for (var r = 0; r * cs < ROAD_BOT - ROAD_TOP; r++) {
          for (var c = 0; c < 3; c++) {
            g.fillStyle = (r + c) % 2 ? '#f8fafc' : '#111827';
            g.fillRect(x + c * cs - cs * 1.5, ROAD_TOP + 2 + r * cs, cs, Math.min(cs, ROAD_BOT - ROAD_TOP - 2 - r * cs));
          }
        }
        // gantry
        g.fillStyle = '#94a3b8';
        g.fillRect(x - 70, ROAD_TOP - 96, 6, 96);
        g.fillRect(x + 64, ROAD_TOP - 96, 6, 96);
        var gr = g.createLinearGradient(0, ROAD_TOP - 104, 0, ROAD_TOP - 74);
        gr.addColorStop(0, colA); gr.addColorStop(1, '#111827');
        g.fillStyle = gr;
        rr(g, x - 80, ROAD_TOP - 106, 160, 32, 6); g.fill();
        g.fillStyle = '#fff';
        g.font = api.font(20, 900);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(label, x, ROAD_TOP - 89);
      }

      function drawPuffs(g) {
        for (var i = 0; i < puffs.length; i++) {
          var p = puffs[i];
          var k = p.life / p.max;
          var x = PLAYER_SX + lead + (p.wx - camX) - k * 30;
          g.fillStyle = p.red ? 'rgba(248,113,113,' + (0.5 * (1 - k)) + ')' : 'rgba(226,232,240,' + (0.45 * (1 - k)) + ')';
          g.beginPath(); g.arc(x, p.y - k * 10, p.r * (1 + k * 2.2), 0, TAU); g.fill();
        }
      }

      function drawNameTag(g, c, x, y, s) {
        var label = c.player ? 'BẠN' : c.name + ' · ' + c.wpm + ' WPM';
        g.font = api.font(13, 800);
        var w = g.measureText(label).width + 16;
        var ty = y - 64 * s;
        g.fillStyle = c.player ? 'rgba(239,68,68,0.9)' : 'rgba(15,23,42,0.75)';
        rr(g, x - w / 2, ty - 11, w, 22, 11); g.fill();
        g.beginPath(); g.moveTo(x - 5, ty + 11); g.lineTo(x + 5, ty + 11); g.lineTo(x, ty + 17); g.closePath(); g.fill();
        g.fillStyle = '#fff';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(label, x, ty + 0.5);
      }

      function drawOffscreen(g, c, x, y) {
        var right = x > W;
        var ax = right ? W - 22 : 22;
        var dist = Math.round(Math.abs(c.world - player.world) / 10);
        g.fillStyle = c.body;
        g.beginPath();
        if (right) { g.moveTo(ax + 12, y); g.lineTo(ax - 4, y - 12); g.lineTo(ax - 4, y + 12); }
        else { g.moveTo(ax - 12, y); g.lineTo(ax + 4, y - 12); g.lineTo(ax + 4, y + 12); }
        g.closePath(); g.fill();
        g.font = api.font(13, 800);
        g.textAlign = right ? 'right' : 'left';
        g.textBaseline = 'middle';
        g.fillStyle = '#fff';
        g.fillText((right ? '+' : '-') + dist + 'm', right ? ax - 10 : ax + 10, y - 20);
      }

      function drawMiniMap(g) {
        var x0 = 330, x1 = 630, y = 22;
        g.fillStyle = 'rgba(15,23,42,0.7)';
        rr(g, x0 - 16, y - 13, x1 - x0 + 46, 26, 13); g.fill();
        g.fillStyle = 'rgba(148,163,184,0.5)';
        g.fillRect(x0, y - 1.5, x1 - x0, 3);
        // flag
        for (var i = 0; i < 3; i++) for (var j = 0; j < 2; j++) {
          g.fillStyle = (i + j) % 2 ? '#fff' : '#111';
          g.fillRect(x1 + 4 + i * 5, y - 8 + j * 5, 5, 5);
        }
        g.fillStyle = '#cbd5e1'; g.fillRect(x1 + 3, y - 8, 1.5, 17);
        for (var k = 0; k < cars.length; k++) {
          var c = cars[k];
          var f = clamp(c.pos / total, 0, 1);
          var px = x0 + f * (x1 - x0);
          g.fillStyle = c.body;
          g.strokeStyle = '#fff';
          g.lineWidth = c.player ? 2.5 : 1.5;
          g.beginPath(); g.arc(px, y, c.player ? 7 : 5.5, 0, TAU); g.fill(); g.stroke();
        }
      }

      function drawHud(g) {
        var mins = raceT / 60;
        var wpm = phase === 'count' || raceT < 1.5 ? 0 : Math.round(idx / 5 / mins);
        g.fillStyle = 'rgba(15,23,42,0.72)';
        rr(g, 16, 46, 132, 50, 12); g.fill();
        g.fillStyle = '#94a3b8';
        g.font = api.font(12, 800);
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText('TỐC ĐỘ', 28, 60);
        g.fillStyle = '#facc15';
        g.font = api.font(24, 900);
        g.fillText(wpm ? String(wpm) : '--', 28, 82);
        g.fillStyle = '#e2e8f0';
        g.font = api.font(13, 800);
        g.fillText('WPM', 86, 84);

        var p = phase === 'finish' ? place : currentPlace();
        g.fillStyle = 'rgba(15,23,42,0.72)';
        rr(g, W - 148, 46, 132, 50, 12); g.fill();
        g.fillStyle = '#94a3b8';
        g.font = api.font(12, 800);
        g.fillText('HẠNG', W - 136, 60);
        g.fillStyle = p === 1 ? '#facc15' : p === 2 ? '#e2e8f0' : '#fb923c';
        g.font = api.font(26, 900);
        g.fillText(p + '', W - 136, 82);
        g.fillStyle = '#e2e8f0';
        g.font = api.font(14, 800);
        g.fillText('/ 3', W - 112, 84);
      }

      function drawCountdown(g) {
        var cx = W / 2, cy = 120;
        var n = Math.floor(cd);
        g.fillStyle = 'rgba(15,23,42,0.85)';
        rr(g, cx - 92, cy - 34, 184, 68, 18); g.fill();
        g.strokeStyle = '#475569'; g.lineWidth = 3;
        rr(g, cx - 92, cy - 34, 184, 68, 18); g.stroke();
        for (var i = 0; i < 3; i++) {
          var on = phase === 'count' ? i <= n : true;
          var col = phase === 'count' ? '#ef4444' : '#22c55e';
          var lx = cx - 56 + i * 56;
          g.save();
          if (on) { g.shadowColor = col; g.shadowBlur = 24; }
          g.fillStyle = on ? col : '#1f2937';
          g.beginPath(); g.arc(lx, cy, 22, 0, TAU); g.fill();
          g.restore();
          if (on) {
            g.fillStyle = 'rgba(255,255,255,0.45)';
            g.beginPath(); g.arc(lx - 6, cy - 7, 6, 0, TAU); g.fill();
          }
        }
        var label, k;
        if (phase === 'count') { label = String(3 - n); k = cd - n; }
        else { label = 'GO!'; k = goT; }
        var sc = 1 + 0.9 * Math.max(0, 1 - k * 4);
        g.save();
        g.translate(cx, cy + 78);
        g.scale(sc, sc);
        g.globalAlpha = phase === 'count' ? 1 : clamp(1 - (goT - 0.4) / 0.4, 0, 1);
        g.font = api.font(54, 900);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 8; g.strokeStyle = '#0f172a';
        g.strokeText(label, 0, 0);
        g.fillStyle = phase === 'count' ? '#fde047' : '#4ade80';
        g.fillText(label, 0, 0);
        g.restore();
      }

      function drawPodium(g) {
        var k = clamp(finishT / 0.35, 0, 1);
        g.fillStyle = 'rgba(2,6,23,' + (0.55 * k) + ')';
        g.fillRect(0, 0, W, ROAD_BOT + 7);
        var cx = W / 2, base = 300;
        var order = [1, 0, 2]; // 2nd left, 1st centre, 3rd right
        var heights = [70, 100, 50];
        var cols = ['#cbd5e1', '#facc15', '#fb923c'];
        for (var s = 0; s < 3; s++) {
          var rank = order[s];
          var e = easeOutBack((finishT - 0.1 - s * 0.08) / 0.45);
          var h = heights[s] * e;
          var x = cx - 210 + s * 140;
          var gr = g.createLinearGradient(0, base - h, 0, base);
          gr.addColorStop(0, cols[s]); gr.addColorStop(1, 'rgba(30,41,59,1)');
          g.fillStyle = gr;
          rr(g, x, base - h, 140, h + 4, 6); g.fill();
          if (e > 0.3) {
            g.fillStyle = '#0f172a';
            g.font = api.font(30, 900);
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(String(rank + 1), x + 70, base - h + 26);
            var c = standings[rank];
            if (c) {
              var bob = Math.sin(t * 6 + s) * 2;
              drawCar(api, g, c, x + 70, base - h - 2 + bob, 0.62, t);
              g.font = api.font(13, 800);
              g.fillStyle = c.player ? '#fde047' : '#e2e8f0';
              g.fillText(c.name, x + 70, base - h - 46);
            }
          }
        }
        var titles = ['VÔ ĐỊCH! 🏆', 'HẠNG NHÌ! 🥈', 'HẠNG BA 🥉'];
        var ts = easeOutBack(finishT / 0.4);
        g.save();
        g.translate(cx, 92);
        g.scale(ts, ts);
        g.font = api.font(46, 900);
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
            spawnPuff(player, LANES[player.lane].y, 1, true);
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
          } else { player.shakeX = 0; player.tilt = -clamp(player.flame * 0.03, 0, 0.03); }

          for (var j = 0; j < cars.length; j++) {
            var c = cars[j];
            c.wheel += (c.vel * dt) / 12;
            c.bounce = Math.abs(Math.sin(t * 28 + j * 2)) * Math.min(1.6, c.vel / 120);
            c.puffT -= dt * Math.min(14, c.vel / 18);
            if (c.puffT < 0 && c.vel > 15) {
              c.puffT = 1;
              spawnPuff(c, LANES[c.lane].y, LANES[c.lane].s, false);
            }
          }
          for (var p = puffs.length - 1; p >= 0; p--) {
            puffs[p].life += dt;
            if (puffs[p].life >= puffs[p].max) puffs.splice(p, 1);
          }
          // speed streaks
          if (player.vel > 90 && streaks.length < 14 && Math.random() < dt * player.vel / 25) {
            streaks.push({ x: W + 20, y: api.rand(ROAD_TOP + 10, ROAD_BOT - 6), len: api.rand(40, 110), life: 0 });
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
          drawSky(g);
          drawMountains(g, 0.05, 168, 60, '#6d28d9', 3);
          drawCity(g);
          drawMountains(g, 0.12, 196, 28, '#4c1d95', 11);
          drawGrandstand(g);
          drawRoad(g);
          drawLineMarker(g, 60, 'START', '#22c55e');
          drawLineMarker(g, TRACK + 60, 'FINISH', '#ef4444');

          // streaks
          g.strokeStyle = 'rgba(255,255,255,0.25)';
          g.lineWidth = 2;
          g.beginPath();
          for (var s = 0; s < streaks.length; s++) {
            g.moveTo(streaks[s].x, streaks[s].y);
            g.lineTo(streaks[s].x + streaks[s].len, streaks[s].y);
          }
          g.stroke();

          drawPuffs(g);

          for (var i = 0; i < cars.length; i++) {
            var c = cars[i];
            var L = LANES[c.lane];
            var x = PLAYER_SX + lead + (c.world - camX);
            if (x > W + 70 || x < -70) { drawOffscreen(g, c, x, L.y - 20); continue; }
            drawCar(api, g, c, x, L.y, L.s, t);
            if (phase !== 'finish') drawNameTag(g, c, x, L.y, L.s);
          }

          drawMiniMap(g);
          if (phase !== 'finish') drawHud(g);

          for (var a = 0; a < announce.length; a++) {
            var an = announce[a];
            var al = clamp(Math.min(an.t / 0.2, (2.2 - an.t) / 0.4), 0, 1);
            g.save();
            g.globalAlpha = al;
            g.font = api.font(18, 900);
            g.textAlign = 'center'; g.textBaseline = 'middle';
            var aw = g.measureText(an.text).width + 30;
            g.fillStyle = 'rgba(15,23,42,0.85)';
            rr(g, W / 2 - aw / 2, 50 + a * 34, aw, 28, 14); g.fill();
            g.fillStyle = an.col;
            g.fillText(an.text, W / 2, 64.5 + a * 34);
            g.restore();
          }

          if (phase === 'count' || (phase === 'race' && goT < 0.8)) drawCountdown(g);
          if (phase === 'finish') drawPodium(g);

          panel.draw(g, idx, errT, wrongCh, t);
          if (phase === 'count') {
            g.fillStyle = 'rgba(2,6,23,0.45)';
            rr(g, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16); g.fill();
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
