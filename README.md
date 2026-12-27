# Snake Arena 👑

Solo-vs-bots racing prototype: continuous 60 Hz snake physics in a walled neon stadium, drawn in 3D with a first-person chase camera.

**Previous live build:** https://snake-game-two-taupe-81.vercel.app/

## How to play

- Steer with `A`/`D` or `←`/`→`. On a phone, drag left/right or hold either side of the screen.
- `V` or the **View** button toggles first-person chase and the classic board overview.
- Treats: 🍩 golden donut (+5), 🌶️ chilli (speed boost), 👻 ghost (phase through snakes). Regular snacks are +1.
- Crash into a wall or another snake and you burst into snacks. The living leader wears the crown.
- Open **Tuning** to dial turn speed, base speed, chilli multiplier, and camera height/distance/bank.

This branch jumps straight into a local solo-vs-bots arena. No Supabase keys are required to playtest.

## Architecture

`game.js` is a pure simulation: fixed `dt = 1/60`, continuous heading, trail-sampled bodies, circle collisions, and whisker-steering bots. It has no browser or network APIs, so the same module can later run in a Cloudflare Durable Object.

`main.js` runs the 60 Hz tick locally. `render.js` draws with Three.js on `requestAnimationFrame`, independent of the simulation clock.

| File | Job |
|---|---|
| `game.js` | Continuous rules: movement, steering, walls, treats, bots |
| `render.js`, `party.js`, `emoji.js` | 3D stadium, cameras, radar, winner shows |
| `main.js`, `swipe.js`, `audio.js` | Local loop, steer pad, procedural sound |
| `net.js` | Parked multiplayer adapter for a later server-hosted layer |

## Run it

No build step: serve the folder with any static server. Tests: `node test.mjs`.
