import { geohashCell } from '../utils/geo.js';

// Live captain positions live in memory, NOT in MongoDB, because GPS pings arrive every 3-5 s
// per captain. MongoDB gets a copy only every ~20 s (see captain.handlers.js).
// Shape: captainId -> { lat, lng, heading, speed, ts, status, dbSyncedAt }
const captains = new Map();

const STALE_AFTER_MS = 30000;

export function setLocation(captainId, { lat, lng, heading = 0, speed = 0 }) {
  const previous = captains.get(captainId);
  captains.set(captainId, { ...previous, lat, lng, heading, speed, ts: Date.now() });
}

export function setStatus(captainId, status) {
  const entry = captains.get(captainId);
  if (entry) entry.status = status;
  else captains.set(captainId, { status, ts: Date.now() });
}

export function setRide(captainId, { rideId, riderId }) {
  const entry = captains.get(captainId);
  if (entry) {
    entry.rideId = rideId;
    entry.riderId = riderId;
  }
}

export function clearRide(captainId) {
  const entry = captains.get(captainId);
  if (entry) {
    delete entry.rideId;
    delete entry.riderId;
  }
}

export function markSynced(captainId) {
  const entry = captains.get(captainId);
  if (entry) entry.dbSyncedAt = Date.now();
}

export const get = (captainId) => captains.get(captainId);
export const remove = (captainId) => captains.delete(captainId);
export const getAll = () => captains;

// Supply side of surge: ONLINE captains with a fresh position inside this geohash cell.
export function countFreeInCell(cell) {
  let count = 0;
  for (const entry of captains.values()) {
    const isFresh = Date.now() - entry.ts < STALE_AFTER_MS;
    if (entry.status === 'ONLINE' && isFresh && geohashCell(entry.lat, entry.lng) === cell) count++;
  }
  return count;
}
