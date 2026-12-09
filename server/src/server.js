import http from 'http';
import app from './app.js';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { initSocket } from './realtime/socket.js';

await connectDb();

// Express and Socket.io share one HTTP server (one port).
const server = http.createServer(app);
initSocket(server);

server.listen(env.port, () => {
  console.log(`Server running on http://localhost:${env.port}`);
});
