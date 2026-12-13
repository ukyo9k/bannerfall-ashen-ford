# ⚑ Bannerfall: The Ashen Ford

![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)
![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ukyo9k/bannerfall-ashen-ford/rank.svg)
![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ukyo9k/bannerfall-ashen-ford/reward.svg)

A complete turn-based tactics game in the browser, built for the
[make.fun "best turn-based tactics game" bounty](https://make.fun/c/best-turn-based-tactics-game-20261213-1600).
Five heroes, three battles, one stolen banner — every sprite, tile, sound and
note of music is generated in code. No assets, no build step, no network.

![Sella sights a raider across the ford — movement range and combat forecast](screenshots/1-cover.jpg)

## The campaign

Warlord Kharvane's raiders burned the toll-house and hold the only bridge for
ten miles. Bram's banner still flies on the west bank: five spears against a
war-band. Fight through three chapters, each on its own 12×9 map with its own
mood — a green river ford at dawn, the ember-lit ruins of the Old Court at
dusk, and Kestrel Keep under first snow at night.

1. **Chapter I — The Ashen Ford.** Rout the raiding party and retake the bridge.
2. **Chapter II — Cinders of the Old Court.** Scatter the ash cult's rite.
3. **Chapter III — The Bannerfall.** Cross the frozen lake and defeat Warlord Kharvane himself.

Heroes gain EXP, level up, mend between chapters, and keep their growth for
the whole campaign. Win fast with everyone standing for an **S grade**.

## Your five heroes

| Hero | Class | Signature ability |
| --- | --- | --- |
| **Bram** | Banner Knight | **Bulwark** — +5 DEF and heal 6 |
| **Sella** | Ford Archer | **Longshot** — range 2–5, always hits, +4 damage |
| **Ivo** | Ember Mage | **Firestorm** — cross-shaped blast of fire magic |
| **Mira** | Dawn Cleric | **Mend** — heal an ally 14 HP and cure poison |
| **Fen** | Ash Rogue | **Venom Strike** — poison that ticks 4 HP a turn |

## How to play

- **Click a hero** (blue ring): blue tiles are where they can move (terrain
  costs apply — forests and hills are slow, rivers block, bridges cross).
- **Click a tile** to walk there (path preview follows your cursor), then
  choose **Attack / Ability / Wait**. Esc undoes the move.
- **Click a red-ringed foe** to strike without moving first.
- The **combat forecast** shows damage / hit / crit for both sides, including
  the counterattack and lethal warnings, before you commit.
- **Space** (or End Turn) hands over to the war-band, whose AI hunts wounded
  heroes and your healer, takes cover, refuses suicidal counters, and whose
  boss holds the gate until you come close.
- Terrain matters: pinewood, ruins and forts grant DEF and avoid; hills
  stretch a bowman's range; forts and villages heal; magic halves enemy DEF.

Keyboard: arrows/WASD move the cursor, Enter confirms, Tab cycles heroes,
1/2/3 pick menu actions, Esc cancels, H help, P pause, M mute. Mouse and
keyboard both work throughout.

## Run it

Static files only — serve `game/` with any HTTP server and open `index.html`:

```sh
cd game && python3 -m http.server 8000
# then visit http://localhost:8000
```

Hand-in (make.fun): `MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts` copies `game/`
and `screenshots/` to the output directory and writes `dossier.json` via the
vendored kit library in `vendor/makefun-game.ts`.

## Source layout

- `game/src/data.js` — terrain table, classes, heroes, the three chapter maps
- `game/src/engine.js` — Dijkstra movement, ranges, combat forecasts, enemy AI
- `game/src/art.js` — every terrain tile, unit figure and portrait, drawn in code
- `game/src/audio.js` — WebAudio-synthesised SFX and a modal music loop
- `game/src/main.js` — turn flow, input, animation, all canvas UI, staged
  screenshot scenes (`?shot=cover|title|combat|keep`) and a scripted
  self-test (`?test=1`)
- `main.ts` — the make.fun hand-in program

## License

MIT — see [LICENSE](LICENSE).
