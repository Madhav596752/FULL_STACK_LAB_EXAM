import { Captain } from '../models/Captain.js';
import { toGeoPoint } from '../utils/geo.js';
import * as liveStore from '../store/liveStore.js';
import { getHub } from '../services/virtualCaptains.service.js';

const MIN_GAP_BETWEEN_PINGS_MS = 1000; // rate limit: at most 1 location event per second
const MONGO_SYNC_EVERY_MS = 20000; // MongoDB gets a position copy only every ~20 s

// Copy the server-selected hub position to MongoDB only when a sync is due.
function syncToMongoIfDue(captainId) {
  const entry = liveStore.get(captainId);
  if (Date.now() - (entry.dbSyncedAt || 0) < MONGO_SYNC_EVERY_MS) return;

  liveStore.markSynced(captainId);
  Captain.updateOne(
    { _id: captainId },
    { location: toGeoPoint(entry), lastSeenAt: new Date() },
  ).catch((error) => console.error('Location sync failed', error.message));
}

export function registerCaptainHandlers(socket, io) {
  let lastPingAt = 0;

  socket.on('captain:location', () => {
    const { captainId, hubId } = socket.data;
    if (!captainId) return;

    const now = Date.now();
    if (now - lastPingAt < MIN_GAP_BETWEEN_PINGS_MS) return;
    lastPingAt = now;

    const entry = liveStore.get(captainId);
    const hub = getHub(hubId);
    if (!entry || !['ONLINE', 'ON_TRIP'].includes(entry.status) || !hub) return;

    // Virtual captains stay at their chosen hub; ignore client GPS coordinates.
    liveStore.setLocation(captainId, hub.location);
    syncToMongoIfDue(captainId);
    io.to('admins').emit('admin:live', {
      captainId,
      ...hub.location,
      status: entry.status,
      rideId: entry.rideId || null,
    });

    if (entry.status === 'ON_TRIP' && entry.rideId && entry.riderId) {
      io.to(`user:${entry.riderId}`).emit('ride:location', {
        rideId: entry.rideId,
        ...hub.location,
      });
    }
  });
}
