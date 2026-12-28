# Snake Arena 👑

Continuous 60 Hz snake racing in a walled neon stadium. Play solo against bots, or share a room link and race friends through a Cloudflare Durable Object.

**Play:** https://snake-arena.miksimal.workers.dev/

## How to play

- Steer with `A`/`D` or `←`/`→`. On a phone, drag left/right or hold either side of the screen.
- `V` or the **View** button toggles first-person chase and the classic board overview.
- **Invite** opens a QR code and share link for the current room. **New room** makes a fresh share code.
- Snacks: 🍎 +1, 🍩 golden donut +5, 🌶️ chilli speed boost.
- Crash into a wall or snake and you respawn 2s later with a short shield, keeping your points. Most points when the 60s clock runs out wins.
- Crash into a wall or another snake and you burst into snacks. The living leader wears the crown.
- Open **Tuning** to dial camera feel. In solo mode you can also change turn speed, base speed, and chilli boost.

The page talks to the Worker on the same origin. Add `?solo=1` to force local solo-vs-bots. If the Worker is offline or unreachable, the page falls back to solo play. `?server=wss://...` still overrides the WebSocket URL.

## Architecture

`public/game.js` is a pure simulation: fixed `dt = 1/60`, continuous heading, trail-sampled bodies, circle collisions, and whisker-steering bots. The same module runs in the browser for solo play and inside `ArenaRoom` for multiplayer.

The `snake-arena` Worker serves the static frontend with Workers Static Assets and hosts the multiplayer Durable Object. `/health` and `/ws/:room` run on the Worker; every other matching file is served as a static asset.

The Worker ticks a room at 60 Hz only while a human is connected or still inside the 4-second reconnect grace window. Clients receive snapshots at 20 Hz, with pickup and crash events preserved between broadcasts.

| File | Job |
|---|---|
| `public/game.js` | Continuous rules: movement, steering, walls, treats, bots |
| `public/` | Static frontend served by Workers Static Assets |
| `public/_headers` | Sets `Content-Type` on static asset responses; not served as a public file |
| `worker/` | Cloudflare Worker + SQLite Durable Object rooms |
| `wrangler.toml` | Worker entry, static assets, Durable Object bindings, and Preview bindings |
| `public/net.js` | WebSocket client, reconnect, solo fallback helpers |
| `public/render.js`, `party.js`, `emoji.js` | 3D stadium, cameras, radar, winner shows |
| `public/main.js`, `swipe.js`, `audio.js` | Local or networked loop, steer pad, sound |

## Deploy

Cloudflare Workers Builds deploys `snake-arena` from this repo:

- Root directory: `/`
- Build command: none
- Deploy command: `npx wrangler deploy`

Root `wrangler.toml` points `main` at `worker/src/index.js` and serves `[assets]` from `public/`. Preview builds also run from the repo root, so they need that same root directory. Preview deployments use the `[previews]` Durable Object binding, serve the same static frontend, and connect to their own Preview Worker.

To deploy by hand: `npx wrangler login && npx wrangler deploy`.

## Run it

From the repo root:

```sh
npx wrangler dev
```

Then open the printed local URL. The page uses that origin for `/health` and `/ws/:room`. Tests: `node test.mjs`.
