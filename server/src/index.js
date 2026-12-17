import { Server, WebSocketTransport } from 'colyseus';
import { ArenaRoom } from '../../versions/v1/room/ArenaRoom.js';

const port = Number(process.env.PORT || 2567);
const host = process.env.HOST || '0.0.0.0';

const transport = new WebSocketTransport();
const game = new Server({
  transport,
  greet: true,
  express: (app) => {
    app.get('/health', (_req, res) => {
      res.status(200).json({ ok: true, service: 'snake-v1' });
    });
  },
});

// Future versions: define another room here and add a row to versions/registry.json.
game.define('v1', ArenaRoom).filterBy(['room']);

await game.listen(port, host);
console.log(`snake v1 colyseus listening on ${host}:${port}`);
