# Snake Arena 👑

Live multiplayer snake in 3D, built with Angular v22, three.js and Supabase Realtime. Open the link, pick a name, and be the last noodle standing.

**Play:** https://snake-game-two-taupe-81.vercel.app/

## Run it

```sh
npm install
npm start
```

Then open http://localhost:4200/ — add `?room=test&seats=1` for a private arena that makes the queue easy to test.

Useful checks:

```sh
npm test        # Vitest unit tests
npm run build   # production build
```

## How to play

- Swipe anywhere (you can keep your finger down) or use the arrow keys / WASD.
- Six players per arena, with bots filling in when it is quiet.
- Rounds last up to 60 seconds. People who arrive mid-round join the next one.
- If the arena is full, you join the queue and practise against bots until a seat opens.
- Treats: 🍩 golden donut (+5), 🌶️ chilli (double speed), 👻 ghost (pass through snakes).
- Points: 1 per snack, 5 when a snake crashes into you, 10 for winning the round.

## Architecture

There is no custom game server. The game runs in the players' browsers, and Supabase connects them. One player is the **host**. Every 120 ms it applies the latest turns, moves the snakes, checks food and crashes, and sends the whole board to the other players. Every screen draws it, sliding the snakes smoothly between ticks.

```
        Static Angular build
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

- **Realtime Presence** tracks who is in the lobby, in arrival order. All clients agree on seats, queue position and host.
- **Realtime Broadcast** carries player turns to the host and the authoritative board state back to seated players. None of this traffic is stored.
- **Postgres** stores the all-time `snake_scores` leaderboard. Row Level Security lets visitors read and add scores, but not change or delete them. The schema is in [`supabase/migrations`](supabase/migrations).

## Learning Angular from this code

This repository is intentionally small enough to read end-to-end, but it uses current Angular v22 idioms throughout: standalone components, zoneless change detection, signals, computed state, Signal Forms, `resource()`, signal inputs/outputs, modern template control flow, `afterRenderEffect`, lazy-loaded imperative rendering and Vitest.

Start with [`ANGULAR.md`](ANGULAR.md). It walks through the migration file-by-file, explains the important concepts in the order you will encounter them, and suggests small exercises for changing the app yourself.

## Code map

| Path                                  | Job                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------ |
| `src/app/core/game.ts`                | Pure rules: movement, crashes, treats, rounds, bots                      |
| `src/app/core/arena.ts`               | Framework-independent seats, queue, host handover and Supabase messages  |
| `src/app/core/arena.service.ts`       | Angular service exposing the arena as signals                            |
| `src/app/core/leaderboard.service.ts` | All-time leaderboard reads/writes with `resource()`                      |
| `src/app/app.*`                       | Application shell, status, name form and scoreboard data                 |
| `src/app/board/*`                     | Canvas component plus the lazy-loaded three.js renderer and winner shows |
| `src/app/invite/*`                    | Invite button, QR code, share/copy dialog                                |
| `src/app/scoreboard/*`                | Reusable presentational score list                                       |
| `src/app/core/*.spec.ts`              | Vitest coverage for the framework-independent rules                      |
