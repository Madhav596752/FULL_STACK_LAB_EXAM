import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { Captain } from '../models/Captain.js';
import { Ride } from '../models/Ride.js';
import { authenticateToken } from '../services/auth.service.js';
import { getHub } from '../services/virtualCaptains.service.js';
import * as liveStore from '../store/liveStore.js';
import { registerCaptainHandlers } from './captain.handlers.js';

const ONLINE_CAPTAIN_ROOM = 'captains:online';
let io;

async function initCaptainSocketState(socket, captain) {
  socket.data.captainId = captain.id;
  socket.data.captainStatus = captain.status;
  socket.data.hubId = captain.hubId;
  // Only approved captains connecting as simulator clients may supply live route coordinates.
  socket.data.isSimulated = Boolean(captain.approved && socket.handshake.auth?.simulated === true);

  const dbLocation =
    captain.location?.coordinates?.length === 2
      ? { lng: captain.location.coordinates[0], lat: captain.location.coordinates[1] }
      : null;
  const hubLocation = ['ONLINE', 'ON_TRIP'].includes(captain.status)
    ? getHub(captain.hubId)?.location
    : null;
  const initialLocation = socket.data.isSimulated
    ? dbLocation || hubLocation
    : hubLocation || dbLocation;
  if (initialLocation) liveStore.setLocation(captain.id, initialLocation);
  liveStore.setStatus(captain.id, captain.status);

  if (captain.currentRideId) {
    const ride = await Ride.findById(captain.currentRideId).select('riderId');
    if (ride) {
      liveStore.setRide(captain.id, { rideId: ride.id, riderId: ride.riderId.toString() });
      socket.data.rideId = ride.id;
    }
  }
}

async function authenticateSocket(socket, next) {
  try {
    socket.data.user = await authenticateToken(socket.handshake.auth?.token);

    if (socket.data.user.role === 'CAPTAIN') {
      const captain = await Captain.findOne({ userId: socket.data.user.id }).select(
        'approved status currentRideId location hubId',
      );
      if (captain) await initCaptainSocketState(socket, captain);
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function getIo() {
  return io;
}

export function getOnlineCaptainCount() {
  if (!io) return 0;
  const socketIds = io.sockets.adapter.rooms.get(ONLINE_CAPTAIN_ROOM) || [];
  const captainIds = [...socketIds]
    .map((socketId) => io.sockets.sockets.get(socketId)?.data.captainId)
    .filter(Boolean);
  return new Set(captainIds).size;
}

export function isCaptainSocketConnected(captainId) {
  if (!io) return false;
  const sockets = io.sockets.adapter.rooms.get(`captain:${captainId}`);
  return Boolean(sockets && sockets.size > 0);
}

export function broadcastOnlineCaptainCount() {
  if (!io) return 0;
  const count = getOnlineCaptainCount();
  io.emit('captains:count', { count });
  return count;
}

export function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: env.clientUrl } });
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.user.id}`);
    if (socket.data.user.role === 'ADMIN') socket.join('admins');
    if (socket.data.captainId) {
      socket.join(`captain:${socket.data.captainId}`);
      if (socket.data.captainStatus === 'ONLINE') socket.join(ONLINE_CAPTAIN_ROOM);
      if (socket.data.rideId) socket.join(`ride:${socket.data.rideId}`);
      registerCaptainHandlers(socket, io);
    }
    broadcastOnlineCaptainCount();
    socket.on('disconnect', broadcastOnlineCaptainCount);
  });

  return io;
}
