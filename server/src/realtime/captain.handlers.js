import { isValidObjectId } from 'mongoose';
import { Captain } from '../models/Captain.js';
import { httpError } from '../utils/httpError.js';
import { toGeoPoint } from '../utils/geo.js';
import { locationSchema } from '../validators/captain.validator.js';
import * as liveStore from '../store/liveStore.js';
import { getHub } from '../services/virtualCaptains.service.js';
import { acceptOffer, declineOffer } from '../services/dispatch.service.js';

const MIN_GAP_BETWEEN_PINGS_MS = 1000; // rate limit: at most 1 location event per second
const MONGO_SYNC_EVERY_MS = 20000; // MongoDB gets a position copy only every ~20 s
const HEARTBEAT_MS = 10000; // must stay well under liveStore's 30 s staleness limit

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

// Run an offer action and answer through the socket ack. Errors become { ok: false, code }
// instead of crashing the handler, mirroring the REST error shape.
async function answerOffer(action, socket, payload, ack) {
  try {
    if (!isValidObjectId(payload?.rideId)) throw httpError(400, 'BAD_RIDE_ID', 'Invalid rideId');
    const data = await action(socket.data.user.id, payload.rideId);
    if (typeof ack === 'function') ack({ ok: true, data });
  } catch (error) {
    if (typeof ack === 'function') {
      ack({ ok: false, code: error.code || 'ERROR', message: error.message });
    }
  }
}

// Approved simulated captains send moving route coordinates; UI captains stay pinned to their hub.
function resolveCaptainLocation(socket, payload) {
  if (socket.data.isSimulated) {
    const parsed = locationSchema.safeParse(payload);
    if (parsed.success) return parsed.data;
  }
  return getHub(socket.data.hubId)?.location || null;
}

export function registerCaptainHandlers(socket, io) {
  let lastPingAt = 0;

  // Virtual captains never send GPS, so without this their liveStore entry would go stale
  // after 30 s and dispatch would skip every one of them. The hub point is the truth anyway.
  const heartbeat = setInterval(() => {
    const { captainId, hubId, isSimulated } = socket.data;
    const entry = liveStore.get(captainId);
    const hub = getHub(hubId);
    // Simulated captains stream coordinates every 3 s; only refresh hub position for UI captains.
    if (!isSimulated && entry && hub && ['ONLINE', 'ON_TRIP'].includes(entry.status)) {
      liveStore.setLocation(captainId, hub.location);
    }
  }, HEARTBEAT_MS);
  socket.on('disconnect', () => clearInterval(heartbeat));

  socket.on('offer:accept', (payload, ack) => answerOffer(acceptOffer, socket, payload, ack));
  socket.on('offer:decline', (payload, ack) => answerOffer(declineOffer, socket, payload, ack));

  socket.on('captain:location', (payload) => {
    const { captainId } = socket.data;
    if (!captainId) return;

    const now = Date.now();
    if (now - lastPingAt < MIN_GAP_BETWEEN_PINGS_MS) return;
    lastPingAt = now;

    const entry = liveStore.get(captainId);
    if (!entry || !['ONLINE', 'ON_TRIP'].includes(entry.status)) return;

    const location = resolveCaptainLocation(socket, payload);
    if (!location) return;

    liveStore.setLocation(captainId, location);
    syncToMongoIfDue(captainId);
    io.to('admins').emit('admin:live', {
      captainId,
      lat: location.lat,
      lng: location.lng,
      status: entry.status,
      rideId: entry.rideId || null,
    });

    if (entry.status === 'ON_TRIP' && entry.rideId && entry.riderId) {
      io.to(`user:${entry.riderId}`).emit('ride:location', {
        rideId: entry.rideId,
        lat: location.lat,
        lng: location.lng,
      });
    }
  });
}
