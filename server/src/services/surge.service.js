import { geohashCell } from '../utils/geo.js';
import * as liveStore from '../store/liveStore.js';

const WINDOW_MS = 5 * 60 * 1000; // demand is counted over the last 5 minutes

// Demand side: when each ride was requested, per geohash cell.
// Kept in memory because it only matters for the last 5 minutes.
const requestsByCell = new Map(); // cell -> [timestamps]

function recentRequests(cell) {
  const cutoff = Date.now() - WINDOW_MS;
  const recent = (requestsByCell.get(cell) || []).filter((time) => time > cutoff);
  requestsByCell.set(cell, recent);
  return recent.length;
}

// Called when a ride is booked (Phase 2).
export function recordRequest(lat, lng) {
  const cell = geohashCell(lat, lng);
  recentRequests(cell); // drops old entries
  requestsByCell.get(cell).push(Date.now());
}

// surge = clamp(1 + 0.25 * (openRequests / max(freeCaptains, 1) - 1), 1.0, surgeCap)
export function getSurge(lat, lng, surgeCap) {
  const cell = geohashCell(lat, lng);
  const openRequests = recentRequests(cell);
  const freeCaptains = liveStore.countFreeInCell(cell);
  const raw = 1 + 0.25 * (openRequests / Math.max(freeCaptains, 1) - 1);
  const clamped = Math.min(Math.max(raw, 1), surgeCap);
  return Math.round(clamped * 100) / 100;
}
