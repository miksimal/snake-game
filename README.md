# Snake Arena 👑

Continuous 60 Hz snake racing in a walled neon stadium. Play solo against bots, or share a room link and race friends through a Cloudflare Durable Object.

**Play:** https://snake-arena.miksimal.workers.dev/

## How to play

- Steer with `A`/`D` or `←`/`→`. On a phone, drag left/right or hold either side of the screen.
- `V` or the **View** button toggles first-person chase and the classic board overview.
- **Invite** opens a QR code and share link for the current room. **New room** makes a fresh share code.
- Treats: 🍩 golden donut (+5), 🌶️ chilli (speed boost), 👻 ghost (phase through snakes). Regular snacks are +1.
- Crash into a wall or another snake and you burst into snacks. The living leader wears the crown.
- Open **Tuning** to dial camera feel. In solo mode you can also change turn speed, base speed, and chilli boost.

The page talks to the Worker on the same origin. Add `?solo=1` to force local solo-vs-bots. If the Worker is offline or unreachable, the page falls back to solo play. `?server=wss://...` still overrides the WebSocket URL.

## Architecture

`game.js` is a pure simulation: fixed `dt = 1/60`, continuous heading, trail-sampled bodies, circle collisions, and whisker-steering bots. The same module runs in the browser for solo play and inside `ArenaRoom` for multiplayer.

The `snake-arena` Worker serves the static frontend with Workers Static Assets and hosts the multiplayer Durable Object. `/health` and `/ws/:room` run on the Worker; every other matching file is served as a static asset.

The Worker ticks a room at 60 Hz only while a human is connected or still inside the 4-second reconnect grace window. Clients receive snapshots at 20 Hz, with pickup and crash events preserved between broadcasts.

| File | Job |
|---|---|
| `game.js` | Continuous rules: movement, steering, walls, treats, bots |
| `worker/` | Cloudflare Worker + SQLite Durable Object rooms |
| `.assetsignore` | Keeps Worker source, tests, and docs out of the public asset upload |
| `net.js` | WebSocket client, reconnect, solo fallback helpers |
| `render.js`, `party.js`, `emoji.js` | 3D stadium, cameras, radar, winner shows |
| `main.js`, `swipe.js`, `audio.js` | Local or networked loop, steer pad, sound |

## Deploy

Cloudflare Workers Builds deploys `snake-arena` from this repo:

- Root directory: `/worker`
- Build command: none
- Deploy command: `npx wrangler deploy`

`worker/wrangler.toml` points `[assets]` at the repo root (`directory = ".."`), so the existing Builds settings keep working. Preview deployments use the `[previews]` Durable Object binding, serve the same static frontend, and connect to their own Preview Worker.

To deploy by hand: `cd worker && npx wrangler login && npx wrangler deploy`.

## Run it

From `worker/`:

```sh
npx wrangler dev
```

Then open the printed local URL. The page uses that origin for `/health` and `/ws/:room`. Tests: `node test.mjs`.
