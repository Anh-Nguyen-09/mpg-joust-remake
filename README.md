# Astraeum Skyriders (mpg-joust-remake)

**▶ Play now: https://anh-nguyen-09.github.io/mpg-joust-remake/**
(needs a keyboard; two players share one keyboard)

A small 2-player flying-lance arena game: zodiac riders on dragons clash above
the Astraeum tower, and **the rider whose lance is higher wins the clash**.
It is inspired by classic flying-joust arcade games, with original rules,
layout and art from the Astraeum Tower project.

Made by Anh Nguyen for SEIS 606 as a prototype for Scott Zastrow's
multiplayer game Engine.

## Play

From this folder, start a small web server and open the page:

```bash
python3 -m http.server 8791
```

Then open http://127.0.0.1:8791 in a browser.

| Player | Move | Flap |
| --- | --- | --- |
| P1 Aries (red dragon) | A / D | W or Space |
| P2 Leo (gold dragon) | ← / → | ↑ |

Press **1** for one rider or **2** for two riders. **P** pauses, **M** mutes,
and **R** restarts after game over.

## Rules

- **Co-op:** both players fight enemy riders together. Players can't hurt each
  other, they just bounce apart.
- **Clashes:** when riders touch, the higher one wins. If they're at about the
  same height, both bounce back.
- **Enemies:** violet (500 points), icy blue (750) and dark (1000). They come
  out of the glowing rune portals, and stronger, faster ones show up in later
  waves.
- **Crystals:** a beaten enemy drops a crystal worth 250 points (+250 if you
  catch it in the air). It fades after about 10 seconds.
- **Lives:** 3 each. After being knocked off you come back in 3 seconds, with
  a short blinking shield.
- **Waves:** endless, with the enemy count capped at 9. Clearing a wave gives
  each remaining player +1000. The game ends when every player is out.

You can change the numbers in the `T` (tuning) and `TIERS` tables at the top
of `src/game.js`.

## Files

- `index.html`: the page.
- `src/game.js`: the whole game (plain JavaScript, no build step).
- `assets/`: sprites made by `tools/build_sprites.py` from the original
  Astraeum art.
- `CREDITS.md`: who made the art.

## Status and Engine notes

This is a **standalone browser prototype**, not an Engine/Studio package. It
runs only on one computer with a shared keyboard, and it can't be uploaded to
the Engine site. Studio and the Engine currently support top-down walking
games only (no gravity, flying or jumping), so moving this into the Engine
needs a new Engine game module. That part is Scott's.
