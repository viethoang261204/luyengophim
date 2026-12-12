# KeyQuest — Mini-game API contract

Plain browser JS, no build step, no modules, no external libraries, no image files.
Everything is drawn procedurally on a 2D canvas. Each game is ONE file: `js/games/<id>.js`,
loaded with a classic `<script>` tag AFTER `js/engine.js`. Wrap the file in an IIFE.

## Registering

```js
(function () {
  TT.registerGame({
    id: 'runner',            // must equal file name
    name: 'Đồi Chạy Bộ',      // Vietnamese display name
    icon: '🏃',               // emoji
    desc: 'Gõ chữ trên quái vật để nhảy lên đầu chúng', // short Vietnamese description
    create(api) {
      // set up state here
      return {
        onKey(ch) {},   // ch = one printable character exactly as typed ('a', 'A', ';', ' ', '7'...)
                        // Backspace / Escape / Shift etc. are NOT sent. Escape = pause, handled by engine.
        update(dt) {},  // dt in seconds, already clamped to <= 0.05. Not called while paused/finished.
        render(g) {},   // g = CanvasRenderingContext2D. Logical coordinate space is api.W x api.H
                        // (960 x 540). Engine already scaled for devicePixelRatio and cleared the canvas.
                        // Draw the full background yourself every frame.
        destroy() {}    // optional
      };
    }
  });
})();
```

## The `api` object

| member | meaning |
|---|---|
| `api.W`, `api.H` | 960, 540 |
| `api.level` | `{ id, world, title, mode, goal, speed, lives, targetWpm }`. `goal` = how many tokens (or passage chars for passage games) to finish. `speed` = difficulty 0..1 (scale enemy speed / spawn rate with it: 0 = very slow & gentle for absolute beginners, 1 = intense). `lives` = starting hearts (engine owns them). |
| `api.nextToken()` | returns next string to type. 1 char in early levels, a word (no spaces) later, may contain capitals, digits, symbols. Never contains spaces. Length 1..~14. |
| `api.passage(n)` | returns a sentence/paragraph string of about `n` chars (contains spaces, ends without trailing space). For racing / boss games. |
| `api.hit()` | call on EVERY correct keystroke (engine counts stats + plays click). |
| `api.miss()` | call on EVERY wrong keystroke (engine counts error + plays buzz). Do not call for keys that are simply ignored (e.g. space in a word game). |
| `api.setTarget(ch)` | tell engine which character the player should press next (highlights on-screen keyboard + finger guide). Pass `null` if no specific target (e.g. several enemies, none locked). Update it whenever it changes. |
| `api.progress(done, total)` | update HUD progress bar. |
| `api.damage()` | player loses one heart. Engine ends the level as failed automatically when hearts reach 0. Returns remaining hearts. |
| `api.complete()` | level cleared → engine shows results. Call exactly once. |
| `api.sfx(name)` | `'jump' 'pop' 'explode' 'laser' 'coin' 'hurt' 'whoosh' 'splash' 'powerup' 'boss'` |
| `api.fx.burst(x, y, color, n=16)` | particle explosion (engine-drawn on top of your render) |
| `api.fx.text(x, y, str, color)` | floating score text that rises & fades |
| `api.fx.shake(px)` | screen shake |
| `api.fx.flash(color)` | short full-screen flash |
| `api.drawToken(g, text, x, y, opts)` | draws a word-label pill centered at x,y with the already-typed prefix highlighted. `opts = { typed: 0, size: 26, bg: 'rgba(15,23,42,.85)', fg: '#fff', done: '#facc15', active: false }`. Returns `{w, h}`. Use it for labels on enemies so all games look consistent. |
| `api.font(px, weight=700)` | returns a canvas font string using the game font |
| `api.mono(px, weight=700)` | monospace font string (for long passages) |
| `api.rand(a, b)` | random float in [a,b) |
| `api.pick(arr)` | random element |
| `api.time` | seconds since level start (getter) |

## Typing conventions (important — consistent across games)

* Matching is exact & case-sensitive.
* Multi-target games (several enemies on screen): if no target is locked, the typed char locks onto the
  enemy whose token starts with it (prefer the one closest to danger) → `api.hit()`. If none matches →
  `api.miss()`. While locked, the next char must equal the next char of the locked token, else `api.miss()`
  (keep the lock). When a token is completed: destroy enemy, fx, `api.progress(...)`, unlock.
  Always call `api.setTarget(...)` with the next needed char of the locked token, or with the first char
  of the most dangerous enemy if none is locked.
* Space in word games: ignore silently.
* Win when `goal` tokens are cleared. Enemies reaching the player/base → `api.damage()` and remove them
  (count them as cleared?  NO — respawn something new instead so the goal is still reachable).
* Do not spawn more total enemies than needed; keep a queue so exactly `goal` tokens must be cleared.
* Early levels (speed < 0.2) must be VERY forgiving: slow, one target at a time. Level 1 is a person who
  has never touched a keyboard.
* Make it juicy: parallax backgrounds, idle animations, squash & stretch, particles, screen shake on hits,
  gradients, glow. Characters must be ORIGINAL (no Mario / Nintendo / any existing IP look-alikes).
* Do not use `localStorage`, DOM, or global keyboard listeners — the engine handles all of that.
* Performance: keep arrays small, no per-frame allocation of huge objects; 60fps on a laptop.
* Everything self-contained in the file; you may define helper functions inside the IIFE.
