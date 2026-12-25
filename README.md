# 128-isle-archipelago

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/ahhamuse/128-isle-archipelago/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/ahhamuse/128-isle-archipelago/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**128-Isle Archipelago: chart 128 islands, sail, climb and light all 12 beacons.**

An open-world sailing adventure in one static page. You are Wren the Chartkeeper,
and the twelve great beacons of the archipelago have gone dark. Walk, swim and
sail a seeded sea of **128 procedurally generated islands** — meadow, pinewood,
amberwood, dunes, frostfall, ember, glassmere and blossom — each named, each
chartable. Ten harbour towns offer cargo runs, rest and villagers; landmarks
(windmills, ruins, stone arches, great trees, tide shrines, watchtowers, falls)
reward detours; chests, tide relics and bonkable thorn sprites yield the star
shards that light the beacons. A compass, minimap, full chart and gold route
dots always show the way, and a day/night cycle turns beacon beams over dark
water while town windows warm.

- **Move / sail:** WASD or arrows (boat: W gathers way, A/D steer) · **Shift** sprint
- **E:** board/step ashore, light beacons, open chests, take and deliver cargo, rest
- **Space / click:** sword swing · **M:** chart of 128 islands · **H:** handbook · **N:** sound
- Seedable: `?seed=<number>` is a whole different sea; screenshots use `?shot=cover|sail|map|beacon`

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand-in check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` writes the
dossier; `node test.mjs` verifies the generated world headlessly (128 islands,
12 beacons, towns, docks, spawn on land, boat in deep water).

---

<sub>Entered on [make.fun](https://make.fun/?ref=bq6d6bxm&utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
