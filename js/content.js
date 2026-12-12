/* KeyQuest — content: word banks & token generators */
(function () {
  const TT = (window.TT = window.TT || {});

  // Every word in the game is Vietnamese. Regular mini-games train key positions one key at a time
  // (Vietnamese IME off), so they use the words WITHOUT accents; boss fights and timed practice
  // use the full accented text (typed with Unikey/EVKey/Telex).
  const stripVi = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

  const VI_WORDS = (
    'a à á ạ ả ai ái ải ám an ăn anh ánh ao áo ấm âm ấy ba bà bá bạ bả bác bạc bài bãi bàn bán bạn bản bánh bao báo bảo bay bảy bắc bằng bắt bé bể bên bến bệnh bếp bia biển biết bình bò bỏ bóng bố bộ bốn bông bờ bởi bụi bún buổi bút bữa bước bức cà cá cả cách cái cam cảm cánh cao cát cau cày căn cần câu cây có cỏ con còn công cốc cơm cờ cũ củ của cùng cũng cửa cười cha chai chạy chào cháo chân chăm chắc chậm chè chén chỉ chị chim chín chính cho chó chỗ chơi chợ chú chúc chung chúng chữ chưa chuối chuyện có dạ dài dạy dán dao dâu dây dễ dép dê dì dịp do dọn dù dùng dưa dừa dưới đá đã đài đàn đang đánh đào đau đăng đắt đầu đây đất đậu đẹp đen đèn đến đêm để đều đi địa điện đọc đỏ đói đón đồ đổ đội đông đồng đợi đời đủ đúng đường được gà gạo gác gan gần gấu gặp gậy ghế ghi gì gia giá giải giày giấy giỏ giỏi giờ giữ giúp góc gỗ gối gửi hai hái hàm hàng hạt hay hãy hát hè hẹn hết hiểu hình hoa hóa học hỏi hồ hộp hôm hơn hồng hùng hương hữu im ít kem kéo kẹo kể kế kết khá khác khăn khám khen khi khó khoa khỏe khô không khu khung kia kim kính lá là lạ lại làm lành lạnh lão lăn lắm lâu lấy lên lề lễ lịch lo lò lọ lõi lớn lớp lời lúa lúc luôn lửa lưng lược ly mã má mai mãi màn mang mạnh mát mau màu mây mặt mắt mặc mẹ mèo mệt mì miền miệng mình mỗi mới mời mở mua mùa muối muốn mũ mưa mực mười nai nam nào não nay này nắng năm nằm nấu nên nét nếu ngã ngay ngày ngắn ngồi ngọt ngủ nghe nghỉ nghĩ ngoài ngón người nhà nhanh nhạc nhảy nhận nhau nhẹ nhiều nhìn nhỏ nhớ như nhưng nói nón nóng nồi nước nữa ở ổ ô ông ốc phải phần phim phím phố phòng phút quà quả quán quần quê quên quý ra rá rau rắn rất rồi rộng rổ rơi rửa rừng sách sạch sai sáng sao sau sáu say sắp sân sân sẽ sóng sông số sơn sớm sữa sức ta tà tai tài tám tàu tay tắm tâm tập tất tết thả thái thay thầy thấy thẻ thêm thì thích thịt thơ thời thu thú thua thư thứ thương tiếng tiền tim tìm tin to tóc tô tối tôi tốt tờ trà trái trăng trắng trẻ trên trò trời trong trống trung trước trường tuổi tuần tủ tuyết từ tự từng tươi ước ừ và vai vàng vào vải vâng vẽ về vệ vì việc viết vịt vở vỗ vui vừa vườn xa xanh xe xem xin xinh xong xuân xuống ý yêu'
  ).split(' ').filter(Boolean);
  const WORDS = Array.from(new Set(VI_WORDS.map(stripVi).concat(['da', 'la', 'ha', 'ga', 'sa', 'kha', 'gia'])));

  const VI_SENTENCES = [
    'Học, học nữa, học mãi.',
    'Có công mài sắt, có ngày nên kim.',
    'Đi một ngày đàng, học một sàng khôn.',
    'Uống nước nhớ nguồn, ăn quả nhớ người trồng cây.',
    'Không thầy đố mày làm nên.',
    'Tốt gỗ hơn tốt nước sơn.',
    'Hãy đặt hai ngón trỏ lên phím F và J.',
    'Mỗi ngày luyện gõ phím mười lăm phút, tay sẽ nhớ vị trí các phím.',
    'Bạn Lan rất thích đọc truyện tranh vào cuối tuần.',
    'Con mèo nhà em có bộ lông màu vàng.',
    'Sau cơn mưa trời lại sáng.',
    'Gõ mười ngón giúp bạn làm bài nhanh hơn.',
    'Thất bại là mẹ thành công, đừng bỏ cuộc.',
    'Chú chó nhỏ vẫy đuôi mừng rỡ khi em đi học về.',
    'Nước chảy đá mòn, kiên trì thì việc gì cũng xong.',
    'Lớp em có 35 bạn, trong đó có 18 bạn nữ.',
    'Ngày 2/9/1945 là ngày Quốc khánh Việt Nam.',
    'Giá vé xem phim là 85.000 đồng (đã gồm thuế).',
    'Hẹn gặp lúc 7:30 sáng thứ Hai, nhớ mang theo bút & vở!',
    'Gửi thư cho cô giáo qua địa chỉ: lop8a@truonghoc.vn',
    'Điểm số = (bài 1 + bài 2) * 2; đạt 10/10 là xuất sắc!',
    'Bạn có biết "Hà Nội" có bao nhiêu quận không?',
    'Đội em đã ghi được 3 bàn thắng trong 90 phút.'
  ];
  const SENTENCES = VI_SENTENCES.map(stripVi);

  const SYMBOL_WORDS = ['#lop8', '@nha', '(ok)', 'x+y', '50k', '100%', 'a&b', '*sao*', 'e-mail', 'top_10', 'a=b', '[1]', '{x}', '<the>', 'sao?', 'hay!', 'co:', 'khong;', '"chao"', "vui'", '5^2', 'a/b', '~nha', 'C:\\', '3.14', '1.000', '|x|', 'x-1', 'di!', '@ban', 'f(x)', '#1'];

  const NAMES = ['An', 'Anh', 'Lan', 'Linh', 'Minh', 'Nam', 'Mai', 'Hoa', 'Bao', 'Hung', 'Huong', 'Tuan', 'Trang', 'Dung', 'Khoa', 'Long', 'Phuong', 'Quang', 'Thao', 'Vy', 'HaNoi', 'Hue', 'Vinh', 'Sapa', 'Dalat', 'Saigon', 'Viet', 'Hai', 'Ba', 'Tet', 'Thang'];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }

  function allowedSet(keys) {
    const s = new Set(keys.split(''));
    return s;
  }
  function fits(word, set) {
    for (const c of word) if (!set.has(c)) return false;
    return true;
  }

  // Build Vietnamese-like syllables (onset + vowel + optional coda) from the allowed letters;
  // falls back to random letters only when no vowel is available yet (e.g. the F/J level).
  const ONSETS = ['b', 'c', 'd', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'x', 'ch', 'kh', 'nh', 'ng', 'ph', 'th', 'tr', 'gi', ''];
  const NUCLEI = ['a', 'e', 'i', 'o', 'u', 'y', 'ai', 'ao', 'au', 'ay', 'oi', 'ui', 'ia', 'ua', 'eo', 'oa', 'uy', 'ie', 'uo'];
  const CODAS = ['', '', '', 'c', 'm', 'n', 'p', 't', 'ng', 'nh', 'ch'];
  function pseudo(letters, focus) {
    const ok = (x) => x.split('').every((c) => letters.includes(c));
    const nu = NUCLEI.filter((v) => ok(v) && !/^(ie|uo)$/.test(v));
    if (nu.length) {
      const on = ONSETS.filter((c) => ok(c) && c !== 'k');
      const co = CODAS.filter(ok);
      for (let tries = 0; tries < 12; tries++) {
        const w = pick(on.length ? on : ['']) + pick(nu) + pick(co.length ? co : ['']);
        if (!w) continue;
        if (!focus.length || tries > 8 || focus.some((f) => w.includes(f))) return w;
      }
    }
    const len = 2 + ((Math.random() * 2) | 0);
    let w = '';
    for (let i = 0; i < len; i++) w += Math.random() < 0.45 && focus.length ? pick(focus) : pick(letters);
    return w;
  }

  /**
   * Generator for a level.
   * level.keys     : all allowed characters (string)
   * level.newKeys  : focus characters (string)
   * level.mode     : 'char' | 'word' | 'passage'
   * level.flavor   : optional: 'caps' | 'numbers' | 'symbols' | 'mixed' | 'sentences'
   */
  TT.makeGenerator = function (level) {
    const set = allowedSet(level.keys);
    const lowerLetters = level.keys.split('').filter((c) => /[a-z;,.\/]/.test(c));
    const focus = (level.newKeys || '').split('').filter((c) => c.trim());
    const charPool = level.keys.split('').filter((c) => c !== ' ');
    let lastChars = [];
    const lowerOnly = new Set([...set].map((c) => c.toLowerCase()));

    let words = WORDS.filter((w) => fits(w, set));
    if (focus.length) {
      const fw = words.filter((w) => focus.some((f) => w.includes(f)));
      if (fw.length >= 6) words = fw.concat(words.slice(0, 20)); // weight to focus
    }
    const maxLen = level.maxWord || 99;
    words = words.filter((w) => w.length <= maxLen);

    function nextChar() {
      let c;
      for (let tries = 0; tries < 10; tries++) {
        c = focus.length && Math.random() < 0.55 ? pick(focus) : pick(charPool);
        if (!(lastChars[0] === c && lastChars[1] === c)) break;
      }
      lastChars.unshift(c);
      lastChars.length = 2;
      return c;
    }

    function baseWord() {
      const pPseudo = words.length >= 40 ? 0 : words.length >= 12 ? 0.08 : words.length >= 5 ? 0.2 : 1;
      if (Math.random() >= pPseudo) return pick(words);
      const letters = lowerLetters.filter((c) => /[a-z]/.test(c));
      const f = focus.filter((c) => /[a-z]/.test(c));
      return pseudo(letters.length ? letters : charPool, f);
    }

    function decorate(w) {
      const fl = level.flavor;
      if (fl === 'caps') {
        if (Math.random() < 0.3 && NAMES.length) {
          const n = NAMES.filter((x) => fits(x.toLowerCase(), lowerOnly) || true);
          return pick(n);
        }
        return w[0].toUpperCase() + w.slice(1);
      }
      if (fl === 'numbers') {
        const digits = charPool.filter((c) => /[0-9]/.test(c));
        const focusD = focus.filter((c) => /[0-9]/.test(c));
        const r = Math.random();
        const pd = () => (focusD.length && Math.random() < 0.5 ? pick(focusD) : pick(digits));
        if (r < 0.45) { let s = ''; const n = 2 + ((Math.random() * 3) | 0); for (let i = 0; i < n; i++) s += pd(); return s; }
        if (r < 0.7) return w + pd() + pd();
        return w;
      }
      if (fl === 'symbols') {
        const syms = charPool.filter((c) => !/[a-zA-Z0-9]/.test(c));
        const focusS = focus.filter((c) => !/[a-zA-Z0-9]/.test(c));
        const ok = SYMBOL_WORDS.filter((x) => fits(x, set));
        const r = Math.random();
        if (r < 0.35 && ok.length) return pick(ok);
        const s = focusS.length && Math.random() < 0.6 ? pick(focusS) : pick(syms);
        if (!s) return w;
        if (r < 0.6) return w + s;
        if (r < 0.8) return s + w;
        return w + s + w.slice(0, 2);
      }
      if (fl === 'mixed') {
        const r = Math.random();
        if (r < 0.25) return w[0].toUpperCase() + w.slice(1);
        if (r < 0.35) return String((Math.random() * 999) | 0);
        if (r < 0.45) return pick(SYMBOL_WORDS);
        if (r < 0.5) return pick(NAMES);
        return w;
      }
      return w;
    }

    function nextToken() {
      if (level.mode === 'char') return nextChar();
      let w = decorate(baseWord());
      // guarantee validity for restricted sets
      if (!level.anyChar && !fits(w, set)) w = baseWord();
      return w;
    }

    function passage(n) {
      n = n || 120;
      let out = '';
      if (level.flavor === 'sentences' || level.flavor === 'mixed') {
        const pool = SENTENCES.filter((s) => level.anyChar || fits(s, set));
        let guard = 0;
        while (out.length < n && guard++ < 200) {
          const s = pick(pool.length ? pool : SENTENCES);
          if (out.includes(s) && guard < 50) continue;
          out += (out ? ' ' : '') + s;
        }
      } else {
        while (out.length < n) {
          let w = level.mode === 'char' ? baseWord() : nextToken();
          out += (out ? ' ' : '') + w;
        }
      }
      // trim to roughly n chars at a word boundary
      if (out.length > n + 8) {
        const cut = out.lastIndexOf(' ', n + 4);
        if (cut > n * 0.6) out = out.slice(0, cut);
      }
      return out.trim();
    }

    return { nextToken, passage };
  };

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

  TT.content = { WORDS, SENTENCES, VI, VI_SENTENCES, VI_WORDS, stripVi };
})();
