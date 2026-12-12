# KeyQuest icon pack contract

One cute, consistent, ORIGINAL icon set drawn as inline SVG strings. No external files, no fonts, no emoji.

## File format
```js
(function () {
  const TT = (window.TT = window.TT || {});
  TT.ICONS = TT.ICONS || {};
  Object.assign(TT.ICONS, {
    fox: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">…</svg>',
    // …
  });
})();
```

## Style rules (follow strictly — all three files must look like ONE pack)
- `viewBox="0 0 64 64"`, NO width/height attributes (CSS sizes them). Keep ~3px padding inside the box.
- Outline: `stroke="#3b2f2a"` `stroke-width="3"` `stroke-linecap="round"` `stroke-linejoin="round"` on the main shapes
  (set them on a wrapping `<g>`). Small details (eyes, blush, shine) may have no stroke.
- Flat fills only — NO gradients, filters, masks, `<defs>`, `id` attributes, `<text>`, or `<style>` (strings are inlined many times on one page).
- Palette (use only these + white `#fffdf7`):
  ink `#3b2f2a`, butter `#f8d26a`, peach `#f6b38e`, green `#9fd49a`, sky `#a3d5ec`, rose `#f4a6b0`,
  lilac `#c9b6e8`, mint `#9fdccb`, cream `#fde8d4`, red `#e5675f`, brown `#c98d5e`, grey `#d9cfc0`.
- Kawaii: chunky rounded shapes, slightly tilted/playful. Where it makes sense (animals, monsters, objects like
  balloon/rocket/planet) add a tiny face: two dot eyes (`#3b2f2a`, r≈2.2) + small smile + rose blush ovals (`#f4a6b0`, opacity .8).
  A small white shine highlight on round objects.
- Readable at 20px AND nice at 96px. Max ~2.5 KB per icon. Valid XML (quote attributes, self-close tags).
- Use single quotes for the JS string and double quotes inside the SVG.

## Verify
After writing, run `node --check <file>`, then a node one-liner that loads the file with `global.window=global`
and checks every value starts with `<svg` and ends with `</svg>` and contains no `id=`, `<defs`, `gradient`, `<text`.
Also render a preview: write `C:\Users\Admin\AppData\Local\Temp\claude\s\988480896608\scratchpad\icons-<file>.html`
that shows all icons at 96px and 24px on #fbf4e6 background, screenshot it with
`"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --window-size=1200,900 --screenshot=<png> file:///<html>`
and LOOK at the screenshot (Read tool), fix anything ugly/broken, repeat until good.
