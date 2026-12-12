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

  // Boss fights are typed in Vietnamese (with Unikey/EVKey/Telex) - sentences from TT.content.VI
  function buildPassage(api) {
    var goal = Math.max(40, (api.level && api.level.goal) || 120);
    var pool = (TT.content && TT.content.VI) || [];
    if (!pool.length) return 'Học, học nữa, học mãi.';
    var bag = pool.slice(), out = '';
    while (out.length < goal * 0.9 && bag.length) {
      var s = bag.splice((Math.random() * bag.length) | 0, 1)[0];
      out += (out ? ' ' : '') + s;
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
      sky: ['#0b1d1a', '#123a2c', '#2f5d3a'], sil: 'trees', ground: ['#2d4a22', '#14240f'], amb: 'fireflies', moon: true },
    { form: 'golem', name: 'Golem Đá', c1: '#a8a29e', c2: '#57534e', c3: '#d6d3d1', glow: '#fb923c', atk: '#a8a29e',
      sky: ['#0c0a09', '#1c1917', '#3f2a1d'], sil: 'crystals', ground: ['#44403c', '#1c1917'], amb: 'dust' },
    { form: 'dragon', name: 'Rồng Lửa', c1: '#ef4444', c2: '#7f1d1d', c3: '#fca5a5', glow: '#f97316', atk: '#f97316',
      belly: '#fcd34d', horn: '#fef3c7', sky: ['#1a0505', '#5b1010', '#c2410c'], sil: 'volcano', ground: ['#3b0d0d', '#140404'], amb: 'embers', lava: true },
    { form: 'robot', name: 'Robot Thép', c1: '#94a3b8', c2: '#334155', c3: '#e2e8f0', glow: '#ef4444', atk: '#ef4444',
      sky: ['#020617', '#1e293b', '#475569'], sil: 'towers', ground: ['#374151', '#111827'], amb: 'rain', storm: true },
    { form: 'wizard', name: 'Phù Thủy Bóng Tối', c1: '#6d28d9', c2: '#1e1b4b', c3: '#facc15', glow: '#c084fc', atk: '#a855f7',
      sky: ['#0f0420', '#2e1065', '#6b21a8'], sil: 'castle', ground: ['#3b3150', '#140d22'], amb: 'stars', moon: true },
    { form: 'dragon', name: 'Rồng Băng', c1: '#38bdf8', c2: '#1e3a8a', c3: '#e0f2fe', glow: '#67e8f9', atk: '#a5f3fc',
      belly: '#e0f2fe', horn: '#f8fafc', sky: ['#0c1e3a', '#1e3a8a', '#7dd3fc'], sil: 'icebergs', ground: ['#dbeafe', '#93c5fd'], amb: 'snow' },
    { form: 'octopus', name: 'Bạch Tuộc Khổng Lồ', c1: '#f472b6', c2: '#9d174d', c3: '#fbcfe8', glow: '#fde047', atk: '#312e81',
      sky: ['#082f49', '#0e7490', '#22d3ee'], sil: 'coral', ground: ['#d6b77a', '#8a6d3b'], amb: 'bubbles' },
    { form: 'octopus', name: 'Kraken', c1: '#14b8a6', c2: '#134e4a', c3: '#99f6e4', glow: '#a3e635', atk: '#2dd4bf', kraken: true,
      sky: ['#020617', '#0f2a3d', '#164e63'], sil: 'waves', ground: ['#1e3a4a', '#0b1a24'], amb: 'rain', storm: true },
    { form: 'golem', name: 'Titan Sấm Sét', c1: '#64748b', c2: '#1e293b', c3: '#cbd5e1', glow: '#38bdf8', atk: '#7dd3fc', titan: true,
      sky: ['#030712', '#1e1b4b', '#3730a3'], sil: 'peaks', ground: ['#334155', '#0f172a'], amb: 'rain', storm: true },
    { form: 'keylord', name: 'Chúa Tể Bàn Phím', c1: '#374151', c2: '#111827', c3: '#9ca3af', glow: '#f43f5e', atk: '#f43f5e',
      sky: ['#05010d', '#1e0b3a', '#4c0519'], sil: 'grid', ground: ['#1e0b3a', '#05010d'], amb: 'stars' }
  ];
  // where each form launches its attack from (relative to boss origin)
  var MOUTH = { slime: [-40, -60], golem: [-120, -150], dragon: [-140, -168], robot: [-150, -138],
    wizard: [-70, -276], octopus: [-10, -110], keylord: [0, -120] };

  // ---------- shared boss bits ----------
  function drawEye(g, x, y, rx, ry, side, st, iris) {
    ry *= st.blink;
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(x, y, rx, Math.max(1, ry), 0, 0, TAU); g.fill();
    if (st.blink > 0.3) {
      var lx = -rx * 0.3, ly = ry * 0.12;
      g.fillStyle = iris || '#111827';
      g.beginPath(); g.ellipse(x + lx, y + ly, rx * 0.48, ry * 0.55, 0, 0, TAU); g.fill();
      g.fillStyle = '#000';
      g.beginPath(); g.ellipse(x + lx, y + ly, rx * 0.24, ry * 0.32, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(x + lx - rx * 0.16, y + ly - ry * 0.22, rx * 0.14, 0, TAU); g.fill();
    }
    // angry brow (inner end lower)
    var tilt = ry * (0.3 + st.wind * 0.2);
    g.strokeStyle = '#0b0b10';
    g.lineCap = 'round';
    g.lineWidth = Math.max(4, rx * 0.38);
    g.beginPath();
    g.moveTo(x - rx * 0.95, y - Math.abs(ry) - rx * 0.25 - side * tilt);
    g.lineTo(x + rx * 0.95, y - Math.abs(ry) - rx * 0.25 + side * tilt);
    g.stroke();
  }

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

  // ---------- boss forms (drawn with origin at ground centre, facing left) ----------
  var FORMS = {
    slime: function (g, P, st, B) {
      var t = st.t;
      var sq = Math.sin(t * 3.2) * 0.05 + st.wind * 0.12 - st.kick * 0.06;
      var R = 112 * (1 - sq * 0.6), Hh = 158 * (1 + sq);
      var gr = g.createRadialGradient(-R * 0.35, -Hh * 0.7, 8, 0, -Hh * 0.45, R * 1.35);
      gr.addColorStop(0, P.c3); gr.addColorStop(0.45, P.c1); gr.addColorStop(1, P.c2);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-R, 0);
      g.bezierCurveTo(-R * 1.06, -Hh * 0.85, -R * 0.55, -Hh, 0, -Hh);
      g.bezierCurveTo(R * 0.55, -Hh, R * 1.06, -Hh * 0.85, R, 0);
      g.closePath();
      g.fill();
      // drips & puddle
      g.beginPath();
      g.ellipse(0, -2, R * 1.08, 10, 0, 0, TAU);
      g.ellipse(-R * 0.75, -Hh * 0.18 + Math.sin(t * 2) * 4, 9, 16, 0, 0, TAU);
      g.ellipse(R * 0.82, -Hh * 0.25 + Math.sin(t * 2.6) * 4, 7, 13, 0, 0, TAU);
      g.fill();
      // bubbles inside
      g.fillStyle = 'rgba(255,255,255,0.2)';
      for (var i = 0; i < 6; i++) {
        var by = -10 - ((t * 22 + i * 41) % (Hh * 0.8));
        g.beginPath(); g.arc(Math.sin(i * 2.1 + t) * R * 0.55, by, 3 + (i % 3) * 3, 0, TAU); g.fill();
      }
      // shine
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.ellipse(-R * 0.5, -Hh * 0.68, 13, 24, -0.5, 0, TAU); g.fill();
      g.beginPath(); g.arc(-R * 0.36, -Hh * 0.86, 6, 0, TAU); g.fill();
      // face
      drawEye(g, -40, -Hh * 0.56, 22, 26, 1, st);
      drawEye(g, 32, -Hh * 0.56, 22, 26, -1, st);
      var mo = 10 + st.wind * 24 + Math.sin(t * 2) * 2;
      var my = -Hh * 0.3;
      g.fillStyle = '#052e16';
      g.beginPath(); g.ellipse(-4, my, 40, mo, 0, 0, Math.PI); g.fill();
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(-28, my); g.lineTo(-20, my + 11); g.lineTo(-13, my); g.fill();
      g.beginPath(); g.moveTo(10, my); g.lineTo(17, my + 11); g.lineTo(24, my); g.fill();
      // crown
      var cy = -Hh + 8;
      g.save();
      g.translate(6, cy);
      g.rotate(0.12 + Math.sin(t * 3.2) * 0.04);
      g.fillStyle = vgrad(g, -40, 0, '#fde68a', '#d97706');
      g.beginPath();
      g.moveTo(-42, 0); g.lineTo(-46, -34); g.lineTo(-24, -16); g.lineTo(0, -42);
      g.lineTo(24, -16); g.lineTo(46, -34); g.lineTo(42, 0); g.closePath();
      g.fill();
      g.strokeStyle = '#92400e'; g.lineWidth = 2; g.stroke();
      glowDot(g, 0, -12, 6, '#ef4444', 10);
      glowDot(g, -28, -9, 4, '#3b82f6', 8);
      glowDot(g, 28, -9, 4, '#3b82f6', 8);
      g.restore();
    },

    golem: function (g, P, st, B) {
      var t = st.t, sw = Math.sin(t * 1.6) * 0.07, br = Math.sin(t * 2) * 3;
      // legs
      g.fillStyle = P.c2;
      rr(g, -64, -66, 46, 66, 12); g.fill();
      rr(g, 18, -66, 46, 66, 12); g.fill();
      golemArm(g, 96, -160 + br, false, sw, P, st);
      // torso
      g.fillStyle = vgrad(g, -190, -50, P.c1, P.c2);
      g.beginPath();
      g.moveTo(-82, -56);
      g.lineTo(-98, -162 + br);
      g.quadraticCurveTo(-92, -190 + br, -60, -190 + br);
      g.lineTo(60, -190 + br);
      g.quadraticCurveTo(92, -190 + br, 98, -162 + br);
      g.lineTo(82, -56);
      g.closePath();
      g.fill();
      // rock plates
      g.strokeStyle = 'rgba(0,0,0,0.28)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(-70, -150 + br); g.lineTo(-40, -140 + br); g.lineTo(-52, -100);
      g.moveTo(60, -170 + br); g.lineTo(44, -140 + br); g.lineTo(70, -110);
      g.moveTo(-60, -80); g.lineTo(-30, -70);
      g.stroke();
      // glowing core + cracks
      var pulse = 0.6 + 0.4 * Math.sin(t * 4) + st.wind * 0.6;
      g.save();
      g.shadowColor = P.glow; g.shadowBlur = 18 * pulse;
      g.strokeStyle = P.glow; g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, -122 + br); g.lineTo(-24, -150 + br); g.lineTo(-30, -176 + br);
      g.moveTo(0, -122 + br); g.lineTo(26, -96); g.lineTo(22, -70);
      g.moveTo(0, -122 + br); g.lineTo(34, -140 + br);
      g.stroke();
      g.restore();
      glowDot(g, 0, -122 + br, 14 + pulse * 4, P.glow, 26 * pulse);
      g.fillStyle = '#fff7ed';
      g.beginPath(); g.arc(0, -122 + br, 6, 0, TAU); g.fill();
      // head
      var hy = -236 + br * 1.3;
      g.fillStyle = vgrad(g, hy, hy + 54, P.c3, P.c1);
      rr(g, -42, hy, 84, 54, 12); g.fill();
      g.fillStyle = P.c2;
      rr(g, -48, hy + 10, 96, 12, 5); g.fill();
      // glowing slit eyes
      g.save();
      g.shadowColor = P.glow; g.shadowBlur = 14;
      g.fillStyle = P.glow;
      g.beginPath(); g.moveTo(-32, hy + 25); g.lineTo(-8, hy + 30); g.lineTo(-10, hy + 37); g.lineTo(-32, hy + 33); g.fill();
      g.beginPath(); g.moveTo(30, hy + 25); g.lineTo(6, hy + 30); g.lineTo(8, hy + 37); g.lineTo(30, hy + 33); g.fill();
      g.restore();
      // jaw
      g.fillStyle = '#0c0a09';
      rr(g, -22, hy + 42 + st.wind * 4, 44, 6 + st.wind * 10, 3); g.fill();
      // moss / storm crown
      if (B.titan) {
        for (var k = 0; k < 5; k++) {
          var a = t * 2 + k * 1.3;
          g.strokeStyle = 'rgba(125,211,252,' + (0.4 + 0.6 * Math.abs(Math.sin(t * 9 + k))) + ')';
          g.lineWidth = 2;
          g.beginPath();
          var sx = Math.cos(a) * 60, sy = hy - 10 + Math.sin(a * 1.7) * 14;
          g.moveTo(sx, sy); g.lineTo(sx + 8, sy - 12); g.lineTo(sx - 2, sy - 16); g.lineTo(sx + 6, sy - 28);
          g.stroke();
        }
      } else {
        g.fillStyle = '#4d7c0f';
        g.beginPath();
        g.ellipse(-20, hy + 2, 18, 7, 0, 0, TAU);
        g.ellipse(70, -186 + br, 20, 8, 0.2, 0, TAU);
        g.ellipse(-76, -186 + br, 16, 7, -0.2, 0, TAU);
        g.fill();
      }
      golemArm(g, -96, -160 + br, true, sw, P, st);
      // floating pebbles
      g.fillStyle = P.c2;
      for (var p = 0; p < 4; p++) {
        var pa = t * 0.9 + p * 1.6;
        g.beginPath();
        g.arc(Math.cos(pa) * 135, -130 + Math.sin(pa * 1.3) * 60, 5 + (p % 2) * 3, 0, TAU);
        g.fill();
      }
    },

    dragon: function (g, P, st, B) {
      var t = st.t, flap = Math.sin(t * 3.4), br = Math.sin(t * 2) * 3;
      // tail
      g.strokeStyle = P.c2;
      g.lineCap = 'round';
      g.lineWidth = 26;
      var tx = 168, ty = -78 + Math.sin(t * 2.3) * 12;
      g.beginPath(); g.moveTo(40, -40); g.quadraticCurveTo(140, -6 + Math.sin(t * 2) * 8, tx, ty); g.stroke();
      g.fillStyle = P.c2;
      g.beginPath(); g.moveTo(tx - 6, ty + 6); g.lineTo(tx + 26, ty - 22); g.lineTo(tx + 6, ty - 6); g.lineTo(tx + 14, ty + 18); g.closePath(); g.fill();
      // wings
      dragonWing(g, 30, -150 + br, 1, flap, P);
      dragonWing(g, -6, -158 + br, -0.7, flap, P);
      // body
      var gr = g.createRadialGradient(-20, -120, 10, 0, -85, 95);
      gr.addColorStop(0, P.c3); gr.addColorStop(0.35, P.c1); gr.addColorStop(1, P.c2);
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(0, -84, 84, 80 + br * 0.4, 0, 0, TAU); g.fill();
      // back spikes
      g.fillStyle = P.horn;
      for (var s = 0; s < 4; s++) {
        var a = -1.2 + s * 0.38;
        var sx = Math.cos(a) * 82, sy = -84 + Math.sin(a) * 80;
        g.beginPath(); g.moveTo(sx - 8, sy + 4); g.lineTo(sx + Math.cos(a) * 18, sy + Math.sin(a) * 18); g.lineTo(sx + 8, sy + 2); g.fill();
      }
      // belly
      g.fillStyle = P.belly;
      g.beginPath(); g.ellipse(-26, -74, 46, 60, 0.1, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 2;
      g.beginPath();
      for (var b = 0; b < 4; b++) { g.moveTo(-62, -110 + b * 22); g.quadraticCurveTo(-26, -100 + b * 22, 10, -112 + b * 22); }
      g.stroke();
      // feet
      g.fillStyle = P.c2;
      g.beginPath(); g.ellipse(-48, -12, 28, 16, 0, 0, TAU); g.ellipse(46, -12, 28, 16, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff';
      for (var c = 0; c < 3; c++) {
        g.beginPath(); g.moveTo(-74 + c * 10, -4); g.lineTo(-78 + c * 10, 4); g.lineTo(-68 + c * 10, 0); g.fill();
      }
      // neck + head
      var hx = -78, hy = -182 + br;
      g.strokeStyle = P.c1; g.lineWidth = 44;
      g.beginPath(); g.moveTo(-14, -132); g.quadraticCurveTo(-40, -160, hx + 12, hy + 10); g.stroke();
      // horns
      g.fillStyle = P.horn;
      g.beginPath(); g.moveTo(hx + 14, hy - 30); g.quadraticCurveTo(hx + 40, hy - 70, hx + 70, hy - 64); g.quadraticCurveTo(hx + 44, hy - 50, hx + 32, hy - 22); g.fill();
      g.beginPath(); g.moveTo(hx - 6, hy - 34); g.quadraticCurveTo(hx + 6, hy - 76, hx + 34, hy - 82); g.quadraticCurveTo(hx + 18, hy - 60, hx + 14, hy - 28); g.fill();
      // skull
      var hg = g.createRadialGradient(hx - 10, hy - 20, 4, hx, hy, 60);
      hg.addColorStop(0, P.c3); hg.addColorStop(0.5, P.c1); hg.addColorStop(1, P.c2);
      g.fillStyle = hg;
      g.beginPath(); g.ellipse(hx, hy, 52, 42, 0, 0, TAU); g.fill();
      // lower jaw (opens on wind-up)
      g.save();
      g.translate(hx - 18, hy + 18);
      g.rotate(st.wind * 0.45 + Math.max(0, Math.sin(t * 1.3)) * 0.06);
      g.fillStyle = P.c2;
      g.beginPath(); g.ellipse(-30, 4, 44, 13, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff';
      for (var tt = 0; tt < 4; tt++) { g.beginPath(); g.moveTo(-64 + tt * 13, -6); g.lineTo(-59 + tt * 13, -16); g.lineTo(-54 + tt * 13, -6); g.fill(); }
      g.restore();
      // snout
      g.fillStyle = hg;
      g.beginPath(); g.ellipse(hx - 46, hy + 6, 40, 24, -0.08, 0, TAU); g.fill();
      g.fillStyle = '#fff';
      for (var u = 0; u < 3; u++) { g.beginPath(); g.moveTo(hx - 76 + u * 14, hy + 24); g.lineTo(hx - 71 + u * 14, hy + 35); g.lineTo(hx - 66 + u * 14, hy + 24); g.fill(); }
      g.fillStyle = '#1c0a0a';
      g.beginPath(); g.ellipse(hx - 74, hy - 4, 5, 3, -0.4, 0, TAU); g.ellipse(hx - 60, hy - 8, 5, 3, -0.4, 0, TAU); g.fill();
      // breath glow in nostrils when charging
      if (st.charge > 0.5 || st.wind > 0) {
        var k = Math.max(st.wind, (st.charge - 0.5) * 2);
        for (var f = 0; f < 3; f++) {
          var fy = (t * 40 + f * 13) % 36;
          g.fillStyle = 'rgba(' + (B.belly === '#fcd34d' ? '120,113,108' : '224,242,254') + ',' + (0.5 * k * (1 - fy / 36)) + ')';
          g.beginPath(); g.arc(hx - 70 - fy * 0.3, hy - 10 - fy, 4 + fy * 0.25, 0, TAU); g.fill();
        }
      }
      drawEye(g, hx - 4, hy - 14, 14, 15, 1, st, P.glow);
    },

    robot: function (g, P, st) {
      var t = st.t, hov = Math.sin(t * 2.5) * 2;
      // treads
      g.fillStyle = '#111827';
      rr(g, -98, -44, 196, 44, 22); g.fill();
      g.fillStyle = '#374151';
      var tro = (t * 40) % 16;
      for (var x = -90 + tro; x < 90; x += 16) g.fillRect(x, -46, 8, 4);
      for (var w = 0; w < 5; w++) {
        var wx = -72 + w * 36;
        g.fillStyle = '#4b5563';
        g.beginPath(); g.arc(wx, -22, 14, 0, TAU); g.fill();
        g.strokeStyle = '#9ca3af'; g.lineWidth = 2;
        g.beginPath();
        var a = -t * 3;
        g.moveTo(wx + Math.cos(a) * 10, -22 + Math.sin(a) * 10); g.lineTo(wx - Math.cos(a) * 10, -22 - Math.sin(a) * 10);
        g.stroke();
      }
      // waist
      g.fillStyle = P.c2;
      rr(g, -40, -66, 80, 26, 6); g.fill();
      // back arm (claw)
      g.fillStyle = P.c2;
      rr(g, 80, -160 + hov, 26, 74, 10); g.fill();
      g.fillStyle = P.c1;
      g.beginPath(); g.moveTo(84, -88 + hov); g.lineTo(76, -66 + hov); g.lineTo(92, -74 + hov); g.fill();
      g.beginPath(); g.moveTo(102, -88 + hov); g.lineTo(110, -66 + hov); g.lineTo(96, -74 + hov); g.fill();
      // torso
      var ty = -182 + hov;
      g.fillStyle = vgrad(g, ty, ty + 124, P.c3, P.c2);
      rr(g, -84, ty, 168, 124, 18); g.fill();
      g.strokeStyle = 'rgba(15,23,42,0.4)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-84, ty + 30); g.lineTo(84, ty + 30); g.moveTo(-50, ty + 30); g.lineTo(-50, ty + 124); g.moveTo(50, ty + 30); g.lineTo(50, ty + 124); g.stroke();
      g.fillStyle = '#475569';
      var rv = [[-74, ty + 10], [74, ty + 10], [-74, ty + 114], [74, ty + 114]];
      for (var r = 0; r < 4; r++) { g.beginPath(); g.arc(rv[r][0], rv[r][1], 3.5, 0, TAU); g.fill(); }
      // hazard stripe
      for (var h = 0; h < 6; h++) {
        g.fillStyle = h % 2 ? '#facc15' : '#111827';
        g.beginPath();
        g.moveTo(-60 + h * 20, ty + 30); g.lineTo(-48 + h * 20, ty + 30); g.lineTo(-56 + h * 20, ty + 42); g.lineTo(-68 + h * 20, ty + 42);
        g.fill();
      }
      // reactor
      var pulse = 0.6 + 0.4 * Math.sin(t * 5) + st.wind;
      glowDot(g, 0, ty + 78, 22, '#1f2937', 0);
      glowDot(g, 0, ty + 78, 14 + pulse * 3, P.glow, 24 * pulse);
      g.save();
      g.translate(0, ty + 78);
      g.rotate(t * 2);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      for (var k = 0; k < 3; k++) {
        g.rotate(TAU / 3);
        g.beginPath(); g.moveTo(0, -4); g.lineTo(9, -12); g.lineTo(12, -4); g.fill();
      }
      g.restore();
      // head
      var hy = ty - 62 + Math.sin(t * 2.5 + 0.5) * 1.5;
      g.strokeStyle = '#94a3b8'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(22, hy); g.lineTo(30, hy - 26); g.stroke();
      glowDot(g, 30, hy - 30, 5, Math.sin(t * 6) > 0 ? P.glow : '#7f1d1d', 12);
      g.fillStyle = vgrad(g, hy, hy + 60, P.c3, P.c1);
      rr(g, -50, hy, 100, 60, 14); g.fill();
      g.fillStyle = '#0b1120';
      rr(g, -40, hy + 16, 80, 24, 11); g.fill();
      var ex = st.wind > 0 || st.charge > 0.7 ? -26 : Math.sin(t * 1.7) * 26;
      g.save();
      g.shadowColor = P.glow; g.shadowBlur = 18 + st.wind * 20;
      g.fillStyle = P.glow;
      rr(g, ex - 10, hy + 22, 20, 12, 6); g.fill();
      g.restore();
      // angry brow plate
      g.fillStyle = P.c2;
      g.beginPath(); g.moveTo(-46, hy + 8); g.lineTo(46, hy + 8); g.lineTo(36, hy + 16); g.lineTo(0, hy + 20); g.lineTo(-36, hy + 16); g.fill();
      // grille mouth
      g.fillStyle = '#1f2937';
      for (var m = 0; m < 5; m++) g.fillRect(-22 + m * 10, hy + 46, 5, 8 + st.wind * 4);
      // shoulder + arm cannon (toward hero)
      g.fillStyle = vgrad(g, ty - 8, ty + 40, P.c3, P.c2);
      g.beginPath(); g.ellipse(-86, ty + 16, 34, 26, 0, 0, TAU); g.fill();
      var ca = -st.wind * 0.15;
      g.save();
      g.translate(-96, ty + 44);
      g.rotate(ca);
      g.fillStyle = P.c2;
      rr(g, -60, -14, 70, 30, 10); g.fill();
      g.fillStyle = '#0f172a';
      rr(g, -74, -10, 18, 22, 5); g.fill();
      if (st.wind > 0) glowDot(g, -74, 1, 6 + st.wind * 8, P.glow, 30);
      g.restore();
    },

    wizard: function (g, P, st) {
      var t = st.t;
      g.save();
      g.translate(0, -16 + Math.sin(t * 2) * 8);
      // aura
      var ag = g.createRadialGradient(0, -140, 10, 0, -140, 170);
      ag.addColorStop(0, 'rgba(168,85,247,' + (0.35 + st.wind * 0.4) + ')');
      ag.addColorStop(1, 'rgba(168,85,247,0)');
      g.fillStyle = ag;
      g.fillRect(-170, -310, 340, 340);
      // cloak
      g.fillStyle = vgrad(g, -240, 0, P.c1, P.c2);
      g.beginPath();
      g.moveTo(0, -240);
      g.quadraticCurveTo(-62, -206, -72, -150);
      g.quadraticCurveTo(-96, -80, -104, -26);
      for (var i = 0; i <= 8; i++) {
        var x = -104 + i * 26;
        var y = (i % 2 ? -4 : -26) + Math.sin(t * 4 + i) * 6;
        g.lineTo(x, y);
      }
      g.quadraticCurveTo(96, -80, 72, -150);
      g.quadraticCurveTo(62, -206, 0, -240);
      g.closePath();
      g.fill();
      // trim
      g.strokeStyle = P.c3; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-34, -160); g.lineTo(0, -110); g.lineTo(34, -160); g.stroke();
      g.beginPath(); g.moveTo(0, -110); g.lineTo(0, -20); g.stroke();
      glowDot(g, 0, -110, 6, P.c3, 10);
      // hood opening
      g.fillStyle = '#05010f';
      g.beginPath(); g.ellipse(0, -186, 32, 38, 0, 0, TAU); g.fill();
      var eg = 1 + st.wind * 0.8;
      g.save();
      g.shadowColor = P.glow; g.shadowBlur = 16 * eg;
      g.fillStyle = P.glow;
      g.beginPath(); g.ellipse(-13, -188, 8 * eg, 3.5 * st.blink * eg, 0.35, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(13, -188, 8 * eg, 3.5 * st.blink * eg, -0.35, 0, TAU); g.fill();
      g.restore();
      // grin
      g.strokeStyle = P.glow; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-14, -168); g.lineTo(-7, -164); g.lineTo(0, -168); g.lineTo(7, -164); g.lineTo(14, -168); g.stroke();
      // staff
      g.strokeStyle = '#3f2a1d'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-80, -26); g.lineTo(-70, -254); g.stroke();
      g.strokeStyle = P.c3; g.lineWidth = 3;
      g.beginPath(); g.arc(-70, -260, 16, Math.PI * 0.15, Math.PI * 0.85, true); g.stroke();
      var op = 12 + Math.sin(t * 5) * 2 + st.wind * 8;
      glowDot(g, -70, -260, op, P.glow, 30);
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.arc(-74, -264, op * 0.3, 0, TAU); g.fill();
      // hand
      g.fillStyle = P.c2;
      g.beginPath(); g.arc(-72, -146, 12, 0, TAU); g.fill();
      // orbiting orbs
      for (var k = 0; k < 3; k++) {
        var a = t * 1.6 + k * TAU / 3;
        var depth = Math.sin(a);
        g.globalAlpha = 0.55 + 0.45 * (depth + 1) / 2;
        glowDot(g, Math.cos(a) * 118, -140 + depth * 26, 6 + depth * 2, P.glow, 14);
      }
      g.globalAlpha = 1;
      g.restore();
    },

    octopus: function (g, P, st, B) {
      var t = st.t, br = Math.sin(t * 1.8) * 4;
      // tentacles
      for (var k = 0; k < 6; k++) {
        var bx = -75 + k * 30;
        var px = bx, py = -78;
        for (var i = 1; i <= 10; i++) {
          var u = i / 10;
          var x = bx * (1 + u * 0.9) + Math.sin(t * 2.2 + k * 1.3 + u * 4) * 16 * u;
          var y = -78 + u * 80 - (u > 0.75 ? (u - 0.75) * 60 * Math.sin(t * 2 + k) : 0);
          g.strokeStyle = (k === 0 || k === 5) ? P.c2 : P.c1;
          g.lineCap = 'round';
          g.lineWidth = 28 * (1 - u * 0.75);
          g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke();
          if (i % 3 === 0 && k > 0 && k < 5) {
            g.fillStyle = P.c3;
            g.beginPath(); g.arc(x, y - 2, 3.5 * (1 - u * 0.5), 0, TAU); g.fill();
          }
          px = x; py = y;
        }
      }
      // mantle
      var mg = g.createRadialGradient(-30, -210 + br, 10, 0, -160, 120);
      mg.addColorStop(0, P.c3); mg.addColorStop(0.4, P.c1); mg.addColorStop(1, P.c2);
      g.fillStyle = mg;
      g.beginPath();
      g.moveTo(-82, -80);
      g.bezierCurveTo(-112, -170 + br, -70, -262 + br, 0, -262 + br);
      g.bezierCurveTo(70, -262 + br, 112, -170 + br, 82, -80);
      g.quadraticCurveTo(0, -60, -82, -80);
      g.fill();
      if (B.kraken) {
        g.fillStyle = P.c2;
        for (var s = 0; s < 5; s++) {
          var sx = -44 + s * 22;
          g.beginPath(); g.moveTo(sx - 9, -250 + br + Math.abs(s - 2) * 6); g.lineTo(sx, -282 + br + Math.abs(s - 2) * 10); g.lineTo(sx + 9, -250 + br + Math.abs(s - 2) * 6); g.fill();
        }
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(30, -210 + br); g.lineTo(52, -170 + br); g.stroke();
      }
      // spots
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.beginPath();
      g.arc(-40, -220 + br, 10, 0, TAU); g.arc(30, -232 + br, 7, 0, TAU); g.arc(56, -190 + br, 9, 0, TAU); g.arc(-62, -176 + br, 6, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath(); g.ellipse(-44, -236 + br, 10, 20, -0.6, 0, TAU); g.fill();
      drawEye(g, -32, -148 + br, 24, 27, 1, st, B.kraken ? '#a3e635' : '#7c2d12');
      drawEye(g, 32, -148 + br, 24, 27, -1, st, B.kraken ? '#a3e635' : '#7c2d12');
      // beak/mouth
      var mo = 4 + st.wind * 12;
      g.fillStyle = '#1e1b4b';
      g.beginPath(); g.moveTo(-14, -100 + br); g.lineTo(14, -100 + br); g.lineTo(0, -100 + br + 10 + mo); g.closePath(); g.fill();
    },

    keylord: function (g, P, st, B, api) {
      var t = st.t, br = Math.sin(t * 2) * 3;
      var hue = (t * 70) % 360;
      // cable arms with plug hands
      for (var s = -1; s <= 1; s += 2) {
        var ex = s * 150 + Math.sin(t * 2 + s) * 10, ey = -70 + Math.cos(t * 1.7 + s) * 14;
        if (s < 0) { ex -= st.wind * 30; ey -= st.wind * 60; }
        g.strokeStyle = '#0b0b10'; g.lineWidth = 12; g.lineCap = 'round';
        g.beginPath(); g.moveTo(s * 96, -140 + br); g.bezierCurveTo(s * 150, -150, s * 120, -60, ex, ey); g.stroke();
        g.fillStyle = '#9ca3af';
        rr(g, ex - 13, ey - 10, 26, 22, 5); g.fill();
        g.fillStyle = '#fde68a';
        g.fillRect(ex - 8, ey + 12, 4, 10); g.fillRect(ex + 4, ey + 12, 4, 10);
      }
      // keycap body
      var by = -232 + br;
      g.fillStyle = vgrad(g, by, by + 210, '#4b5563', '#0b0b10');
      rr(g, -108, by, 216, 206, 28); g.fill();
      g.save();
      g.shadowColor = 'hsl(' + hue + ',95%,60%)'; g.shadowBlur = 22;
      g.strokeStyle = 'hsl(' + hue + ',95%,60%)'; g.lineWidth = 4;
      rr(g, -108, by, 216, 206, 28); g.stroke();
      g.restore();
      g.fillStyle = vgrad(g, by + 12, by + 170, '#6b7280', '#1f2937');
      rr(g, -92, by + 10, 184, 164, 22); g.fill();
      // eyes = glowing keycaps
      var ek = 1 + st.wind * 0.3;
      for (var e = -1; e <= 1; e += 2) {
        var cx = e * 42, cy = by + 62;
        g.save();
        g.translate(cx, cy);
        g.rotate(e * -0.18);
        g.shadowColor = P.glow; g.shadowBlur = 20;
        g.fillStyle = P.glow;
        rr(g, -22 * ek, -18 * ek * st.blink, 44 * ek, 36 * ek * st.blink, 7); g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#1f0010';
        rr(g, -5 - 6, -12 * st.blink, 8, 24 * st.blink, 3); g.fill();
        g.fillStyle = '#0b0b10';
        g.fillRect(-26, -32, 52, 8);
        g.restore();
      }
      // mouth of keycap teeth
      var open = 8 + st.wind * 26 + Math.max(0, Math.sin(t * 3)) * 4;
      var my = by + 116;
      g.fillStyle = '#3f0010';
      rr(g, -78, my, 156, 26 + open, 10); g.fill();
      g.font = api.mono(13, 800);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      var top = 'QWERTY', bot = 'ASDFGH';
      for (var i = 0; i < 6; i++) {
        var kx = -65 + i * 26;
        g.fillStyle = '#f8fafc'; rr(g, kx - 11, my, 22, 20, 4); g.fill();
        g.fillStyle = '#0f172a'; g.fillText(top[i], kx, my + 10);
        g.fillStyle = '#e2e8f0'; rr(g, kx - 11, my + 6 + open, 22, 20, 4); g.fill();
        g.fillStyle = '#0f172a'; g.fillText(bot[i], kx, my + 16 + open);
      }
      // orbiting keycaps
      var letters = 'ESCTABCTRL';
      for (var k = 0; k < 5; k++) {
        var a = t * 1.1 + k * TAU / 5;
        var ox = Math.cos(a) * 150, oy = by - 10 + Math.sin(a) * 40;
        g.fillStyle = 'hsl(' + ((hue + k * 60) % 360) + ',80%,55%)';
        rr(g, ox - 14, oy - 13, 28, 26, 6); g.fill();
        g.fillStyle = '#0b0b10';
        g.fillText(letters[k * 2], ox, oy + 1);
      }
    }
  };

  function golemArm(g, x, y, front, sw, P, st) {
    g.save();
    g.translate(x, y);
    g.rotate(front ? 0.2 + sw + st.wind * 2.3 - st.kick * 0.1 : -0.2 - sw);
    g.fillStyle = P.c1;
    g.beginPath(); g.arc(0, 0, 34, 0, TAU); g.fill();
    g.fillStyle = vgrad(g, 0, 90, P.c1, P.c2);
    rr(g, -24, 4, 48, 82, 16); g.fill();
    g.fillStyle = P.c3;
    g.beginPath(); g.arc(0, 96, 31, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-14, 84); g.lineTo(-14, 110); g.moveTo(0, 82); g.lineTo(0, 112); g.moveTo(14, 84); g.lineTo(14, 110); g.stroke();
    g.restore();
  }

  function dragonWing(g, x, y, dir, flap, P) {
    g.save();
    g.translate(x, y);
    g.scale(dir, 1);
    g.rotate(-flap * 0.18);
    g.fillStyle = P.c2;
    g.globalAlpha = 0.92;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(46, -86 - flap * 18);
    g.quadraticCurveTo(92, -112 - flap * 22, 132, -70 - flap * 16);
    g.quadraticCurveTo(110, -52, 106, -30);
    g.quadraticCurveTo(84, -40, 72, -14);
    g.quadraticCurveTo(50, -26, 34, 8);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = P.c1; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(46, -86 - flap * 18);
    g.moveTo(46, -86 - flap * 18); g.lineTo(106, -30);
    g.moveTo(46, -86 - flap * 18); g.lineTo(72, -14);
    g.stroke();
    g.restore();
  }

  // ---------- hero knight ----------
  function heroTip(h) {
    var a = -0.35 - h.cast * 0.9;
    return { x: HERO_X + h.kx + (10 + Math.cos(a) * 30) * 1.4, y: GROUND + (-41 + Math.sin(a) * 30) * 1.4 };
  }

  function drawHero(g, h, t) {
    g.save();
    g.translate(HERO_X + h.kx, GROUND);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(0, 2, 30, 7, 0, 0, TAU); g.fill();
    if (h.hurt > 0 && Math.floor(t * 18) % 2 === 0) g.globalAlpha = 0.45;
    g.scale(1.4, 1.4);
    var bob = Math.sin(t * 4) * 1.2;
    // cape
    g.fillStyle = vgrad(g, -52, -6, '#ef4444', '#7f1d1d');
    g.beginPath();
    g.moveTo(-6, -50 + bob);
    g.quadraticCurveTo(-20, -36, -26 + Math.sin(t * 5) * 3, -6);
    g.lineTo(-12 + Math.sin(t * 5 + 1) * 2, -10);
    g.lineTo(-2, -8);
    g.closePath(); g.fill();
    // legs
    g.fillStyle = '#334155';
    rr(g, -10, -20, 8, 20, 3); g.fill();
    rr(g, 3, -20, 8, 20, 3); g.fill();
    g.fillStyle = '#78350f';
    rr(g, -12, -5, 11, 6, 2); g.fill();
    rr(g, 2, -5, 12, 6, 2); g.fill();
    // shield (back arm)
    g.fillStyle = '#1d4ed8';
    g.beginPath(); g.arc(-13, -32 + bob, 9, 0, TAU); g.fill();
    g.strokeStyle = '#facc15'; g.lineWidth = 2; g.stroke();
    // body armour
    g.fillStyle = vgrad(g, -48, -16, '#e2e8f0', '#64748b');
    rr(g, -12, -48 + bob, 25, 31, 8); g.fill();
    g.fillStyle = '#0d9488';
    rr(g, -7, -45 + bob, 15, 26, 4); g.fill();
    g.fillStyle = '#fde047';
    g.beginPath();
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + i * TAU / 5, b = a + TAU / 10;
      g.lineTo(0.5 + Math.cos(a) * 5, -34 + bob + Math.sin(a) * 5);
      g.lineTo(0.5 + Math.cos(b) * 2.2, -34 + bob + Math.sin(b) * 2.2);
    }
    g.fill();
    // helmet + plume
    g.fillStyle = '#14b8a6';
    g.beginPath();
    g.moveTo(-2, -68 + bob);
    g.quadraticCurveTo(-16, -78 + bob, -24 + Math.sin(t * 6) * 2, -64 + bob);
    g.quadraticCurveTo(-12, -68 + bob, -4, -62 + bob);
    g.fill();
    g.fillStyle = vgrad(g, -72, -46, '#f1f5f9', '#94a3b8');
    g.beginPath(); g.arc(1, -58 + bob, 12.5, 0, TAU); g.fill();
    g.fillStyle = '#0f172a';
    rr(g, 2, -61 + bob, 11, 4, 2); g.fill();
    g.fillStyle = '#38bdf8';
    g.fillRect(7, -60 + bob, 3, 2);
    // wand arm
    g.save();
    g.translate(10, -41 + bob);
    g.rotate(-0.35 - h.cast * 0.9);
    g.fillStyle = '#94a3b8';
    rr(g, -2, -3.5, 14, 7, 3); g.fill();
    g.strokeStyle = '#a16207'; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(11, 0); g.lineTo(28, 0); g.stroke();
    glowDot(g, 30, 0, 3.5 + h.cast * 3, '#67e8f9', 10 + h.cast * 14);
    g.restore();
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
      var P = { c1: B.c1, c2: B.c2, c3: B.c3, glow: B.glow, belly: B.belly, horn: B.horn };
      var FLASH = { c1: '#ffffff', c2: '#e2e8f0', c3: '#ffffff', glow: B.glow, belly: '#ffffff', horn: '#ffffff' };

      var text = buildPassage(api);
      var total = text.length;
      var speed = clamp((api.level && api.level.speed) || 0, 0, 1);
      var wpm = Math.max(6, (api.level && api.level.targetWpm) || 15);
      var interval = lerp(14, 5, speed);
      var push = clamp(1.2 * 60 / (interval * wpm), 0.1, 0.55);
      var panel = makePanel(api, text, PANEL, PARCHMENT);

      var t = 0, phase = 'intro', introT = 0, landed = false, dieT = 0, completed = false;
      var idx = 0, errT = 0, wrongCh = '';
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

      function bossCenter() { return { x: BOSS_X, y: GROUND - 130 }; }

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
        var m = MOUTH[B.form];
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
        g.beginPath(); g.ellipse(BOSS_X, GROUND + 2, 125, 14, 0, 0, TAU); g.fill();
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
        FORMS[B.form](g, flashing ? FLASH : P, st, B, api);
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
          var m = MOUTH[B.form];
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
        viText: text,
        viIdx: function () { return idx; },
        viReady: function () { return phase === 'fight'; },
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
          panel.draw(g, idx, errT, wrongCh, t);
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
