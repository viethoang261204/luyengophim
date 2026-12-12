/* KeyQuest — Timed practice: finish the passage before time runs out (supports Vietnamese with Unikey/Telex) */
(function () {
  const TT = window.TT;
  const $ = (s) => document.querySelector(s);
  const save = TT.save;
  save.practice = save.practice || {};
  const I = (n, fb) => TT.icon(n, fb);

  const VI = [
    'Học, học nữa, học mãi.',
    'Có công mài sắt, có ngày nên kim.',
    'Đi một ngày đàng, học một sàng khôn.',
    'Uống nước nhớ nguồn, ăn quả nhớ người trồng cây.',
    'Một cây làm chẳng nên non, ba cây chụm lại nên hòn núi cao.',
    'Không thầy đố mày làm nên.',
    'Tốt gỗ hơn tốt nước sơn.',
    'Lời nói chẳng mất tiền mua, lựa lời mà nói cho vừa lòng nhau.',
    'Hôm nay trời nắng đẹp, chúng em cùng nhau đi dã ngoại ở công viên.',
    'Mỗi ngày luyện gõ phím mười lăm phút, tay sẽ nhớ vị trí các phím.',
    'Hãy đặt hai ngón trỏ lên phím F và J, rồi nhìn màn hình thay vì nhìn bàn phím.',
    'Bạn Lan rất thích đọc truyện tranh vào mỗi buổi tối cuối tuần.',
    'Lớp tám có nhiều môn học mới như hóa học, vật lý và tin học.',
    'Con mèo nhà em có bộ lông màu vàng và đôi mắt xanh biếc.',
    'Mùa hè năm nay, cả gia đình em sẽ đi du lịch biển Nha Trang.',
    'Hà Nội là thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam.',
    'Việt Nam có hình chữ S, trải dài từ Hà Giang đến mũi Cà Mau.',
    'Thời gian quý hơn vàng bạc, đừng để nó trôi qua vô ích.',
    'Sau cơn mưa trời lại sáng, cầu vồng hiện ra thật rực rỡ.',
    'Em luôn cố gắng hoàn thành bài tập về nhà trước khi đi chơi.',
    'Đọc sách giúp chúng ta mở mang kiến thức và hiểu thêm về thế giới.',
    'Bố mẹ em làm việc vất vả để lo cho anh em em được đi học.',
    'Trên cánh đồng lúa chín vàng, những chú cò trắng đang bay lượn.',
    'Máy tính là công cụ hữu ích nếu chúng ta biết sử dụng đúng cách.',
    'Gõ mười ngón giúp bạn làm bài nhanh hơn và đỡ mỏi tay hơn.',
    'Thất bại là mẹ thành công, đừng bao giờ bỏ cuộc giữa chừng.',
    'Buổi sáng, em thường dậy sớm tập thể dục rồi ăn sáng cùng gia đình.',
    'Bánh chưng xanh, dưa hành, câu đối đỏ là những hình ảnh quen thuộc ngày Tết.',
    'Chú chó nhỏ vẫy đuôi mừng rỡ mỗi khi em đi học về.',
    'Cô giáo dặn chúng em phải giữ gìn sách vở sạch sẽ và cẩn thận.',
    'Nước chảy đá mòn, kiên trì luyện tập thì việc gì cũng làm được.',
    'Những ngôi sao lấp lánh trên bầu trời đêm như đang mỉm cười với em.'
  ];

  const TIERS = [
    [10, 'Khởi động', 80], [15, 'Làm quen', 100], [20, 'Tập đi', 120], [25, 'Tăng tốc', 140],
    [30, 'Trôi chảy', 160], [35, 'Vững tay', 180], [40, 'Thành thạo', 200], [45, 'Nhanh nhẹn', 220],
    [50, 'Tốc độ cao', 240], [60, 'Siêu tốc', 260], [70, 'Bậc thầy', 290], [80, 'Huyền thoại', 320]
  ];
  const TIER_ICON = ['levelChar', 'hand', 'keyboard', 'rocketSmall', 'bolt', 'fire', 'target', 'medal', 'chart', 'sparkle', 'trophy', 'crown'];
  const TIER_COL = ['#a8dda0', '#a3d5ec', '#f8d979', '#f6b98e', '#c9b6e8', '#9fdccb', '#f4a6b0', '#a8dda0', '#a3d5ec', '#f8d979', '#f6b98e', '#f4a6b0'];
  const PASS_ACC = 90;

  let lang = save.settings.prLang || 'vi';

  /* ---------------- text helpers */
  const nfc = (s) => (s || '').normalize('NFC');
  function base(ch) {
    if (!ch) return ch;
    if (ch === 'đ') return 'd';
    if (ch === 'Đ') return 'D';
    return ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  const TONE = { '́': 's', '̀': 'f', '̉': 'r', '̃': 'x', '̣': 'j' };
  function telex(word) {
    let out = '', tone = '';
    for (const ch of word) {
      if (ch === 'đ') { out += 'dd'; continue; }
      if (ch === 'Đ') { out += 'DD'; continue; }
      const d = ch.normalize('NFD');
      let b = d[0];
      let mod = '';
      for (const m of d.slice(1)) {
        if (TONE[m]) tone = TONE[m];
        else if (m === '̂') mod = b.toLowerCase() === b ? b : b.toLowerCase(); // â ê ô -> aa ee oo
        else if (m === '̆' || m === '̛') mod = 'w';
      }
      out += b + mod;
    }
    return out + tone;
  }
  function makeText(len) {
    const pool = lang === 'vi' ? VI : TT.content.SENTENCES.filter((s) => /^[\x20-\x7e]+$/.test(s));
    const bag = pool.slice().sort(() => Math.random() - 0.5);
    let out = '', i = 0;
    while (out.length < len && i < 200) { out += (out ? ' ' : '') + bag[i % bag.length]; i++; }
    return nfc(out);
  }

  /* ---------------- LIST */
  function key(i) { return lang + '-' + i; }
  function renderList() {
    $('#prRun').hidden = true; $('#prList').hidden = false;
    document.querySelectorAll('#prLang button').forEach((b) => b.classList.toggle('on', b.dataset.lang === lang));
    const passedN = TIERS.filter((_, i) => (save.practice[key(i)] || {}).stars > 0).length;
    $('#prList').innerHTML = `
      <div class="pr-intro">
        <div class="pr-intro-ico">${I('practice', '⏱️')}</div>
        <div>
          <h2>Luyện tập tính giờ</h2>
          <p>Gõ hết đoạn văn <b>trước khi hết giờ</b> và chính xác <b>≥ ${PASS_ACC}%</b> thì mới qua mốc.
          ${lang === 'vi' ? 'Chế độ tiếng Việt: <b>bật Unikey/EVKey (Telex)</b> để gõ có dấu như bình thường.' : 'Chế độ tiếng Anh: tắt bộ gõ tiếng Việt.'}</p>
        </div>
        <div class="pr-count"><b>${passedN}</b>/${TIERS.length}<small>mốc đã qua</small></div>
      </div>
      <div class="pr-grid">
        ${TIERS.map(([wpm, name, len], i) => {
          const r = save.practice[key(i)] || {};
          const sec = Math.ceil((len / 5 / wpm) * 60);
          return `<button class="pr-card ${r.stars ? 'done' : ''}" data-i="${i}" style="--c:${TIER_COL[i]}">
            <div class="pc-top"><span class="pc-ico">${I(TIER_ICON[i], '⌨️')}</span><small>MỐC ${i + 1}</small></div>
            <b class="pc-name">${name}</b>
            <div class="pc-wpm"><b>${wpm}</b> WPM</div>
            <div class="pc-meta">${I('clock', '⏱')} ~${sec}s · ${len} ký tự</div>
            <div class="pc-stars">${[1, 2, 3].map((s) => (r.stars >= s ? I('star', '★') : I('starEmpty', '☆'))).join('')}</div>
            ${r.wpm ? `<div class="pc-best">Kỷ lục ${r.wpm} WPM</div>` : ''}
          </button>`;
        }).join('')}
      </div>`;
    $('#prList').querySelectorAll('.pr-card').forEach((b) => b.addEventListener('click', () => { TT.audio.unlock(); TT.audio.play('click'); startRun(+b.dataset.i); }));
  }
  document.querySelectorAll('#prLang button').forEach((b) =>
    b.addEventListener('click', () => { lang = b.dataset.lang; save.settings.prLang = lang; TT.persist(); TT.audio.play('click'); if (run && !run.done) startRun(run.tier); else renderList(); }));

  /* ---------------- RUN */
  let run = null, raf = 0;
  const ta = $('#prInput');

  function startRun(tier) {
    cancelAnimationFrame(raf);
    const [wpm, name, len] = TIERS[tier];
    const text = makeText(len);
    const words = text.split(' ');
    const limit = Math.ceil((text.length / 5 / wpm) * 60);
    run = { tier, wpm, name, text, words, idx: 0, typed: [], limit, t0: 0, started: false, done: false, correct: 0, errors: 0 };
    $('#prList').hidden = true; $('#prRun').hidden = false;
    $('#prTier').innerHTML = `${I(TIER_ICON[tier], '')} Mốc ${tier + 1} · ${name}`;
    $('#prReq').textContent = wpm;
    $('#prKb').appendChild($('#kbArea'));
    $('#kbArea').style.display = save.settings.keyboard || save.settings.hands ? '' : 'none';
    ta.value = '';
    renderWords(); updateHud(); hint();
    focus();
    tick();
  }
  function focus() { setTimeout(() => ta.focus(), 30); }
  $('#prBox').addEventListener('click', focus);

  function elapsed() { return run.started ? (performance.now() - run.t0) / 1000 : 0; }
  function liveWpm() { const t = elapsed(); return t > 1 ? Math.round((run.correct / 5) / (t / 60)) : 0; }
  function acc() { const tot = run.correct + run.errors; return tot ? Math.round((run.correct / tot) * 1000) / 10 : 100; }

  function tick() {
    raf = requestAnimationFrame(tick);
    if (!run || run.done) return;
    updateHud();
    if (run.started && elapsed() >= run.limit) finish(false);
  }
  function updateHud() {
    const left = Math.max(0, run.limit - elapsed());
    $('#prTime').textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    $('#prTimeBox').classList.toggle('low', run.started && left < 10);
    $('#prTimeBar').style.width = (left / run.limit) * 100 + '%';
    $('#prWpm').textContent = liveWpm();
    $('#prAcc').textContent = acc() + '%';
    $('#prDone').textContent = `${run.idx}/${run.words.length}`;
  }

  function renderWords() {
    const cur = nfc(ta.value);
    $('#prText').innerHTML = run.words.map((w, i) => {
      if (i < run.idx) return `<span class="w ${run.typed[i] === w ? 'ok' : 'bad'}">${esc(w)}</span>`;
      if (i > run.idx) return `<span class="w">${esc(w)}</span>`;
      let h = '';
      for (let k = 0; k < Math.max(w.length, cur.length); k++) {
        const t = cur[k], g = w[k];
        if (g === undefined) { h += `<i class="x">${esc(t)}</i>`; continue; }
        let c = '';
        if (t !== undefined) c = t === g ? 'ok' : base(t) === base(g) ? 'near' : 'bad';
        else if (k === cur.length) c = 'cur';
        h += `<i class="${c}">${esc(g)}</i>`;
      }
      if (cur.length >= w.length) h += `<i class="cur sp">&nbsp;</i>`;
      return `<span class="w active">${h}</span>`;
    }).join(' ');
    const a = $('#prText .active');
    if (a) {
      const box = $('#prScroll');
      const lineH = parseFloat(getComputedStyle($('#prText')).lineHeight) || 52;
      const top = Math.max(0, a.offsetTop - lineH); // keep current line as the 2nd visible line
      if (Math.abs(box.scrollTop - top) > 4) box.scrollTo({ top, behavior: run.idx === 0 ? 'auto' : 'smooth' });
    }
    const w = run.words[run.idx];
    $('#prTelex').innerHTML = lang === 'vi' && w && /[^\x00-\x7f]/.test(w) ? `Gõ Telex: <code>${esc(telex(w.replace(/[^\p{L}]/gu, '')))}</code>` : '&nbsp;';
  }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function hint() {
    if (!run || run.done) return;
    const w = run.words[run.idx] || '';
    const cur = nfc(ta.value);
    let p = 0;
    while (p < cur.length && p < w.length && base(cur[p]) === base(w[p])) p++;
    if (p < cur.length) {
      TT.kb.target(null); TT.kb.keys.Backspace && TT.kb.keys.Backspace.classList.add('target');
      TT.hands.target({ finger: 'R0', shift: false });
      return;
    }
    const ch = p < w.length ? base(w[p]) : run.idx < run.words.length - 1 ? ' ' : null;
    TT.hands.target(TT.kb.target(ch));
  }

  let lastKey = null;
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); back(); return; }
    if (e.key === 'Tab') { e.preventDefault(); startRun(run.tier); return; }
    if (e.key === 'Enter') e.preventDefault();
    lastKey = e.key.length === 1 ? e.key : null;
  });
  ta.addEventListener('paste', (e) => e.preventDefault());
  ta.addEventListener('input', () => {
    if (!run || run.done) { ta.value = ''; return; }
    if (!run.started && ta.value.trim()) { run.started = true; run.t0 = performance.now(); }
    let v = nfc(ta.value);
    if (v.startsWith(' ')) v = v.trimStart();
    while (v.includes(' ')) {
      const sp = v.indexOf(' ');
      const word = v.slice(0, sp);
      v = v.slice(sp + 1);
      if (word) commit(word, true);
      if (run.done) return;
    }
    ta.value = v;
    // last word: auto finish when exact
    if (run.idx === run.words.length - 1 && v === run.words[run.idx]) { commit(v, false); return; }
    const w = run.words[run.idx] || '';
    if (lastKey) {
      let ok = true;
      for (let k = 0; k < v.length; k++) if (!w[k] || base(v[k]) !== base(w[k])) { ok = false; break; }
      TT.kb.press(lastKey, ok);
      TT.audio.play(ok ? 'key' : 'miss');
      lastKey = null;
    }
    renderWords(); hint();
  });

  function commit(word, withSpace) {
    const target = run.words[run.idx];
    let match = 0, wrong = 0;
    for (let k = 0; k < Math.max(word.length, target.length); k++) {
      if (word[k] === target[k]) match++; else wrong++;
    }
    run.correct += match + (withSpace && wrong === 0 ? 1 : 0);
    run.errors += wrong;
    if (wrong) TT.audio.play('miss');
    run.typed[run.idx] = word;
    run.idx++;
    ta.value = '';
    if (run.idx >= run.words.length) { finish(true); return; }
    renderWords(); hint(); updateHud();
  }

  function finish(completed) {
    if (run.done) return;
    run.done = true;
    const t = Math.min(elapsed(), run.limit);
    const wpm = t > 0 ? Math.round((run.correct / 5) / (t / 60)) : 0;
    const a = acc();
    const pass = completed && a >= PASS_ACC;
    let st = 0;
    if (pass) { st = 1; if (a >= 95) st = 2; if (a >= 97 && run.limit - t >= run.limit * 0.2) st = 3; }
    const k = key(run.tier);
    const prev = save.practice[k] || { stars: 0, wpm: 0, acc: 0 };
    if (pass) save.practice[k] = { stars: Math.max(prev.stars, st), wpm: Math.max(prev.wpm, wpm), acc: Math.max(prev.acc, a) };
    save.stats.chars += run.correct; save.stats.time += t; save.stats.plays++;
    if (pass) save.stats.bestWpm = Math.max(save.stats.bestWpm, wpm);
    TT.persist();
    TT.kb.target(null); TT.hands.target(null);
    TT.audio.play(pass ? 'win' : 'lose');
    const failMsg = !completed ? `Hết giờ! Bạn mới gõ được ${run.idx}/${run.words.length} từ.` : `Độ chính xác ${a}% chưa đủ ${PASS_ACC}%.`;
    const hasNext = run.tier < TIERS.length - 1;
    TT.ui.openModal(`
      <div class="res-head ${pass ? 'win' : 'lose'}">
        <div class="res-stars ico-stars">${[1, 2, 3].map((i) => `<i class="${st >= i ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.25}s">${st >= i ? I('star', '★') : I('starEmpty', '☆')}</i>`).join('')}</div>
        <h2>${pass ? (st === 3 ? 'Xuất sắc!' : 'Qua mốc!') : 'Chưa qua mốc'}</h2>
        <p class="muted">${pass ? `Mốc ${run.tier + 1} · ${run.name} — yêu cầu ${run.wpm} WPM` : failMsg}</p>
      </div>
      <div class="res-grid">
        <div><small>WPM</small><b>${wpm}</b><em>yêu cầu ${run.wpm}</em></div>
        <div><small>Chính xác</small><b>${a}%</b><em>tối thiểu ${PASS_ACC}%</em></div>
        <div><small>Thời gian</small><b>${Math.round(t)}s</b><em>giới hạn ${run.limit}s</em></div>
        <div><small>Lỗi</small><b class="err">${run.errors}</b><em>${run.idx}/${run.words.length} từ</em></div>
      </div>
      ${!pass ? `<div class="tip">${I('sparkle', '💡')} ${!completed ? 'Thử mốc thấp hơn trước, hoặc luyện thêm các level 1–30 để nhớ vị trí phím.' : 'Chậm lại một chút để gõ đúng — tốc độ sẽ tự tăng sau.'}</div>` : ''}
      <div class="modal-actions">
        <button class="btn btn-glass" id="prRList">${I('back', '←')} Danh sách</button>
        <button class="btn ${pass && hasNext ? 'btn-glass' : 'btn-primary'}" id="prRRetry">${I('retry', '↻')} Làm lại ${pass && hasNext ? '' : '<kbd>Enter</kbd>'}</button>
        ${pass && hasNext ? `<button class="btn btn-primary" id="prRNext">Mốc tiếp ${I('next', '▶')} <kbd>Enter</kbd></button>` : ''}
      </div>`, 'result', {
      Enter: () => { TT.ui.closeModal(); startRun(pass && hasNext ? run.tier + 1 : run.tier); },
      Escape: () => { TT.ui.closeModal(); back(); }
    });
    $('#prRList').onclick = () => { TT.ui.closeModal(); back(); };
    $('#prRRetry').onclick = () => { TT.ui.closeModal(); startRun(run.tier); };
    if ($('#prRNext')) $('#prRNext').onclick = () => { TT.ui.closeModal(); startRun(run.tier + 1); };
  }

  function back() {
    cancelAnimationFrame(raf);
    if (run) run.done = true;
    TT.kb.target(null); TT.hands.target(null);
    ta.blur();
    renderList();
  }
  $('#prBack').addEventListener('click', () => { TT.audio.play('click'); back(); });
  $('#prRestart').addEventListener('click', () => { TT.audio.play('click'); startRun(run.tier); });

  TT.screens = TT.screens || {};
  TT.screens.practice = () => { if (run) run.done = true; cancelAnimationFrame(raf); renderList(); };
  TT.practice = { telex, start: startRun };
})();
