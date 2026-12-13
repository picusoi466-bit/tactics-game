# ⚜ Bannerfall — Ashes of the Ninth Ford

[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/picusoi466-bit/tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/picusoi466-bit/tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A turn-based tactics battle in the browser. Five heroes hold the west bank of
the Ninth Ford; across the river, the Warlord Malachar and his warband hold
the fort. Cross by the stone bridge or the southern ford, fight through
forest, mountain and road, and rout all six enemies before your banner falls.

![Cover](screenshots/1-cover.jpg)

## How to play

1. **Select a hero** — blue tiles show their movement range (terrain costs
   apply: forest 2, mountain 3, river impassable). Hover to preview the path,
   click a tile to move. You can also attack or use a skill without moving,
   and undo a move with **Esc** before acting.
2. **Attack** — red tiles are weapon range. Click an enemy to open the
   **combat forecast** (damage, hit %, crit %, counterattack, terrain bonus)
   before you commit. Archers strike at range 2–3, never adjacent; magic
   ignores terrain defence; defenders counterattack if you are in their range.
3. **Skills** — each hero has one, with cooldowns:
   - Knight **Shield Wall** — adjacent allies gain +3 DEF
   - Archer **Piercing Shot** — +4 damage, ignores terrain DEF
   - Mage **Emberfall** — 3×3 area fire within range 3
   - Cleric **Mend** — restore 12 HP to an ally
   - Lancer **Charge** — bonus damage, more after moving 3+ tiles
4. **End Turn** — the warband moves: brutes charge the bridge, bowfiends and
   hexers keep their range, everyone hunts your wounded. Forts heal 4 HP at
   the start of your turn. Win by routing all six enemies; your victory rank
   (S/A/B/C) rewards speed and survivors.

## Features

- 13×9 painted battlefield: river with bridge and ford, forests, mountains,
  roads and two forts, all affecting movement, defence and hit chance
- 5 hero classes vs 6 enemy types including a boss, each with distinct stats,
  ranges and skills
- Dijkstra movement with terrain costs and path preview, attack-range
  preview, and a full combat forecast before every strike
- Seeded, deterministic battles (`?seed=42` for a new one), hit/crit rolls,
  counterattacks, floating damage numbers and a battle log
- Enemy AI that plans each activation: takes kills, finishes the wounded,
  keeps ranged units at distance, prefers defensive terrain
- Turn-order strip, phase banners, unit cards, terrain readout, help overlay
- Generated WebAudio sound effects (no audio files), mute with **M**
- Fully offline: no external resources, system fonts only, one canvas

## Controls

| Input | Action |
| --- | --- |
| Mouse | Select hero, move, choose targets, buttons |
| Arrows / WASD | Move cursor |
| Enter / Space | Select / confirm tile |
| Tab | Next ready hero |
| 1 / 2 / 3 | Attack / Skill / Wait |
| E | End turn |
| Esc | Cancel / undo move |
| M | Mute |

## Run it

```sh
node serve.ts          # play at http://localhost:8080
node serve.ts --port 8901
```

Hand the entry in (copies `game/` and `screenshots/` to the output directory
and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are staged deterministically with `?shot=cover|battle|move|victory&seed=7`
(see `shots.json`).

## Layout

- `game/index.html`, `game/style.css` — page shell
- `game/src/config.js` — terrain, classes, map, squads
- `game/src/world.js` — rules: movement, combat maths, enemy AI
- `game/src/render.js` — all canvas painting (board, units, panels, screens)
- `game/src/main.js` — game flow, animation, combat sequences, enemy phase
- `game/src/input.js`, `game/src/audio.js`, `game/src/random.js`, `game/src/shots.js`
- `main.ts`, `serve.ts`, `vendor/makefun-game.ts` — entry hand-in and local server

## License

MIT — see [LICENSE](LICENSE).
