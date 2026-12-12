/* KeyQuest — app shell: screens, map, modals, HUD, input */
(function () {
  const TT = window.TT;
  const $ = (s) => document.querySelector(s);
  const save = TT.save;
  const LV = TT.LEVELS, WD = TT.WORLDS;
  const DEV = /[?&]unlock=1/.test(location.search);

  /* ---------------------------------------------------------- progress helpers */
  const prog = (id) => save.progress[id];
  const passed = (id) => !!(prog(id) && prog(id).stars > 0);
  const unlocked = (id) => DEV || save.settings.unlockAll || id === 1 || passed(id - 1);
  const I = (n, fb, c) => TT.icon(n, fb, c);
  const gIcon = (l) => (l.isBoss ? I('boss' + l.world, '👹') : I(l.game, (TT.games[l.game] || {}).icon || '🎮'));
  const worldUnlocked = (w) => unlocked(WD[w - 1].levels[0].id);
  const stars = (id) => (prog(id) ? prog(id).stars : 0);
  const totalStars = () => LV.reduce((a, l) => a + stars(l.id), 0);
  const totalPassed = () => LV.filter((l) => passed(l.id)).length;
  const nextPlayable = () => LV.find((l) => !passed(l.id) && unlocked(l.id)) || LV[LV.length - 1];
  const checkpoints = () => WD.filter((w) => passed(w.levels[9].id)).length;

  /* ---------------------------------------------------------- screens */
  let current = 'home';
  function show(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
    current = name;
    if (name === 'home') renderHome();
    if (name === 'map') renderMap();
    if (name !== 'game') TT.session.stop();
    if (TT.screens && TT.screens[name]) TT.screens[name]();
  }
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { TT.audio.play('click'); show(b.dataset.go); }));

  /* ---------------------------------------------------------- modal */
  const modal = $('#modal'), card = $('#modalCard');
  let modalKeys = null;
  function openModal(html, cls, keys) {
    card.className = 'modal-card ' + (cls || '');
    card.innerHTML = html;
    modal.classList.add('open');
    modalKeys = keys || null;
  }
  function closeModal() { modal.classList.remove('open'); modalKeys = null; }

  /* ---------------------------------------------------------- HOME */
  function renderHome() {
    const n = totalPassed();
    $('#btnPlayLabel').textContent = n ? `Tiếp tục — Level ${nextPlayable().id}` : 'Bắt đầu hành trình';
    $('#homeStats').innerHTML = [
      [I('flagFinish', '🏁'), `${n}/100`, 'Level đã qua'],
      [I('star', '⭐'), `${totalStars()}/300`, 'Sao thu thập'],
      [I('flag', '🚩'), `${checkpoints()}/10`, 'Checkpoint'],
      [I('bolt', '⚡'), save.stats.bestWpm || 0, 'WPM cao nhất']
    ].map(([i, v, l]) => `<div class="stat-card"><div class="i">${i}</div><b>${v}</b><small>${l}</small></div>`).join('');
    $('#gameChips').innerHTML = TT.gameOrder.map((id) => { const g = TT.games[id]; return `<span class="chip">${I(id, g.icon)} ${g.name}</span>`; }).join('');
  }
  (function floatingKeys() {
    const wrap = $('#floatingKeys');
    const chars = 'ASDFJKL;QWERTYUIOPZXCVBNM1234567890!@#$%&?';
    for (let i = 0; i < 26; i++) {
      const k = document.createElement('span');
      k.textContent = chars[(Math.random() * chars.length) | 0];
      k.style.left = Math.random() * 100 + '%';
      k.style.animationDuration = 14 + Math.random() * 18 + 's';
      k.style.animationDelay = -Math.random() * 30 + 's';
      k.style.setProperty('--s', 0.6 + Math.random() * 0.9);
      wrap.appendChild(k);
    }
  })();
  $('#btnPlay').addEventListener('click', () => { TT.audio.unlock(); TT.audio.play('click'); openIntro(nextPlayable()); });
  $('#btnPractice').addEventListener('click', () => { TT.audio.unlock(); TT.audio.play('click'); show('practice'); });
  $('#btnMap').addEventListener('click', () => { TT.audio.unlock(); TT.audio.play('click'); show('map'); });
  $('#btnSettings').addEventListener('click', () => { TT.audio.play('click'); openSettings(); });

  /* ---------------------------------------------------------- MAP */
  let selWorld = 0;
  function renderMap() {
    const cur = nextPlayable();
    if (!selWorld) selWorld = cur.world;
    $('#mapTotals').innerHTML = `<span class="pill">${I('star', '⭐')} ${totalStars()}/300</span><span class="pill">${I('flag', '🚩')} ${checkpoints()}/10</span>`;
    $('#worldList').innerHTML = WD.map((w) => {
      const ok = worldUnlocked(w.id);
      const p = w.levels.filter((l) => passed(l.id)).length;
      const st = w.levels.reduce((a, l) => a + stars(l.id), 0);
      return `<button class="world-item ${ok ? '' : 'locked'} ${w.id === selWorld ? 'sel' : ''}" data-w="${w.id}" style="--c1:${w.color[0]};--c2:${w.color[1]}">
        <div class="wi-icon">${ok ? I('world' + w.id, w.icon) : I('lock', '🔒')}</div>
        <div class="wi-text"><small>THẾ GIỚI ${w.id}</small><b>${w.name}</b>
        <div class="wi-bar"><i style="width:${p * 10}%"></i></div></div>
        <div class="wi-stars">${st}${I('star', '⭐')}</div></button>`;
    }).join('');
    $('#worldList').querySelectorAll('.world-item').forEach((b) =>
      b.addEventListener('click', () => { TT.audio.play('click'); selWorld = +b.dataset.w; renderMap(); }));

    const w = WD[selWorld - 1];
    const wOk = worldUnlocked(w.id);
    // winding path: 2 rows of 5 (snake)
    const nodes = w.levels.map((l, i) => {
      const row = i < 5 ? 0 : 1;
      const col = row === 0 ? i : 9 - i;
      const x = 10 + col * 20;
      const y = row === 0 ? 22 + (col % 2) * 8 : 80 - (col % 2) * 8; // keep the two rows far apart so labels never overlap
      return { l, x, y };
    });
    let path = '';
    nodes.forEach((n, i) => { path += (i ? ' L ' : 'M ') + n.x + ' ' + n.y; });
    const g = TT.games;
    $('#worldView').innerHTML = `
      <div class="world-banner" style="--c1:${w.color[0]};--c2:${w.color[1]}">
        <div class="wb-icon">${I('world' + w.id, w.icon)}</div>
        <div><small>THẾ GIỚI ${w.id} / 10</small><h2>${w.name}</h2><p>${w.sub}</p></div>
        ${wOk ? '' : `<div class="wb-lock">${I('lock', '🔒')} Đánh bại BOSS thế giới trước để mở khoá</div>`}
      </div>
      <div class="path-wrap" style="--c1:${w.color[0]};--c2:${w.color[1]}">
        <svg class="path-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${path}" /></svg>
        ${nodes.map(({ l, x, y }) => {
          const ok = unlocked(l.id), st = stars(l.id), isCur = l.id === cur.id;
          const gd = g[l.game];
          return `<button class="node ${l.isBoss ? 'boss' : ''} ${ok ? '' : 'locked'} ${passed(l.id) ? 'done' : ''} ${isCur ? 'current' : ''}" style="left:${x}%;top:${y}%" data-id="${l.id}">
            <div class="node-ball">${ok ? gIcon(l) : I('lock', '🔒')}</div>
            <div class="node-num">${l.isBoss ? I('flag', '🚩') + ' CHECKPOINT' : 'Level ' + l.id}</div>
            <div class="node-title">${l.title}</div>
            <div class="node-stars">${[1, 2, 3].map((i) => (st >= i ? I('star', '<i class="on">★</i>') : I('starEmpty', '<i>★</i>'))).join('')}</div>
          </button>`;
        }).join('')}
      </div>`;
    $('#worldView').querySelectorAll('.node').forEach((b) =>
      b.addEventListener('click', () => {
        const l = LV[+b.dataset.id - 1];
        if (!unlocked(l.id)) { TT.audio.play('miss'); b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 400); return; }
        TT.audio.play('click'); openIntro(l);
      }));
  }

  /* ---------------------------------------------------------- INTRO */
  function keycapHTML(ch) {
    const info = TT.keyInfo(ch);
    const label = ch === ' ' ? 'Space' : ch;
    return `<div class="kc-wrap"><div class="keycap" style="--fc:${info.color}">${label}</div><small style="--fc:${info.color}">${info.fingerName}${info.shift ? ' + Shift' : ''}</small></div>`;
  }
  function openIntro(l) {
    const gd = TT.games[l.game] || { icon: '🎮', name: l.game, desc: '' };
    const w = WD[l.world - 1];
    const nk = l.newKeys ? l.newKeys.split('').slice(0, 8) : [];
    const modeTxt = l.mode === 'char' ? `Gõ <b>${l.goal}</b> ký tự` : l.mode === 'word' ? `Gõ <b>${l.goal}</b> từ` : `Gõ đoạn văn <b>~${l.goal}</b> ký tự`;
    openModal(`
      <div class="intro-head" style="--c1:${w.color[0]};--c2:${w.color[1]}">
        <div class="ih-badge">${gIcon(l)}</div>
        <div><small>THẾ GIỚI ${l.world} · ${l.isBoss ? 'CHECKPOINT BOSS' : 'LEVEL ' + l.id}</small><h2>${l.title}</h2><p>${gd.name} — ${gd.desc || ''}</p></div>
      </div>
      ${nk.length ? `<div class="intro-sec"><h4>Phím mới</h4><div class="keycaps">${nk.map(keycapHTML).join('')}</div></div>` : ''}
      <div class="intro-sec goals">
        <div class="goal"><span>${I('target', '🎯')}</span><div>${modeTxt}</div></div>
        <div class="goal"><span>${I('check', '✅')}</span><div>Chính xác tối thiểu <b>${l.minAcc}%</b></div></div>
        <div class="goal"><span>${I('heart', '❤️')}</span><div><b>${l.lives}</b> mạng</div></div>
        <div class="goal"><span>${I('star', '⭐')}</span><div>3 sao: <b>${l.targetWpm} WPM</b> & ≥96%</div></div>
      </div>
      ${l.id <= 3 ? `<div class="tip">${I('hand', '💡')} Đặt 4 ngón tay trái lên <b>A S D F</b>, 4 ngón phải lên <b>J K L ;</b> — hai phím F và J có gờ nổi để bạn sờ thấy. Nhìn màn hình, không nhìn bàn phím!</div>` : ''}
      ${l.vi ? `<div class="tip warn">${I('keyboard', '⌨️')} Trận Boss gõ <b>tiếng Việt có dấu</b> — hãy <b>bật</b> Unikey/EVKey (Telex). Gõ sai thì bấm <kbd>Backspace</kbd> sửa.</div>`
        : `<div class="tip warn">${I('keyboard', '⌨️')} Màn này gõ <b>tiếng Việt không dấu</b> để luyện vị trí phím — nhớ <b>tắt bộ gõ</b> (Unikey/EVKey → chế độ E).</div>`}
      <div class="modal-actions">
        <button class="btn btn-glass" id="mCancel">Để sau</button>
        <button class="btn btn-primary" id="mStart">Bắt đầu <kbd>Enter</kbd></button>
      </div>`, 'intro', { Enter: () => startLevel(l), Escape: closeModal });
    $('#mCancel').onclick = () => { TT.audio.play('click'); closeModal(); };
    $('#mStart').onclick = () => startLevel(l);
  }

  /* ---------------------------------------------------------- GAME */
  const canvas = $('#canvas');
  let curLevel = null;
  TT.kb.build($('#keyboard'));
  TT.hands.build($('#handL'), $('#handR'));
  applyVisibility();

  function applyVisibility() {
    $('#keyboard').style.display = save.settings.keyboard ? '' : 'none';
    $('#handL').style.display = $('#handR').style.display = save.settings.hands ? '' : 'none';
    $('#kbArea').style.display = save.settings.keyboard || save.settings.hands ? '' : 'none';
    fitStage();
  }
  function fitStage() {
    const stage = $('#stage');
    const hud = document.querySelector('.hud').offsetHeight || 64;
    const kb = $('#kbArea').style.display === 'none' ? 0 : ($('#kbArea').offsetHeight || 200);
    const availH = window.innerHeight - hud - kb - 28;
    const availW = Math.min(window.innerWidth - 32, 1280);
    let w = availW, h = (w * 9) / 16;
    if (h > availH) { h = Math.max(240, availH); w = (h * 16) / 9; }
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    stage.style.height = h + 'px';
  }
  window.addEventListener('resize', fitStage);

  function startLevel(l) {
    closeModal();
    TT.audio.unlock();
    curLevel = l;
    show('game');
    const w = WD[l.world - 1];
    $('#hudLvl').innerHTML = l.isBoss ? I('boss' + l.world, '👹') : l.id;
    $('#screen-game').appendChild($('#kbArea'));
    applyVisibility();
    $('#hudLvl').style.background = `color-mix(in srgb, ${w.color[0]} 40%, #fffdf7)`;
    const sg = $('#screen-game'); sg.style.setProperty('--wc1', w.color[0]); sg.style.setProperty('--wc2', w.color[1]);
    sg.classList.toggle('is-boss', !!l.isBoss);
    $('#hudTitle').textContent = l.title;
    $('#hudSub').innerHTML = `Thế giới ${l.world} · ${(TT.games[l.game] || {}).name || l.game} · <b>3★ ${l.targetWpm} WPM</b>`;
    requestAnimationFrame(fitStage);
    TT.kb.target(null); TT.hands.target(null);
    TT.session.start(l, {
      canvas,
      onTarget(ch) { const info = TT.kb.target(viBase(ch)); TT.hands.target(info); },
      onProgress(d, t) { const pc = Math.min(100, (d / Math.max(1, t)) * 100); $('#hudBar').style.width = pc + '%'; $('#hudProg').innerHTML = `${d}/${t} <em>${Math.round(pc)}%</em>`; },
      onHearts(h, max) { $('#hudHearts').innerHTML = Array.from({ length: max }, (_, i) => `<i class="${i < h ? '' : 'lost'}">${I('heart', '❤')}</i>`).join(''); if (h < max) { const e = $('#hudHearts'); e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); } },
      onMiss() { const st = $('#stage'); st.classList.remove('miss'); void st.offsetWidth; st.classList.add('miss'); },
      onTick: hudTick,
      onFinish: (r) => { viStop(); setTimeout(() => showResult(l, r), 250); }
    });
    viBegin();
  }
  let lastHud = 0;
  function hudTick(s) {
    const now = performance.now();
    if (now - lastHud < 120) return;
    lastHud = now;
    const m = Math.floor(s.t / 60), sec = Math.floor(s.t % 60);
    $('#stTime').textContent = `${m}:${String(sec).padStart(2, '0')}`;
    $('#stWpm').textContent = s.wpm();
    $('#stTyped').textContent = s.correct;
    $('#stErr').textContent = s.errors;
    const tot = s.correct + s.errors;
    $('#stAcc').textContent = (tot ? Math.round((s.correct / tot) * 100) : 100) + '%';
  }

  function pauseGame() {
    if (!TT.session.active || TT.session.active.over) return;
    TT.session.pause(true);
    openModal(`<div class="center"><div class="big-emoji">${I('pause', '⏸')}</div><h2>Tạm dừng</h2><p class="muted">${curLevel.title}</p></div>
      <div class="modal-actions col">
        <button class="btn btn-primary" id="pResume">${I('play', '▶')} Tiếp tục <kbd>Esc</kbd></button>
        <button class="btn btn-glass" id="pRetry">${I('retry', '↻')} Chơi lại</button>
        <button class="btn btn-glass" id="pMap">${I('map', '🗺️')} Về bản đồ</button>
      </div>`, 'small', { Escape: resume, Enter: resume });
    function resume() { closeModal(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); TT.session.pause(false); viResync(); }
    $('#pResume').onclick = resume;
    $('#pRetry').onclick = () => startLevel(curLevel);
    $('#pMap').onclick = () => { closeModal(); viStop(); selWorld = curLevel.world; show('map'); };
  }
  $('#btnPause').addEventListener('click', pauseGame);

  /* ---------------------------------------------------------- RESULT */
  function showResult(l, r) {
    TT.session.stop();
    let st = 0, failMsg = '';
    if (!r.win) failMsg = r.reason === 'hearts' ? 'Bạn đã hết mạng!' : 'Thất bại';
    else if (r.acc < l.minAcc) failMsg = `Độ chính xác ${r.acc}% chưa đạt yêu cầu ${l.minAcc}%`;
    else {
      st = 1;
      if (r.acc >= 92 && r.wpm >= l.targetWpm * 0.75) st = 2;
      if (r.acc >= 96 && r.wpm >= l.targetWpm) st = 3;
    }
    const win = st > 0;
    const wasPassed = passed(l.id);
    // save
    save.stats.chars += r.correct; save.stats.time += r.time; save.stats.plays++;
    if (win) {
      const p = save.progress[l.id] || { stars: 0, wpm: 0, acc: 0 };
      p.stars = Math.max(p.stars, st); p.wpm = Math.max(p.wpm, r.wpm); p.acc = Math.max(p.acc, r.acc);
      save.progress[l.id] = p;
      save.stats.bestWpm = Math.max(save.stats.bestWpm, r.wpm);
    }
    TT.persist();
    const checkpoint = win && l.isBoss && !wasPassed;
    TT.audio.play(win ? (checkpoint ? 'checkpoint' : 'win') : 'lose');
    const next = LV[l.id];
    const w = WD[l.world - 1];
    const best = prog(l.id);
    openModal(`
      <div class="res-head ${win ? 'win' : 'lose'}">
        ${checkpoint ? `<div class="cp-banner">${I('flag', '🚩')} CHECKPOINT ĐẠT! ${l.world < 10 ? `Mở khoá Thế giới ${l.world + 1}: ${WD[l.world].name}` : 'Bạn đã trở thành BẬC THẦY GÕ PHÍM!'}</div>` : ''}
        <div class="res-stars ico-stars">${[1, 2, 3].map((i) => `<i class="${st >= i ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.25}s">${st >= i ? I('star', '★') : I('starEmpty', '★')}</i>`).join('')}</div>
        <h2>${win ? (st === 3 ? 'Hoàn hảo!' : st === 2 ? 'Tuyệt vời!' : 'Qua màn!') : 'Chưa qua màn'}</h2>
        <p class="muted">${win ? l.title : failMsg}</p>
      </div>
      <div class="res-grid">
        <div><small>WPM</small><b>${r.wpm}</b><em>mục tiêu ${l.targetWpm}</em></div>
        <div><small>Chính xác</small><b>${r.acc}%</b><em>tối thiểu ${l.minAcc}%</em></div>
        <div><small>Thời gian</small><b>${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}</b><em>&nbsp;</em></div>
        <div><small>Lỗi</small><b class="err">${r.errors}</b><em>${r.correct} phím đúng</em></div>
      </div>
      ${best ? `<p class="center muted small">Kỷ lục level: ${best.wpm} WPM · ${best.acc}% · ${'★'.repeat(best.stars)}</p>` : ''}
      ${!win ? `<div class="tip">${I('sparkle', '💡')} ${r.acc < l.minAcc ? 'Chậm lại một chút — chính xác quan trọng hơn tốc độ.' : 'Đừng nhìn bàn phím, hãy nhìn gợi ý ngón tay phía dưới.'}</div>` : ''}
      <div class="modal-actions">
        <button class="btn btn-glass" id="rMap">${I('map', '🗺️')} Bản đồ</button>
        <button class="btn ${win ? 'btn-glass' : 'btn-primary'}" id="rRetry">${I('retry', '↻')} Chơi lại ${win ? '' : '<kbd>Enter</kbd>'}</button>
        ${win && next ? `<button class="btn btn-primary" id="rNext">Level tiếp ${I('next', '▶')} <kbd>Enter</kbd></button>` : ''}
      </div>`, 'result', {
      Enter: () => (win && next ? openIntro(next) : startLevel(l)),
      Escape: () => { closeModal(); selWorld = l.world; show('map'); }
    });
    if (win) setTimeout(() => [1, 2, 3].forEach((i) => i <= st && setTimeout(() => TT.audio.play('star', i - 1), i * 250)), 100);
    $('#rMap').onclick = () => { closeModal(); selWorld = next && win ? next.world : l.world; show('map'); };
    $('#rRetry').onclick = () => startLevel(l);
    if ($('#rNext')) $('#rNext').onclick = () => openIntro(next);
    if (win && next) selWorld = next.world;
  }

  /* ---------------------------------------------------------- SETTINGS */
  function openSettings() {
    const s = save.settings;
    const row = (k, label) => `<label class="set-row"><span>${label}</span><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><i class="sw"></i></label>`;
    openModal(`<h2>${I('settings', '⚙️')} Cài đặt</h2>
      ${row('unlockAll', I('lock', '🔓') + ' Mở khoá tất cả level')}
      ${row('sound', I('soundOn', '🔊') + ' Âm thanh')}
      <label class="set-row"><span>${I('soundOn', '🎚️')} Âm lượng</span><input type="range" min="0" max="1" step="0.05" value="${s.volume}" id="sVol"></label>
      ${row('keyboard', I('keyboard', '⌨️') + ' Hiện bàn phím ảo')}
      ${row('hands', I('hand', '🖐️') + ' Hiện bàn tay hướng dẫn')}
      <div class="set-stats">Tổng: <b>${save.stats.chars}</b> phím đúng · <b>${Math.round(save.stats.time / 60)}</b> phút luyện · <b>${save.stats.plays}</b> lượt chơi</div>
      <div class="modal-actions">
        <button class="btn btn-danger" id="sReset">Xoá tiến độ</button>
        <button class="btn btn-primary" id="sClose">Xong</button>
      </div>`, 'small', { Escape: closeModal });
    card.querySelectorAll('input[type=checkbox]').forEach((i) => (i.onchange = () => { s[i.dataset.k] = i.checked; TT.persist(); applyVisibility(); }));
    $('#sVol').oninput = (e) => { s.volume = +e.target.value; TT.persist(); TT.audio.play('coin'); };
    $('#sClose').onclick = () => { closeModal(); if (current === 'home') renderHome(); if (current === 'map') renderMap(); };
    $('#sReset').onclick = () => {
      if (confirm('Xoá toàn bộ tiến độ? Không thể hoàn tác.')) { save.progress = {}; save.stats = { chars: 0, time: 0, plays: 0, bestWpm: 0 }; TT.persist(); closeModal(); show('home'); }
    };
  }

  /* ---------------------------------------------------------- input */
  let imeWarned = 0;
  function toast(msg) {
    const t = $('#toast'); t.innerHTML = msg; t.classList.add('show');
    clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 3200);
  }
  /* Vietnamese boss input: the hidden textarea lets Unikey/EVKey/Telex/Windows IME compose freely.
   * Inside a word nothing is ever marked as an error (accents are still being typed); correct leading
   * characters fire bolts as they appear. A word is judged only when Space is pressed: any tone-mark
   * placement is accepted (hoà = hòa, thuý = thúy). A wrong word is marked red, errors are counted and
   * the game moves on - the player never has to press Backspace (but may, to fix the current word). */
  const gi = $('#gameInput'), gTelex = $('#gameTelex');
  const vi = { on: false, start: 0, composing: false };
  function viBase(ch) {
    if (!ch || ch.length !== 1 || ch.charCodeAt(0) < 128) return ch;
    if (ch === 'đ') return 'd';
    if (ch === 'Đ') return 'D';
    return ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  const TONES = /[̣̀́̃̉]/g;
  // canonical form of a word: letters with their vowel marks (â ơ ư ă) + the set of tone marks, wherever placed
  function viKey(w) {
    const d = (w || '').normalize('NFD');
    return d.replace(TONES, '').normalize('NFC') + '|' + (d.match(TONES) || []).sort().join('');
  }
  TT.viSame = (a, b) => a === b || viKey(a) === viKey(b);
  function viGame() { const s = TT.session.active; return s && s.game && s.game.viText ? s : null; }
  function viBegin() {
    const s = viGame();
    vi.on = !!s;
    gTelex.hidden = true;
    if (!vi.on) { gi.blur(); return; }
    vi.start = 0; gi.value = '';
    gi.focus();
    viHint();
    if (!(TT.save.settings.viTipShown > 2)) {
      TT.save.settings.viTipShown = (TT.save.settings.viTipShown || 0) + 1; TT.persist();
      toast('🇻🇳 Trận Boss gõ <b>tiếng Việt có dấu</b> — bật Unikey/EVKey (Telex hoặc VNI) nhé!');
    }
  }
  function viStop() { vi.on = false; gTelex.hidden = true; gi.value = ''; gi.blur(); }
  function viResync() {
    const s = viGame(); if (!s || !vi.on) return;
    let a = s.game.viIdx(); const text = s.game.viText;
    while (a > 0 && text[a - 1] !== ' ') a--; // restart the current word from its beginning
    vi.start = a; gi.value = text.slice(a, s.game.viIdx()); gi.focus(); viHint();
  }
  function viHint() {
    const s = viGame(); if (!s) return;
    const text = s.game.viText, idx = s.game.viIdx();
    if (idx >= text.length) { gTelex.hidden = true; return; }
    let b = text.indexOf(' ', vi.start); if (b < 0) b = text.length;
    const word = text.slice(vi.start, b).replace(/[^\p{L}]/gu, '');
    gTelex.className = 'game-telex';
    if (word && /[^\x00-\x7f]/.test(word) && TT.practice) { gTelex.hidden = false; gTelex.innerHTML = `Gõ Telex:<code>${TT.practice.telex(word)}</code>`; }
    else gTelex.hidden = true;
  }
  function viSync() {
    const s = viGame();
    if (!vi.on || !s || s.over || s.paused) return;
    if (!s.game.viReady()) { gi.value = ''; return; }
    const G = s.game, text = G.viText;
    const fire = (upTo) => { let n = 0; while (G.viIdx() < upTo && G.viReady() && !s.over) { TT.session.key(text[G.viIdx()]); n++; } return n; };
    let v = gi.value.normalize('NFC');
    let soft = false, hits = 0;
    for (let guard = 0; guard < 400 && G.viReady(); guard++) {
      let end = text.indexOf(' ', vi.start); if (end < 0) end = text.length;
      const word = text.slice(vi.start, end);
      const sp = v.indexOf(' ');
      const part = sp < 0 ? v : v.slice(0, sp);
      // correct leading characters fire bolts immediately (never moves backwards)
      let p = 0;
      while (p < part.length && p < word.length && part[p] === word[p]) p++;
      if (G.viIdx() < vi.start + p) hits += fire(vi.start + p);
      if (sp < 0) {
        if (end >= text.length && part && TT.viSame(part, word)) { hits += fire(end); break; } // last word: auto finish
        for (let k = p; k < part.length; k++) if (k >= word.length || viBase(part[k]) !== viBase(word[k])) { soft = true; break; }
        break;
      }
      // Space pressed -> judge the word
      if (!part) { v = v.slice(1); continue; } // stray leading space: ignore
      const next = Math.min(text.length, end + 1);
      if (TT.viSame(part, word)) hits += fire(next);
      else {
        let errs = 0;
        for (let k = 0; k < Math.max(part.length, word.length); k++) if (part[k] !== word[k]) errs++;
        G.viSkip(next, Math.min(errs, word.length + 1));
      }
      vi.start = next;
      v = v.slice(sp + 1);
      gi.value = v; // word boundary: safe for the IME
    }
    G.viSoft(soft);
    if (!hits && !soft && gi.value) TT.audio.play('key'); // accent keystroke in progress
    const n = G.viIdx();
    if (n < text.length) { const info = TT.kb.target(viBase(text[n])); TT.hands.target(info); }
    viHint();
  }
  gi.addEventListener('input', viSync);
  gi.addEventListener('compositionend', viSync);
  gi.addEventListener('paste', (e) => e.preventDefault());
  gi.addEventListener('blur', () => { if (vi.on && current === 'game' && !modal.classList.contains('open')) setTimeout(() => vi.on && !modal.classList.contains('open') && gi.focus(), 0); });
  $('#stage').addEventListener('mousedown', () => { if (vi.on) setTimeout(() => gi.focus(), 0); });

  window.addEventListener('keydown', (e) => {
    if (vi.on && e.target === gi && !modal.classList.contains('open')) {
      if (e.key === 'Escape') { e.preventDefault(); pauseGame(); }
      else if (e.key === 'Enter' || e.key === 'Tab') e.preventDefault();
      return; // let the IME + textarea handle everything else
    }
    if (modal.classList.contains('open')) {
      if (modalKeys && modalKeys[e.key]) { e.preventDefault(); modalKeys[e.key](); }
      return;
    }
    if (current !== 'game' || !TT.session.active) {
      if ((current === 'map' || current === 'practice') && e.key === 'Escape' && document.activeElement.id !== 'prInput') show('home');
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); pauseGame(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Backspace' || e.key === 'Tab') { e.preventDefault(); return; }
    let ch = e.key;
    const ime = ch === 'Process' || ch === 'Unidentified' || e.isComposing || e.keyCode === 229 || (ch.length === 1 && ch.charCodeAt(0) > 126);
    if (ime) {
      // a Vietnamese IME (Windows Telex, Unikey, EVKey...) is rewriting keys: fall back to the physical key
      ch = physKey(e);
      if (performance.now() - imeWarned > 5000) { imeWarned = performance.now(); toast('⚠️ Bộ gõ tiếng Việt đang bật — màn này gõ <b>không dấu</b>: chuyển Unikey/EVKey sang chế độ <b>E</b> (Ctrl+Shift / Alt+Z)'); }
      e.preventDefault();
      if (!ch) return; // injected accented char (Unikey): ignore it, never count it as an error
    }
    if (ch.length !== 1) return;
    e.preventDefault();
    // Caps Lock left on by accident: accept the intended letter instead of failing every key
    const tgt = TT.session.active.target;
    if (tgt && ch !== tgt && /[a-z]/i.test(ch) && e.getModifierState && e.getModifierState('CapsLock') && swapCase(ch) === tgt) {
      ch = tgt;
      if (performance.now() - capsWarned > 5000) { capsWarned = performance.now(); toast('🔠 <b>Caps Lock</b> đang bật — bấm phím Caps Lock (cạnh phím A) để tắt nhé'); }
    }
    TT.session.key(ch);
  });
  let capsWarned = 0;
  const swapCase = (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase());
  // US-layout character for a physical key (used when an IME hides e.key)
  const SHIFTED = { Digit1: '!', Digit2: '@', Digit3: '#', Digit4: '$', Digit5: '%', Digit6: '^', Digit7: '&', Digit8: '*', Digit9: '(', Digit0: ')',
    Minus: '_', Equal: '+', BracketLeft: '{', BracketRight: '}', Backslash: '|', Semicolon: ':', Quote: '"', Comma: '<', Period: '>', Slash: '?', Backquote: '~' };
  const PLAIN = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', Space: ' ' };
  function physKey(e) {
    const c = e.code || '';
    if (/^Key[A-Z]$/.test(c)) { const l = c[3].toLowerCase(); const up = e.shiftKey !== (e.getModifierState && e.getModifierState('CapsLock')); return up ? l.toUpperCase() : l; }
    if (/^Digit\d$/.test(c)) return e.shiftKey ? SHIFTED[c] : c[5];
    if (e.shiftKey && SHIFTED[c]) return SHIFTED[c];
    return PLAIN[c] || '';
  }
  window.addEventListener('blur', () => { if (current === 'game' && TT.session.active && !TT.session.active.over && !modal.classList.contains('open')) pauseGame(); });

  document.querySelectorAll('[data-ico]').forEach((e) => { const h = TT.icon(e.dataset.ico); if (h) e.outerHTML = h; });
  TT.ui = { openModal, closeModal, show, toast };
  show('home');
  if (DEV) console.log('KeyQuest DEV: all levels unlocked');
  // dev helpers: ?unlock=1&play=12&bot=1  |  ?screen=map&world=3
  const qp = new URLSearchParams(location.search);
  if (qp.get('screen') === 'practice') show('practice');
  if (qp.get('prun')) {
    show('practice'); TT.practice.start(+qp.get('prun') - 1);
    const ta = $('#prInput'), words = $('#prText').textContent.split(' ');
    const typeIn = (v) => { ta.value = v; ta.dispatchEvent(new Event('input')); };
    if (qp.get('all')) words.forEach((w, i) => typeIn(i === 5 ? 'oops ' : w + (i < words.length - 1 ? ' ' : '')));
    else { Array.from({ length: +qp.get('n') || 3 }, (_, i) => i).forEach((i) => typeIn(words[i] + ' ')); typeIn(words[3].slice(0, 2) + 'x'); }
  }
  if (qp.get('screen') === 'map') { selWorld = +qp.get('world') || 0; show('map'); }
  if (qp.get('play')) {
    startLevel(LV[+qp.get('play') - 1]);
    const warp = +qp.get('warp') || 0, s = TT.session.active;
    for (let i = 0; i < warp * 60 && s && !s.over; i++) {
      s.t += 1 / 60; s.game.update(1 / 60); s.fx.update(1 / 60);
      if (i % 25 === 0 && s.target != null) TT.session.key(s.target);
    }
  }
  if (qp.get('bot')) setInterval(() => { const s = TT.session.active; if (s && s.target != null) TT.session.key(Math.random() < 0.95 ? s.target : '`'); }, +qp.get('bot') || 120);
  TT.app = { startLevel, openIntro, show };
})();
