# Snake Arena

Last-snake-standing rounds: 3 second countdown, 60 second limit, late joiners enter the next round. Treats: 🍩 +5, 🌶️ speed, 👻 pass through snakes. Three winner shows take turns.

Live multiplayer snake for phones and desktop, built at Supabase Builder Day.

- **Realtime Presence** tracks players, seats the first six, queues the rest and elects a host
- **Realtime Broadcast** sends turns to the host and the game state to everyone
- **Database** stores the all-time leaderboard (`snake_scores`, protected by Row Level Security)

Rendering is three.js. No build step: serve the folder statically. Tests: `node test.mjs`.
