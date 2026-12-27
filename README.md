# Snake Arena 👑

Continuous 60 Hz snake racing in a walled neon stadium. Play solo against bots, or share a room link and race friends through a Cloudflare Durable Object.

**Previous live build:** https://snake-game-two-taupe-81.vercel.app/

## How to play

- Steer with `A`/`D` or `←`/`→`. On a phone, drag left/right or hold either side of the screen.
- `V` or the **View** button toggles first-person chase and the classic board overview.
- **Invite** opens a QR code and share link for the current room. **New room** makes a fresh share code.
- Treats: 🍩 golden donut (+5), 🌶️ chilli (speed boost), 👻 ghost (phase through snakes). Regular snacks are +1.
- Crash into a wall or another snake and you burst into snacks. The living leader wears the crown.
- Open **Tuning** to dial camera feel. In solo mode you can also change turn speed, base speed, and chilli boost.

The default Worker is `wss://snake-arena.miksimal.workers.dev`. Add `?solo=1` to force local solo-vs-bots. If the Worker is offline or unreachable, the page falls back to solo play.

## Architecture

`game.js` is a pure simulation: fixed `dt = 1/60`, continuous heading, trail-sampled bodies, circle collisions, and whisker-steering bots. The same module runs in the browser for solo play and inside `ArenaRoom` for multiplayer.

The Worker ticks a room at 60 Hz only while a human is connected or still inside the 4-second reconnect grace window. Clients receive snapshots at 20 Hz, with pickup and crash events preserved between broadcasts.

| File | Job |
|---|---|
| `game.js` | Continuous rules: movement, steering, walls, treats, bots |
| `worker/` | Cloudflare Worker + SQLite Durable Object rooms |
| `net.js` | WebSocket client, reconnect, solo fallback helpers |
| `render.js`, `party.js`, `emoji.js` | 3D stadium, cameras, radar, winner shows |
| `main.js`, `swipe.js`, `audio.js` | Local or networked loop, steer pad, sound |

## Deploy multiplayer

1. `cd worker && npx wrangler login && npx wrangler deploy`
2. Copy the `wss://…workers.dev` URL into `MULTIPLAYER_URL` in `config.js` (already set for the live Worker)
3. Redeploy the static site, then share `?room=friday` links

You can also test a Worker without editing config: `?server=wss://…workers.dev&room=friday`.

## Run it

No build step: serve the folder with any static server. Tests: `node test.mjs`.
