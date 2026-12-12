# Đồi Phiêu Lưu (Runner) Sprite Credits

All sprites, tiles, props, and parallax backgrounds under `assets/runner/` are derived from CC0 1.0 (Public Domain) pixel-art packs, packed into clean sprite sheets for crisp nearest-neighbor integer scaling.

## Upstream Collections

1. **Sunny Land 2D Pixel Art Pack** by Luis Zuno (@ansimuz)
   - **Source URL:** https://opengameart.org/content/sunny-land-2d-pixel-art-pack
   - **Direct Archive:** https://opengameart.org/sites/default/files/sunny-land-files.zip
   - **License:** **CC0 1.0 Universal (Public Domain Dedication)** — https://creativecommons.org/publicdomain/zero/1.0/

2. **Kenney Pixel Platformer** by Kenney
   - **Source URL:** https://kenney.nl/assets/pixel-platformer
   - **License:** **CC0 1.0 Universal (Public Domain Dedication)** — https://creativecommons.org/publicdomain/zero/1.0/

## File-by-File Provenance

| Asset File | Usage | Upstream Source File(s) | Modifications | License |
| --- | --- | --- | --- | --- |
| `fox.png` | Player — Fox Adventurer (run, jump, hurt) | Sunny Land: `sprites/player/run/player-run-1..6.png`, `player/jump/player-jump-1..2.png`, `player/hurt/player-hurt-1..2.png` | Packed into 10-frame 33×32 horizontal strip, bottom-aligned | CC0 1.0 |
| `critter_shell.png` | Critter (`shell`) — Hopping Frog | Sunny Land: `sprites/frog/idle/frog-idle-1.png`, `frog-idle-3.png`, `frog/jump/frog-jump-1..2.png` | Packed into 4-frame 35×32 horizontal strip, bottom-aligned | CC0 1.0 |
| `critter_slime.png` | Critter (`slime`) — Scurrying Opossum | Sunny Land: `sprites/opossum/opossum-1..6.png` | Packed into 6-frame 36×28 horizontal strip, bottom-aligned | CC0 1.0 |
| `critter_beetle.png` | Critter (`beetle`) — Spiked Red Walker | Kenney Pixel Platformer: `Tiles/Characters/tile_0015.png`, `tile_0016.png`, `tile_0017.png` | Packed into 3-frame 24×24 strip, outline harmonized to warm plum-charcoal | CC0 1.0 |
| `stomp_puff.png` | Stomp impact star puff | Sunny Land: `sprites/enemy-death/enemy-death-1..6.png` | Packed into 6-frame 40×41 horizontal strip | CC0 1.0 |
| `bg_sky.png` | Sky & pixel cumulus clouds layer | Sunny Land: `environment/layers/back.png` | Direct optimization, seamless horizontal tiling | CC0 1.0 |
| `bg_hills.png` | Midground leafy hills parallax layer | Sunny Land: `environment/layers/middle.png` | Cropped to 176×200 hill crest for ground alignment | CC0 1.0 |
| `bg_hills_far.png` | Distant misty hills parallax layer | Sunny Land: `environment/layers/middle.png` | Soft atmospheric sky-mint tint for far parallax depth | CC0 1.0 |
| `ground.png` | Seamless scrolling grass & earth tiles | Sunny Land: `environment/layers/tileset.png` | Composed 6×3 tile strip (96×48) of grass-top and pebbled soil tiles | CC0 1.0 |
| `tree.png` | Midground twisted leafy tree | Sunny Land: `environment/props/tree.png` | Tightly cropped to opaque bounds (105×93) | CC0 1.0 |
| `bush.png` | Midground leafy bush | Sunny Land: `environment/props/bush.png` | Tightly cropped to opaque bounds (46×28) | CC0 1.0 |
| `house.png` | Midground cozy cottage | Sunny Land: `environment/props/house.png` | Tightly cropped to opaque bounds (87×108) | CC0 1.0 |
| `decor.png` | Ground grass tufts, mushrooms, rocks, signposts | Sunny Land: `environment/layers/tileset.png` (grass tufts), `environment/props/shrooms.png`, `rock.png`, `sign.png` | Packed into 5-slot 26×22 horizontal strip | CC0 1.0 |
| `blocks.png` | Floating `?` mystery & brick blocks | Kenney Pixel Platformer: `Tiles/tile_0010.png`, `tile_0006.png` | Packed into 3-frame 18×18 strip (idle `?`, shimmer `?`, brick) | CC0 1.0 |
| `coin.png` | Spinning gold coins | Kenney Pixel Platformer: `Tiles/tile_0151.png`, `tile_0152.png` | Packed into 4-frame 18×18 spinning animation strip | CC0 1.0 |
