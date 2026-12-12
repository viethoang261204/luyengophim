/* KeyQuest — 10 worlds x 10 levels = 100 levels. Level 10 of each world is a BOSS checkpoint. */
(function () {
  const TT = (window.TT = window.TT || {});

  const HOME = 'asdfghjkl;';
  const TOP = 'qwertyuiop';
  const BOT = 'zxcvbnm,./';
  const LOWER_ALL = HOME + TOP + BOT;
  const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const DIGITS = '1234567890';
  const SYMS = '!@#$%^&*()-_=+[]{};:\'",.<>/?';

  // Each world: steps = [title, newKeys, mode, game, flavor]
  const WORLDS = [
    {
      name: 'Hàng Phím Cơ Sở', sub: 'Đặt tay đúng vị trí — nền móng của mọi thứ', icon: '🌱',
      color: ['#22c55e', '#14b8a6'],
      base: '',
      steps: [
        ['Chào phím F và J', 'fj', 'char', 'balloon'],
        ['Thêm D và K', 'dk', 'char', 'runner'],
        ['Thêm S và L', 'sl', 'char', 'ocean'],
        ['Ngón út: A và ;', 'a;', 'char', 'balloon'],
        ['Ôn tập hàng giữa', '', 'char', 'ninja'],
        ['Vươn ngón: G và H', 'gh', 'char', 'runner'],
        ['Từ đầu tiên', '', 'word', 'meteor'],
        ['Từ hàng cơ sở', '', 'word', 'ocean'],
        ['Đua xe hàng giữa', '', 'passage', 'racer'],
        ['BOSS: Vua Slime', '', 'passage', 'boss']
      ]
    },
    {
      name: 'Hàng Phím Trên', sub: 'Vươn lên hàng QWERTY', icon: '⛰️',
      color: ['#38bdf8', '#6366f1'],
      steps: [
        ['E và I', 'ei', 'char', 'runner'],
        ['R và U', 'ru', 'char', 'balloon'],
        ['T và Y', 'ty', 'char', 'ocean'],
        ['W và O', 'wo', 'char', 'ninja'],
        ['Q và P', 'qp', 'char', 'meteor'],
        ['Ôn hàng trên', '', 'char', 'space'],
        ['Từ ngắn hàng trên', '', 'word', 'runner'],
        ['Săn từ dưới biển', '', 'word', 'ocean'],
        ['Đua xe QWERTY', '', 'passage', 'racer'],
        ['BOSS: Golem Đá', '', 'passage', 'boss']
      ]
    },
    {
      name: 'Hàng Phím Dưới', sub: 'Chinh phục hàng ZXCV', icon: '🏜️',
      color: ['#f59e0b', '#ef4444'],
      steps: [
        ['V và M', 'vm', 'char', 'balloon'],
        ['C và dấu phẩy', 'c,', 'char', 'runner'],
        ['X và dấu chấm', 'x.', 'char', 'ninja'],
        ['Z và /', 'z/', 'char', 'ocean'],
        ['B và N', 'bn', 'char', 'meteor'],
        ['Cả bàn phím chữ', '', 'char', 'space'],
        ['Từ đầy đủ', '', 'word', 'ninja'],
        ['Mưa từ vựng', '', 'word', 'meteor'],
        ['Đua xe toàn phím', '', 'passage', 'racer'],
        ['BOSS: Rồng Lửa', '', 'passage', 'boss']
      ]
    },
    {
      name: 'Chữ Hoa & Shift', sub: 'Shift tay đối diện để viết hoa', icon: '🏰',
      color: ['#a855f7', '#ec4899'],
      steps: [
        ['Chữ hoa tay phải', 'JKLHUIOPYNM', 'char', 'balloon', 'caps'],
        ['Chữ hoa tay trái', 'FDSAGTREWQBVCXZ', 'char', 'runner', 'caps'],
        ['Mọi chữ hoa', '', 'char', 'ocean', 'caps'],
        ['Từ viết hoa', '', 'word', 'meteor', 'caps'],
        ['Tên riêng', '', 'word', 'ninja', 'caps'],
        ['Đội hình chữ hoa', '', 'word', 'space', 'caps'],
        ['Câu đầu tiên', '', 'passage', 'racer', 'sentences'],
        ['Phiêu lưu chữ hoa', '', 'word', 'runner', 'caps'],
        ['Đua câu hoàn chỉnh', '', 'passage', 'racer', 'sentences'],
        ['BOSS: Robot Thép', '', 'passage', 'boss', 'sentences']
      ]
    },
    {
      name: 'Thung Lũng Số', sub: 'Hàng số 1234567890', icon: '🔢',
      color: ['#06b6d4', '#3b82f6'],
      steps: [
        ['Số 4 và 7', '47', 'char', 'balloon', 'numbers'],
        ['Số 5 và 6', '56', 'char', 'ocean', 'numbers'],
        ['Số 3 và 8', '38', 'char', 'runner', 'numbers'],
        ['Số 2 và 9', '29', 'char', 'ninja', 'numbers'],
        ['Số 1 và 0', '10', 'char', 'meteor', 'numbers'],
        ['Mọi con số', '', 'char', 'space', 'numbers'],
        ['Từ và số', '', 'word', 'ocean', 'numbers'],
        ['Mưa số liệu', '', 'word', 'meteor', 'numbers'],
        ['Đua xe con số', '', 'passage', 'racer', 'numbers'],
        ['BOSS: Phù Thủy Bóng Tối', '', 'passage', 'boss', 'numbers']
      ]
    },
    {
      name: 'Rừng Ký Hiệu', sub: '! @ # $ % và bè lũ', icon: '🌲',
      color: ['#84cc16', '#16a34a'],
      steps: [
        ['! @ # $', '!@#$', 'char', 'balloon', 'symbols'],
        ['% ^ & *', '%^&*', 'char', 'ninja', 'symbols'],
        ['( ) - _ = +', '()-_=+', 'char', 'ocean', 'symbols'],
        ['[ ] { }', '[]{}', 'char', 'runner', 'symbols'],
        ['\' " : < > ?', '\'":<>?', 'char', 'meteor', 'symbols'],
        ['Mọi ký hiệu', '', 'char', 'space', 'symbols'],
        ['Từ có ký hiệu', '', 'word', 'ninja', 'symbols'],
        ['Hashtag & email', '', 'word', 'space', 'symbols'],
        ['Đua xe ký hiệu', '', 'passage', 'racer', 'mixed'],
        ['BOSS: Rồng Băng', '', 'passage', 'boss', 'mixed']
      ]
    },
    {
      name: 'Thành Phố Từ Vựng', sub: 'Gõ từ trôi chảy, không nhìn phím', icon: '🌆',
      color: ['#f97316', '#eab308'],
      steps: [
        ['Từ thông dụng I', '', 'word', 'runner'],
        ['Từ thông dụng II', '', 'word', 'balloon'],
        ['Từ dài', '', 'word', 'ocean'],
        ['Đua câu ngắn', '', 'passage', 'racer', 'sentences'],
        ['Mưa từ tốc độ', '', 'word', 'meteor'],
        ['Chém từ', '', 'word', 'ninja'],
        ['Phi đội từ vựng', '', 'word', 'space'],
        ['Từ hỗn hợp', '', 'word', 'runner', 'mixed'],
        ['Đua câu dài', '', 'passage', 'racer', 'sentences'],
        ['BOSS: Bạch Tuộc Khổng Lồ', '', 'passage', 'boss', 'sentences']
      ]
    },
    {
      name: 'Đại Dương Câu Chữ', sub: 'Câu hoàn chỉnh, dấu câu chuẩn', icon: '🌊',
      color: ['#0ea5e9', '#14b8a6'],
      steps: [
        ['Câu ngắn', '', 'passage', 'racer', 'sentences'],
        ['Săn từ hỗn hợp', '', 'word', 'ocean', 'mixed'],
        ['Câu có số', '', 'passage', 'racer', 'mixed'],
        ['Bóng bay hỗn hợp', '', 'word', 'balloon', 'mixed'],
        ['Câu châm ngôn', '', 'passage', 'racer', 'sentences'],
        ['Thiên thạch hỗn hợp', '', 'word', 'meteor', 'mixed'],
        ['Ninja hỗn hợp', '', 'word', 'ninja', 'mixed'],
        ['Phi đội hỗn hợp', '', 'word', 'space', 'mixed'],
        ['Đua đoạn văn', '', 'passage', 'racer', 'sentences'],
        ['BOSS: Kraken', '', 'passage', 'boss', 'sentences']
      ]
    },
    {
      name: 'Đỉnh Tốc Độ', sub: 'Đẩy WPM lên cao', icon: '⚡',
      color: ['#eab308', '#f43f5e'],
      steps: [
        ['Tăng tốc I', '', 'word', 'space'],
        ['Tăng tốc II', '', 'word', 'meteor'],
        ['Đua tốc độ I', '', 'passage', 'racer', 'sentences'],
        ['Tăng tốc III', '', 'word', 'ninja', 'mixed'],
        ['Tăng tốc IV', '', 'word', 'ocean', 'mixed'],
        ['Đua tốc độ II', '', 'passage', 'racer', 'mixed'],
        ['Tăng tốc V', '', 'word', 'runner', 'mixed'],
        ['Tăng tốc VI', '', 'word', 'balloon', 'mixed'],
        ['Đua tốc độ III', '', 'passage', 'racer', 'sentences'],
        ['BOSS: Titan Sấm Sét', '', 'passage', 'boss', 'sentences']
      ]
    },
    {
      name: 'Điện Thờ Bậc Thầy', sub: 'Thử thách cuối cùng — Gõ phím thành thạo', icon: '👑',
      color: ['#f43f5e', '#8b5cf6'],
      steps: [
        ['Thử thách I', '', 'word', 'meteor', 'mixed'],
        ['Thử thách II', '', 'word', 'space', 'mixed'],
        ['Marathon I', '', 'passage', 'racer', 'mixed'],
        ['Thử thách III', '', 'word', 'ninja', 'mixed'],
        ['Thử thách IV', '', 'word', 'ocean', 'mixed'],
        ['Marathon II', '', 'passage', 'racer', 'sentences'],
        ['Thử thách V', '', 'word', 'runner', 'mixed'],
        ['Thử thách VI', '', 'word', 'balloon', 'mixed'],
        ['Marathon cuối', '', 'passage', 'racer', 'mixed'],
        ['BOSS CUỐI: Chúa Tể Bàn Phím', '', 'passage', 'boss', 'mixed']
      ]
    }
  ];

  const levels = [];
  let keys = '';
  WORLDS.forEach((w, wi) => {
    w.id = wi + 1;
    w.levels = [];
    w.steps.forEach((s, si) => {
      const [title, newKeys, mode, game, flavor] = s;
      // cumulative key set
      if (flavor === 'caps') {
        keys = LOWER_ALL + (newKeys || UPPER);
        if (!newKeys) keys = LOWER_ALL + UPPER;
      } else if (flavor === 'numbers') {
        if (newKeys) keys = (keys.replace(/[A-Z]/g, '') + newKeys);
        else keys = LOWER_ALL + DIGITS;
        keys = Array.from(new Set(keys.split(''))).join('');
      } else if (flavor === 'symbols') {
        if (newKeys) keys = Array.from(new Set((keys.replace(/[0-9A-Z]/g, '') + newKeys).split(''))).join('');
        else keys = LOWER_ALL + SYMS;
      } else if (wi < 3) {
        keys = Array.from(new Set((keys + newKeys).split(''))).join('');
      } else {
        keys = LOWER_ALL;
      }
      // char-mode with flavor: restrict pool to the new keys + some context
      let charKeys = keys;
      if (mode === 'char' && flavor === 'caps') charKeys = newKeys || UPPER;
      if (mode === 'char' && flavor === 'numbers') charKeys = keys.replace(/[a-z;,.\/]/g, '') || DIGITS;
      if (mode === 'char' && flavor === 'symbols') charKeys = keys.replace(/[a-z0-9]/g, '') + (newKeys ? '' : '');

      const idx = levels.length; // 0..99
      const t = idx / 99;
      const isBoss = si === 9;
      const speed = Math.min(1, 0.03 + t * 0.92 + (si / 9) * 0.05);
      let targetWpm = Math.round(6 + Math.pow(t, 0.9) * 64);
      if (mode === 'char') targetWpm = Math.min(targetWpm, Math.round(6 + t * 12));
      let goal;
      if (mode === 'char') goal = Math.round(16 + t * 30);
      else if (mode === 'word') goal = Math.round(10 + t * 22);
      else goal = Math.round((isBoss ? 120 : 90) + t * (isBoss ? 380 : 300));
      if (idx < 3) goal = 14 + idx * 2;
      // Boss checkpoints scale with what the student has learned so far:
      // worlds 1-2 = short, unaccented, only learned keys (IME off); from world 3 (all letters known) = Vietnamese with accents.
      const BOSS_GOAL = [36, 55, 70, 90, 110, 140, 170, 200, 240, 280];
      const BOSS_WPM = [8, 10, 12, 15, 18, 22, 26, 30, 35, 40];
      if (isBoss) { goal = BOSS_GOAL[wi]; targetWpm = BOSS_WPM[wi]; }

      const lvl = {
        id: idx + 1,
        world: wi + 1,
        index: si + 1,
        title,
        newKeys: newKeys || '',
        keys: charKeys,
        mode,
        game,
        flavor: flavor || '',
        anyChar: wi >= 3,
        maxWord: wi === 0 ? 6 : wi < 3 ? 7 : 99,
        goal,
        speed: isBoss ? Math.max(0.05, speed - 0.05) : speed,
        lives: idx < 20 ? 5 : idx < 60 ? 4 : 3,
        targetWpm,
        minAcc: idx < 10 ? 75 : idx < 40 ? 82 : idx < 70 ? 88 : 92,
        isBoss,
        vi: isBoss && wi >= 2
      };
      levels.push(lvl);
      w.levels.push(lvl);
    });
  });

  TT.WORLDS = WORLDS;
  TT.LEVELS = levels;
})();
