# Snake Arena 👑

Live multiplayer snake in 3D, built at Supabase Builder Day. Open the link, pick a name, and be the last noodle standing.

**Play:** https://snake-game-two-taupe-81.vercel.app/

## How to play

- Swipe anywhere (you can keep your finger down) or use the arrow keys / WASD.
- Six players per arena, with bots filling in when it's quiet.
- Rounds last up to 60 seconds. People who arrive mid-round join the next one.
- If the arena is full, you join the queue and practise against bots until a seat opens.
- Treats: 🍩 golden donut (+5), 🌶️ chilli (double speed), 👻 ghost (pass through snakes).
- Points: 1 per snack, 5 when a snake crashes into you, 10 for winning the round.

## Architecture

There is no custom game server. Vercel serves static files, the game runs in the players' browsers, and Supabase connects them.

```
        Vercel: static HTML + JavaScript
                      │
      ┌───────────────┴───────────────┐
  Host browser                   Other players
  runs the game                  draw the game
      │◄──── turns (Broadcast) ───────┤
      ├───── whole board (Broadcast) ►│
      │                               │
      └──────────── Supabase ─────────┘
            Presence: who's here, in what order
            Postgres: high scores
```

One player is the **host**. Every 120 ms it applies the latest turns, moves the snakes, checks food and crashes, and sends the whole board to the other players. Every screen draws it, sliding the snakes smoothly between ticks.

## How Supabase is used

### Realtime Presence: who's here
Everyone joins a lobby channel with their name and arrival time. All clients see the same list, so they agree on who has a seat, who is queueing and who hosts (the oldest player).

### Realtime Broadcast: the live game
Seated players share a second channel. Players send only their turns; the host sends back the board. Nothing here is stored. Queued players don't join this channel, so they add no game traffic.

If the host goes quiet for a couple of seconds, the next player takes over from the last board it received.

### Database: all-time leaderboard
A `snake_scores` table in Postgres. Row Level Security lets visitors read and add scores, but not change or delete them. The schema is in [`supabase/migrations`](supabase/migrations).

## Code

| File | Job |
|---|---|
| `game.js` | Rules: movement, crashes, treats, rounds, bots |
| `net.js` | Seats, queue, host handover, messages |
| `render.js`, `party.js`, `emoji.js` | 3D board and winner shows (three.js) |
| `main.js`, `swipe.js`, `share.js`, `words.js` | Screen, leaderboard, controls, invite QR code, silly lines |

`game.js` knows nothing about the network or the screen, so the same code runs the live arena and the bot practice.

## Trade-offs

- **Host in a browser:** quick to build with no server, but the host and each player's score are trusted, so cheating is possible.
- **Sending the whole board:** a missed message fixes itself on the next one and a new host has what it needs, at the cost of bigger messages.
- **Six seats:** keeps the board readable and the message rate within the Supabase free plan.

## Run it

No build step: serve the folder with any static server. Put your own project URL and publishable key in `config.js`, and apply the migration. Tests: `node test.mjs`.

## Versioned arenas

The classic game stays at `/`. Newer arenas live beside it, one folder per version, and do not change how `/` is played or how its Supabase realtime channels work.

```
versions/registry.json     which versions exist, and the route each one owns
versions/v1/               this version: client, rules, and its Colyseus room
server/                    process that hosts the rooms (Fly.io)
```

`/v1` is a first-person 3D arena. It plays solo in the browser, with the same rules and bot snakes as the classic game, so it is fully playable with no extra server. Set `VITE_COLYSEUS_URL` (or open `?server=wss://your-host`) to hand movement to the Colyseus room instead. That room ticks at 60Hz, applies input, and sends schema diffs. Leaderboards for v1 go in `v1_scores`, a new table; `snake_scores` is left alone.

### Add `/v2`

1. Copy `versions/v1` to `versions/v2` and give it its own rules, art, and room name.
2. In `versions/v2/vite.config.js`, set `base` to `/v2/` and `build.outDir` to `../../dist/v2`.
3. Add a row to `versions/registry.json` with `"route": "/v2"`. The root build checks that each registered route produced an `index.html`.
4. Add a rewrite in `vercel.json`: `{ "source": "/v2", "destination": "/v2/index.html" }`. Do not rewrite `/` or the classic files.
5. Register the new room in `server/src/index.js` with `game.define("v2", V2Room)`, then redeploy the server. Point the v2 client at it with its own `VITE_` URL.
6. If v2 needs scores of its own, add a new migration that creates a new table. Do not alter `snake_scores` or `v1_scores`.

### Run v1 locally

```bash
npm install
npm test
npm run dev:v1          # http://localhost:5173/v1/
npm run dev:server      # ws://localhost:2567  (optional; solo works without it)
npm run build           # dist/ is the classic site plus /v1
```

`?gl=1` forces the WebGL backend. `?fx=0` skips post-processing. `?server=` forces solo even if a live URL was baked in at build time.

### Deploy the Colyseus server (Fly.io)

The preview does not need this. Solo play is the default until `VITE_COLYSEUS_URL` is set on the Vercel project and the client is rebuilt.

1. Install the Fly CLI and log in: `curl -L https://fly.io/install.sh | sh` then `fly auth login`.
2. From the repo root, create the app if `snake-arena-v1` is free: `fly apps create snake-arena-v1`. If the name is taken, change `app` in `server/fly.toml`.
3. Deploy the image: `fly deploy . --config server/fly.toml --dockerfile server/Dockerfile`.
4. Check `https://<app>.fly.dev/health` returns `{ "ok": true }`. The process listens on `PORT` (Fly sets it; locally it defaults to 2567) and binds `0.0.0.0`.
5. On the Vercel project, set `VITE_COLYSEUS_URL` to `wss://<app>.fly.dev` for Preview and Production, then redeploy so Vite bakes it in. Players can also pass `?server=wss://<app>.fly.dev` without a rebuild.
6. Keep a single machine. Rooms live in memory; more machines need a shared Colyseus presence (Redis) or players will land in different arenas.

No server secret is required. The browser still uses the publishable Supabase key in `config.js` for `v1_scores`.

## Testing the queue

A private arena with a single seat, so two devices are enough:
https://snake-game-two-taupe-81.vercel.app/?room=test&seats=1
