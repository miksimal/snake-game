# Snake Arena 👑

Continuous 60 Hz snake racing in a walled neon stadium. Play solo against bots, or share a room link and race friends through a Cloudflare Durable Object.

**Play:** https://snake-arena.miksimal.workers.dev/

## How to play

- **Chase:** Turn left or right with `A`/`D` or `←`/`→`. On touch, hold either side or drag horizontally.
- **Board:** Aim with WASD, the arrow keys, or a drag in any direction. This is the default on touch devices unless you've saved a view. Switch views with `V` or **View**.
- **Invite** opens the current room's share link and a QR code (when the CDN is reachable). **New room** opens a random `?room=` code; the default room is `main`. Both links drop `?solo=1`.
- **Snacks:** 🍎 +1, 🍩 golden donut +5, 🌶️ chilli +1 and about 4 seconds of speed boost. Eating makes you longer. At 15 seconds left, the Golden Rush beacon marks where a +10 Crown Donut drops after a 3-second countdown.
- **Crashes:** Hit a wall or a snake (including your own body) and you burst into snacks. If you hit another snake's body, it gets +5, or +10 if you wear the crown. You respawn after 2 seconds with a brief shield against body collisions and keep your points.
- **Winning:** The score leader wears the crown, even while out. Most points when the 60-second clock ends wins; if nobody scores, there's no winner.
- **Tuning** adjusts the chase camera. In solo mode you can also change turn speed, base speed, and chilli boost.

Multiplayer rooms seat up to 6 humans; extras queue. A disconnect holds your seat and current-round score for 20 seconds while the client tries to reconnect. Reloading in the same tab can also reclaim your seat.

Use `?solo=1` to force solo against bots. A new session starts in solo and displays “room unavailable” if the Worker fails both health checks. Once the client starts connecting to a room, it keeps retrying rather than switching to solo.

`?server=<url>` overrides the same-origin Worker base URL for `/health` and `/ws/:room`; `?solo=1` takes precedence. The Worker accepts browser requests from its own origin or HTTP `localhost` and `127.0.0.1`.

## Run it

Wrangler requires Node.js ≥22.19.0. From the repo root:

```sh
npm ci && npm run dev
```

Open the printed URL. No environment variables or Supabase setup are needed. The browser loads Three.js from jsDelivr, even in solo mode.

Tests: `node test.mjs` (no npm install needed).

## Architecture

- `public/game.js`: shared 60 Hz simulation for browser solo and the multiplayer `ArenaRoom`.
- `public/`: frontend served by the `snake-arena` Worker through Workers Static Assets.
- `worker/src/index.js` and `worker/src/arena.js`: route `/health` and `/ws/:room` and run SQLite-backed Durable Object rooms.
- `worker/room.js`: seats, reconnects, and room state. Rooms tick at 60 Hz while a human is connected or in the reconnect window and send snapshots at 20 Hz, batching events between broadcasts.
- `wrangler.toml`: Worker entry, static assets, and Durable Object bindings.

## Deploy

Cloudflare Workers Builds: root directory `/`, no build command, deploy command `npx wrangler deploy`. Previews use the same root and the `[previews]` Durable Object binding; the frontend connects to its own Preview Worker.

Manual deploy after installing dependencies: `npx wrangler login && npm run deploy`.
