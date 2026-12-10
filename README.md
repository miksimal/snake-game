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

## Testing the queue

A private arena with a single seat, so two devices are enough:
https://snake-game-two-taupe-81.vercel.app/?room=test&seats=1
