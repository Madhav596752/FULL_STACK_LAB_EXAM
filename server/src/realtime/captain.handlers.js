import { Captain } from '../models/Captain.js';
import { locationSchema } from '../validators/captain.validator.js';
import { toGeoPoint } from '../utils/geo.js';
import * as liveStore from '../store/liveStore.js';

const MIN_GAP_BETWEEN_PINGS_MS = 1000; // rate limit: at most 1 location event per second
const MONGO_SYNC_EVERY_MS = 20000; // MongoDB gets a position copy only every ~20 s

// Copy the latest in-memory position to MongoDB, but only if the last copy is old enough.
function syncToMongoIfDue(captainId) {
  const entry = liveStore.get(captainId);
  if (Date.now() - (entry.dbSyncedAt || 0) < MONGO_SYNC_EVERY_MS) return;

  liveStore.markSynced(captainId);
  Captain.updateOne(
    { _id: captainId },
    { location: toGeoPoint(entry), lastSeenAt: new Date() },
  ).catch((error) => console.error('Location sync failed', error.message));
}

export function registerCaptainHandlers(socket) {
  let lastPingAt = 0;

  socket.on('captain:location', (payload) => {
    // captainId comes from the verified login, never from the payload,
    // so a captain can only ever move their own marker.
    const { captainId } = socket.data;
    if (!captainId) return;

    const now = Date.now();
    if (now - lastPingAt < MIN_GAP_BETWEEN_PINGS_MS) return;
    lastPingAt = now;

    const parsed = locationSchema.safeParse(payload);
    if (!parsed.success) return; // ignore invalid coordinates

    // Only captains who are ONLINE or ON_TRIP may report a position.
    const entry = liveStore.get(captainId);
    if (!entry || !['ONLINE', 'ON_TRIP'].includes(entry.status)) return;

    liveStore.setLocation(captainId, {
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      heading: parsed.data.heading ?? 0,
      speed: parsed.data.speed ?? 0,
    });
    syncToMongoIfDue(captainId);
  });
}
