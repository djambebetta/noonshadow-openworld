# NOONSHADOW

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/djambebetta/noonshadow-openworld/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/djambebetta/noonshadow-openworld/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

NOONSHADOW is an original 3D open-world game set in a sunlit terracotta-and-salt canyon basin, built on three.js. At its centre stands a colossal Great Sundial whose shadow sweeps across the canyon as the sun moves. Where that shadow falls, boiling glass-sand chasms freeze into shadow-bridges and sealed Shadow-Shrines open; sunlit mesas carry wind thermals that boost your Sand-Skiff.

Your task is to bring five beams to the Great Sundial before dusk. Drive the Sand-Skiff across six biomes, step off on foot to climb to Sun-Mirror pylons and turn them, open Shadow-Shrines while the shadow covers them, and find cairn shortcuts. Each leg offers a route choice, such as the timed Shadow Cut across a frozen chasm or the slower, safer Ridge Detour, and the route card shows the real time and Noonlight each one costs or brings.

Noonlight is the sunlight stored in your sail. Sun fills it, shade drains it, boosting burns it, and aligning a mirror spends 50. Each of the four mirrors outside the ring fuses a lasting Sunroad across the chasm beneath its beam, so every mirror you light changes the rides after it. The day ends on a Journey Report with your own route drawn on the map.

There are three ways to travel: on foot, by Sand-Skiff, and on the Sailwing. Over a sunlit thermal, 40 Noonlight swings the sail flat into a wing and the whole skiff flies a short hop of about 135 metres. Half of the ten thermals can reach across a chasm, and the route card prices that ride as a Sky Lift. A glide with nowhere safe to land sets you back on its thermal.

## Controls

- `WASD` / Arrow keys: drive or walk, steer
- `Shift`: boost
- `Space`: drift (skiff) / interact
- `E`: step off the skiff or board it, turn a Sun-Mirror
- `F`: fly the Sailwing from a thermal (`A` / `D` to bank)
- Mouse drag: look around
- `M`: open / close the World Atlas
- `1` / `2` / `3`: choose a route
- `R`: recover to solid ground (or restart after the ending)
- `N`: mute / unmute

## Run locally

Requires Node.js 22 or later. No npm dependencies and no network requests: every asset is generated in the browser.

```sh
node serve.ts
# open http://localhost:8080  (?shot=cover, ?shot=flight, ?shot=atlas, ?shot=dusk stage the screenshot scenes)
```

Build the dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Screenshots

`screenshots/` holds four shots of the game: the cover (driving the Sand-Skiff toward the Great Sundial and the Viaduct Arch), the Sailwing in flight over the Salt Flats, the World Atlas, and the Journey Report at dusk.

## License

MIT. See [LICENSE](LICENSE).
