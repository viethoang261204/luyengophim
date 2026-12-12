/* KeyQuest — engine: games registry, audio, fx, keyboard model, session runner */
(function () {
  const TT = (window.TT = window.TT || {});
  TT.games = {};
  TT.gameOrder = [];
  TT.registerGame = function (def) {
    if (!TT.games[def.id]) TT.gameOrder.push(def.id);
    TT.games[def.id] = def;
  };

  const W = 960, H = 540;
  const FONT = "'Baloo 2', 'Segoe UI', system-ui, sans-serif";
  const MONO = "'JetBrains Mono', Consolas, monospace";

  /* ---------------------------------------------------------- settings / storage */
  const KEY = 'keyquest_save_v1';
  const save = (TT.save = (function () {
    let d;
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { d = {}; }
    d.progress = d.progress || {};
    d.settings = Object.assign({ sound: true, keyboard: true, hands: true, volume: 0.6, unlockAll: true }, d.settings || {});
    d.stats = Object.assign({ chars: 0, time: 0, plays: 0, bestWpm: 0 }, d.stats || {});
    return d;
  })());
  /* icon helper: cute SVG from TT.ICONS, emoji fallback */
  TT.icon = function (name, fallback, cls) {
    const svg = TT.ICONS && TT.ICONS[name];
    return svg ? `<span class="ico ${cls || ''}">${svg}</span>` : fallback || '';
  };
  TT.persist = function () { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  /* ---------------------------------------------------------- audio (WebAudio synth) */
  const Audio = (TT.audio = (function () {
    let ac = null, master = null;
    function ctx() {
      if (!ac) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        ac = new C();
        master = ac.createGain();
        master.connect(ac.destination);
      }
      if (ac.state === 'suspended') ac.resume();
      master.gain.value = save.settings.volume;
      return ac;
    }
    function tone(freq, dur, type, vol, slideTo, delay) {
      const a = ctx(); if (!a) return;
      const t = a.currentTime + (delay || 0);
      const o = a.createOscillator(), g = a.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.02);
    }
    function noise(dur, vol, filterFreq, delay) {
      const a = ctx(); if (!a) return;
      const t = a.currentTime + (delay || 0);
      const len = Math.floor(a.sampleRate * dur);
      const buf = a.createBuffer(1, len, a.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s = a.createBufferSource(); s.buffer = buf;
      const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq || 1200;
      const g = a.createGain(); g.gain.value = vol || 0.3;
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t);
    }
    const lib = {
      key: () => tone(1400 + Math.random() * 300, 0.035, 'triangle', 0.06),
      miss: () => { tone(160, 0.14, 'square', 0.08, 90); },
      jump: () => tone(300, 0.18, 'square', 0.08, 750),
      pop: () => { tone(900, 0.08, 'sine', 0.2, 300); noise(0.06, 0.15, 3000); },
      explode: () => { noise(0.45, 0.45, 900); tone(120, 0.35, 'sawtooth', 0.12, 40); },
      laser: () => tone(1300, 0.12, 'sawtooth', 0.05, 220),
      coin: () => { tone(988, 0.07, 'square', 0.07); tone(1319, 0.22, 'square', 0.07, null, 0.07); },
      hurt: () => { tone(400, 0.25, 'sawtooth', 0.12, 80); noise(0.2, 0.2, 600); },
      whoosh: () => noise(0.25, 0.2, 2500),
      splash: () => { noise(0.3, 0.25, 1800); tone(500, 0.15, 'sine', 0.1, 1200); },
      powerup: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'triangle', 0.1, null, i * 0.07)),
      boss: () => { tone(80, 1.2, 'sawtooth', 0.18, 50); tone(120, 1.2, 'square', 0.08, 60); noise(1, 0.15, 400); },
      win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.13, null, i * 0.1)),
      lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.12, null, i * 0.18)),
      click: () => tone(700, 0.05, 'sine', 0.1),
      star: (i) => tone(880 * Math.pow(1.26, i || 0), 0.25, 'triangle', 0.14),
      checkpoint: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, 'square', 0.07, null, i * 0.09))
    };
    return {
      play(name, arg) { if (!save.settings.sound) return; const fn = lib[name]; if (fn) try { fn(arg); } catch (e) {} },
      unlock() { ctx(); }
    };
  })());

  /* ---------------------------------------------------------- keyboard model */
  const SHIFTED = { '~': '`', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', '_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/' };
  const FINGER = {}; // base key -> finger id: L0 pinky..L3 index, L4 thumb, R4 thumb, R3 index..R0 pinky
  const assign = (f, keys) => keys.split('').forEach((k) => (FINGER[k] = f));
  assign('L0', '`1qaz'); assign('L1', '2wsx'); assign('L2', '3edc'); assign('L3', '45rtfgvb');
  assign('R3', '67yuhjnm'); assign('R2', '8ik,'); assign('R1', '9ol.'); assign('R0', "0-=p[]\\;'/");
  FINGER[' '] = 'T';
  const FINGER_NAMES = { L0: 'Ngón út trái', L1: 'Ngón áp út trái', L2: 'Ngón giữa trái', L3: 'Ngón trỏ trái', R3: 'Ngón trỏ phải', R2: 'Ngón giữa phải', R1: 'Ngón áp út phải', R0: 'Ngón út phải', T: 'Ngón cái' };
  const FINGER_COLORS = { L0: '#f4a6b0', L1: '#c9b6e8', L2: '#a3d5ec', L3: '#a8dda0', R3: '#f8d979', R2: '#f6b98e', R1: '#9fdccb', R0: '#f0a9d6', T: '#ddd0bb' };

  function keyInfo(ch) {
    if (ch == null) return null;
    let base = ch, shift = false;
    if (SHIFTED[ch]) { base = SHIFTED[ch]; shift = true; }
    else if (/[A-Z]/.test(ch)) { base = ch.toLowerCase(); shift = true; }
    const finger = FINGER[base] || 'T';
    const shiftSide = shift ? (finger[0] === 'L' ? 'R' : 'L') : null;
    return { base, shift, finger, shiftSide, fingerName: FINGER_NAMES[finger], color: FINGER_COLORS[finger] };
  }
  TT.keyInfo = keyInfo;
  TT.FINGER_COLORS = FINGER_COLORS;

  const ROWS = [
    [['`', '~'], ['1', '!'], ['2', '@'], ['3', '#'], ['4', '$'], ['5', '%'], ['6', '^'], ['7', '&'], ['8', '*'], ['9', '('], ['0', ')'], ['-', '_'], ['=', '+'], ['Backspace', '⌫', 2]],
    [['Tab', 'Tab', 1.5], ['q'], ['w'], ['e'], ['r'], ['t'], ['y'], ['u'], ['i'], ['o'], ['p'], ['[', '{'], [']', '}'], ['\\', '|', 1.5]],
    [['Caps', 'Caps', 1.8], ['a'], ['s'], ['d'], ['f'], ['g'], ['h'], ['j'], ['k'], ['l'], [';', ':'], ["'", '"'], ['Enter', 'Enter', 2.2]],
    [['ShiftL', 'Shift', 2.4], ['z'], ['x'], ['c'], ['v'], ['b'], ['n'], ['m'], [',', '<'], ['.', '>'], ['/', '?'], ['ShiftR', 'Shift', 2.6]],
    [[' ', '', 7]]
  ];

  const KB = (TT.kb = {
    el: null, keys: {},
    build(el) {
      this.el = el; el.innerHTML = '';
      ROWS.forEach((row) => {
        const r = document.createElement('div'); r.className = 'kb-row';
        row.forEach(([k, alt, w]) => {
          const d = document.createElement('div');
          d.className = 'key';
          if (w) d.style.flex = w;
          const fin = FINGER[k] || (k === 'ShiftL' || k === 'Tab' || k === 'Caps' ? 'L0' : k === 'ShiftR' || k === 'Enter' || k === 'Backspace' ? 'R0' : 'T');
          d.style.setProperty('--fc', FINGER_COLORS[fin]);
          if (k.length === 1 && k !== ' ') {
            d.innerHTML = (alt && alt !== k ? `<small>${alt}</small>` : '') + `<span>${/[a-z]/.test(k) ? k.toUpperCase() : k}</span>`;
          } else d.innerHTML = `<span class="lbl">${alt || ''}</span>`;
          if (k === 'f' || k === 'j') d.classList.add('bump');
          if (k.length > 1 || k === ' ') d.classList.add('mod');
          r.appendChild(d);
          this.keys[k] = d;
        });
        el.appendChild(r);
      });
    },
    target(ch) {
      Object.values(this.keys).forEach((k) => k.classList.remove('target'));
      if (ch == null) return null;
      const info = keyInfo(ch);
      const k = this.keys[info.base]; if (k) k.classList.add('target');
      if (info.shift) { const s = this.keys['Shift' + info.shiftSide]; if (s) s.classList.add('target'); }
      return info;
    },
    press(ch, ok) {
      const info = keyInfo(ch); if (!info) return;
      const k = this.keys[info.base]; if (!k) return;
      const c = ok ? 'ok' : 'bad';
      k.classList.remove('ok', 'bad'); void k.offsetWidth; k.classList.add(c);
      clearTimeout(k._t); k._t = setTimeout(() => k.classList.remove(c), 180);
    }
  });

  /* ---------------------------------------------------------- hands (SVG) */
  function handSVG(side) {
    // fingers from left to right in screen order
    const L = side === 'L';
    const fingers = L
      ? [['L0', 18, 62, 15, 46], ['L1', 38, 38, 16, 66], ['L2', 60, 28, 17, 76], ['L3', 82, 40, 17, 66], ['L4', 96, 118, 18, 50, 35]]
      : [['R4', 22, 118, 18, 50, -35], ['R3', 37, 40, 17, 66], ['R2', 59, 28, 17, 76], ['R1', 81, 38, 16, 66], ['R0', 101, 62, 15, 46]];
    let s = `<svg viewBox="0 0 136 200" class="hand-svg">`;
    fingers.forEach(([id, x, y, w, h, rot]) => {
      const fid = id.endsWith('4') ? 'T' : id;
      const tr = rot ? ` transform="rotate(${rot} ${x + w / 2} ${y + h})"` : '';
      const hh = rot ? h + 8 : h + 30;
      s += `<rect data-f="${fid}" class="finger" x="${x}" y="${y}" width="${w}" height="${hh}" rx="${w / 2}"${tr} style="--fc:${FINGER_COLORS[fid]}"/>`;
    });
    s += `<rect class="palm" x="${L ? 14 : 30}" y="98" width="92" height="88" rx="30"/>`;
    s += `</svg>`;
    return s;
  }
  TT.hands = {
    build(l, r) { l.innerHTML = handSVG('L'); r.innerHTML = handSVG('R'); this.els = [l, r]; },
    target(info) {
      if (!this.els) return;
      this.els.forEach((e) => e.querySelectorAll('.finger').forEach((f) => f.classList.remove('on', 'shift')));
      if (!info) return;
      const sel = info.finger === 'T' ? '[data-f="T"]' : `[data-f="${info.finger}"]`;
      const hand = info.finger === 'T' ? this.els : [info.finger[0] === 'L' ? this.els[0] : this.els[1]];
      hand.forEach((h) => h.querySelectorAll(sel).forEach((f) => f.classList.add('on')));
      if (info.shift) {
        const h = info.shiftSide === 'L' ? this.els[0] : this.els[1];
        h.querySelectorAll(`[data-f="${info.shiftSide}0"]`).forEach((f) => f.classList.add('shift'));
      }
    }
  };

  /* ---------------------------------------------------------- FX */
  function makeFx() {
    const parts = [], texts = [];
    let shake = 0, flashA = 0, flashC = '#fff';
    return {
      burst(x, y, color, n) {
        n = n || 16;
        for (let i = 0; i < n && parts.length < 600; i++) {
          const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 260;
          parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0, max: 0.5 + Math.random() * 0.6, size: 2 + Math.random() * 4, color: Array.isArray(color) ? color[i % color.length] : color || '#fde047', rot: Math.random() * 6 });
        }
      },
      text(x, y, str, color) { texts.push({ x, y, str: String(str), color: color || '#fde047', life: 0 }); },
      shake(px) { shake = Math.max(shake, px || 8); },
      flash(color) { flashA = 0.55; flashC = color || '#fff'; },
      update(dt) {
        for (let i = parts.length - 1; i >= 0; i--) {
          const p = parts[i]; p.life += dt;
          if (p.life >= p.max) { parts.splice(i, 1); continue; }
          p.vy += 520 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * 8;
        }
        for (let i = texts.length - 1; i >= 0; i--) { const t = texts[i]; t.life += dt; t.y -= 50 * dt; if (t.life > 1) texts.splice(i, 1); }
        shake *= Math.pow(0.002, dt); if (shake < 0.3) shake = 0;
        flashA = Math.max(0, flashA - dt * 2.2);
      },
      offset() { return shake ? [(Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2] : [0, 0]; },
      render(g) {
        for (const p of parts) {
          const a = 1 - p.life / p.max;
          g.globalAlpha = a; g.fillStyle = p.color;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
          g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
          g.restore();
        }
        g.globalAlpha = 1;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const t of texts) {
          const a = t.life < 0.7 ? 1 : 1 - (t.life - 0.7) / 0.3;
          const s = 1 + Math.max(0, 0.25 - t.life) * 2;
          g.globalAlpha = Math.max(0, a);
          g.font = `800 ${Math.round(24 * s)}px ${FONT}`;
          g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(t.str, t.x, t.y);
          g.fillStyle = t.color; g.fillText(t.str, t.x, t.y);
        }
        g.globalAlpha = 1;
        if (flashA > 0) { g.globalAlpha = flashA; g.fillStyle = flashC; g.fillRect(-20, -20, W + 40, H + 40); g.globalAlpha = 1; }
      }
    };
  }

  /* ---------------------------------------------------------- drawToken */
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  TT.roundRect = roundRect;
  function drawToken(g, text, x, y, o) {
    o = o || {};
    const size = o.size || 26, typed = o.typed || 0;
    g.save();
    g.font = `800 ${size}px ${MONO}`;
    g.textBaseline = 'middle'; g.textAlign = 'left';
    const tw = g.measureText(text).width;
    const padX = size * 0.5, h = size * 1.45, w = tw + padX * 2;
    const x0 = x - w / 2, y0 = y - h / 2;
    if (o.active) { g.shadowColor = '#facc15'; g.shadowBlur = 18; }
    roundRect(g, x0, y0, w, h, h / 2);
    g.fillStyle = o.bg || 'rgba(15,23,42,.86)'; g.fill();
    g.shadowBlur = 0;
    g.lineWidth = o.active ? 3 : 2;
    g.strokeStyle = o.active ? '#facc15' : 'rgba(255,255,255,.35)'; g.stroke();
    const done = text.slice(0, typed), rest = text.slice(typed);
    let cx = x0 + padX;
    if (done) { g.fillStyle = o.done || '#facc15'; g.fillText(done, cx, y + 1); cx += g.measureText(done).width; }
    if (rest) {
      g.fillStyle = o.fg || '#fff'; g.fillText(rest, cx, y + 1);
      if (o.active || typed > 0) { // underline next char
        const nw = g.measureText(rest[0]).width;
        g.fillStyle = '#facc15'; g.fillRect(cx, y + size * 0.55, nw, 3);
      }
    }
    g.restore();
    return { w, h };
  }

  /* ---------------------------------------------------------- Session */
  const Session = (TT.session = {
    active: null,
    start(level, hooks) {
      this.stop();
      const def = TT.games[level.game];
      const canvas = hooks.canvas;
      const g = canvas.getContext('2d');
      const gen = TT.makeGenerator(level);
      const fx = makeFx();
      const s = {
        level, def, canvas, g, fx, hooks,
        t: 0, correct: 0, errors: 0, hearts: level.lives, done: 0, total: level.goal,
        paused: false, over: false, raf: 0, last: 0, target: null, started: false
      };
      const api = {
        W, H,
        level: Object.assign({}, level),
        nextToken: () => gen.nextToken(),
        passage: (n) => gen.passage(n),
        hit() { if (s.over) return; s.correct++; tick(); Audio.play('key'); },
        miss() { if (s.over) return; s.errors++; tick(); Audio.play('miss'); hooks.onMiss && hooks.onMiss(); },
        setTarget(ch) { s.target = ch; hooks.onTarget && hooks.onTarget(ch); },
        progress(d, t) { s.done = d; s.total = t; hooks.onProgress && hooks.onProgress(d, t); },
        damage() {
          if (s.over) return s.hearts;
          s.hearts = Math.max(0, s.hearts - 1);
          Audio.play('hurt'); fx.shake(14); fx.flash('#ef4444');
          hooks.onHearts && hooks.onHearts(s.hearts, level.lives);
          if (s.hearts <= 0) setTimeout(() => finish(false, 'hearts'), 700);
          return s.hearts;
        },
        complete() { if (!s.over) setTimeout(() => finish(true), 350); },
        sfx: (n) => Audio.play(n),
        fx,
        drawToken,
        font: (px, w) => `${w || 700} ${px}px ${FONT}`,
        mono: (px, w) => `${w || 700} ${px}px ${MONO}`,
        rand: (a, b) => a + Math.random() * (b - a),
        pick: (a) => a[(Math.random() * a.length) | 0],
        roundRect,
        get time() { return s.t; }
      };
      s.api = api;
      // "active" typing time: for token games, idle waiting (no enemy yet) is not counted against WPM
      const gapCap = level.mode === 'passage' ? Infinity : level.mode === 'word' ? 1.5 : 0.9;
      s.activeT = 0; s.lastKeyT = null;
      function tick() {
        const gap = s.lastKeyT == null ? Math.min(s.t, gapCap) : s.t - s.lastKeyT;
        s.activeT += Math.min(gap, gapCap);
        s.lastKeyT = s.t;
      }
      s.wpm = () => {
        const tm = level.mode === 'passage' ? s.t : s.activeT;
        return tm > 1 ? Math.round((s.correct / 5) / (tm / 60)) : 0;
      };
      try {
        s.game = def.create(api);
      } catch (e) {
        console.error(e);
        s.game = errorGame(api, e);
      }
      function finish(win, reason) {
        if (s.over) return;
        s.over = true;
        const wpm = s.wpm();
        const tot = s.correct + s.errors;
        const acc = tot ? Math.round((s.correct / tot) * 1000) / 10 : 100;
        hooks.onFinish && hooks.onFinish({ win, reason, wpm, acc, time: s.t, correct: s.correct, errors: s.errors, hearts: s.hearts });
      }
      s.finish = finish;
      const frame = (now) => {
        s.raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, s.last ? (now - s.last) / 1000 : 0.016);
        s.last = now;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cw = canvas.clientWidth, ch = canvas.clientHeight;
        if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
          canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
        }
        if (!s.paused && !s.over) {
          s.t += dt;
          try { s.game.update(dt); } catch (e) { console.error(e); }
        }
        if (!s.paused) fx.update(dt);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, canvas.width, canvas.height);
        const sc = canvas.width / W;
        const [ox, oy] = fx.offset();
        g.setTransform(sc, 0, 0, sc, ox * sc, oy * sc);
        try { s.game.render(g); } catch (e) { console.error(e); }
        g.setTransform(sc, 0, 0, sc, ox * sc, oy * sc);
        fx.render(g);
        hooks.onTick && hooks.onTick(s);
      };
      s.raf = requestAnimationFrame(frame);
      this.active = s;
      hooks.onHearts && hooks.onHearts(s.hearts, level.lives);
      hooks.onProgress && hooks.onProgress(0, level.goal);
      return s;
    },
    key(ch) {
      const s = this.active;
      if (!s || s.paused || s.over) return;
      const expected = s.target;
      const before = s.errors;
      try { s.game.onKey(ch); } catch (e) { console.error(e); }
      const ok = s.errors === before;
      KB.press(ch, ok);
      return { ok, expected };
    },
    pause(p) { if (this.active) { this.active.paused = p; this.active.last = 0; } },
    stop() {
      const s = this.active;
      if (!s) return;
      cancelAnimationFrame(s.raf);
      s.over = true;
      try { s.game.destroy && s.game.destroy(); } catch (e) {}
      this.active = null;
    }
  });

  function errorGame(api, e) {
    return {
      onKey() {}, update() {},
      render(g) {
        g.fillStyle = '#111827'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#f87171'; g.font = api.font(24); g.textAlign = 'center';
        g.fillText('Mini-game lỗi: ' + (e && e.message), W / 2, H / 2);
      }
    };
  }
})();
