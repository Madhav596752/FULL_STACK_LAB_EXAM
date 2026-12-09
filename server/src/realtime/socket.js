import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { Captain } from '../models/Captain.js';
import { authenticateToken } from '../services/auth.service.js';
import * as liveStore from '../store/liveStore.js';
import { registerCaptainHandlers } from './captain.handlers.js';

// Runs once per connection: checks the JWT sent in the handshake.
async function authenticateSocket(socket, next) {
  try {
    socket.data.user = await authenticateToken(socket.handshake.auth?.token);

    if (socket.data.user.role === 'CAPTAIN') {
      const captain = await Captain.findOne({ userId: socket.data.user.id }).select('status');
      socket.data.captainId = captain?.id;
      // After a server restart the in-memory store is empty, so restore the status of a captain
      // who was already ONLINE and has just reconnected.
      if (captain && captain.status !== 'OFFLINE') liveStore.setStatus(captain.id, captain.status);
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function initSocket(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.clientUrl } });
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.user.id}`); // private room, used for offers and ride updates later
    if (socket.data.user.role === 'CAPTAIN') registerCaptainHandlers(socket);
  });

  return io;
}
