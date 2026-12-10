# Snake Arena

Live multiplayer snake for phones and desktop, built at Supabase Builder Day.

- **Realtime Presence** tracks players and elects a host
- **Realtime Broadcast** sends turns to the host and the game state to everyone
- **Database** stores the all-time leaderboard (`snake_scores`, protected by Row Level Security)

Rendering is three.js. No build step: serve the folder statically. Tests: `node test.mjs`.
