/* KeyQuest — content: word banks & token generators */
(function () {
  const TT = (window.TT = window.TT || {});

  const WORDS = (
    'a ad add ads all as ask asks dad dads fad fads fall falls flask flasks glad gas had hall halls has half hash lad lads lass sad salad salads shall flash dash gash lash slash sash ash alas gall jag jags lag lags sag hag shag dahl gala galas glass flag flags slag' +
    ' the of and to in is it you that he was for on are with as his they be at one have this from or had by hot word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them write would like so these her long make thing see him two has look more day could go come did number sound no most people my over know water than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form sentence great think say help low line differ turn cause much mean before move right boy old too same tell does set three want air well also play small end put home read hand port large spell add even land here must big high such follow act why ask men change went light kind off need house picture try us again animal point mother world near build self earth father head stand own page should country found answer school grow study still learn plant cover food sun four between state keep eye never last let thought city tree cross farm hard start might story saw far sea draw left late run while press close night real life few north open seem together next white children begin got walk example ease paper group always music those both mark often letter until mile river car feet care second book carry took science eat room friend began idea fish mountain stop once base hear horse cut sure watch color face wood main enough plain girl usual young ready above ever red list though feel talk bird soon body dog family direct pose leave song measure door product black short numeral class wind question happen complete ship area half rock order fire south problem piece told knew pass since top whole king space heard best hour better true during hundred five remember step early hold west ground interest reach fast verb sing listen six table travel less morning ten simple several vowel toward war lay against pattern slow center love person money serve appear road map rain rule govern pull cold notice voice unit power town fine certain fly fall lead cry dark machine note wait plan figure star box noun field rest correct able pound done beauty drive stood contain front teach week final gave green oh quick develop ocean warm free minute strong special mind behind clear tail produce fact street inch multiply nothing course stay wheel full force blue object decide surface deep moon island foot system busy test record boat common gold possible plane stead dry wonder laugh thousand ago ran check game shape equate hot miss brought heat snow tire bring yes distant fill east paint language among quiet zero quiz zone zoo zebra jazz fizz buzz lazy crazy maze size prize freeze jump joke join juice jungle just quite queen quest quote equal liquid query vex box fox mix six fix taxi oxygen expert extra next text exit wax keyboard type typing speed master level coin ninja rocket planet galaxy dragon castle magic knight shield sword hero quest power pixel'
  ).split(' ').filter(Boolean);

  const SENTENCES = [
    'The quick brown fox jumps over the lazy dog.',
    'Practice makes progress, not perfection.',
    'Keep your fingers on the home row and look at the screen.',
    'A journey of a thousand miles begins with a single step.',
    'Small daily improvements lead to stunning results.',
    'The early bird catches the worm, but the second mouse gets the cheese.',
    'Typing fast is great, but typing accurately is even better.',
    'Every expert was once a beginner who never gave up.',
    'Pack my box with five dozen liquor jugs.',
    'How vexingly quick daft zebras jump!',
    'Sphinx of black quartz, judge my vow.',
    'The five boxing wizards jump quickly.',
    'Do not watch the clock; do what it does and keep going.',
    'Success is the sum of small efforts repeated day in and day out.',
    'Learning never exhausts the mind.',
    'The best time to plant a tree was twenty years ago; the second best time is now.',
    'Stay calm, breathe slowly, and let your fingers find the keys.',
    'Rivers know this: there is no hurry, we shall get there some day.',
    'Dream big, start small, and act now.',
    'Knowledge is power, and practice is the key that unlocks it.',
    'Bright stars shine over the quiet mountain village tonight.',
    'Our team of brave heroes marched toward the dark castle.',
    'The dragon guarded a chest full of shining golden coins.',
    'A good programmer types with all ten fingers.',
    'Music, art, and science make the world a better place.',
    'Water the plants, feed the cat, and call your mother.',
    'Never stop exploring the wonderful world around you.',
    'Hard work beats talent when talent does not work hard.',
    'The ocean was calm and the sky was full of colorful kites.',
    'Read a little every day and your mind will grow strong.',
    'On 12 May 2024, 345 students typed 67 words per minute!',
    'Call me at 555-0199 before 9:30 or after 18:45, okay?',
    'The total was $1,250.75 (including 10% tax & fees).',
    'Email us at hello@keyquest.io or visit #typing-club.',
    'Use [brackets], {braces}, and <angles> wisely: a = b + c * 2;',
    'If (x > 10 && y < 5) { score += 100; }',
    'Is it "fast" or \'faster\'? Ask 3 friends; they will know!',
    'Ten little robots danced around 7 big blue boxes.'
  ];

  const SYMBOL_WORDS = ['#tag', '@home', '(ok)', 'x+y', '$50', '100%', 'a&b', '*star*', 'e-mail', 'top_10', 'a=b', '[1]', '{x}', '<tag>', 'why?', 'wow!', 'yes:', 'no;', '"hi"', "it's", '5^2', 'a/b', '~home', 'C:\\', '3.14', '1,000', '|x|', 'x-1', 'go!', '@me', 'f(x)', '#1'];

  const NAMES = ['Anna', 'Ben', 'Hanoi', 'Paris', 'London', 'Tokyo', 'Linh', 'Minh', 'Lan', 'Nam', 'Mai', 'Hoa', 'Bao', 'John', 'Kate', 'Lucy', 'Mark', 'Rome', 'Seoul', 'Sydney', 'Oslo', 'Cairo', 'Dubai', 'Vietnam', 'Monday', 'Friday', 'January', 'Quest', 'Dragon', 'Ninja', 'Galaxy'];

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

  // Build pseudo-words from allowed lowercase letters.
  function pseudo(letters, focus) {
    const len = 2 + ((Math.random() * 3) | 0);
    let w = '';
    for (let i = 0; i < len; i++) {
      w += Math.random() < 0.45 && focus.length ? pick(focus) : pick(letters);
    }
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

  TT.content = { WORDS, SENTENCES };
})();
